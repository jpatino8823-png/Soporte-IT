import { useTechProfile } from './techProfile';
import { useEffect, useRef, useState } from 'react';
import { BUSINESS, waLink } from './config';
import Clock from './Clock';
import Weather from './Weather';
import { QuakeBanner, QuakeListButton } from './Quakes';
import { ConnectionBadge } from './ConnectionBadge';
import { TechStatusBadge, useTechStatus } from './techStatus';
import VersionTag from './VersionTag';
import ShareApp from './ShareApp';
import type { Mode } from './Root';
import { playEnter, stopMusic, useWelcomeMusic } from './sound';

// Íconos que flotan al fondo. x = posición horizontal (%), size = tamaño (px), dur/delay = segundos, depth = parallax.
const FLOATERS = [
  { icon: '📹', x: 6, size: 34, dur: 18, delay: 0, depth: 14 },
  { icon: '📶', x: 18, size: 28, dur: 22, delay: 4, depth: 22 },
  { icon: '💻', x: 31, size: 38, dur: 20, delay: 9, depth: 10 },
  { icon: '🖨️', x: 44, size: 30, dur: 24, delay: 2, depth: 26 },
  { icon: '🔒', x: 57, size: 26, dur: 19, delay: 7, depth: 18 },
  { icon: '🌐', x: 69, size: 36, dur: 23, delay: 11, depth: 12 },
  { icon: '🛠️', x: 81, size: 30, dur: 21, delay: 5, depth: 24 },
  { icon: '🖥️', x: 92, size: 34, dur: 25, delay: 1, depth: 16 },
];

const SERVICES = [
  { icon: '📹', title: 'Cámaras de seguridad (CCTV)', text: 'Instalación, revisión y mantenimiento de cámaras para tu casa o negocio.' },
  { icon: '📶', title: 'Redes e Internet', text: 'WiFi estable, cableado y configuración de routers y equipos de red.' },
  { icon: '💻', title: 'Computadoras y laptops', text: 'Reparación, mantenimiento, programas, Office y mejoras de rendimiento.' },
  { icon: '🖨️', title: 'Impresoras y periféricos', text: 'Instalación, configuración y solución de fallas de impresión.' },
  { icon: '🛟', title: 'Soporte técnico 24/7', text: 'Te atendemos a toda hora, en sitio o a distancia con soporte remoto.' },
];

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
};

type Ripple = { id: number; x: number; y: number };

// Tarjeta de rol: se inclina siguiendo el puntero, tiene brillo y onda al tocarla.
function RoleCard({
  icon,
  title,
  text,
  tone,
  tone2,
  onPick,
}: {
  icon: string;
  title: string;
  text: string;
  tone: string;
  tone2: string;
  onPick: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [ripples, setRipples] = useState<Ripple[]>([]);

  const move = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch') return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    el.style.setProperty('--ry', `${(px - 0.5) * 14}deg`);
    el.style.setProperty('--rx', `${(0.5 - py) * 14}deg`);
    el.style.setProperty('--gx', `${px * 100}%`);
    el.style.setProperty('--gy', `${py * 100}%`);
  };
  const leave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--rx', '0deg');
  };
  const click = (e: React.MouseEvent<HTMLButtonElement>) => {
    const el = ref.current;
    if (el) {
      const r = el.getBoundingClientRect();
      const id = Date.now();
      setRipples((l) => [...l, { id, x: e.clientX - r.left, y: e.clientY - r.top }]);
      window.setTimeout(() => setRipples((l) => l.filter((x) => x.id !== id)), 600);
    }
    onPick();
  };

  return (
    <button ref={ref} className="role-card wl-card" style={{ '--tone': tone, '--tone2': tone2 } as React.CSSProperties} onPointerMove={move} onPointerLeave={leave} onClick={click}>
      <span className="wl-glare" aria-hidden="true" />
      <span className="role-icon wl-icon">{icon}</span>
      <strong>{title}</strong>
      <span>{text}</span>
      <span className="wl-go" aria-hidden="true">
        Entrar →
      </span>
      {ripples.map((r) => (
        <span key={r.id} className="wl-ripple" style={{ left: r.x, top: r.y }} aria-hidden="true" />
      ))}
    </button>
  );
}

// Carrusel de servicios (centro de la pantalla): cambia solo cada 5 s con un temporizador propio (no depende de
// animaciones CSS), se detiene solo mientras se mantiene presionado y también se maneja con flechas, puntos,
// deslizando el dedo o con el teclado.
const SERVICE_MS = 5000;

function ServiceShowcase() {
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [paused, setPaused] = useState(false);
  const [poke, setPoke] = useState(0);
  const startX = useRef<number | null>(null);
  const n = SERVICES.length;

  const go = (to: number, d: number) => {
    setDir(d);
    setI(((to % n) + n) % n);
  };
  const next = () => go(i + 1, 1);
  const prev = () => go(i - 1, -1);
  const sv = SERVICES[i];

  // Pasa al siguiente servicio cada SERVICE_MS. Se reinicia al cambiar de servicio o al soltar.
  useEffect(() => {
    if (paused) return;
    const t = window.setTimeout(() => {
      setDir(1);
      setI((cur) => (cur + 1) % SERVICES.length);
    }, SERVICE_MS);
    return () => window.clearTimeout(t);
  }, [i, paused]);

  return (
    <section
      className={`wl-showcase${paused ? ' paused' : ''}`}
      aria-roledescription="carrusel"
      aria-label="Nuestros servicios"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') next();
        else if (e.key === 'ArrowLeft') prev();
      }}
      onPointerLeave={() => {
        startX.current = null;
        setPaused(false);
      }}
      onPointerDown={(e) => {
        startX.current = e.clientX;
        setPaused(true);
      }}
      onPointerUp={(e) => {
        if (startX.current !== null) {
          const dx = e.clientX - startX.current;
          if (Math.abs(dx) > 40) (dx < 0 ? next : prev)();
        }
        startX.current = null;
        setPaused(false);
      }}
      onPointerCancel={() => {
        startX.current = null;
        setPaused(false);
      }}
    >
      <p className="wl-sc-kicker">Nuestros servicios</p>
      <div className="wl-sc-row">
        <button type="button" className="wl-sc-arrow" aria-label="Servicio anterior" onClick={prev}>
          ‹
        </button>
        <div key={i} className={`wl-sc-slide ${dir > 0 ? 'from-r' : 'from-l'}`} aria-live="polite">
          <span key={poke} className="wl-sc-icon" onClick={() => setPoke((p) => p + 1)}>
            <span className="wl-sc-ring" aria-hidden="true" />
            <span aria-hidden="true">{sv.icon}</span>
          </span>
          <strong className="wl-sc-title">{sv.title}</strong>
          <span className="wl-sc-text">{sv.text}</span>
        </div>
        <button type="button" className="wl-sc-arrow" aria-label="Servicio siguiente" onClick={next}>
          ›
        </button>
      </div>
      <div className="wl-sc-dots">
        {SERVICES.map((x, j) => (
          <button
            type="button"
            key={x.title}
            className={`wl-sc-dot${j === i ? ' on' : ''}`}
            aria-label={x.title}
            aria-current={j === i}
            onClick={() => go(j, j > i ? 1 : -1)}
          />
        ))}
      </div>
      <div className="wl-sc-bar" aria-hidden="true">
        <i key={`${i}-${paused}`} className={`wl-prog${paused ? ' idle' : ''}`} />
      </div>
    </section>
  );
}

// Pantalla de inicio: fondo animado, saludo, servicios que rotan y tarjetas interactivas.
export default function Welcome({ onSelect }: { onSelect: (m: Mode) => void }) {
  const tp = useTechProfile();
  const { status: techStatus } = useTechStatus(60_000);
  const [leaving, setLeaving] = useState(false);
  const screen = useRef<HTMLDivElement>(null);
  const { on: soundOn, toggle: toggleSound } = useWelcomeMusic();

  // Parallax: los íconos del fondo se desplazan un poco según el puntero.
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const el = screen.current;
    if (!el) return;
    el.style.setProperty('--mx', String((e.clientX / window.innerWidth - 0.5) * 2));
    el.style.setProperty('--my', String((e.clientY / window.innerHeight - 0.5) * 2));
  };

  const pick = (m: Mode) => {
    if (leaving) return;
    setLeaving(true);
    void playEnter(); // sonido de entrada al módulo
    stopMusic(0.35);
    window.setTimeout(() => onSelect(m), 380); // deja ver la animación de salida
  };

  return (
    <div className="role-screen wl-screen" ref={screen} onPointerMove={onMove}>
      <button
        className="ghost wl-sound"
        onClick={toggleSound}
        aria-label={soundOn ? 'Silenciar música' : 'Activar música'}
        title={soundOn ? 'Silenciar música' : 'Activar música'}
      >
        {soundOn ? '🔊' : '🔇'}
      </button>

      <div className="wl-floaters" aria-hidden="true">
        {FLOATERS.map((f) => (
          <span
            key={f.icon}
            className="wl-floater"
            style={
              {
                left: `${f.x}%`,
                fontSize: f.size,
                animationDuration: `${f.dur}s`,
                animationDelay: `-${f.delay}s`,
                '--depth': f.depth,
              } as React.CSSProperties
            }
          >
            {f.icon}
          </span>
        ))}
      </div>

      <div className={`role-box wl-box${leaving ? ' leaving' : ''}`}>
        <div className="wl-head">
          <div className="wl-top">
            <div className="wl-status">
              {techStatus ? (
                <TechStatusBadge status={techStatus} />
              ) : (
                <span className="wl-chip">
                  <i className="wl-dot" /> Disponible 24/7
                </span>
              )}
              <ConnectionBadge />
            </div>
            <div className="wl-logo">
              <span className="wl-glow" aria-hidden="true" />
              <img
                className="wl-logo-img"
                src={`${import.meta.env.BASE_URL}logo.svg`}
                alt={BUSINESS.name}
                width={270}
                height={120}
                decoding="async"
              />
            </div>
          </div>
          <div className="wl-titles">
            <p className="wl-hello">{greeting()} 👋</p>
            <h1>Soporte técnico</h1>
            <p className="wl-brand">Cámaras · Redes · Computadoras</p>
          </div>
        </div>
        <div className="wl-strip">
          <Weather />
          <Clock center />
        </div>

        <ServiceShowcase />

        <QuakeBanner compact />

        <div className="wl-pick">
          <h2 className="wl-h2">¿Cómo quieres entrar?</h2>
          <div className="role-options wl-options">
            <RoleCard
              icon="👤"
              title="Soy cliente"
              text="Pedir soporte, ver mis solicitudes y cotizaciones"
              tone="#1d4ed8"
              tone2="#0b6ac9"
              onPick={() => pick('CLIENTE')}
            />
            <RoleCard
              icon="🛠️"
              title="Soy técnico"
              text="Atender solicitudes y enviar cotizaciones"
              tone="#0b1f4b"
              tone2="#1e3a8a"
              onPick={() => pick('TECNICO')}
            />
            <RoleCard
              icon="🧾"
              title="Soy invitado"
              text="Cotiza Office, revisión, mantenimiento o componentes sin registrarte"
              tone="#0b7285"
              tone2="#0f766e"
              onPick={() => pick('INVITADO')}
            />
          </div>
        </div>

        <ShareApp compact />

        <QuakeListButton />

        <div className="wl-foot">
          <a
            className="wl-wa"
            href={waLink(tp.whatsapp, 'Hola, necesito soporte técnico.')}
            target="_blank"
            rel="noreferrer"
          >
            💬 ¿Urgencia? WhatsApp · {tp.whatsapp}
          </a>
          <span className="muted wl-ver">
            Versión <VersionTag className="plain" />
          </span>
        </div>
      </div>
    </div>
  );
}
