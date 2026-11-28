import { useEffect, useRef, useState } from 'react';
import { saveTechProfile, useTechProfile } from './techProfile';

const TAGLINES = {
  tech: ['Atiende solicitudes', 'Cotiza y factura', 'Controla el inventario de tus clientes', 'Haz tus preinspecciones'],
  client: ['Pide soporte en un toque', 'Sigue tus solicitudes', 'Aprueba tus cotizaciones', 'Habla con el técnico'],
};

const KEY = 'soporte_hora24';
const load = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};

// Reloj compacto: toca para cambiar entre formato de 12 y 24 horas.
function BigClock() {
  const [now, setNow] = useState(() => new Date());
  const [h24, setH24] = useState(load);
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const toggle = () =>
    setH24((v) => {
      try {
        localStorage.setItem(KEY, v ? '0' : '1');
      } catch {
        /* sin almacenamiento */
      }
      return !v;
    });
  const hours = now.getHours();
  const hh = h24 ? String(hours).padStart(2, '0') : String(hours % 12 || 12);
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  // Fecha corta ("vie 9 oct") para que ocupe poco; la fecha completa queda en el título al pasar el cursor.
  const date = now.toLocaleDateString('es-PA', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[.,]/g, '');
  const fullDate = now.toLocaleDateString('es-PA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <button
      className="mb-clock"
      onClick={toggle}
      title={`${fullDate}. Toca para cambiar entre 12 y 24 horas`}
      aria-label={`Hora actual, ${fullDate}; toca para cambiar el formato`}
    >
      <span className="mb-time">
        <span className="mb-digits">{hh}</span>
        <i className="mb-colon">:</i>
        <span className="mb-digits">{mm}</span>
        <i className="mb-colon">:</i>
        <span key={ss} className="mb-digits mb-sec">
          {ss}
        </span>
        {!h24 && <small className="mb-ampm">{hours < 12 ? 'a. m.' : 'p. m.'}</small>}
      </span>
      <span className="mb-date">{date}</span>
    </button>
  );
}

// Nombre del técnico junto al reloj: se toca para modificarlo. Es el mismo nombre de "Mi perfil": lo ven los clientes y sale en
// cotizaciones, preinspecciones y órdenes de trabajo nuevas.
function TechNameEditor() {
  const profile = useTechProfile();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  const start = () => {
    setDraft(profile.name);
    setError('');
    setEditing(true);
  };
  const cancel = () => {
    setEditing(false);
    setError('');
  };
  const save = async () => {
    if (busy) return;
    if (draft.trim() === profile.name) return cancel();
    setBusy(true);
    setError('');
    try {
      await saveTechProfile({ name: draft, whatsapp: profile.whatsapp, business: profile.business });
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el nombre.');
    } finally {
      setBusy(false);
    }
  };

  if (!editing) {
    return (
      <button className="mb-name" onClick={start} title="Toca para modificar tu nombre" aria-label={`Técnico: ${profile.name}. Toca para modificar tu nombre`}>
        <span aria-hidden="true">👤</span>
        <span className="mb-name-txt">{profile.name}</span>
        <span className="mb-name-pen" aria-hidden="true">
          ✏️
        </span>
      </button>
    );
  }
  return (
    <div className="mb-name-edit" role="group" aria-label="Modificar nombre del técnico">
      <input
        ref={input}
        value={draft}
        maxLength={60}
        autoComplete="name"
        aria-label="Nombre del técnico"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void save();
          if (e.key === 'Escape') cancel();
        }}
      />
      <div className="mb-name-btns">
        <button type="button" className="ok" disabled={busy} onClick={() => void save()}>
          {busy ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" className="ghost" disabled={busy} onClick={cancel}>
          Cancelar
        </button>
      </div>
      {error && (
        <p className="mb-name-err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

// Banner de bienvenida del módulo (cliente o técnico): saludo, frases que se escriben solas y reloj compacto.
export default function ModuleBanner({ name, isTech }: { name: string; isTech: boolean }) {
  const lines = isTech ? TAGLINES.tech : TAGLINES.client;
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState('');
  const [wave, setWave] = useState(0);
  // El técnico se saluda con el nombre de su perfil (el que puede modificar aquí); el cliente, con el de su cuenta.
  const profile = useTechProfile();
  const first = ((isTech ? profile.name : name) || '').trim().split(/\s+/)[0] || (isTech ? 'técnico' : 'cliente');

  // Efecto de escritura: escribe la frase, la deja un momento y pasa a la siguiente.
  useEffect(() => {
    const full = lines[i % lines.length];
    let n = 0;
    let timer = 0;
    const type = () => {
      n += 1;
      setTyped(full.slice(0, n));
      // Sigue escribiendo; al terminar espera un momento y pasa a la siguiente frase.
      timer = window.setTimeout(n < full.length ? type : () => setI((x) => x + 1), n < full.length ? 45 : 2200);
    };
    setTyped('');
    timer = window.setTimeout(type, 250);
    return () => window.clearTimeout(timer);
  }, [i, lines]);

  return (
    <section className={`mb ${isTech ? 'tech' : 'client'}`}>
      <span className="mb-orb o1" aria-hidden="true" />
      <span className="mb-orb o2" aria-hidden="true" />
      <div className="mb-text">
        <p className="mb-role">{isTech ? '🛠️ Módulo del técnico' : '👤 Módulo del cliente'}</p>
        <h2 className="mb-hello">
          <span className="fx-shimmer dark">Hola, {first}</span>{' '}
          <button className="mb-wave" key={wave} onClick={() => setWave((w) => w + 1)} aria-label="Saludar">
            👋
          </button>
        </h2>
        <p className="mb-type" aria-live="off">
          {typed}
          <span className="mb-caret" aria-hidden="true" />
        </p>
      </div>
      {isTech ? (
        <div className="mb-side">
          <TechNameEditor />
          <BigClock />
        </div>
      ) : (
        <BigClock />
      )}
    </section>
  );
}
