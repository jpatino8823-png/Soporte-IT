import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Identificador único de cada compilación: sirve para detectar cuando hay una versión nueva publicada.
const BUILD_ID = String(Date.now());

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'version-file',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ version: BUILD_ID }),
        });
      },
    },
    {
      // Marca public/sw.js con el identificador de la compilación: así cada despliegue cambia el archivo y el celular
      // detecta una versión nueva también por el service worker (además de /version.json).
      name: 'stamp-sw',
      apply: 'build',
      closeBundle() {
        const f = resolve('dist/sw.js');
        if (existsSync(f)) writeFileSync(f, `${readFileSync(f, 'utf8')}\n// build ${BUILD_ID}\n`);
      },
    },
  ],
  // Compatibilidad con iPad Air de primera generación (iPadOS 12.5 = Safari 12): el código se convierte a una sintaxis que
  // ese navegador entiende (sin "?.", "??", etc.). bigint: true evita que la compilación falle si alguna librería lo usa.
  build: { target: ['es2018', 'safari12'], cssTarget: ['safari12'] },
  esbuild: { supported: { bigint: true } },
  // AI Studio abre la vista previa en el puerto 3000 y necesita escuchar en todas las interfaces.
  server: { host: '0.0.0.0', port: 3000, hmr: process.env.DISABLE_HMR !== 'true' },
  define: {
    __APP_VERSION__: JSON.stringify(BUILD_ID),
    // GitHub Actions define BUILD_NUMBER (número de ejecución) y UPDATE_REPO (usuario/repositorio): sirven para la actualización del APK.
    __BUILD_NUMBER__: JSON.stringify(Number(process.env.BUILD_NUMBER ?? 0)),
    __UPDATE_REPO__: JSON.stringify(process.env.UPDATE_REPO ?? ''),
  },
});
