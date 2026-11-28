import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

// Actualización obligatoria de la app de Android: cada vez que GitHub publica un APK nuevo (GitHub Releases, "build-N"),
// al abrir la app (o volver a ella) se muestra una pantalla que no se puede cerrar hasta instalar la versión nueva.
// Android no permite instalar en silencio: la app descarga el APK y abre el instalador, donde se toca "Instalar".

type Latest = { build: number; name: string; notes: string; apkUrl: string };
type UpdatePlugin = {
  downloadAndInstall(o: { url: string }): Promise<void>;
  scheduleBackgroundCheck(o: { repo: string }): Promise<void>;
  addListener(ev: 'progress', cb: (e: { percent: number }) => void): Promise<PluginListenerHandle>;
};

const REPO = __UPDATE_REPO__;
const MY_BUILD = __BUILD_NUMBER__;
const CHECK_EVERY_MS = 10 * 60 * 1000;
const MIN_GAP_MS = 60 * 1000;

export async function fetchLatest(repo: string = REPO): Promise<Latest | null> {
  if (!repo) return null;
  const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (!r.ok) return null; // repositorio privado, sin releases o límite de consultas: no se bloquea la app
  const j = (await r.json()) as { tag_name?: string; name?: string; body?: string; assets?: { name: string; browser_download_url: string }[] };
  const m = /^build-(\d+)$/.exec(j.tag_name ?? '');
  const apk = (j.assets ?? []).find((a) => /\.apk$/i.test(a.name));
  if (!m || !apk) return null;
  return { build: Number(m[1]), name: j.name ?? `compilación ${m[1]}`, notes: j.body ?? '', apkUrl: apk.browser_download_url };
}

export default function ApkUpdateGate() {
  const native = (() => {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  })();
  const [latest, setLatest] = useState<Latest | null>(null);
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const last = useRef(0);

  const check = useCallback(async (force = false) => {
    if (!native || !REPO) return;
    if (!force && Date.now() - last.current < MIN_GAP_MS) return;
    last.current = Date.now();
    try {
      const l = await fetchLatest();
      if (l && l.build > MY_BUILD) setLatest(l);
    } catch {
      /* sin internet: se vuelve a intentar luego */
    }
  }, [native]);

  useEffect(() => {
    if (!native) return;
    void check(true);
    // aviso en la barra de notificaciones aunque la app esté cerrada
    try {
      void registerPlugin<UpdatePlugin>('AppUpdate').scheduleBackgroundCheck({ repo: REPO }).catch(() => undefined);
    } catch {
      /* sin plugin nativo */
    }
    const t = window.setInterval(() => void check(), CHECK_EVERY_MS);
    const vis = () => document.visibilityState === 'visible' && void check();
    document.addEventListener('visibilitychange', vis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [native, check]);

  const install = async () => {
    if (!latest || busy) return;
    setBusy(true);
    setMsg('');
    setPct(0);
    let h: PluginListenerHandle | undefined;
    try {
      const p = registerPlugin<UpdatePlugin>('AppUpdate');
      h = await p.addListener('progress', (e) => setPct(e.percent));
      await p.downloadAndInstall({ url: latest.apkUrl });
      setMsg('Android abrirá el instalador: toca «Instalar». Cuando termine, abre la app de nuevo.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo actualizar. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      void h?.remove();
      setBusy(false);
      setPct(null);
    }
  };

  if (!latest) return null;
  return (
    <div className="apk-gate" role="alertdialog" aria-modal="true" aria-labelledby="apk-gate-t">
      <div className="apk-gate-box">
        <div style={{ fontSize: 44 }} aria-hidden="true">⬆️</div>
        <h2 id="apk-gate-t" style={{ margin: '4px 0' }}>Hay una versión nueva</h2>
        <p style={{ margin: '0 0 8px' }}>
          Debes actualizar para seguir usando la app. <br />
          <strong>{latest.name}</strong>
        </p>
        {latest.notes.trim() && <pre className="apk-gate-notes">{latest.notes.trim().slice(0, 700)}</pre>}
        <button type="button" onClick={() => void install()} disabled={busy} style={{ width: '100%', marginTop: 10 }}>
          {busy ? (pct != null && pct > 0 ? `Descargando… ${pct}%` : 'Descargando…') : '⬇ Descargar e instalar'}
        </button>
        {busy && pct != null && (
          <div className="ns-bar" aria-hidden="true" style={{ marginTop: 8 }}>
            <div style={{ width: `${pct}%` }} />
          </div>
        )}
        {msg && (
          <p role="status" style={{ marginBottom: 0 }}>
            {msg}
          </p>
        )}
      </div>
    </div>
  );
}
