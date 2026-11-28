import { useEffect, useState } from 'react';
import { checkPublicKey, enablePush, isInstalled, pushSupported, subscribePush, verifyPublicKey } from './push';

const SKIP = 'soporte_push_omitido';
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

// Estado de las notificaciones en segundo plano y botón para activarlas.
// Si el permiso ya estaba concedido, solo vuelve a registrar el dispositivo en silencio.
export default function PushPrompt() {
  const ok = pushSupported();
  const [perm, setPerm] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'denied',
  );
  const [busy, setBusy] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [skipped, setSkipped] = useState(() => {
    try {
      return sessionStorage.getItem(SKIP) === '1';
    } catch {
      return false;
    }
  });
  const [msg, setMsg] = useState('');
  const [keyProblem, setKeyProblem] = useState<string | null>(checkPublicKey());

  useEffect(() => {
    verifyPublicKey().then(setKeyProblem, () => undefined);
  }, []);

  useEffect(() => {
    if (ok && perm === 'granted')
      subscribePush()
        .then(() => setRegistered(true))
        .catch((e) => {
          console.warn('No se pudo registrar el push', e);
          setMsg(`No se pudo registrar este dispositivo para notificaciones: ${e instanceof Error ? e.message : e}`);
        });
  }, [ok, perm]);

  // En la versión local no hay servidor de notificaciones: el aviso solo aparece si se configura VITE_VAPID_PUBLIC_KEY.
  if (skipped || !import.meta.env.PROD || !import.meta.env.VITE_VAPID_PUBLIC_KEY) return null;

  // Falta la clave en Amplify: sin ella no hay push (antes esto fallaba en silencio).
  if (keyProblem)
    return (
      <div className="push-banner no-print" role="status">
        ⚠️ Notificaciones en segundo plano mal configuradas: {keyProblem} Corrígela en Amplify (Hosting → Environment
        variables) y vuelve a desplegar.
      </div>
    );

  // iPhone: solo funciona con la app agregada a la pantalla de inicio
  if (isIOS && !isInstalled())
    return (
      <div className="push-banner no-print" role="status">
        <span>🔔 Para recibir notificaciones en el iPhone: Safari → Compartir → “Añadir a pantalla de inicio” y abre la app desde ahí.</span>
        <button className="ghost" onClick={() => { try { sessionStorage.setItem(SKIP, '1'); } catch { /* */ } setSkipped(true); }}>Entendido</button>
      </div>
    );

  if (!ok)
    return (
      <div className="push-banner no-print" role="status">
        Este navegador no admite notificaciones en segundo plano. Prueba con Chrome o instala la app.
      </div>
    );

  const activate = async () => {
    setBusy(true);
    setMsg('');
    try {
      const p = await enablePush();
      setPerm(p);
      if (p === 'granted') {
        setRegistered(true);
        setMsg('✓ Listo: recibirás avisos aunque la app esté cerrada.');
        window.setTimeout(() => setMsg(''), 4000);
      }
    } catch (e) {
      console.error(e);
      setMsg(`No se pudieron activar las notificaciones: ${e instanceof Error ? e.message : 'intenta de nuevo.'}`);
    } finally {
      setBusy(false);
    }
  };

  if (msg)
    return (
      <div className="push-banner no-print" role="status">
        {msg}
      </div>
    );

  if (perm === 'denied')
    return (
      <div className="push-banner no-print" role="status">
        🔕 Las notificaciones están bloqueadas. Actívalas en el celular: Ajustes → Aplicaciones → (Chrome o esta app) →
        Notificaciones → Permitir. En Chrome también: candado de la barra de direcciones → Permisos → Notificaciones.
      </div>
    );

  if (perm === 'default')
    return (
      <div className="push-banner no-print" role="status">
        <span>🔔 Activa las notificaciones para recibir avisos aunque la app esté cerrada.</span>
        <button disabled={busy} onClick={activate}>
          {busy ? 'Activando…' : 'Activar notificaciones'}
        </button>
        <button
          className="ghost"
          onClick={() => {
            try {
              sessionStorage.setItem(SKIP, '1');
            } catch {
              /* sin almacenamiento */
            }
            setSkipped(true);
          }}
        >
          Ahora no
        </button>
      </div>
    );

  // Permiso concedido pero este dispositivo aún no quedó registrado en el servidor
  if (perm === 'granted' && !registered)
    return (
      <div className="push-banner no-print" role="status">
        <span>🔔 Registrando este dispositivo para notificaciones…</span>
      </div>
    );
  return null;
}
