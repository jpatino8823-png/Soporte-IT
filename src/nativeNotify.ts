// Notificaciones del sistema en la app de Android. La API del navegador (Notification) no existe dentro de la app,
// por eso los avisos pasan por el componente nativo "AppUpdate" (ver native/android/AppUpdatePlugin.java).
import { Capacitor, registerPlugin } from '@capacitor/core';
import { cloudEnabled, cfg, fbAuth } from './local/cloud';
import { currentUser, onSessionChange } from './local/auth';

type Bridge = {
  notify(o: { title: string; body: string; id?: number }): Promise<void>;
  setSession(o: { apiKey: string; projectId: string; refreshToken: string; uid: string; tech: boolean }): Promise<void>;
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
      const fu = cloudEnabled ? fbAuth.currentUser : null;
      if (!fu?.refreshToken) return; // modo local: los datos solo existen en este teléfono
      void b.setSession({ apiKey: cfg.apiKey, projectId: cfg.projectId, refreshToken: fu.refreshToken, uid: u.sub, tech: u.groups.includes('Tecnicos') }).catch(() => undefined);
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
