import { useEffect, useRef, useState } from 'react';

// Cuenta de 0 al valor con una animación corta (se repite cuando el valor cambia).
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 700);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(a + (value - a) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{shown}</>;
}

type Ripple = { id: number; x: number; y: number };

// Icono-botón interactivo: se inclina con el puntero, brilla, rebota y hace onda al tocarlo.
export function FxTile({
  icon,
  label,
  hint,
  count,
  active,
  alert,
  href,
  onClick,
}: {
  icon: string;
  label: string;
  hint?: string;
  count?: number;
  active?: boolean;
  alert?: boolean;
  href?: string;
  onClick?: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const [ripples, setRipples] = useState<Ripple[]>([]);

  const move = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch') return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    el.style.setProperty('--ry', `${(px - 0.5) * 16}deg`);
    el.style.setProperty('--rx', `${(0.5 - py) * 16}deg`);
    el.style.setProperty('--gx', `${px * 100}%`);
    el.style.setProperty('--gy', `${py * 100}%`);
  };
  const leave = () => {
    ref.current?.style.setProperty('--ry', '0deg');
    ref.current?.style.setProperty('--rx', '0deg');
  };
  const press = (e: React.MouseEvent<HTMLElement>) => {
    const el = ref.current;
    if (el) {
      const r = el.getBoundingClientRect();
      const id = Date.now() + Math.random();
      setRipples((l) => [...l, { id, x: e.clientX - r.left, y: e.clientY - r.top }]);
      window.setTimeout(() => setRipples((l) => l.filter((x) => x.id !== id)), 600);
    }
    onClick?.();
  };

  const inner = (
    <>
      <span className="fx-glare" aria-hidden="true" />
      <span className="fx-icon" aria-hidden="true">
        {icon}
      </span>
      {count != null && (
        <span className={`fx-count${alert ? ' alert' : ''}`}>
          <CountUp value={count} />
        </span>
      )}
      <strong>{label}</strong>
      {hint && <small>{hint}</small>}
      {ripples.map((r) => (
        <span key={r.id} className="fx-ripple" style={{ left: r.x, top: r.y }} aria-hidden="true" />
      ))}
    </>
  );

  const common = {
    className: `fx-tile${active ? ' active' : ''}${alert ? ' alert' : ''}`,
    onPointerMove: move,
    onPointerLeave: leave,
    onClick: press,
  };
  return href ? (
    <a {...common} ref={ref as React.RefObject<HTMLAnchorElement>} href={href} target="_blank" rel="noopener noreferrer">
      {inner}
    </a>
  ) : (
    <button {...common} ref={ref as React.RefObject<HTMLButtonElement>}>
      {inner}
    </button>
  );
}

