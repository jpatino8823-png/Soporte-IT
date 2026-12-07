import { useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import { NETSCAN_REPO } from './config';
import { isNativeApp, openExternal, shareText } from './shareLink';

// Acceso directo a la app NetScan (escáner de red, otro APK propio: com.tekno.netscan). Se abre si está instalada;
// si no, se abre la página de descarga de su última versión en GitHub Releases. NetScan vive en su propio repositorio.
const NETSCAN_PACKAGE = 'com.tekno.netscan';
const downloadPage = () => (NETSCAN_REPO ? `https://github.com/${NETSCAN_REPO}/releases/latest` : '');

export default function NetScanCard() {
  const [msg, setMsg] = useState('');
  if (!isNativeApp()) return null;

  const open = async () => {
    setMsg('');
    try {
      const r = await registerPlugin<{ openApp(o: { package: string; fallbackUrl?: string }): Promise<{ opened: boolean }> }>('AppUpdate').openApp({
        package: NETSCAN_PACKAGE,
        fallbackUrl: downloadPage(),
      });
      if (!r.opened) setMsg(downloadPage() ? 'NetScan no está instalada: se abrió su página de descarga. Baja NetScan.apk, instálala y vuelve a tocar este botón.' : 'NetScan no está instalada y falta NETSCAN_REPO en src/config.ts para saber dónde descargarla.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo abrir NetScan.');
    }
  };

  const share = async () => {
    const url = downloadPage();
    if (!url) return setMsg('Falta NETSCAN_REPO en src/config.ts (usuario/repositorio donde se compila NetScan).');
    const r = await shareText('NetScan', `Descarga NetScan (escáner de red para Android): ${url}\nAl abrirla, permite instalar apps de este origen.`, url);
    if (r === 'copied') setMsg('Enlace copiado.');
    else if (r === 'failed') window.prompt('Copia el enlace:', url);
  };

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>📡 NetScan</h3>
      <p className="muted" style={{ margin: 0 }}>
        Escáner de red completo: equipos con fabricante y alertas de intrusos, ping, traceroute, puertos, Wake-on-LAN, análisis Wi‑Fi y prueba de velocidad.
        Es otra app (APK propio): se abre desde aquí y, si no está instalada, te lleva a su descarga.
      </p>
      <div className="row" style={{ marginTop: 10 }}>
        <button onClick={() => void open()}>Abrir NetScan</button>
        <button className="ghost" onClick={() => void share()}>📤 Compartir descarga</button>
        {downloadPage() && (
          <button className="ghost" onClick={() => void openExternal(downloadPage())}>⬇ Descargar APK</button>
        )}
      </div>
      {msg && (
        <p role="status" style={{ marginBottom: 0 }}>
          {msg}
        </p>
      )}
    </div>
  );
}
