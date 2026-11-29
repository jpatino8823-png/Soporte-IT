import './polyfills'; // siempre primero: compatibilidad con Chrome/Safari viejos en iPad
import React from 'react';
import ReactDOM from 'react-dom/client';
import { initDb, setCloudMode } from './local/db';
import { cloudEnabled } from './local/cloud';
import { initAuth } from './local/auth';
import ApkUpdateGate from './ApkUpdateGate';
import { startNativeBridge } from './nativeNotify';
import Root from './Root';
import UpdateBanner from './UpdateBanner';
import './styles.css';

const bc = (s: string) => (window as unknown as { __bc?: string[] }).__bc?.push(s);
bc('inicio');

// En la app de Android (Capacitor) los archivos ya van dentro del APK: no hace falta el service worker.
const isNativeApp = !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNativeApp) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(console.warn));
}

bc('pantalla');
// Primero se abre el almacén local (datos y archivos de este navegador) y luego se pinta la app.
setCloudMode(cloudEnabled);
initDb()
  .then(initAuth)
  .finally(() => {
  bc('datos locales');
  startNativeBridge();
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <UpdateBanner />
      <Root />
      <ApkUpdateGate />
    </React.StrictMode>,
  );
});
