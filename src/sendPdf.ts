// Envío de documentos en PDF por correo.
// - App de Android: abre el correo (Gmail, Outlook…) con el PDF YA ADJUNTO, el destinatario y el asunto escritos.
// - Navegador del celular: menú de compartir con el PDF (se elige el correo).
// - PC: descarga el PDF y abre el correo con el mensaje; solo falta adjuntar el archivo.
import { Capacitor, registerPlugin } from '@capacitor/core';

type Bridge = { shareFile(o: { base64: string; filename: string; to: string; subject: string; body: string; generic?: boolean }): Promise<void> };

export const validEmail = (s?: string | null) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((s ?? '').trim());

/** Devuelve el correo del cliente; si falta o no es válido, lo pide. null = se canceló. */
export function askEmail(current?: string | null): string | null {
  if (validEmail(current)) return current!.trim();
  const v = window.prompt('Correo del cliente:', current ?? '');
  if (v === null) return null;
  if (!validEmail(v)) {
    window.alert('Escribe un correo válido, por ejemplo cliente@correo.com.');
    return null;
  }
  return v.trim();
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

export type SendResult = 'native' | 'shared' | 'downloaded' | 'cancelled';

export async function emailPdf(o: { blob: Blob; filename: string; to?: string; subject: string; body: string; generic?: boolean }): Promise<SendResult> {
  const to = (o.to ?? '').trim();
  let native = false;
  try {
    native = Capacitor.isNativePlatform();
  } catch {
    native = false;
  }
  if (native) {
    await registerPlugin<Bridge>('AppUpdate').shareFile({ base64: await toBase64(o.blob), filename: o.filename, to, subject: o.subject, body: o.body, generic: !!o.generic });
    return 'native';
  }
  const file = new File([o.blob], o.filename, { type: 'application/pdf' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: o.subject, text: o.body });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  window.location.href = `mailto:${to}?subject=${encodeURIComponent(o.subject)}&body=${encodeURIComponent(o.body)}`;
  return 'downloaded';
}

export const isNativeApp = () => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

export const DOWNLOADED_MSG = 'El PDF se descargó: adjúntalo en el correo que se abrió.';

/** Envía y avisa si hay que adjuntar a mano. Devuelve true si el correo quedó listo. */
export async function emailPdfSafe(o: Parameters<typeof emailPdf>[0]): Promise<boolean> {
  try {
    const r = await emailPdf(o);
    if (r === 'downloaded') window.alert(DOWNLOADED_MSG);
    return r !== 'cancelled';
  } catch (e) {
    window.alert(e instanceof Error && e.message ? e.message : 'No se pudo preparar el correo.');
    return false;
  }
}
