import { client } from './data';
import { lastCheck } from './UpdateBanner';
import { checkPublicKey, isInstalled, pushSupported } from './push';
import { isNativeApp } from './nativeNotify';

// Diagnóstico de actualizaciones y avisos (pantalla Versiones): revisa, en este mismo dispositivo, cada pieza que hace
// falta para enterarse de una versión nueva, y dice qué hacer si alguna falla.
export type DiagLevel = 'ok' | 'warn' | 'bad';
export type DiagRow = { level: DiagLevel; title: string; detail: string; fix?: string };

const when = (ms: number) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toLocaleString('es-PA', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const row = (level: DiagLevel, title: string, detail: string, fix?: string): DiagRow => ({ level, title, detail, fix });

export async function diagnoseUpdates(): Promise<DiagRow[]> {
  const out: DiagRow[] = [];
  const mine = Number(__APP_VERSION__);

  // 1) Conexión
  if (!navigator.onLine) {
    out.push(row('bad', 'Conexión', 'Sin internet.', 'Sin internet no se pueden ver versiones nuevas ni recibir avisos. Conéctate y vuelve a revisar.'));
    return out;
  }
  out.push(row('ok', 'Conexión', 'Con internet.'));

  // 2) Versión publicada (version.json)
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    const type = res.headers.get('content-type') ?? '';
    const text = await res.text();
    let latest: number | null = null;
    try {
      latest = Number((JSON.parse(text) as { version?: string }).version);
    } catch {
      latest = null;
    }
    if (!res.ok || latest === null || !Number.isFinite(latest)) {
      out.push(
        row(
          'bad',
          'Versión publicada',
          `/version.json respondió ${res.status} (${type || 'sin tipo'}) y no es el archivo de versión.`,
          'En Amplify → Hosting → Rewrites and redirects, la regla de "página única (SPA)" no debe tapar los archivos .json. Si no, la app no puede ver cuándo hay una versión nueva por este medio.',
        ),
      );
    } else if (latest > mine) {
      out.push(row('warn', 'Versión publicada', `Hay una versión más nueva (${when(latest)}) que la abierta (${when(mine)}).`, 'Debería aparecer el aviso obligatorio. Toca "Buscar actualización ahora".'));
    } else if (latest < mine) {
      out.push(row('warn', 'Versión publicada', `El servidor devuelve una versión más vieja (${when(latest)}) que la abierta (${when(mine)}).`, 'Es un retraso de la caché del servidor; se corrige solo en unos minutos.'));
    } else {
      out.push(row('ok', 'Versión publicada', `Es la misma que tienes abierta (${when(mine)}).`));
    }
  } catch (e) {
    out.push(row('bad', 'Versión publicada', `No se pudo consultar: ${e instanceof Error ? e.message : String(e)}`, 'Revisa la señal e inténtalo otra vez.'));
  }

  // En la app de Android no se usa el push web (ni service worker ni VAPID): los avisos los da el sistema de Android.
  if (isNativeApp()) {
    out.push(row('ok', 'App de Android', 'Los avisos de versión nueva y de mensajes los muestra el propio Android (no usan service worker ni clave VAPID); la revisión se repite cada ~15 minutos aunque la app esté cerrada.'));
    out.push(row('warn', 'Permiso de notificaciones de Android', 'La app no puede leerlo desde aquí.', 'Si no te llegan avisos: Ajustes del teléfono → Aplicaciones → Soporte IT → Notificaciones → Permitir; y en Batería quita la restricción («Sin restricciones»).'));
    out.push(
      row(
        lastCheck.result === 'error' ? 'warn' : 'ok',
        'Última comprobación automática',
        lastCheck.at ? `${when(lastCheck.at)}: ${lastCheck.result === 'available' ? 'había versión nueva' : lastCheck.result === 'current' ? 'al día' : 'no se pudo consultar'}.` : 'Todavía no se ha hecho en esta sesión.',
      ),
    );
    return out;
  }

  // 3) Service worker
  if (!('serviceWorker' in navigator)) {
    out.push(row('bad', 'Service worker', 'Este navegador no lo soporta.', 'Sin él no hay modo sin internet ni avisos push. Abre la app en Chrome (Android) o instálala desde Safari (iPhone).'));
  } else {
    const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
    if (!reg) {
      out.push(row('bad', 'Service worker', 'No está registrado en este dispositivo.', 'Cierra la app por completo y ábrela de nuevo con internet.'));
    } else {
      const st = reg.active ? 'activo' : reg.installing ? 'instalando' : reg.waiting ? 'en espera' : 'sin estado';
      const ctl = navigator.serviceWorker.controller ? 'controla esta pantalla' : 'aún no controla esta pantalla (cierra y abre la app)';
      out.push(row(navigator.serviceWorker.controller ? 'ok' : 'warn', 'Service worker', `${st}; ${ctl}.`));
      try {
        const txt = await (await fetch(`/sw.js?t=${Date.now()}`, { cache: 'no-store' })).text();
        const m = /\/\/ build (\d+)/.exec(txt);
        if (m) {
          const pub = Number(m[1]);
          out.push(row(pub > mine ? 'warn' : 'ok', 'Service worker publicado', pub > mine ? 'Hay uno nuevo publicado: se instalará solo.' : 'Es el de esta versión.'));
        }
      } catch {
        /* sin dato */
      }
    }
  }

  // 4) Modo de uso
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  if (ios && !isInstalled()) {
    out.push(row('bad', 'App instalada', 'En iPhone/iPad la app está abierta desde Safari, no desde el icono.', 'Los avisos solo funcionan con la app agregada a la pantalla de inicio (Compartir → Agregar a inicio) y abierta desde ese icono. Requiere iOS 16.4 o más nuevo.'));
  } else {
    out.push(row('ok', 'App instalada', isInstalled() ? 'Abierta desde el icono de la app.' : 'Abierta desde el navegador.'));
  }

  // 5) Notificaciones
  if (!('Notification' in window)) {
    out.push(row('bad', 'Permiso de notificaciones', 'No disponible en este navegador.'));
  } else if (Notification.permission === 'granted') {
    out.push(row('ok', 'Permiso de notificaciones', 'Permitidas.'));
  } else if (Notification.permission === 'denied') {
    out.push(row('bad', 'Permiso de notificaciones', 'Bloqueadas.', 'Actívalas en los ajustes del navegador o de la app (Notificaciones → Permitir) y vuelve a revisar.'));
  } else {
    out.push(row('warn', 'Permiso de notificaciones', 'Todavía no se han permitido.', 'Toca "Activar avisos en este dispositivo".'));
  }

  // 6) Clave y suscripción push
  const keyErr = checkPublicKey();
  out.push(keyErr ? row('bad', 'Clave de avisos (VAPID)', keyErr) : row('ok', 'Clave de avisos (VAPID)', pushSupported() ? 'Configurada.' : 'Configurada, pero este navegador no soporta push.'));
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) {
      out.push(row('bad', 'Este dispositivo recibe push', 'No está suscrito.', 'Toca "Activar avisos en este dispositivo".'));
    } else {
      let saved = 'no se pudo comprobar';
      try {
        const { data } = await client.models.PushSubscription.list({ filter: { endpoint: { eq: sub.endpoint } } });
        saved = data.length ? 'sí' : 'no';
      } catch {
        /* sin dato */
      }
      const host = new URL(sub.endpoint).host;
      out.push(
        saved === 'no'
          ? row('bad', 'Este dispositivo recibe push', `Suscrito (${host}) pero el servidor no lo tiene registrado.`, 'Toca "Activar avisos en este dispositivo" para registrarlo de nuevo.')
          : row('ok', 'Este dispositivo recibe push', `Suscrito (${host}); registrado en el servidor: ${saved}.`),
      );
    }
  } catch {
    out.push(row('warn', 'Este dispositivo recibe push', 'No se pudo leer la suscripción.'));
  }

  // 7) Última comprobación automática
  out.push(
    row(
      lastCheck.result === 'error' ? 'warn' : 'ok',
      'Última comprobación automática',
      lastCheck.at ? `${when(lastCheck.at)}: ${lastCheck.result === 'available' ? 'había versión nueva' : lastCheck.result === 'current' ? 'al día' : 'no se pudo consultar'}.` : 'Todavía no se ha hecho en esta sesión.',
    ),
  );
  return out;
}

export const diagToText = (rows: DiagRow[]) =>
  [`Diagnóstico de actualizaciones · ${new Date().toLocaleString('es-PA')}`, `Versión abierta: ${__APP_VERSION__} · ${navigator.userAgent}`, '']
    .concat(rows.map((r) => `${r.level === 'ok' ? '✅' : r.level === 'warn' ? '⚠️' : '❌'} ${r.title}: ${r.detail}${r.fix ? ` → ${r.fix}` : ''}`))
    .join('\n');
