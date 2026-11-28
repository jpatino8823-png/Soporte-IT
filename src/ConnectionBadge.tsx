import { useEffect, useState } from 'react';
import { discardFailed, retryFailed, useOfflineStatus } from './offline';

// Indicador de conexión: 🟢 en línea · 🔴 sin conexión · 🔄 subiendo cambios · ⚠️ cambios que no se pudieron subir.
export function ConnectionBadge() {
  const s = useOfflineStatus();
  let cls = 'on';
  let text = 'En línea';
  let icon = '🟢';
  if (!s.online) {
    cls = 'off';
    icon = '🔴';
    text = s.pending ? `Sin conexión · ${s.pending} pendiente${s.pending === 1 ? '' : 's'}` : 'Sin conexión';
  } else if (s.syncing || s.pending) {
    cls = 'sync';
    icon = '🔄';
    text = `Subiendo ${s.pending || ''} cambio${s.pending === 1 ? '' : 's'}…`.replace('Subiendo  ', 'Subiendo ');
  } else if (s.failed.length) {
    cls = 'warn';
    icon = '⚠️';
    text = `${s.failed.length} sin subir`;
  }
  return (
    <span className={`conn-chip conn-${cls} no-print`} role="status" aria-live="polite" title={s.online ? 'Conectado a internet' : 'Trabajando sin conexión'}>
      <span aria-hidden="true">{icon}</span> {text}
    </span>
  );
}

// Aviso grande: aparece sin conexión, al subir cambios pendientes, al terminar y si algo no se pudo subir.
export function OfflineBanner() {
  const s = useOfflineStatus();
  const [showDone, setShowDone] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!s.syncedAt) return;
    setShowDone(true);
    const t = window.setTimeout(() => setShowDone(false), 5000);
    return () => window.clearTimeout(t);
  }, [s.syncedAt]);

  if (!s.online) {
    return (
      <div className="conn-banner conn-banner-off no-print" role="status" aria-live="polite">
        <span aria-hidden="true">📴</span>
        <div>
          <strong>Trabajando sin conexión.</strong> Tus cambios se guardan en este dispositivo y se subirán solos cuando vuelva el internet.
          {s.pending > 0 && <div className="conn-sub">Pendientes por subir: {s.pending}</div>}
        </div>
      </div>
    );
  }
  if (s.syncing || s.pending) {
    return (
      <div className="conn-banner conn-banner-sync no-print" role="status" aria-live="polite">
        <span aria-hidden="true">🔄</span>
        <div>
          <strong>Conexión restaurada.</strong> Subiendo los cambios guardados{s.pending ? ` (${s.pending})` : ''}…
        </div>
      </div>
    );
  }
  if (s.failed.length) {
    return (
      <div className="conn-banner conn-banner-warn no-print" role="alert">
        <span aria-hidden="true">⚠️</span>
        <div style={{ flex: 1 }}>
          <strong>
            {s.failed.length} cambio{s.failed.length === 1 ? '' : 's'} no se pudo subir.
          </strong>{' '}
          <button className="ghost conn-link" onClick={() => setOpen((o) => !o)}>
            {open ? 'Ocultar detalle' : 'Ver detalle'}
          </button>
          {open && (
            <ul className="conn-list">
              {s.failed.map((f) => (
                <li key={f.id}>
                  {f.text}: <span className="muted">{f.message}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="row" style={{ gap: 8, marginTop: 6 }}>
            <button onClick={() => void retryFailed()}>Reintentar</button>
            <button className="ghost" onClick={() => void discardFailed()}>
              Descartar
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (showDone) {
    return (
      <div className="conn-banner conn-banner-ok no-print" role="status" aria-live="polite">
        <span aria-hidden="true">✅</span>
        <div>
          <strong>Todo sincronizado.</strong> Los cambios hechos sin conexión ya se subieron.
        </div>
      </div>
    );
  }
  return null;
}
