import { useCallback, useEffect, useState } from 'react';

// Sonidos generados con Web Audio (sin archivos de audio): tono de entrada a los módulos y música tecnológica en la pantalla principal.
// Los navegadores solo permiten audio después de un toque o clic, por eso la música empieza con la primera interacción.

const KEY = 'soporte_sonido';

export const soundEnabled = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
};

export const setSoundEnabled = (on: boolean): void => {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* sin almacenamiento: se ignora */
  }
};

type AC = typeof AudioContext;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicGain: GainNode | null = null;
let echo: DelayNode | null = null;
let noise: AudioBuffer | null = null;
let timer: number | undefined;
let stopTimer: number | undefined;
let playing = false;
let wantMusic = false;
let unlocked = false;
let nextTime = 0;
let step = 0;

function getCtx(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor: AC | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AC }).webkitAudioContext;
  if (!Ctor) return null;
  const c = new Ctor();
  ctx = c;
  master = c.createGain();
  master.gain.value = 0.9;
  master.connect(c.destination);
  musicGain = c.createGain();
  musicGain.gain.value = 0;
  musicGain.connect(master);
  // Eco suave para el sintetizador
  echo = c.createDelay(1);
  echo.delayTime.value = 0.27;
  const fb = c.createGain();
  fb.gain.value = 0.32;
  const wet = c.createGain();
  wet.gain.value = 0.35;
  echo.connect(fb);
  fb.connect(echo);
  echo.connect(wet);
  wet.connect(musicGain);
  // Ruido para el hi-hat
  const len = Math.floor(c.sampleRate * 0.2);
  noise = c.createBuffer(1, len, c.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return c;
}

async function unlock(): Promise<AudioContext | null> {
  const c = getCtx();
  if (!c) return null;
  if (c.state === 'suspended') {
    try {
      await c.resume();
    } catch {
      /* bloqueado hasta el próximo toque */
    }
  }
  unlocked = c.state === 'running';
  return c;
}

// Volumen de la música de la pantalla principal (0 a 1). Antes 0.5.
const MUSIC_VOL = 0.8;

const mf = (m: number) => 440 * 2 ** ((m - 69) / 12);

function tone(
  c: AudioContext,
  dest: AudioNode,
  type: OscillatorType,
  freq: number,
  t: number,
  dur: number,
  vol: number,
  opts: { cutoff?: number; attack?: number; send?: boolean } = {},
) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = c.createGain();
  const atk = opts.attack ?? 0.01;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let src: AudioNode = o;
  if (opts.cutoff) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = opts.cutoff;
    o.connect(f);
    src = f;
  }
  src.connect(g);
  g.connect(dest);
  if (opts.send && echo) g.connect(echo);
  o.start(t);
  o.stop(t + dur + 0.05);
}

// ---- Música: 112 BPM, La menor (Am – F – C – G), bombo suave, hi-hat, bajo, arpegio y colchón ----
const STEP = 60 / 112 / 4;
const ROOT = [45, 41, 48, 43];
const CHORD = [
  [69, 72, 76],
  [65, 69, 72],
  [67, 72, 76],
  [67, 71, 74],
];
const ARP = [0, 1, 2, 1, 2, 1, 0, 2];

function scheduleStep(c: AudioContext, n: number, t: number) {
  if (!musicGain) return;
  const bar = Math.floor(n / 16) % 4;
  const s = n % 16;

  if (s % 4 === 0) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    const g = c.createGain();
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g);
    g.connect(musicGain);
    o.start(t);
    o.stop(t + 0.25);
  }
  if (s % 4 === 2 && noise) {
    const src = c.createBufferSource();
    src.buffer = noise;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7500;
    const g = c.createGain();
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    src.connect(hp);
    hp.connect(g);
    g.connect(musicGain);
    src.start(t);
    src.stop(t + 0.07);
  }
  if (s % 4 === 0 || s === 6 || s === 10 || s === 14) {
    tone(c, musicGain, 'sawtooth', mf(ROOT[bar]), t, STEP * 3, 0.16, { cutoff: 380 });
  }
  if (s % 2 === 0) {
    const note = CHORD[bar][ARP[(s / 2) % 8]] + (s === 14 ? 12 : 0);
    tone(c, musicGain, 'square', mf(note), t, STEP * 1.6, 0.035, { cutoff: 2200, send: true });
  }
  if (s === 0) {
    CHORD[bar].forEach((m) => tone(c, musicGain!, 'triangle', mf(m - 12), t, STEP * 16, 0.03, { attack: 0.5 }));
  }
}

function tick() {
  const c = ctx;
  if (!c) return;
  if (nextTime < c.currentTime - 0.1) nextTime = c.currentTime + 0.05;
  while (nextTime < c.currentTime + 0.25) {
    scheduleStep(c, step, nextTime);
    nextTime += STEP;
    step++;
  }
}

export async function startMusic(): Promise<void> {
  if (!soundEnabled()) return;
  wantMusic = true;
  const c = await unlock();
  if (!wantMusic || !c || !musicGain || c.state !== 'running') return;
  window.clearTimeout(stopTimer);
  const now = c.currentTime;
  musicGain.gain.cancelScheduledValues(now);
  musicGain.gain.setValueAtTime(musicGain.gain.value, now);
  musicGain.gain.linearRampToValueAtTime(MUSIC_VOL, now + 1.5);
  if (playing) return;
  playing = true;
  step = 0;
  nextTime = now + 0.05;
  tick();
  timer = window.setInterval(tick, 60);
}

export function stopMusic(fade = 0.6): void {
  wantMusic = false;
  const c = ctx;
  if (!c || !musicGain || !playing) return;
  const now = c.currentTime;
  musicGain.gain.cancelScheduledValues(now);
  musicGain.gain.setValueAtTime(musicGain.gain.value, now);
  musicGain.gain.linearRampToValueAtTime(0, now + fade);
  window.clearTimeout(stopTimer);
  stopTimer = window.setTimeout(() => {
    window.clearInterval(timer);
    playing = false;
  }, fade * 1000 + 80);
}

// Sonido corto de "encendido" al entrar a un módulo.
export async function playEnter(): Promise<void> {
  if (!soundEnabled()) return;
  const c = await unlock();
  if (!c || !master || c.state !== 'running') return;
  const t = c.currentTime + 0.02;
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    tone(c, master!, 'triangle', f, t + i * 0.075, 0.35, 0.16, { cutoff: 4000 });
    tone(c, master!, 'sine', f * 2, t + i * 0.075, 0.2, 0.04);
  });
  const o = c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(220, t);
  o.frequency.exponentialRampToValueAtTime(1400, t + 0.3);
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 1800;
  const g = c.createGain();
  g.gain.setValueAtTime(0.05, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
  o.connect(f);
  f.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + 0.36);
}

// Pantalla principal: música de fondo (empieza con la primera interacción) y botón para silenciar.
export function useWelcomeMusic() {
  const [on, setOn] = useState<boolean>(soundEnabled);

  useEffect(() => {
    const events = ['pointerdown', 'keydown', 'touchend'] as const;
    const off = () => events.forEach((e) => window.removeEventListener(e, gesture));
    const gesture = async () => {
      await startMusic();
      if (unlocked) off();
    };
    const vis = () => {
      if (document.hidden) stopMusic(0.1);
      else if (unlocked) void startMusic();
    };
    if (unlocked) void startMusic();
    else events.forEach((e) => window.addEventListener(e, gesture, { passive: true }));
    document.addEventListener('visibilitychange', vis);
    return () => {
      off();
      document.removeEventListener('visibilitychange', vis);
      stopMusic(0.4);
    };
  }, []);

  const toggle = useCallback(() => {
    const next = !soundEnabled();
    setSoundEnabled(next);
    setOn(next);
    if (next) void startMusic();
    else stopMusic(0.3);
  }, []);

  return { on, toggle };
}
