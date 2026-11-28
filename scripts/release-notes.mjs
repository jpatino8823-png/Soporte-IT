// Genera las notas de la versión (RELEASE_NOTES.md) a partir de la primera entrada de src/changelog.ts.
// Uso: node scripts/release-notes.mjs  → escribe RELEASE_NOTES.md e imprime la versión (p. ej. 1.165).
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/changelog.ts', import.meta.url), 'utf8');
const start = src.indexOf('export const CHANGELOG');
const body = src.slice(start);
const version = /version:\s*'([^']+)'/.exec(body)?.[1];
const date = /date:\s*'([^']+)'/.exec(body)?.[1] ?? '';
const title = /title:\s*'((?:[^'\\]|\\.)*)'/.exec(body)?.[1] ?? '';
if (!version) throw new Error('No se encontró la versión en src/changelog.ts');

// Cambios: el arreglo "changes: [ ... ]" de la primera entrada
const ch = /changes:\s*\[([\s\S]*?)\n?\s*\],?\s*\n\s*\}/.exec(body)?.[1] ?? '';
const items = [...ch.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, "'"));

const md = [`## v${version} · ${title}`, date, '', ...items.map((i) => `- ${i}`), ''].join('\n');
writeFileSync('RELEASE_NOTES.md', md);
console.log(version);
