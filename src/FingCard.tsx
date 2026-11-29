import { useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';

// Acceso directo a Fing Network Tools desde el módulo del técnico. Fing es una app de terceros (con su propia licencia):
// no se incluye dentro de este APK; se abre si ya está instalada y, si no, se abre su ficha oficial en Google Play.
const FING_PACKAGE = 'com.overlook.android.fing';

export default function FingCard() {
  const [msg, setMsg] = useState('');
  let native = false;
  try {
    native = Capacitor.isNativePlatform();
  } catch {
    native = false;
  }
  if (!native) return null;

  const open = async () => {
    setMsg('');
    try {
      const r = await registerPlugin<{ openApp(o: { package: string }): Promise<{ opened: boolean }> }>('AppUpdate').openApp({ package: FING_PACKAGE });
      if (!r.opened) setMsg('Fing no está instalada: se abrió su página en Google Play. Instálala y vuelve a tocar este botón.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo abrir Fing.');
    }
  };

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>📶 Fing Network Tools</h3>
      <p className="muted" style={{ margin: 0 }}>
        Herramienta de diagnóstico de red (dispositivos, ping, traceroute, velocidad). Se abre desde aquí; si no está instalada, te lleva a Google Play.
      </p>
      <div className="row" style={{ marginTop: 10 }}>
        <button onClick={() => void open()}>Abrir Fing</button>
      </div>
      {msg && (
        <p role="status" style={{ marginBottom: 0 }}>
          {msg}
        </p>
      )}
    </div>
  );
}
