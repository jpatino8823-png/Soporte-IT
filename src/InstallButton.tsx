import { useEffect, useState } from 'react';

type InstallEvent = Event & { prompt: () => Promise<void> };

export default function InstallButton() {
  const [ev, setEv] = useState<InstallEvent | null>(null);
  const [help, setHelp] = useState(false);
  const ios =
    /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches;

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEv(e as InstallEvent);
    };
    const onInstalled = () => setEv(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (ev)
    return (
      <button
        className="ghost"
        onClick={async () => {
          await ev.prompt();
          setEv(null);
        }}
      >
        ⬇ Instalar app
      </button>
    );
  if (ios)
    return (
      <>
        <button className="ghost" onClick={() => setHelp(true)}>
          ⬇ Instalar
        </button>
        {help && (
          <div
            onClick={() => setHelp(false)}
            style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              style={{ background: '#fff', color: '#1c2733', borderRadius: 12, padding: 16, width: '100%', maxWidth: 380, fontSize: 15, lineHeight: 1.5, textAlign: 'left' }}
            >
              <strong style={{ fontSize: 17 }}>Instalar en el iPhone</strong>
              <ol style={{ paddingLeft: 20, margin: '10px 0' }}>
                <li>Abre esta página en <b>Safari</b> (en Chrome de iPhone también: menú ⋯ → Compartir).</li>
                <li>Toca el botón <b>Compartir</b> (cuadro con flecha hacia arriba).</li>
                <li>Baja y toca <b>«Añadir a pantalla de inicio»</b>.</li>
                <li>Toca <b>Añadir</b>. Abre la app desde el nuevo ícono.</li>
              </ol>
              <button type="button" onClick={() => setHelp(false)}>Entendido</button>
            </div>
          </div>
        )}
      </>
    );
  return null;
}
