// Compartir y abrir enlaces de forma que funcione en el APK de Android, en el iPhone y en el navegador.
// En el APK, navigator.share y los enlaces target="_blank" no son fiables: se usa el componente nativo AppUpdate.
import { Capacitor, registerPlugin } from '@capacitor/core';

type Bridge = { shareText(o: { text: string; title?: string }): Promise<void>; openUrl(o: { url: string }): Promise<void> };

export const isNativeApp = () => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

export const isIosDevice = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** Copia al portapapeles (con respaldo para navegadores que no lo permiten). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const t = document.createElement('textarea');
      t.value = text;
      t.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(t);
      t.select();
      const ok = document.execCommand('copy');
      t.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** Menú de compartir del dispositivo; si no existe, copia el texto. */
export async function shareText(title: string, text: string, url?: string): Promise<ShareResult> {
  try {
    if (isNativeApp()) {
      await registerPlugin<Bridge>('AppUpdate').shareText({ title, text });
      return 'shared';
    }
    if (navigator.share) {
      await navigator.share(url ? { title, text, url } : { title, text });
      return 'shared';
    }
    return (await copyText(url ? `${text}` : text)) ? 'copied' : 'failed';
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    return (await copyText(text)) ? 'copied' : 'failed';
  }
}

/** Abre un enlace fuera de la app (WhatsApp, navegador, GitHub…). */
export async function openExternal(url: string): Promise<void> {
  if (isNativeApp()) {
    try {
      await registerPlugin<Bridge>('AppUpdate').openUrl({ url });
      return;
    } catch {
      /* se prueba con el navegador */
    }
  }
  const w = window.open(url, '_blank', 'noopener');
  if (!w) window.location.href = url;
}
