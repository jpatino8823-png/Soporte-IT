import { useCallback, useEffect, useState } from 'react';
import { doc, getDocFromServer } from 'firebase/firestore';
import { cloudEnabled, cfg, fs } from './local/cloud';
import { currentUser } from './local/auth';

// Indicador del técnico: ¿la app está conectada a la base de datos (Firebase) o trabaja solo en este dispositivo?
type State = 'checking' | 'local' | 'ok' | 'rules' | 'down';

const timeout = <T,>(p: Promise<T>, ms: number) =>
  new Promise<T>((res, rej) => {
    const t = window.setTimeout(() => rej(new Error('timeout')), ms);
    p.then(
      (v) => (window.clearTimeout(t), res(v)),
      (e) => (window.clearTimeout(t), rej(e)),
    );
  });

export function DbStatus() {
  const [state, setState] = useState<State>(cloudEnabled ? 'checking' : 'local');
  const [detail, setDetail] = useState('');
  const [open, setOpen] = useState(false);

  const check = useCallback(async () => {
    if (!cloudEnabled) return setState('local');
    setState('checking');
    try {
      const uid = currentUser()?.sub ?? '_ping_';
      await timeout(getDocFromServer(doc(fs, 'users', uid)), 8000); // lee directo del servidor, no de la caché
      setState('ok');
      setDetail('');
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (code === 'permission-denied') {
        setState('rules'); // llegó al servidor, pero las reglas no lo dejan leer
        setDetail(code);
      } else {
        setState('down');
        setDetail(code || (e as Error).message);
      }
    }
  }, []);

  useEffect(() => {
    void check();
    window.addEventListener('online', check);
    return () => window.removeEventListener('online', check);
  }, [check]);

  const chip = {
    checking: { cls: 'sync', icon: '🔄', text: 'Base de datos: comprobando…' },
    local: { cls: 'warn', icon: '💾', text: 'Base de datos: SIN conectar (modo local)' },
    ok: { cls: 'on', icon: '☁️', text: 'Base de datos: conectada' },
    rules: { cls: 'warn', icon: '⚠️', text: 'Base de datos: sin permiso' },
    down: { cls: 'off', icon: '🔴', text: 'Base de datos: sin respuesta' },
  }[state];

  return (
    <span style={{ position: 'relative' }} className="no-print">
      <button type="button" className={`conn-chip conn-${chip.cls}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} style={{ cursor: 'pointer' }}>
        <span aria-hidden="true">{chip.icon}</span> {chip.text}
      </button>
      {open && (
        <div className="card" role="dialog" style={{ position: 'absolute', right: 0, top: '120%', zIndex: 50, width: 300, fontSize: 13, textAlign: 'left', whiteSpace: 'normal' }}>
          <strong>{chip.text}</strong>
          {state === 'local' && (
            <p>
              Los datos se guardan solo en este dispositivo y no se comparten con otros celulares. Para conectarla: completa
              <code> src/firebaseConfig.ts</code> con los datos de tu proyecto de Firebase (README, sección C) y vuelve a compilar.
            </p>
          )}
          {state === 'ok' && (
            <p>
              Conectada a Firebase (proyecto <code>{cfg.projectId}</code>). Los cambios se sincronizan entre dispositivos.
            </p>
          )}
          {state === 'rules' && (
            <p>
              El servidor responde pero las reglas de Firestore no te dejan leer. Publica <code>firebase/firestore.rules</code> y revisa que tu usuario esté
              en el grupo Tecnicos.
            </p>
          )}
          {state === 'down' && (
            <p>
              No se pudo contactar a Firebase (proyecto <code>{cfg.projectId}</code>). Revisa internet, que Firestore esté creado en la consola
              {detail ? ` · ${detail}` : ''}.
            </p>
          )}
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="ghost" onClick={() => void check()}>🔁 Comprobar de nuevo</button>
            <button type="button" className="ghost" onClick={() => setOpen(false)}>Cerrar</button>
          </div>
        </div>
      )}
    </span>
  );
}
