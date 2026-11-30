// Prueba del motor de sincronización con almacenes en memoria.  node --experimental-strip-types scripts/test-sync.mjs
import { baseline, syncModel, SkipError } from '../src/sync/syncEngine.ts';
import assert from 'node:assert/strict';

let clock = 0;
const ts = () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++clock)).toISOString();
const mk = (prefix) => {
  const m = new Map();
  return {
    m,
    async list() { return [...m.values()].map((x) => ({ ...x })); },
    async create(r) { if (r.__skip) throw new SkipError('x'); const o = { ...r, updatedAt: ts(), createdAt: r.createdAt ?? ts() }; m.set(r.id, o); return { ...o }; },
    async update(r) { const o = { ...m.get(r.id), ...r, updatedAt: ts() }; m.set(r.id, o); return { ...o }; },
    async remove(id) { m.delete(id); },
    put(r) { m.set(r.id, { ...r, updatedAt: ts() }); },
  };
};
const L = mk('l'), R = mk('r');
L.put({ id: 'old-l', t: 1 }); R.put({ id: 'old-r', t: 1 });
const st = baseline(await L.list(), await R.list());
let r = await syncModel(L, R, st);
assert.deepEqual([r.pushed, r.pulled], [0, 0], 'sin migrar');
assert.equal(R.m.has('old-l'), false);

L.put({ id: 'n1', t: 1 }); R.put({ id: 'n2', t: 1 });
r = await syncModel(L, R, st);
assert.deepEqual([r.pushed, r.pulled], [1, 1]);
assert.ok(R.m.has('n1') && L.m.has('n2'));
r = await syncModel(L, R, st);
assert.deepEqual([r.pushed, r.pulled, r.deleted], [0, 0, 0], 'estable: sin rebote');

L.put({ ...L.m.get('n1'), t: 2 });
r = await syncModel(L, R, st);
assert.equal(R.m.get('n1').t, 2); assert.equal(r.pushed, 1);
R.put({ ...R.m.get('n2'), t: 9 });
r = await syncModel(L, R, st);
assert.equal(L.m.get('n2').t, 9);
r = await syncModel(L, R, st);
assert.equal(r.pushed + r.pulled, 0, 'estable 2');

// conflicto: gana el más reciente (remoto editado después)
L.put({ ...L.m.get('n1'), t: 'L' }); R.put({ ...R.m.get('n1'), t: 'R' });
await syncModel(L, R, st);
assert.equal(L.m.get('n1').t, 'R'); assert.equal(R.m.get('n1').t, 'R');

// borrados
await L.remove('n1');
r = await syncModel(L, R, st);
assert.equal(R.m.has('n1'), false); assert.equal(r.deleted, 1);
await R.remove('n2');
await syncModel(L, R, st);
assert.equal(L.m.has('n2'), false);
assert.ok(L.m.has('old-l') && R.m.has('old-r'), 'lo anterior no se toca');

// tope de borrados: lista remota vacía por error
for (let i = 0; i < 20; i++) L.put({ id: 'k' + i });
await syncModel(L, R, st);
R.m.clear();
r = await syncModel(L, R, st);
assert.equal(L.m.size >= 20, true); assert.ok(r.errors[0]?.includes('omitieron'));

// omitidos (dueño sin equivalente)
const R2 = mk('r2'); R2.put({ id: 'z', __skip: true });
const st2 = {}; r = await syncModel(L, R2, st2);
assert.equal(r.skipped, 1);
console.log('OK sync engine');
