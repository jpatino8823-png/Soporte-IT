// Notificaciones del sistema en la app de Android. La API del navegador (Notification) no existe dentro de la app,
// por eso los avisos pasan por el componente nativo "AppUpdate" (ver native/android/AppUpdatePlugin.java).
import { Capacitor, registerPlugin } from '@capacitor/core';
import { cfg, cloudEnabled, registerAlertDevice } from './local/cloud';
import { currentUser, onSessionChange } from './local/auth';

type Bridge = {
  notify(o: { title: string; body: string; id?: number }): Promise<void>;
  setSession(o: { url: string; apiKey: string; token: string; uid: string; tech: boolean }): Promise<void>;
  clearSession(): Promise<void>;
  touch(): Promise<void>;
};

const bridge = (): Bridge | null => {
  try {
    return Capacitor.isNativePlatform() ? registerPlugin<Bridge>('AppUpdate') : null;
  } catch {
    return null;
  }
};

export const isNativeApp = () => bridge() !== null;

/** Muestra una notificación del sistema si se está en la app de Android. Devuelve true si la app nativa se encargó. */
export async function notifyNative(title: string, body: string, key = ''): Promise<boolean> {
  const b = bridge();
  if (!b) return false;
  try {
    let id = 8500;
    for (let i = 0; i < key.length; i++) id = (id * 31 + key.charCodeAt(i)) % 900;
    await b.notify({ title, body: body.slice(0, 300), id: key ? 8000 + id : 8500 });
    return true;
  } catch (e) {
    console.warn('No se pudo mostrar la notificación', e);
    return false;
  }
}

/** Entrega al componente nativo la sesión (para avisar con la app cerrada) y marca "visto" mientras la app está abierta. */
export function startNativeBridge() {
  const b = bridge();
  if (!b) return;
  const sync = () => {
    try {
      const u = currentUser();
      if (!u) return void b.clearSession().catch(() => undefined);
      if (!cloudEnabled) return void b.clearSession().catch(() => undefined); // modo local: los datos solo existen en este teléfono
      // Código propio de este celular: el componente nativo lo usa para consultar lo nuevo con la app cerrada.
      void registerAlertDevice(u.sub).then((token) => {
        if (!token) return;
        const tech = !!currentUser()?.groups.includes('Tecnicos');
        return b.setSession({ url: cfg.url, apiKey: cfg.anonKey, token, uid: u.sub, tech });
      }).catch(() => undefined);
    } catch {
      /* sin sesión */
    }
  };
  onSessionChange(sync);
  sync();
  const touch = () => document.visibilityState === 'visible' && void b.touch().catch(() => undefined);
  window.setInterval(touch, 30_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void b.touch().catch(() => undefined);
    else sync();
  });
}
