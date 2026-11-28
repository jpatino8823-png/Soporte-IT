import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.soporteit.cctv',
  appName: 'Soporte IT CCTV',
  webDir: 'dist',
  // https://localhost: necesario para cámara, ubicación y Firebase dentro del WebView de Android.
  server: { androidScheme: 'https' },
};

export default config;
