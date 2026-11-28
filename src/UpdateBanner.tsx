import { useCallback, useEffect, useState } from 'react';
import { APP_VERSION, CHANGELOG } from './changelog';

const CHECK_EVERY_MS = 60_000;
const FLAG = 'soporte_actualizada';

// Consulta /version.json (sin caché) y compara con la versión con la que se cargó esta pantalla.
async function fetchLatestVersion(): Promise<string | null> {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { version?: string };
    return data.version ?? null;
  } catch {
    return null; // sin conexión o en desarrollo: se ignora
  }
}

// Segundo método (por si /version.json no responde bien): compara el archivo principal que cargó esta pantalla
// con el que indica el index.html publicado ahora. true = hay versión nueva · false = igual · null = no se pudo consultar.
async function indexChanged(): Promise<boolean | null> {
  try {
    const loaded = Array.from(document.querySelectorAll('script[src]'))
      .map((s) => (s as HTMLScriptElement).getAttribute('src') ?? '')
      .find((s) => /\/assets\/index-[^/]+\.js/.test(s));
    if (!loaded) return null;
    const res = await fetch(`/?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const html = await res.text();
    const m = /\/assets\/index-[^"'\s]+\.js/.exec(html);
    return m ? !loaded.endsWith(m[0]) : null;
  } catch {
    return null;
  }
}

export type UpdateCheck = 'available' | 'current' | 'error';

// Última comprobación (para el diagnóstico en Versiones).
export const lastCheck: { at: number; result: UpdateCheck | null } = { at: 0, result: null };
// Pide al navegador que revise si hay un service worker nuevo (cada despliegue cambia sw.js).
const refreshWorker = () => void navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => undefined);

// ¿Hay una versión publicada más nueva que la que está abierta? Solo cuenta como "nueva" si es MÁS reciente (las versiones son
// la hora de compilación): así una copia vieja que devuelva la red o el CDN no provoca una actualización falsa.
async function detect(): Promise<UpdateCheck> {
  const r = await detectNow();
  lastCheck.at = Date.now();
  lastCheck.result = r;
  return r;
}
async function detectNow(): Promise<UpdateCheck> {
  const latest = await fetchLatestVersion();
  if (latest) {
    const a = Number(latest);
    const b = Number(__APP_VERSION__);
    const newer = Number.isFinite(a) && Number.isFinite(b) ? a > b : latest !== __APP_VERSION__;
    return newer ? 'available' : 'current';
  }
  const changed = await indexChanged();
  return changed === null ? 'error' : changed ? 'available' : 'current';
}

// Permite revisar a mano (botón "Buscar actualización" en Versiones).
let manualCheck: (() => Promise<UpdateCheck>) | null = null;
export const checkForUpdateNow = (): Promise<UpdateCheck> => (manualCheck ? manualCheck() : Promise.resolve('error'));

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

// Descarga un archivo de la app nueva informando el avance (0–1). Si el servidor no indica el tamaño, avisa solo al terminar.
async function downloadWithProgress(url: string, onFrac: (f: number) => void): Promise<void> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 45_000);
  try {
    const res = await fetch(url, { cache: 'reload', signal: ctrl.signal });
    const total = Number(res.headers.get('content-length')) || 0;
    if (!res.body || !total) {
      await res.arrayBuffer();
    } else {
      const reader = res.body.getReader();
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        got += value?.length ?? 0;
        onFrac(Math.min(0.95, got / total));
      }
    }
  } catch {
    /* si un archivo falla, la app lo pedirá de nuevo al abrir */
  } finally {
    window.clearTimeout(timer);
    onFrac(1);
  }
}

// Archivos (js/css) que usa el index.html publicado ahora.
async function newAssetUrls(): Promise<string[]> {
  try {
    const res = await fetch(`/?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return [];
    const html = await res.text();
    const found = html.match(/\/assets\/[^"'\s>]+\.(?:js|css)/g) ?? [];
    return Array.from(new Set(found));
  } catch {
    return [];
  }
}

const LAST = 'soporte_ultima_version';

export default function UpdateBanner() {
  const [available, setAvailable] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [pct, setPct] = useState(0); // avance real de la instalación (0–100)
  const [step, setStep] = useState('');
  const [justUpdated, setJustUpdated] = useState(false); // se acaba de actualizar: aviso que se queda hasta tocar "Entendido"

  // Mensaje de confirmación después de recargar con la versión nueva.
  useEffect(() => {
    try {
      if (sessionStorage.getItem(FLAG)) {
        sessionStorage.removeItem(FLAG);
        setJustUpdated(true);
      }
    } catch {
      /* sin almacenamiento */
    }
  }, []);

  // Si la app se abrió ya con una versión distinta a la última que se usó en este dispositivo, avisa que se actualizó.
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    try {
      const prev = localStorage.getItem(LAST);
      if (prev && prev !== __APP_VERSION__) {
        setJustUpdated(true);
        localStorage.setItem(LAST, __APP_VERSION__);
        return;
      }
      localStorage.setItem(LAST, __APP_VERSION__);
    } catch {
      /* sin almacenamiento */
    }
  }, []);

  // Busca versiones nuevas al abrir, cada minuto y cada vez que la app vuelve a primer plano (en el celular la app queda
  // "congelada" en segundo plano y al volver la red tarda unos segundos): por eso, si la consulta falla, se reintenta.
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    let alive = true;
    let run = 0;
    const once = async (): Promise<UpdateCheck> => {
      const r = await detect();
      if (alive && r === 'available') setAvailable(true);
      return r;
    };
    // delays: esperas entre intentos. keepTrying: seguir intentando aunque diga "al día" (el servidor puede tardar en publicar).
    const retry = async (delays: number[], keepTrying = false) => {
      const mine = ++run;
      for (const d of delays) {
        if (d) await sleep(d);
        if (!alive || mine !== run) return;
        const r = await once();
        if (r === 'available' || (r === 'current' && !keepTrying)) return;
      }
    };
    manualCheck = once;

    const first = window.setTimeout(() => {
      refreshWorker();
      void retry([0, 4000, 12000]);
    }, 1000);
    const timer = window.setInterval(() => document.visibilityState === 'visible' && void once(), CHECK_EVERY_MS);
    const onBack = () => {
      if (document.visibilityState !== 'visible') return;
      refreshWorker(); // segunda vía: si hay service worker nuevo, avisa solo (mensaje "check-update")
      void retry([0, 4000, 12000]);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'check-update') void retry([0, 5000, 15000, 40000], true);
    };
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    window.addEventListener('pageshow', onBack);
    window.addEventListener('online', onBack);
    document.addEventListener('resume', onBack);
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      alive = false;
      if (manualCheck === once) manualCheck = null;
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('focus', onBack);
      window.removeEventListener('pageshow', onBack);
      window.removeEventListener('online', onBack);
      document.removeEventListener('resume', onBack);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, []);

  const install = useCallback(async () => {
    setInstalling(true);
    setPct(0);
    const go = (n: number, text?: string) => {
      setPct((p) => Math.max(p, Math.min(100, Math.round(n))));
      if (text) setStep(text);
    };
    try {
      sessionStorage.setItem(FLAG, '1');
    } catch {
      /* sin almacenamiento */
    }
    try {
      go(3, 'Buscando la versión nueva…');
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => undefined)));
      }
      // No se borra lo guardado: así la app sigue abriendo sin internet si la conexión se corta a mitad de la actualización.
      go(15, 'Preparando la actualización…');
      go(25, 'Descargando la nueva versión…');
      const urls = await newAssetUrls();
      go(30);
      if (urls.length) {
        const fracs = urls.map(() => 0);
        const report = () => go(30 + (65 * fracs.reduce((a, b) => a + b, 0)) / urls.length);
        let next = 0;
        const worker = async () => {
          while (next < urls.length) {
            const i = next++;
            await downloadWithProgress(urls[i], (f) => {
              fracs[i] = f;
              report();
            });
          }
        };
        await Promise.all([worker(), worker(), worker()]);
      }
      go(97, 'Reiniciando la app…');
    } catch (e) {
      console.warn('No se pudo preparar la actualización', e);
    }
    go(100, 'Listo. Reiniciando…');
    window.setTimeout(() => window.location.reload(), 500); // deja ver el 100 %
  }, []);

  // Actualización obligatoria: la pantalla queda bloqueada hasta instalar la versión nueva.
  if (available || installing) {
    return (
      <div className="update-block no-print" role="alertdialog" aria-modal="true" aria-labelledby="update-title">
        <div className="update-box">
          <div className="update-icon">{installing ? <span className="spin" style={{ display: 'inline-block' }}>↻</span> : '🆕'}</div>
          <h2 id="update-title">{installing ? 'Instalando la nueva versión…' : 'Actualización obligatoria'}</h2>
          <p className="muted">
            {installing
              ? 'No cierres la app. Se reiniciará sola en unos segundos.'
              : 'Hay una nueva versión de la app. Debes actualizar para seguir usándola.'}
          </p>
          {installing && (
            <div className="update-progress">
              <div
                className="update-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                aria-label="Progreso de la actualización"
              >
                <div className="update-bar-fill" style={{ width: `${pct}%` }} />
              </div>
              <div className="update-pct">
                <span>{step}</span>
                <strong>{pct}%</strong>
              </div>
            </div>
          )}
          {!installing && <button onClick={install}>Actualizar ahora</button>}
        </div>
      </div>
    );
  }
  if (justUpdated) {
    const entry = CHANGELOG[0];
    return (
      <div className="update-block no-print" role="dialog" aria-modal="true" aria-labelledby="update-done-title">
        <div className="update-box">
          <div className="update-icon">✅</div>
          <h2 id="update-done-title">App actualizada</h2>
          <p className="muted">
            Ahora usas la versión <strong>v{APP_VERSION}</strong>
            {entry?.title ? ` · ${entry.title}` : ''}.
          </p>
          <button onClick={() => setJustUpdated(false)}>Entendido</button>
        </div>
      </div>
    );
  }
  return null;
}
