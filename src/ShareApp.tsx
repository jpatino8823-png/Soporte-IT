import { useEffect, useMemo, useState } from 'react';
import { BUSINESS, GITHUB_REPO, WEB_APP_URL, waLink } from './config';
import { qrSvg } from './qr';
import { copyText, isIosDevice, isNativeApp, openExternal, shareText } from './shareLink';
import { fetchLatest } from './ApkUpdateGate';

type InstallEvent = Event & { prompt: () => Promise<{ outcome?: string } | void> };

// El navegador avisa una sola vez que la app se puede instalar; se guarda aquí para usarlo cuando se abra la pantalla de inicio.
let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    listeners.forEach((f) => f());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach((f) => f());
  });
}

const REPO = __UPDATE_REPO__ || GITHUB_REPO;
const normUrl = (u: string) => (u ? (u.endsWith('/') ? u : `${u}/`) : '');
// Enlace público de la versión web. Dentro del APK la dirección propia (https://localhost) no sirve: hace falta WEB_APP_URL.
const webUrl = () => (WEB_APP_URL ? normUrl(WEB_APP_URL) : isNativeApp() ? '' : `${window.location.origin}${import.meta.env.BASE_URL}`);

type Tab = 'web' | 'apk';

// Tarjeta para instalar o compartir la app: versión web (iPhone, PC, tableta) y APK de Android, con código QR y enlace.
export default function ShareApp({ compact = false }: { compact?: boolean }) {
  const web = useMemo(webUrl, []);
  const releasesPage = REPO ? `https://github.com/${REPO}/releases/latest` : '';
  const [apkUrl, setApkUrl] = useState('');
  const [apkName, setApkName] = useState('');
  const [tab, setTab] = useState<Tab>(web || !REPO ? 'web' : 'apk');

  // Busca el APK más reciente publicado en GitHub (Releases). Si no se puede, se enlaza la página de versiones.
  useEffect(() => {
    if (!REPO) return;
    let alive = true;
    fetchLatest(REPO)
      .then((l) => {
        if (alive && l) {
          setApkUrl(l.apkUrl);
          setApkName(l.name);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const url = tab === 'apk' ? apkUrl || releasesPage : web;
  const svg = useMemo(() => {
    try {
      return url ? qrSvg(url, 176) : '';
    } catch {
      return '';
    }
  }, [url]);
  const [canInstall, setCanInstall] = useState(!!deferred);
  const [copied, setCopied] = useState(false);
  const [help, setHelp] = useState(false);
  const [open, setOpen] = useState(!compact);
  const installed = window.matchMedia?.('(display-mode: standalone)').matches;

  useEffect(() => {
    const f = () => setCanInstall(!!deferred);
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);

  const message =
    tab === 'apk'
      ? `Descarga la app de ${BUSINESS.name} (soporte técnico y CCTV) para Android: ${url}\nAl abrirla, permite instalar apps de este origen.`
      : `Instala la app de ${BUSINESS.name} (soporte técnico y CCTV): ${url}\niPhone: ábrela en Safari → Compartir → Añadir a pantalla de inicio.`;

  const copy = async () => {
    if (!url) return;
    if (await copyText(url)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } else window.prompt('Copia el enlace:', url);
  };

  const share = async () => {
    if (!url) return;
    const r = await shareText(BUSINESS.name, message, url);
    if (r === 'copied') {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } else if (r === 'failed') window.prompt('Copia el mensaje:', message);
  };

  const install = async () => {
    if (!deferred) return setHelp(true);
    const ev = deferred;
    deferred = null;
    setCanInstall(false);
    await ev.prompt();
  };

  return (
    <div className={`share-card${compact ? ' share-compact' : ''}`}>
      {compact ? (
        <button
          type="button"
          className="share-toggle ghost"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          📲 Instalar o compartir la app <span aria-hidden="true">{open ? '▴' : '▾'}</span>
        </button>
      ) : (
        <h2>📲 Instala o comparte la app</h2>
      )}
      {open && (
      <div className="share-body">
        {svg && (
          <div className="share-qr" role="img" aria-label="Código QR para abrir la app" dangerouslySetInnerHTML={{ __html: svg }} />
        )}
        <div className="share-info">
          {REPO && (
            <div className="share-btns" role="tablist" aria-label="Qué compartir">
              <button type="button" role="tab" aria-selected={tab === 'web'} className={tab === 'web' ? '' : 'ghost'} onClick={() => setTab('web')}>
                🌐 Web / iPhone
              </button>
              <button type="button" role="tab" aria-selected={tab === 'apk'} className={tab === 'apk' ? '' : 'ghost'} onClick={() => setTab('apk')}>
                🤖 APK Android
              </button>
            </div>
          )}
          {url ? (
            <>
              <p className="muted" style={{ margin: 0 }}>
                {tab === 'apk'
                  ? `Escanea el código o comparte el enlace para descargar el APK${apkName ? ` (${apkName})` : ''}. En Android hay que permitir «instalar apps desconocidas».`
                  : 'Escanea el código con el celular o la tableta, o comparte el enlace.'}
              </p>
              <input className="share-url" readOnly value={url} aria-label="Enlace" onFocus={(e) => e.currentTarget.select()} />
              <div className="share-btns">
                <button type="button" onClick={copy}>
                  {copied ? '✓ Copiado' : '🔗 Copiar enlace'}
                </button>
                <button type="button" className="ghost" onClick={share}>
                  📤 Compartir
                </button>
                <button type="button" className="ghost" onClick={() => void openExternal(waLink('', message))}>
                  💬 WhatsApp
                </button>
                {tab === 'apk' && (
                  <button type="button" className="ghost" onClick={() => void openExternal(url)}>
                    ⬇ Descargar APK
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Para compartir la versión web desde el APK, escribe la dirección pública de la web en <code>WEB_APP_URL</code> (src/config.ts).
              {!REPO && ' Para compartir el APK, escribe tu repositorio en GITHUB_REPO (src/config.ts).'}
            </p>
          )}
          {tab === 'web' && !installed && !isNativeApp() && (
            <button type="button" className={canInstall ? '' : 'ghost'} onClick={install}>
              ⬇ {canInstall ? 'Instalar la app en este dispositivo' : 'Cómo instalarla'}
            </button>
          )}
        </div>
      </div>
      )}
      {open && help && !installed && (
        <ul className="share-help">
          <li>
            <strong>iPhone / iPad{isIosDevice() ? ' (tu equipo)' : ''}:</strong> abre el enlace en Safari, toca Compartir y luego "Añadir a pantalla de inicio".
          </li>
          <li>
            <strong>Android / tableta:</strong> abre el enlace en Chrome, toca el menú ⋮ y elige "Instalar app" o "Añadir a pantalla de inicio".
          </li>
          <li>
            <strong>PC (Windows / Mac):</strong> en Chrome o Edge, pulsa el icono de instalar que aparece a la derecha de la barra de direcciones, o el menú ⋮ → "Instalar".
          </li>
        </ul>
      )}
    </div>
  );
}
