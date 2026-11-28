import { client } from './data';

// Se limpia la clave por si se pegó con comillas, espacios, saltos de línea o relleno "=".
const PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)
  ?.replace(/["'\s=]/g, '')
  .trim();

// Push solo funciona en la versión publicada (con service worker) y con la clave pública configurada.
export const pushSupported = () =>
  import.meta.env.PROD &&
  !!PUBLIC_KEY &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

export const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function keyToBytes(b64: string): Uint8Array {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

// Una clave pública VAPID válida son 65 bytes (87 caracteres base64url) y empieza con 0x04.
export function checkPublicKey(): string | null {
  if (!PUBLIC_KEY) return 'Falta la clave pública (VITE_VAPID_PUBLIC_KEY).';
  if (!/^[A-Za-z0-9_-]+$/.test(PUBLIC_KEY))
    return 'VITE_VAPID_PUBLIC_KEY tiene caracteres no válidos. Copia la clave pública completa, sin comillas ni espacios.';
  let bytes: Uint8Array;
  try {
    bytes = keyToBytes(PUBLIC_KEY);
  } catch {
    return 'VITE_VAPID_PUBLIC_KEY no se puede leer. Copia de nuevo la clave pública.';
  }
  if (bytes.length !== 65 || bytes[0] !== 4)
    return `VITE_VAPID_PUBLIC_KEY no es una clave pública válida (tiene ${PUBLIC_KEY.length} caracteres y debe tener 87). Debe ser la "Public Key" que genera "npx web-push generate-vapid-keys", no la privada.`;
  return null;
}

// Verificación completa: además del formato, comprueba que sea un punto real de la curva P-256 (lo que exige el navegador).
export async function verifyPublicKey(): Promise<string | null> {
  const bad = checkPublicKey();
  if (bad) return bad;
  try {
    await crypto.subtle.importKey('raw', keyToBytes(PUBLIC_KEY!) as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    return null;
  } catch {
    return `La clave VITE_VAPID_PUBLIC_KEY (${PUBLIC_KEY!.slice(0, 6)}…${PUBLIC_KEY!.slice(-4)}) no es una clave pública válida: no fue generada con "npx web-push generate-vapid-keys". Genera un par nuevo y guárdalo en Amplify.`;
  }
}

// Suscribe este dispositivo y guarda la suscripción en el servidor (sin duplicarla).
export async function subscribePush(): Promise<void> {
  const bad = await verifyPublicKey();
  if (bad) throw new Error(bad);
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  // Si el dispositivo quedó suscrito con otra clave, se renueva (si no, el servidor rechaza los envíos).
  if (sub?.options?.applicationServerKey) {
    const cur = new Uint8Array(sub.options.applicationServerKey);
    const want = keyToBytes(PUBLIC_KEY!);
    if (cur.length !== want.length || cur.some((v, i) => v !== want[i])) {
      await sub.unsubscribe();
      sub = null;
    }
  }
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyToBytes(PUBLIC_KEY!) as BufferSource,
    });
  }
  const json = sub.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!p256dh || !auth) throw new Error('El navegador no entregó las claves de la suscripción.');
  const { data } = await client.models.PushSubscription.list({ filter: { endpoint: { eq: sub.endpoint } } });
  if (!data.length) {
    const { errors } = await client.models.PushSubscription.create({
      endpoint: sub.endpoint,
      p256dh,
      auth,
      userAgent: navigator.userAgent.slice(0, 200),
    });
    if (errors?.length) throw new Error(errors[0].message);
  }
}

// Pide permiso (si falta) y suscribe. Devuelve el permiso resultante.
export async function enablePush(): Promise<NotificationPermission> {
  if (!pushSupported()) return Notification.permission;
  const perm = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (perm === 'granted') await subscribePush();
  return perm;
}

// Al cerrar sesión: este dispositivo deja de recibir avisos de esa cuenta (el permiso del navegador se conserva).
export async function forgetPush(): Promise<void> {
  if (!pushSupported()) return;
  // getRegistration (no "ready"): si no hay service worker no debe quedarse esperando al cerrar sesión
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) return;
  const { data } = await client.models.PushSubscription.list({ filter: { endpoint: { eq: sub.endpoint } } });
  await Promise.all(data.map((s) => client.models.PushSubscription.delete({ id: s.id })));
}
