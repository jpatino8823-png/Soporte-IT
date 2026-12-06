import { useCallback, useEffect, useState } from 'react';
import { cloudEnabled, friendlyDb, projectRef, supabase } from './local/cloud';

// Indicador del técnico: ¿la app está conectada a la base de datos (Supabase) o trabaja solo en este dispositivo?
type State = 'checking' | 'local' | 'ok' | 'tables' | 'down';

const timeout = <T,>(p: PromiseLike<T>, ms: number) =>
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
      // Consulta real a la tabla de datos (TechProfile es de lectura pública): comprueba internet, clave y tablas.
      const { error } = await timeout(supabase.from('rows').select('id').eq('model', 'TechProfile').limit(1), 8000);
      if (!error) {
        setState('ok');
        setDetail('');
      } else if (error.code === 'PGRST205' || error.code === '42P01' || /could not find the table|does not exist/i.test(error.message)) {
        setState('tables');
        setDetail(error.code ?? '');
      } else {
        setState('down');
        setDetail(friendlyDb(error));
      }
    } catch (e) {
      setState('down');
      setDetail((e as Error).message);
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
    tables: { cls: 'warn', icon: '⚠️', text: 'Base de datos: faltan tablas' },
    down: { cls: 'off', icon: '🔴', text: 'Base de datos: sin respuesta' },
  }[state];

  return (
    <span style={{ position: 'relative' }} className="no-print">
      <button type="button" className={`conn-chip conn-${chip.cls}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} style={{ cursor: 'pointer' }}>
        <span aria-hidden="true">{chip.icon}</span> {chip.text}
      </button>
      {open && (
        // Ventana centrada con colores propios: la barra superior tiene texto claro y el cuadro quedaba "en blanco".
        <div
          onClick={() => setOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            style={{ background: '#ffffff', color: '#1c2733', borderRadius: 12, padding: 16, width: '100%', maxWidth: 380, fontSize: 14, lineHeight: 1.45, textAlign: 'left', whiteSpace: 'normal', boxShadow: '0 10px 30px rgba(0,0,0,.35)' }}
          >
            <strong style={{ display: 'block', fontSize: 16, color: '#1c2733' }}>
              {chip.icon} {chip.text}
            </strong>
            <div style={{ margin: '10px 0', color: '#1c2733' }}>
              {state === 'local' && (
                <p style={{ margin: 0 }}>
                  Los datos se guardan solo en este dispositivo y no se comparten con otros celulares. Para conectarla: pega la URL y la clave «anon» de tu
                  proyecto de Supabase en <code>src/supabaseConfig.ts</code> (README, sección C) y vuelve a compilar.
                </p>
              )}
              {state === 'ok' && (
                <p style={{ margin: 0 }}>
                  Conectada a Supabase (proyecto <code>{projectRef}</code>). Los cambios se sincronizan entre dispositivos.
                </p>
              )}
              {state === 'checking' && <p style={{ margin: 0 }}>Comprobando la conexión…</p>}
              {state === 'tables' && (
                <p style={{ margin: 0 }}>
                  Supabase responde, pero faltan las tablas. Ejecuta <code>supabase/schema.sql</code> en el SQL Editor de tu proyecto.
                </p>
              )}
              {state === 'down' && (
                <p style={{ margin: 0 }}>
                  No se pudo contactar a Supabase (proyecto <code>{projectRef}</code>). Revisa internet, que la URL y la clave sean correctas y que el
                  proyecto no esté pausado (los gratuitos se pausan tras 1 semana sin uso: actívalo desde el panel)
                  {detail ? ` · ${detail}` : ''}.
                </p>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => void check()}>🔁 Comprobar de nuevo</button>
              <button type="button" className="ghost" style={{ color: '#1c2733', borderColor: '#9aa8b8' }} onClick={() => setOpen(false)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}
    </span>
  );
}
