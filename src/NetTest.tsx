import { useCallback, useEffect, useRef, useState } from 'react';

// Módulo del técnico: latencia automática a 8.8.8.8 (DNS de Google) y test de velocidad (servidores de Cloudflare).
// Los navegadores no pueden enviar un ping ICMP: la latencia se mide con una petición HTTPS muy pequeña a 8.8.8.8,
// que es el tiempo de ida y vuelta real hasta ese servidor (igual de útil para saber si hay internet y qué tan estable está).

const HOST = '8.8.8.8';
const PING_EVERY_MS = 1000;
const PING_TIMEOUT_MS = 3000;
const KEEP = 60; // muestras que se muestran en la gráfica

type Sample = number | null; // ms, o null si se perdió

async function pingOnce(url: string = `https://${HOST}/resolve?name=google.com&type=A`): Promise<Sample> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), PING_TIMEOUT_MS);
  const t0 = performance.now();
  try {
    // no-cors: no hace falta leer la respuesta, solo medir cuánto tarda en llegar.
    await fetch(`${url}${url.includes('?') ? '&' : '?'}_=${Math.random().toString(36).slice(2)}`, { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal });
    return Math.round((performance.now() - t0) * 10) / 10;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

// Destinos para medir la latencia: DNS de Google, DNS/CDN de Cloudflare, el servidor del test de velocidad y esta misma app.
const TARGETS: { name: string; host: string; url: string }[] = [
  { name: 'Google DNS', host: '8.8.8.8', url: `https://${HOST}/resolve?name=google.com&type=A` },
  { name: 'Cloudflare DNS', host: '1.1.1.1', url: 'https://1.1.1.1/cdn-cgi/trace' },
  { name: 'Cloudflare (test)', host: 'speed.cloudflare.com', url: 'https://speed.cloudflare.com/__down?bytes=0' },
  { name: 'Esta app', host: typeof location === 'undefined' ? '' : location.host, url: typeof location === 'undefined' ? '' : `${location.origin}/version.json` },
];

// ───────────── Detección del equipo (celular, tableta o PC) ─────────────
type NavX = Navigator & {
  userAgentData?: { mobile?: boolean; platform?: string };
  deviceMemory?: number;
  connection?: { effectiveType?: string; downlink?: number; rtt?: number; type?: string; saveData?: boolean };
};
type Device = { kind: 'phone' | 'tablet' | 'pc'; icon: string; label: string; os: string; browser: string; screen: string; cellular: boolean; type: string; cores?: number; memory?: number };

function detectDevice(): Device {
  const n = navigator as NavX;
  const ua = n.userAgent ?? '';
  const touch = (n.maxTouchPoints ?? 0) > 1;
  const w = Math.min(screen.width, screen.height); // el lado corto no cambia al girar el equipo
  // iPadOS 13+ se identifica como Mac: lo delata la pantalla táctil.
  const iPad = /iPad/.test(ua) || (n.platform === 'MacIntel' && touch);
  const androidTablet = /Android/.test(ua) && !/Mobile/.test(ua);
  const phone = /iPhone|iPod/.test(ua) || (/Android/.test(ua) && /Mobile/.test(ua)) || (n.userAgentData?.mobile === true && !iPad && !androidTablet);
  const desktopOs = /Windows NT|CrOS|X11|Linux x86|Macintosh/.test(ua) && !iPad && !/Android/.test(ua);
  let kind: Device['kind'] = iPad || androidTablet ? 'tablet' : phone ? 'phone' : desktopOs ? 'pc' : touch ? (w < 600 ? 'phone' : 'tablet') : 'pc';
  if (kind === 'pc' && n.userAgentData?.mobile === true) kind = w < 600 ? 'phone' : 'tablet';

  const os = iPad ? 'iPadOS' : /iPhone|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'ChromeOS' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux|X11/.test(ua) ? 'Linux' : 'Desconocido';
  const browser = /EdgA?\/|Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Navegador';
  const c = n.connection;
  const type = c?.type === 'cellular' ? 'Datos móviles' : c?.type === 'wifi' ? 'Wi-Fi' : c?.type === 'ethernet' ? 'Cable (Ethernet)' : '';
  return {
    kind,
    icon: kind === 'phone' ? '📱' : kind === 'tablet' ? '📲' : '💻',
    label: kind === 'phone' ? 'Celular' : kind === 'tablet' ? 'Tableta' : 'PC / Laptop',
    os,
    browser,
    screen: `${screen.width}×${screen.height}`,
    cellular: c?.type === 'cellular',
    type,
    cores: n.hardwareConcurrency || undefined,
    memory: n.deviceMemory,
  };
}

const quality = (ms: number | null) => (ms == null ? { t: 'Sin respuesta', c: 'bad' } : ms < 60 ? { t: 'Buena', c: 'ok' } : ms < 150 ? { t: 'Regular', c: 'warn' } : { t: 'Alta', c: 'bad' });

function stats(list: Sample[]) {
  const ok = list.filter((x): x is number => x != null);
  const loss = list.length ? Math.round(((list.length - ok.length) / list.length) * 100) : 0;
  if (!ok.length) return { min: null, max: null, avg: null, jitter: null, loss };
  const avg = ok.reduce((a, b) => a + b, 0) / ok.length;
  let j = 0;
  for (let i = 1; i < ok.length; i++) j += Math.abs(ok[i] - ok[i - 1]);
  return { min: Math.min(...ok), max: Math.max(...ok), avg, jitter: ok.length > 1 ? j / (ok.length - 1) : 0, loss };
}
const f1 = (n: number | null) => (n == null ? '—' : n.toFixed(n < 10 ? 1 : 0));

function Spark({ data }: { data: Sample[] }) {
  const W = 300;
  const H = 70;
  const vals = data.filter((x): x is number => x != null);
  const max = Math.max(100, ...vals);
  const bw = W / KEEP;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="nt-spark" role="img" aria-label="Gráfica de latencia">
      {data.map((v, i) => {
        const x = (KEEP - data.length + i) * bw;
        if (v == null) return <rect key={i} x={x + 0.5} y={0} width={Math.max(1, bw - 1)} height={H} className="nt-lost" />;
        const h = Math.max(2, (v / max) * (H - 4));
        return <rect key={i} x={x + 0.5} y={H - h} width={Math.max(1, bw - 1)} height={h} className={`nt-bar ${quality(v).c}`} />;
      })}
    </svg>
  );
}

// ───────────── Test de velocidad ─────────────
const DOWN = 'https://speed.cloudflare.com/__down?bytes=';
const UP = 'https://speed.cloudflare.com/__up';
const mbps = (bytes: number, ms: number) => (ms > 0 ? (bytes * 8) / 1e6 / (ms / 1000) : 0);

type Result = { at: string; down: number; up: number; ping: number | null; jitter: number | null; loaded?: number | null; dev?: string };
const KEY = 'soporte_speedtests';
const loadHistory = (): Result[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const saveHistory = (list: Result[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 10)));
  } catch {
    /* sin almacenamiento */
  }
};

type Phase = 'idle' | 'ping' | 'down' | 'up' | 'done' | 'error';

export default function NetTest() {
  // ── Equipo (se detecta solo y se actualiza al girar la pantalla o cambiar de red) ──
  const [dev, setDev] = useState<Device>(detectDevice);
  useEffect(() => {
    const upd = () => setDev(detectDevice());
    const c = (navigator as NavX).connection as EventTarget | undefined;
    window.addEventListener('resize', upd);
    window.addEventListener('orientationchange', upd);
    c?.addEventListener?.('change', upd);
    return () => {
      window.removeEventListener('resize', upd);
      window.removeEventListener('orientationchange', upd);
      c?.removeEventListener?.('change', upd);
    };
  }, []);

  // ── Ping automático ──
  const [samples, setSamples] = useState<Sample[]>([]);
  const [running, setRunning] = useState(true);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const busy = useRef(false);
  const warm = useRef(false); // la primera petición incluye abrir la conexión segura: no cuenta

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    let alive = true;
    const tick = async () => {
      if (busy.current || document.visibilityState !== 'visible') return;
      busy.current = true;
      if (!warm.current) {
        await pingOnce();
        warm.current = true;
      }
      const r = await pingOnce();
      busy.current = false;
      if (alive) setSamples((s) => [...s, r].slice(-KEEP));
    };
    void tick();
    const t = window.setInterval(() => void tick(), PING_EVERY_MS);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [running]);

  const st = stats(samples);
  const last = samples.length ? samples[samples.length - 1] : undefined;
  const q = quality(last === undefined ? null : last);

  // ── Test de velocidad ──
  const [phase, setPhase] = useState<Phase>('idle');
  const [live, setLive] = useState(0); // Mbps en vivo de la fase actual
  const [pct, setPct] = useState(0);
  const [res, setRes] = useState<Result | null>(null);
  const [hist, setHist] = useState<Result[]>(loadHistory);
  const [err, setErr] = useState('');
  const abort = useRef<AbortController | null>(null);
  const endAt = useRef(0);

  const stop = useCallback(() => abort.current?.abort(), []);
  useEffect(() => () => abort.current?.abort(), []);

  // Descarga: 4 conexiones en paralelo durante unos segundos; el primer segundo (arranque) no cuenta.
  const loadedPings = useRef<number[]>([]);
  const measureDown = async (signal: AbortSignal, seconds: number) => {
    loadedPings.current = [];
    // Mientras se descarga se sigue midiendo la latencia: si sube mucho con la línea llena, hay "bufferbloat" (el router se satura).
    const side = (async () => {
      await new Promise((ok) => window.setTimeout(ok, 1500));
      while (!signal.aborted && performance.now() < endAt.current) {
        const p = await pingOnce();
        if (p != null) loadedPings.current.push(p);
        await new Promise((ok) => window.setTimeout(ok, 300));
      }
    })();
    let total = 0;
    let base = 0;
    let t0 = performance.now();
    let tBase = 0;
    const end = t0 + seconds * 1000;
    endAt.current = end;
    const worker = async () => {
      while (performance.now() < end && !signal.aborted) {
        const r = await fetch(`${DOWN}${25_000_000}&_=${Math.random()}`, { cache: 'no-store', signal });
        const reader = r.body?.getReader();
        if (!reader) return;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value?.length ?? 0;
          const now = performance.now();
          if (!tBase && now - t0 > 1000) {
            tBase = now;
            base = total;
          }
          if (tBase) setLive(mbps(total - base, now - tBase));
          setPct(Math.min(100, ((now - t0) / (seconds * 1000)) * 100));
          if (now >= end) {
            void reader.cancel();
            return;
          }
        }
      }
    };
    try {
      await Promise.all([worker(), worker(), worker(), worker(), side]);
    } catch (e) {
      if (!signal.aborted) throw e;
    }
    const now = performance.now();
    return tBase ? mbps(total - base, now - tBase) : mbps(total, now - t0);
  };

  // Subida: 3 conexiones enviando bloques de 2 MB; se cuenta lo que ya terminó de enviarse.
  const measureUp = async (signal: AbortSignal, seconds: number) => {
    const block = new Blob([new Uint8Array(2_000_000)], { type: 'text/plain' });
    let sent = 0;
    const t0 = performance.now();
    const end = t0 + seconds * 1000;
    const worker = async () => {
      while (performance.now() < end && !signal.aborted) {
        await fetch(UP, { method: 'POST', body: block, cache: 'no-store', signal });
        sent += block.size;
        const now = performance.now();
        setLive(mbps(sent, now - t0));
        setPct(Math.min(100, ((now - t0) / (seconds * 1000)) * 100));
      }
    };
    try {
      await Promise.all([worker(), worker(), worker()]);
    } catch (e) {
      if (!signal.aborted) throw e;
    }
    return mbps(sent, performance.now() - t0);
  };

  const start = async () => {
    if (phase === 'ping' || phase === 'down' || phase === 'up') return;
    if (!navigator.onLine) {
      setErr('Sin conexión a internet.');
      setPhase('error');
      return;
    }
    setErr('');
    setRes(null);
    setLive(0);
    setPct(0);
    const ctrl = new AbortController();
    abort.current = ctrl;
    setRunning(false); // se pausa el ping automático para no afectar la medición
    try {
      setPhase('ping');
      const pings: Sample[] = [];
      for (let i = 0; i < 8; i++) {
        const p = await pingOnce();
        if (i > 0) pings.push(p); // la primera abre la conexión
        setPct(((i + 1) / 8) * 100);
      }
      const ps = stats(pings);
      setPhase('down');
      setPct(0);
      const down = await measureDown(ctrl.signal, 8);
      if (ctrl.signal.aborted) throw new Error('cancelado');
      setPhase('up');
      setLive(0);
      setPct(0);
      const up = await measureUp(ctrl.signal, 6);
      if (ctrl.signal.aborted) throw new Error('cancelado');
      const lp = loadedPings.current;
      const r: Result = { at: new Date().toISOString(), down, up, ping: ps.avg, jitter: ps.jitter, dev: dev.label, loaded: lp.length ? lp.reduce((a, b) => a + b, 0) / lp.length : null };
      setRes(r);
      const h = [r, ...hist].slice(0, 10);
      setHist(h);
      saveHistory(h);
      setPhase('done');
    } catch (e) {
      if (ctrl.signal.aborted) {
        setPhase('idle');
      } else {
        setErr('No se pudo completar el test. Revisa la conexión e inténtalo otra vez.');
        setPhase('error');
        console.warn('Test de velocidad', e);
      }
    } finally {
      setRunning(true);
    }
  };

  // ── Latencia por destino ──
  const [lat, setLat] = useState<Record<string, ReturnType<typeof stats> | 'medir'>>({});
  const [latBusy, setLatBusy] = useState(false);
  const measureLatency = async () => {
    if (latBusy) return;
    setLatBusy(true);
    setRunning(false);
    setLat({});
    try {
      for (const t of TARGETS) {
        setLat((l) => ({ ...l, [t.name]: 'medir' }));
        const list: Sample[] = [];
        await pingOnce(t.url); // la primera abre la conexión segura
        for (let i = 0; i < 10; i++) list.push(await pingOnce(t.url));
        setLat((l) => ({ ...l, [t.name]: stats(list) }));
      }
    } finally {
      setLatBusy(false);
      setRunning(true);
    }
  };

  const testing = phase === 'ping' || phase === 'down' || phase === 'up';
  const phaseText = phase === 'ping' ? 'Midiendo latencia…' : phase === 'down' ? 'Midiendo descarga…' : phase === 'up' ? 'Midiendo subida…' : '';

  return (
    <div className="nt-wrap">
      <div className="card nt-dev">
        <span className="nt-dev-ico" aria-hidden="true">
          {dev.icon}
        </span>
        <div>
          <strong className="nt-dev-name">{dev.label}</strong>
          <div className="muted">
            {dev.os} · {dev.browser} · pantalla {dev.screen}
          </div>
          <div className="muted">
            {[dev.type, dev.cores ? `${dev.cores} núcleos` : '', dev.memory ? `${dev.memory} GB de memoria` : ''].filter(Boolean).join(' · ') || 'Detectado automáticamente'}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="th-h" style={{ margin: 0 }}>
            📡 Ping a {HOST}
          </h2>
          <button className="ghost btn-sm" onClick={() => setRunning((r) => !r)} disabled={testing}>
            {running ? '⏸ Pausar' : '▶ Reanudar'}
          </button>
        </div>
        {!online && (
          <p className="ef-aviso" role="alert" style={{ marginTop: 10 }}>
            Sin conexión a internet.
          </p>
        )}
        <div className={`nt-big ${q.c}`} aria-live="polite">
          <strong>{last === undefined ? '…' : last == null ? 'Sin respuesta' : `${f1(last)} ms`}</strong>
          <span>{last === undefined ? 'Midiendo' : q.t}</span>
        </div>
        <Spark data={samples} />
        <dl className="nt-stats">
          <div>
            <dt>Mínimo</dt>
            <dd>{f1(st.min)} ms</dd>
          </div>
          <div>
            <dt>Promedio</dt>
            <dd>{f1(st.avg)} ms</dd>
          </div>
          <div>
            <dt>Máximo</dt>
            <dd>{f1(st.max)} ms</dd>
          </div>
          <div>
            <dt>Variación</dt>
            <dd>{f1(st.jitter)} ms</dd>
          </div>
          <div>
            <dt>Pérdida</dt>
            <dd>{st.loss}%</dd>
          </div>
          <div>
            <dt>Muestras</dt>
            <dd>{samples.length}</dd>
          </div>
        </dl>
        <p className="muted" style={{ margin: '8px 0 0', fontSize: 12.5 }}>
          Se mide solo, una vez por segundo, mientras este módulo está abierto. El navegador no permite un ping ICMP; es el tiempo de ida y vuelta de una
          petición HTTPS a {HOST}.
        </p>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="th-h" style={{ margin: 0 }}>
            ⏱️ Latencia por destino
          </h2>
          <button className="ok btn-sm" onClick={() => void measureLatency()} disabled={latBusy || testing}>
            {latBusy ? 'Midiendo…' : Object.keys(lat).length ? '↻ Medir otra vez' : '▶ Medir'}
          </button>
        </div>
        {Object.keys(lat).length === 0 ? (
          <p className="muted" style={{ margin: '8px 0 0' }}>
            Compara el tiempo de respuesta hacia 4 destinos (10 muestras cada uno) para saber si el problema está en la red local, en el internet o en un servidor.
          </p>
        ) : (
          <div className="nt-hist" style={{ marginTop: 8 }}>
            {TARGETS.map((t) => {
              const v = lat[t.name];
              if (!v) return null;
              if (v === 'medir')
                return (
                  <div key={t.name}>
                    <span>{t.name}</span>
                    <span className="muted">Midiendo…</span>
                  </div>
                );
              const qq = quality(v.avg);
              return (
                <div key={t.name}>
                  <span>
                    <strong>{t.name}</strong>
                    <br />
                    <small className="muted">{t.host}</small>
                  </span>
                  <span style={{ textAlign: 'right' }}>
                    <strong className={`nt-q ${qq.c}`}>{v.avg == null ? 'Sin respuesta' : `${f1(v.avg)} ms`}</strong>
                    <br />
                    <small className="muted">
                      mín {f1(v.min)} · máx {f1(v.max)} · var {f1(v.jitter)} · pérdida {v.loss}%
                    </small>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="card">
        <h2 className="th-h" style={{ marginTop: 0 }}>
          ⚡ Test de velocidad
        </h2>
        {testing ? (
          <>
            <div className="nt-big">
              <strong>{phase === 'ping' ? '…' : `${live.toFixed(1)} Mbps`}</strong>
              <span>{phaseText}</span>
            </div>
            <div className="dp-track" aria-label={`Avance ${Math.round(pct)}%`}>
              <i style={{ width: `${pct}%` }} />
            </div>
            <button className="ghost" onClick={stop} style={{ marginTop: 10 }}>
              Cancelar
            </button>
          </>
        ) : (
          <>
            {res && (
              <div className="nt-res">
                <div>
                  <small>Descarga</small>
                  <strong>{res.down.toFixed(1)}</strong>
                  <em>Mbps</em>
                </div>
                <div>
                  <small>Subida</small>
                  <strong>{res.up.toFixed(1)}</strong>
                  <em>Mbps</em>
                </div>
                <div>
                  <small>Latencia</small>
                  <strong>{f1(res.ping)}</strong>
                  <em>ms</em>
                </div>
                <div>
                  <small>Variación</small>
                  <strong>{f1(res.jitter)}</strong>
                  <em>ms</em>
                </div>
                {res.loaded != null && (
                  <div>
                    <small>Latencia con carga</small>
                    <strong>{f1(res.loaded)}</strong>
                    <em>ms</em>
                  </div>
                )}
              </div>
            )}
            {phase === 'error' && (
              <p role="alert" style={{ color: 'var(--bad)' }}>
                {err}
              </p>
            )}
            <button className="ok" style={{ width: '100%' }} onClick={() => void start()}>
              {res ? '↻ Repetir test' : '▶ Iniciar test de velocidad'}
            </button>
            <p className="muted" style={{ margin: '8px 0 0', fontSize: 12.5 }}>
              Dura unos 20 segundos y usa datos (unos 50–150 MB). Mide contra los servidores de Cloudflare.
              {dev.cellular && <strong> Estás con datos móviles: el test gastará de tu plan.</strong>}
            </p>
          </>
        )}
      </div>

      <Rendimiento res={res ?? hist[0] ?? null} dev={dev} />

      {hist.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Últimos tests</h3>
          <div className="nt-hist">
            {hist.map((h) => (
              <div key={h.at}>
                <span>{new Date(h.at).toLocaleString('es-PA', { dateStyle: 'short', timeStyle: 'short' })}</span>
                <span>
                  {h.dev ? `${h.dev} · ` : ''}⬇ {h.down.toFixed(1)} · ⬆ {h.up.toFixed(1)} Mbps · {f1(h.ping)} ms
                </span>
              </div>
            ))}
          </div>
          <button
            className="ghost btn-sm"
            style={{ marginTop: 8 }}
            onClick={() => {
              setHist([]);
              saveHistory([]);
            }}
          >
            Borrar historial
          </button>
        </div>
      )}
    </div>
  );
}

// ───────────── Rendimiento: qué tan bien aguanta la conexión cada uso (estimado con el último test) ─────────────
type Nivel = { t: string; c: 'ok' | 'warn' | 'bad' };
const nivel = (ok: boolean, regular: boolean): Nivel => (ok ? { t: 'Bien', c: 'ok' } : regular ? { t: 'Justo', c: 'warn' } : { t: 'No alcanza', c: 'bad' });

function Rendimiento({ res, dev }: { res: Result | null; dev: Device }) {
  if (!res) {
    return (
      <div className="card">
        <h2 className="th-h" style={{ marginTop: 0 }}>
          📊 Rendimiento
        </h2>
        <p className="muted" style={{ margin: 0 }}>
          Haz el test de velocidad para ver qué tan bien aguanta la conexión la navegación, las videollamadas, el streaming y las cámaras a distancia.
        </p>
      </div>
    );
  }
  const { down, up } = res;
  const ping = res.ping ?? 999;
  const jit = res.jitter ?? 999;
  const bloat = res.loaded != null && res.ping != null ? res.loaded - res.ping : null;
  // Puntaje 0–100: velocidad de bajada (40), subida (20), latencia (25) y estabilidad (15).
  const sc = Math.round(
    Math.min(1, down / 100) * 40 + Math.min(1, up / 20) * 20 + Math.max(0, Math.min(1, (200 - ping) / 170)) * 25 + Math.max(0, Math.min(1, (60 - jit) / 55)) * 15,
  );
  const grade = sc >= 80 ? { t: 'Excelente', c: 'ok' } : sc >= 60 ? { t: 'Buena', c: 'ok' } : sc >= 35 ? { t: 'Regular', c: 'warn' } : { t: 'Deficiente', c: 'bad' };
  const uses: { name: string; need: string; n: Nivel }[] = [
    { name: 'Navegar y WhatsApp', need: '≥ 3 Mbps', n: nivel(down >= 3 && ping < 200, down >= 1) },
    { name: 'Videollamadas', need: '≥ 3 Mbps ↓↑ y < 100 ms', n: nivel(down >= 3 && up >= 3 && ping < 100 && jit < 30, down >= 1.5 && up >= 1.5 && ping < 200) },
    { name: 'Streaming HD', need: '≥ 5 Mbps', n: nivel(down >= 5, down >= 3) },
    { name: 'Streaming 4K', need: '≥ 25 Mbps', n: nivel(down >= 25, down >= 15) },
    { name: 'Juegos en línea', need: '< 60 ms y poca variación', n: nivel(ping < 60 && jit < 15, ping < 120) },
  ];
  const camHi = Math.floor(up / 2); // flujo principal ≈ 2 Mbps por cámara
  const camLo = Math.floor(up / 0.5); // flujo secundario ≈ 0,5 Mbps por cámara
  return (
    <div className="card">
      <h2 className="th-h" style={{ marginTop: 0 }}>
        📊 Rendimiento
      </h2>
      <div className={`nt-big ${grade.c}`}>
        <strong>{sc}/100</strong>
        <span>Conexión {grade.t.toLowerCase()}</span>
      </div>
      <div className="nt-hist">
        {uses.map((u) => (
          <div key={u.name}>
            <span>
              {u.name}
              <br />
              <small className="muted">{u.need}</small>
            </span>
            <strong className={`nt-q ${u.n.c}`}>{u.n.t}</strong>
          </div>
        ))}
        <div>
          <span>
            Cámaras CCTV a distancia
            <br />
            <small className="muted">según la subida ({up.toFixed(1)} Mbps)</small>
          </span>
          <strong style={{ textAlign: 'right' }}>
            ≈ {camHi} en calidad alta
            <br />
            <small className="muted">≈ {camLo} en flujo secundario</small>
          </strong>
        </div>
        {bloat != null && (
          <div>
            <span>
              Latencia con la línea llena
              <br />
              <small className="muted">sube {f1(Math.max(0, bloat))} ms al descargar</small>
            </span>
            <strong className={`nt-q ${bloat < 30 ? 'ok' : bloat < 100 ? 'warn' : 'bad'}`}>{bloat < 30 ? 'Estable' : bloat < 100 ? 'Sube algo' : 'Se satura'}</strong>
          </div>
        )}
      </div>
      <p className="muted" style={{ margin: '8px 0 0', fontSize: 12.5 }}>
        Estimado con el último test; los consumos por uso son valores típicos. Las cámaras dependen de su resolución y compresión (aquí: ≈ 2 Mbps en flujo principal y ≈ 0,5 Mbps en secundario).
      </p>
      {dev.kind !== 'pc' && (
        <p className="muted" style={{ margin: '8px 0 0', fontSize: 12.5 }}>
          Medido desde un {dev.label.toLowerCase()}: el Wi-Fi y el equipo pueden dar menos velocidad que el internet contratado. Para medir el servicio, prueba desde una PC por cable.
        </p>
      )}
    </div>
  );
}
