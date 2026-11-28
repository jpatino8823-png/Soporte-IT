import { useEffect, useState } from 'react';

type InstallEvent = Event & { prompt: () => Promise<void> };

export default function InstallButton() {
  const [ev, setEv] = useState<InstallEvent | null>(null);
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
      <button className="ghost" onClick={() => window.alert('En Safari toca Compartir y luego "Añadir a pantalla de inicio".')}>
        ⬇ Instalar
      </button>
    );
  return null;
}
