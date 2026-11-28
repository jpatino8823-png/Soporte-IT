import { useEffect, useState } from 'react';

// Fecha y hora actuales; se actualiza sola cada segundo. Los dos puntos parpadean y los segundos "saltan" al cambiar.
export default function Clock({ center = false }: { center?: boolean }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const date = now.toLocaleDateString(
    'es-PA',
    center
      ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
      : { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
  ).replace(/\./g, '');
  const h24 = now.getHours();
  const hh = String(h24 % 12 || 12);
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ampm = h24 < 12 ? 'a. m.' : 'p. m.';
  return (
    <div className={`clock no-print${center ? ' clock-center' : ''}`} aria-label="Fecha y hora actuales">
      <span className="clock-date">
        <span className="clock-ico" aria-hidden="true">
          📅
        </span>{' '}
        {date}
      </span>
      <span className="clock-sep" aria-hidden="true">
        ·
      </span>
      <span className="clock-time">
        <span className="clock-ico tick" aria-hidden="true">
          🕒
        </span>{' '}
        {hh}
        <i className="clock-colon">:</i>
        {mm}
        <i className="clock-colon">:</i>
        <b key={ss} className="clock-sec">
          {ss}
        </b>{' '}
        <small className="clock-ampm">{ampm}</small>
      </span>
    </div>
  );
}
