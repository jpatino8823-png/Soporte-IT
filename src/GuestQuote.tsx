import { useTechProfile } from './techProfile';
import { KuaraIcon } from './PayIcon';
import { useRef, useState } from 'react';
import { BUSINESS, GUEST_SERVICES, waLink } from './config';
import { client } from './data';
import { ConnectionBadge, OfflineBanner } from './ConnectionBadge';

// Módulo de invitado: el cliente pide una cotización sin registrarse ni iniciar sesión.
// La solicitud le llega al técnico, que le pone el precio y se la envía en PDF por WhatsApp o correo.
export default function GuestQuote({ onBack }: { onBack: () => void }) {
  const tp = useTechProfile();
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [details, setDetails] = useState('');
  const [pay, setPay] = useState<'EFECTIVO' | 'ACH' | 'KUARA'>('EFECTIVO');
  const [trap, setTrap] = useState(''); // campo oculto anti-spam: las personas no lo llenan
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<{ name: string; services: string[]; pay: 'EFECTIVO' | 'ACH' | 'KUARA' } | null>(null);
  const lastSent = useRef(0);
  const [queued, setQueued] = useState(false); // se envió sin internet: queda guardada y sale sola al conectarse


  const toggle = (label: string) =>
    setSelected((l) => (l.includes(label) ? l.filter((x) => x !== label) : [...l, label]));

  const send = async () => {
    setError('');
    const digits = phone.replace(/\D/g, '');
    if (!selected.length) return setError('Elige al menos un servicio.');
    if (!name.trim()) return setError('Escribe tu nombre.');
    if (digits.length < 7) return setError('Escribe un teléfono / WhatsApp válido para enviarte la cotización.');
    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) return setError('El correo no parece válido.');
    if (trap) return; // robot
    if (Date.now() - lastSent.current < 30_000) return setError('Ya enviaste una solicitud. Espera un momento.');

    setSaving(true);
    try {
      const input = {
        clientName: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        services: JSON.stringify(selected),
        details: details.trim() || undefined,
        status: 'NUEVA' as const,
        preferredPayment: pay,
      };
      // Invitado (sin cuenta): solo puede crear, no leer, por eso se pide únicamente el id.
      // 1) Acceso de invitado de Cognito; 2) si falla por permisos, clave de API (respaldo).
      let errors: readonly { message?: string }[] | undefined;
      try {
        ({ errors } = await client.models.GuestQuote.create(input, { authMode: 'identityPool', selectionSet: ['id'] }));
      } catch (e1) {
        errors = (e1 as { errors?: { message?: string }[] })?.errors ?? [{ message: e1 instanceof Error ? e1.message : String(e1) }];
      }
      if (errors?.length) {
        console.warn('Invitado: falló identityPool, se intenta con apiKey', errors);
        ({ errors } = await client.models.GuestQuote.create(input, { authMode: 'apiKey', selectionSet: ['id'] }));
      }
      if (errors?.length) throw new Error(errors[0].message);
      lastSent.current = Date.now();
      setQueued(!navigator.onLine);
      setSent({ name: name.trim(), services: selected, pay });
    } catch (e) {
      console.error(e);
      const detail =
        (e as { errors?: { message?: string }[] })?.errors?.[0]?.message ?? (e instanceof Error ? e.message : String(e));
      setError(
        `No se pudo enviar la solicitud. Intenta de nuevo o escríbenos por WhatsApp. (Detalle técnico: ${detail.slice(0, 200)})`,
      );
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setSent(null);
    setSelected([]);
    setDetails('');
  };

  return (
    <>
      <header className="topbar no-print client-mode">
        <div className="topbar-left tl-flex">
          <img className="topbar-logo" src={`${import.meta.env.BASE_URL}logo.svg`} alt={BUSINESS.name} />
          <div className="title-block">
            <h1>
              <span className="fx-shimmer">Cotización rápida</span>
              <span className="role-badge">Invitado</span>
            </h1>
            <div className="sub-line">
              <small>Sin registro · {BUSINESS.name}</small>
            </div>
          </div>
        </div>
        <div className="row topbar-right">
          <ConnectionBadge />
          <button className="ghost" onClick={onBack}>
            ← Volver al inicio
          </button>
        </div>
      </header>

      <OfflineBanner />

      <main>
        {sent ? (
          <div className="card guest-ok">
            <div className="guest-ok-icon" aria-hidden="true">
              ✅
            </div>
            <h2 style={{ margin: '0 0 6px' }}>
              {queued ? 'Solicitud guardada' : '¡Solicitud enviada'}, {sent.name.split(' ')[0]}!
            </h2>
            {queued && (
              <p style={{ margin: '0 0 8px' }}>
                📴 No hay internet: tu solicitud quedó guardada en este dispositivo y se enviará sola cuando te conectes. Deja esta
                página abierta o vuelve a abrir la app con conexión.
              </p>
            )}
            <p className="muted" style={{ margin: 0 }}>
              El técnico revisará tu solicitud, le pondrá el precio y te enviará la cotización en PDF por WhatsApp o
              correo.
            </p>
            <ul className="guest-sum">
              {sent.services.map((s) => (
                <li key={s}>
                  {s}
                </li>
              ))}
            </ul>
            <p className="muted" style={{ margin: '10px 0 0' }}>
              Forma de pago: <strong>{sent.pay === 'ACH' ? 'ACH (transferencia)' : sent.pay === 'KUARA' ? 'Kuara' : 'Efectivo'}</strong>
            </p>
            <div className="row" style={{ justifyContent: 'center', marginTop: 14 }}>
              <button onClick={reset}>Pedir otra cotización</button>
              <a
                className="wa-btn"
                href={waLink(tp.whatsapp, `Hola ${tp.name}, soy ${sent.name}. Acabo de pedir una cotización en la app.`)}
                target="_blank"
                rel="noopener noreferrer"
              >
                💬 Avisar por WhatsApp
              </a>
              <button className="ghost" onClick={onBack}>
                Volver al inicio
              </button>
            </div>
          </div>
        ) : (
          <div className="card">
            <h2 className="fx-title" style={{ marginTop: 0 }}>
              Pide tu cotización
            </h2>
            <p className="muted">No necesitas crear cuenta. Elige los servicios y déjanos tus datos de contacto.</p>

            <label>¿Qué servicios necesitas? *</label>
            <div className="svc-grid">
              {GUEST_SERVICES.map((s) => {
                const on = selected.includes(s.label);
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`svc-card${on ? ' on' : ''}`}
                    aria-pressed={on}
                    onClick={() => toggle(s.label)}
                  >
                    <span className="svc-ico" aria-hidden="true">
                      {s.icon}
                    </span>
                    <span>
                      {s.label}
                    </span>
                    <span className="svc-check" aria-hidden="true">
                      {on ? '✓' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="grid" style={{ marginTop: 12 }}>
              <div>
                <label>Nombre *</label>
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </div>
              <div>
                <label>Teléfono / WhatsApp *</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" />
              </div>
              <div>
                <label>Correo (opcional)</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              </div>
            </div>
            <div style={{ marginTop: 10 }}>
              <label>¿Cómo pagarás? *</label>
              <div className="row">
                {([['EFECTIVO', '💵 Efectivo'], ['ACH', '🏦 ACH (transferencia)'], ['KUARA', 'Kuara']] as const).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    className={pay === v ? '' : 'ghost'}
                    aria-pressed={pay === v}
                    onClick={() => setPay(v)}
                  >
                    {v === 'KUARA' && <KuaraIcon size={16} />} {l}
                  </button>
                ))}
              </div>
              {pay === 'ACH' && (
                <p className="muted" style={{ margin: '6px 0 0' }}>
                  La cuenta para la transferencia vendrá en tu cotización.
                </p>
              )}
              {pay === 'KUARA' && (
                <p className="muted" style={{ margin: '6px 0 0' }}>
                  El número de Kuara para el pago vendrá en tu cotización.
                </p>
              )}
            </div>
            <div style={{ marginTop: 10 }}>
              <label>Detalles (opcional)</label>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Ej.: laptop HP, Windows 10, versión de Office que necesitas, equipo lento…"
              />
            </div>
            <input
              className="hp-field"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={trap}
              onChange={(e) => setTrap(e.target.value)}
            />
            {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
            <div className="row" style={{ marginTop: 12 }}>
              <button disabled={saving} onClick={send}>
                {saving ? 'Enviando…' : 'Solicitar cotización'}
              </button>
              <button className="ghost" disabled={saving} onClick={onBack}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
