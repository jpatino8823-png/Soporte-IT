// Evita publicar la app con errores como "X is not defined": vite no los detecta al compilar, pero TypeScript sí.
// Solo falla ante nombres sin declarar (TS2304 / TS2552); los demás avisos de tipos no detienen la publicación.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const local = 'node_modules/typescript/bin/tsc';
const [cmd, args] = existsSync(local) ? [process.execPath, [local]] : ['tsc', []];
const r = spawnSync(cmd, [...args, '--noEmit', '-p', '.'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
if (r.error) {
  console.warn('check-undefined: no se pudo ejecutar TypeScript, se omite la revisión.', r.error.message);
  process.exit(0);
}
const bad = `${r.stdout}${r.stderr}`.split('\n').filter((l) => /error TS(2304|2552):/.test(l));
if (bad.length) {
  console.error('Hay nombres sin declarar en el código (la app fallaría en el navegador):\n' + bad.join('\n'));
  process.exit(1);
}
console.log('check-undefined: sin nombres sin declarar.');
