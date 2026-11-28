import { useEffect, useMemo, useState } from 'react';
import { BUSINESS, waLink } from './config';
import { qrSvg } from './qr';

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

// Enlace público de la app (el mismo que se abre en el navegador).
const appUrl = () => `${window.location.origin}${import.meta.env.BASE_URL}`;

// Tarjeta de la pantalla de inicio: código QR + enlace para compartir, e instrucciones para instalar en PC, celular o tableta.
export default function ShareApp({ compact = false }: { compact?: boolean }) {
  const url = useMemo(appUrl, []);
  const svg = useMemo(() => {
    try {
      return qrSvg(url, 176);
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

  const message = `Instala la app de ${BUSINESS.name} (soporte técnico y CCTV): ${url}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copia el enlace:', url);
    }
  };

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: BUSINESS.name, text: message, url });
      else await copy();
    } catch {
      /* el usuario canceló */
    }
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
          <p className="muted" style={{ margin: 0 }}>
            Escanea el código con el celular o la tableta, o comparte el enlace.
          </p>
          <input className="share-url" readOnly value={url} aria-label="Enlace de la app" onFocus={(e) => e.currentTarget.select()} />
          <div className="share-btns">
            <button type="button" onClick={copy}>
              {copied ? '✓ Copiado' : '🔗 Copiar enlace'}
            </button>
            <button type="button" className="ghost" onClick={share}>
              📤 Compartir
            </button>
            <a className="wl-wa" style={{ margin: 0 }} href={waLink('', message)} target="_blank" rel="noreferrer">
              💬 WhatsApp
            </a>
          </div>
          {!installed && (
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
            <strong>iPhone / iPad:</strong> abre el enlace en Safari, toca Compartir y luego "Añadir a pantalla de inicio".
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
