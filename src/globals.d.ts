declare const __APP_VERSION__: string;

/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_VAPID_PUBLIC_KEY?: string;
}

// Número de compilación (lo pone GitHub Actions) y repositorio de donde se descargan las actualizaciones del APK.
declare const __BUILD_NUMBER__: number;
declare const __UPDATE_REPO__: string;
