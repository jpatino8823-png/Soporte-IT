import { useSyncExternalStore } from 'react';
import { Hub } from './local/utils';
import { getUrl, remove as s3remove, uploadData } from './local/storage';

/**
 * Modo sin conexión.
 *  - Lecturas: lo último que se vio se guarda en el dispositivo (IndexedDB) y se muestra cuando no hay internet.
 *  - Escrituras (crear / modificar / borrar) y subida de fotos: si no hay internet se guardan en una cola y
 *    se suben solas, en orden, cuando vuelve la conexión. Lo pendiente se ve en las listas como si ya estuviera guardado.
 *  - Los registros nuevos creados sin conexión usan un id temporal ("tmp_…") que se cambia por el real al subirse,
 *    también dentro de los registros que dependen de él (por ejemplo, un comentario de una solicitud nueva).
 */

// ───────────────────────── Almacenamiento local (IndexedDB con respaldo en memoria) ─────────────────────────
type StoreName = 'cache' | 'queue' | 'blobs' | 'kv' | 'files';
const STORES: StoreName[] = ['cache', 'queue', 'blobs', 'kv', 'files'];
const mem: Record<StoreName, Map<string | number, unknown>> = {
  cache: new Map(),
  queue: new Map(),
  blobs: new Map(),
  kv: new Map(),
  files: new Map(),
};
let dbPromise: Promise<IDBDatabase | null> | null = null;

const openDb = (): Promise<IDBDatabase | null> => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open('soporte-offline', 2);
        req.onupgradeneeded = () => STORES.forEach((s) => !req.result.objectStoreNames.contains(s) && req.result.createObjectStore(s));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
};

async function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const req = fn(db.transaction(store, mode).objectStore(store));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function dbGet<T>(store: StoreName, key: string | number): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return mem[store].get(key) as T | undefined;
  return run<T>(store, 'readonly', (s) => s.get(key));
}
async function dbPut(store: StoreName, key: string | number, value: unknown): Promise<void> {
  const db = await openDb();
  if (!db) {
    mem[store].set(key, value);
    return;
  }
  await run(store, 'readwrite', (s) => s.put(value, key));
}
async function dbDel(store: StoreName, key: string | number): Promise<void> {
  const db = await openDb();
  if (!db) {
    mem[store].delete(key);
    return;
  }
  await run(store, 'readwrite', (s) => s.delete(key));
}
async function dbClear(store: StoreName): Promise<void> {
  const db = await openDb();
  if (!db) {
    mem[store].clear();
    return;
  }
  await run(store, 'readwrite', (s) => s.clear());
}
async function dbEntries<T>(store: StoreName): Promise<[string | number, T][]> {
  const db = await openDb();
  if (!db) return [...mem[store].entries()] as [string | number, T][];
  const keys = (await run<IDBValidKey[]>(store, 'readonly', (s) => s.getAllKeys())) ?? [];
  const vals = (await run<T[]>(store, 'readonly', (s) => s.getAll())) ?? [];
  return keys.map((k, i) => [k as string | number, vals[i]]);
}

// ───────────────────────── Estado de conexión y cola ─────────────────────────
type Row = Record<string, unknown> & { id?: string };
type Op =
  | { qid: number; kind: 'model'; model: string; op: 'create' | 'update' | 'delete'; input: Row; tmpId?: string; options?: { authMode?: string; selectionSet?: string[] }; owner: string; at: number }
  | { qid: number; kind: 'upload'; path: string; contentType: string; blobKey: number; owner: string; at: number }
  | { qid: number; kind: 'removeFile'; path: string; owner: string; at: number };
type Failed = { op: Op; message: string };

export type OfflineStatus = {
  online: boolean;
  pending: number; // cambios que esperan subirse
  syncing: boolean;
  failed: { id: number; text: string; message: string }[];
  syncedAt: number; // última vez que terminó de subir cambios
};

let owner = ''; // correo del usuario con sesión ('' = sin sesión / invitado)
let queue: Op[] = [];
let failedOps: Failed[] = [];
let tmpMap: Record<string, string> = {};
let flushing = false;
let syncedAt = 0;
let ready = false;
let seq = 0;
let status: OfflineStatus = { online: typeof navigator === 'undefined' ? true : navigator.onLine, pending: 0, syncing: false, failed: [], syncedAt: 0 };
const statusListeners = new Set<() => void>();
const localListeners = new Set<() => void>(); // hay cambios locales: las listas vuelven a pintarse
const syncListeners = new Set<() => void>(); // volvió la conexión / se subió algo: las listas vuelven a pedirse

const PUBLIC_MODES = new Set(['identityPool', 'apiKey', 'iam']);
const flushable = (o: Op) => o.owner === owner || (o.kind === 'model' && !!o.options?.authMode && PUBLIC_MODES.has(o.options.authMode));
const pendingCount = () => queue.filter(flushable).length;
const describeOp = (o: Op) =>
  o.kind === 'model'
    ? `${({ create: 'Crear', update: 'Modificar', delete: 'Eliminar' } as const)[o.op]} ${o.model}`
    : o.kind === 'upload'
      ? 'Subir foto'
      : 'Borrar archivo';

function publish() {
  status = {
    online: navigator.onLine,
    pending: pendingCount(),
    syncing: flushing,
    failed: failedOps.filter((f) => flushable(f.op)).map((f) => ({ id: f.op.qid, text: describeOp(f.op), message: f.message })),
    syncedAt,
  };
  statusListeners.forEach((l) => l());
}
const notifyLocal = () => localListeners.forEach((l) => l());
const notifySync = () => syncListeners.forEach((l) => l());

const NET = /network|failed to fetch|load failed|fetch failed|timed? ?out|econn|enotfound|offline|socket|aborted|err_internet/i;
export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const x = e as { message?: unknown; name?: unknown; errors?: { message?: unknown }[] } | undefined;
  const text = [x?.message, x?.name, ...(x?.errors ?? []).map((er) => er?.message)].filter(Boolean).join(' ');
  return NET.test(text);
}

async function persistQueue(o: Op) {
  await dbPut('queue', o.qid, o);
}
const persistFailed = () => dbPut('kv', 'failed', failedOps);
const persistTmp = () => dbPut('kv', 'tmpMap', tmpMap);

async function init() {
  const [q, f, t] = await Promise.all([
    dbEntries<Op>('queue'),
    dbGet<Failed[]>('kv', 'failed'),
    dbGet<Record<string, string>>('kv', 'tmpMap'),
  ]);
  queue = q.map(([, v]) => v).sort((a, b) => a.qid - b.qid);
  failedOps = f ?? [];
  tmpMap = t ?? {};
  seq = queue.reduce((m, o) => Math.max(m, o.qid), 0);
  ready = true;
  publish();
  notifyLocal();
  // Si la sesión se identificó antes de que terminara de abrirse el almacenamiento local, la precarga se había saltado:
  // se hace aquí, al quedar listo, para que siempre se guarde la copia de los datos.
  if (navigator.onLine) void flushNow().then(() => (owner ? warmCache(true) : undefined));
}

const nextQid = () => {
  seq = Math.max(seq + 1, Date.now() * 1000);
  return seq;
};
const newTmp = () => `tmp_${crypto.randomUUID()}`;
const isTmp = (v: unknown) => typeof v === 'string' && v.startsWith('tmp_');
const hasTmp = (input: Row) => Object.values(input).some((v) => isTmp(v) && !tmpMap[v as string]);

// Reemplaza los ids temporales por los reales en todos los campos de texto.
const remap = (input: Row): Row => {
  const out: Row = {};
  for (const [k, v] of Object.entries(input)) out[k] = typeof v === 'string' && tmpMap[v] ? tmpMap[v] : v;
  return out;
};

// ───────────────────────── Caché de lecturas ─────────────────────────
const rowIndex = new Map<string, Row>();
const ck = (model: string, opts: unknown) => `${owner}|${model}|${JSON.stringify(opts ?? {})}`;
const allKey = (model: string) => `${owner}|${model}|__ALL__`; // copia completa del modelo (la deja la precarga)
const rowKey = (model: string, id: string) => `${owner}|row|${model}|${id}`;

async function cachePut(key: string, items: Row[], model: string) {
  items.forEach((r) => r.id && rowIndex.set(`${owner}|${model}|${r.id}`, r));
  await dbPut('cache', key, JSON.parse(JSON.stringify(items)));
  await dbPut('kv', `at|${key}`, Date.now());
}
async function cacheGet(key: string): Promise<Row[] | undefined> {
  return dbGet<Row[]>('cache', key);
}

// Lista para mostrar sin internet. Si esa consulta exacta nunca se hizo (por ejemplo, los comentarios de una solicitud
// que no se había abierto), se arma filtrando la copia completa del modelo o, a falta de ella, juntando lo guardado.
async function cachedList(model: string, key: string, filter?: unknown): Promise<Row[]> {
  const exact = await cacheGet(key);
  const all = await dbGet<Row[]>('cache', allKey(model));
  if (exact && all) {
    // Se usa la copia más reciente de las dos.
    const [tExact, tAll] = await Promise.all([dbGet<number>('kv', `at|${key}`), dbGet<number>('kv', `at|${allKey(model)}`)]);
    return (tAll ?? 0) > (tExact ?? 0) ? all.filter((r) => matches(r, filter)) : exact;
  }
  if (exact) return exact;
  if (all) return all.filter((r) => matches(r, filter));
  const seen = new Map<string, Row>();
  for (const [k, v] of await dbEntries<unknown>('cache')) {
    if (typeof k === 'string' && k.startsWith(`${owner}|${model}|`) && Array.isArray(v)) {
      for (const r of v as Row[]) {
        if (!r.id) continue;
        const prev = seen.get(r.id);
        if (!prev || String(r.updatedAt ?? '') >= String(prev.updatedAt ?? '')) seen.set(r.id, r);
      }
    }
  }
  return [...seen.values()].filter((r) => matches(r, filter));
}
async function findCachedRow(model: string, id: string): Promise<Row | undefined> {
  const hit = rowIndex.get(`${owner}|${model}|${id}`);
  if (hit) return hit;
  const single = await dbGet<Row>('cache', rowKey(model, id));
  if (single) return single;
  for (const [k, v] of await dbEntries<unknown>('cache')) {
    if (typeof k === 'string' && k.startsWith(`${owner}|${model}|`) && Array.isArray(v)) {
      const f = (v as Row[]).find((r) => r.id === id);
      if (f) return f;
    }
  }
  return undefined;
}

// Filtros de Amplify (eq, ne, contains, and, or, not…) para los registros pendientes.
function matches(item: Row, f: unknown): boolean {
  if (!f || typeof f !== 'object') return true;
  return Object.entries(f as Record<string, unknown>).every(([k, v]) => {
    if (k === 'and') return (v as unknown[]).every((x) => matches(item, x));
    if (k === 'or') return (v as unknown[]).some((x) => matches(item, x));
    if (k === 'not') return !matches(item, v);
    const val = item[k];
    return Object.entries((v ?? {}) as Record<string, unknown>).every(([op, arg]) => {
      switch (op) {
        case 'eq':
          return val === arg;
        case 'ne':
          return val !== arg;
        case 'contains':
          return String(val ?? '').includes(String(arg));
        case 'notContains':
          return !String(val ?? '').includes(String(arg));
        case 'beginsWith':
          return String(val ?? '').startsWith(String(arg));
        case 'in':
          return Array.isArray(arg) && arg.includes(val);
        case 'gt':
          return (val as number) > (arg as number);
        case 'ge':
          return (val as number) >= (arg as number);
        case 'lt':
          return (val as number) < (arg as number);
        case 'le':
          return (val as number) <= (arg as number);
        default:
          return true;
      }
    });
  });
}

// Aplica sobre la lista del servidor los cambios que aún están en la cola.
function applyOverlay(model: string, items: Row[], filter?: unknown, includeCreates = true): Row[] {
  const ops = queue.filter((o): o is Extract<Op, { kind: 'model' }> => o.kind === 'model' && o.model === model && flushable(o));
  if (!ops.length) return items;
  let list = [...items];
  for (const o of ops) {
    const id = (o.input.id as string | undefined) ?? '';
    if (o.op === 'create') {
      if (includeCreates && !list.some((r) => r.id === id) && matches(o.input, filter)) {
        const stamp = new Date(o.at).toISOString();
        list.push({ createdAt: stamp, updatedAt: stamp, ...o.input, __pending: true });
      }
    } else if (o.op === 'update') {
      list = list.map((r) => (r.id === id ? { ...r, ...o.input, __pending: true } : r)).filter((r) => r.id !== id || matches(r, filter));
    } else {
      list = list.filter((r) => r.id !== id);
    }
  }
  return list;
}

// ───────────────────────── Escrituras ─────────────────────────
const pick = (options: unknown) => {
  const o = options as { authMode?: string; selectionSet?: string[] } | undefined;
  const out: { authMode?: string; selectionSet?: string[] } = {};
  if (o?.authMode) out.authMode = o.authMode;
  if (Array.isArray(o?.selectionSet)) out.selectionSet = o.selectionSet;
  return Object.keys(out).length ? out : undefined;
};

async function enqueue(model: string, op: 'create' | 'update' | 'delete', input: Row, options: unknown) {
  const tmpId = op === 'create' && !input.id ? newTmp() : undefined;
  const stored: Row = tmpId ? { ...input, id: tmpId } : { ...input };
  const o: Op = { qid: nextQid(), kind: 'model', model, op, input: stored, tmpId, options: pick(options), owner, at: Date.now() };
  queue.push(o);
  await persistQueue(o);
  publish();
  notifyLocal();
  const now = new Date().toISOString();
  const base = op === 'create' ? { createdAt: now } : (await findCachedRow(model, String(stored.id))) ?? {};
  return { data: { ...base, ...stored, updatedAt: now }, errors: undefined, extensions: { queued: true } };
}

async function mutate(model: string, op: 'create' | 'update' | 'delete', input: Row, options: unknown, call: (i: Row, o?: unknown) => Promise<{ errors?: unknown[] } & Record<string, unknown>>) {
  const blocked = pendingCount() > 0 || flushing || hasTmp(input);
  if (navigator.onLine && !blocked) {
    try {
      const res = await call(input, options);
      if (!(res?.errors?.length && isNetworkError({ errors: res.errors }))) return res;
    } catch (e) {
      if (!isNetworkError(e)) throw e;
    }
  }
  return enqueue(model, op, input, options);
}

// ───────────────────────── Subida de la cola ─────────────────────────
async function fail(o: Op, message: string) {
  queue = queue.filter((x) => x.qid !== o.qid);
  await dbDel('queue', o.qid);
  failedOps.push({ op: o, message });
  await persistFailed();
}
const done = async (o: Op) => {
  queue = queue.filter((x) => x.qid !== o.qid);
  await dbDel('queue', o.qid);
};

type RealModels = Record<string, Record<string, (...a: unknown[]) => Promise<{ data?: Row | Row[] | null; errors?: { message?: string }[]; nextToken?: string | null }>>>;
let realClient: unknown = null;
const getRealModels = (): RealModels | null => {
  try {
    return (realClient as { models?: RealModels } | null)?.models ?? null;
  } catch {
    return null; // Amplify aún no está configurado
  }
};

async function runOp(o: Op): Promise<'ok' | 'retry' | 'failed'> {
  try {
    if (o.kind === 'upload') {
      const blob = await dbGet<Blob>('blobs', o.blobKey);
      if (blob) await uploadData({ path: o.path, data: blob, options: { contentType: o.contentType } }).result;
      await dbDel('blobs', o.blobKey);
      revokeLocal(o.path);
      await done(o);
      return 'ok';
    }
    if (o.kind === 'removeFile') {
      await s3remove({ path: o.path }).catch((e) => {
        if (isNetworkError(e)) throw e;
      });
      await done(o);
      return 'ok';
    }
    const input = remap(o.input);
    if ((o.op === 'update' || o.op === 'delete') && isTmp(input.id)) {
      await fail(o, 'El registro nuevo del que depende no se pudo subir.');
      return 'failed';
    }
    const payload: Row = { ...input };
    if (o.op === 'create' && o.tmpId) delete payload.id;
    const models = getRealModels();
    if (!models) return 'retry';
    const fn = models[o.model]?.[o.op];
    if (!fn) {
      await fail(o, 'Modelo desconocido.');
      return 'failed';
    }
    // Invitados: si el acceso de invitado de Cognito no tiene permiso, se prueba con la clave de API (igual que al enviar con internet).
    const attempt = async (opts: unknown) => {
      try {
        return await fn(payload, opts);
      } catch (e) {
        if (isNetworkError(e)) throw e;
        const errs = (e as { errors?: { message?: string }[] })?.errors;
        return { errors: errs?.length ? errs : [{ message: e instanceof Error ? e.message : String(e) }] } as Awaited<ReturnType<typeof fn>>;
      }
    };
    let res = await attempt(o.options);
    if (
      res.errors?.length &&
      o.options?.authMode === 'identityPool' &&
      !isNetworkError({ errors: res.errors }) &&
      /unauthorized|not authorized|permission|denied|forbidden|identity/i.test(res.errors[0]?.message ?? '')
    ) {
      res = await attempt({ ...o.options, authMode: 'apiKey' });
    }
    if (res.errors?.length) {
      const msg = res.errors[0]?.message ?? 'Error desconocido';
      if (isNetworkError({ errors: res.errors })) return 'retry';
      // Borrar algo que ya no existe cuenta como hecho.
      if (o.op === 'delete' && /not found|does not exist|no existe/i.test(msg)) {
        await done(o);
        return 'ok';
      }
      await fail(o, msg);
      return 'failed';
    }
    const created = res.data as Row | null | undefined;
    if (o.tmpId && created?.id) {
      tmpMap[o.tmpId] = String(created.id);
      await persistTmp();
    }
    await done(o);
    return 'ok';
  } catch (e) {
    if (isNetworkError(e)) return 'retry';
    const msg = (e as { errors?: { message?: string }[] })?.errors?.[0]?.message ?? (e instanceof Error ? e.message : String(e));
    await fail(o, msg);
    return 'failed';
  }
}

export async function flushNow(): Promise<void> {
  if (!ready || flushing || !navigator.onLine) return;
  flushing = true;
  publish();
  let any = false;
  try {
    for (;;) {
      const o = queue.find(flushable);
      if (!o) break;
      const r = await runOp(o);
      if (r === 'retry') break;
      any = true;
      publish();
    }
  } finally {
    flushing = false;
    if (any) syncedAt = Date.now();
    if (queue.every((o) => !flushable(o))) {
      // Ya no quedan ids temporales en uso.
      tmpMap = {};
      void persistTmp();
    }
    publish();
    if (any) notifySync();
  }
}

// ───────────────────────── Precarga para trabajar sin internet ─────────────────────────
// Con internet, baja una copia completa de cada tabla para que TODAS las pantallas (incluidas las que aún no se han abierto
// y los detalles de cada solicitud) funcionen luego sin conexión. Lo que el usuario no puede leer se omite.
const WARM_MODELS = [
  'Ticket', 'Comment', 'InternalNote', 'Quote', 'QuoteResponse', 'Notice', 'Photo', 'Invoice', 'WorkOrder', 'ServiceItem',
  'RemoteAccess', 'GuestQuote', 'ServiceSignature', 'BankAccount', 'TechStatus', 'Preinspection', 'Equipment', 'EquipmentPhoto',
  'ChatMessage', 'DailyIncome',
];
let warming = false;
let lastWarm = 0;
export async function warmCache(force = false): Promise<void> {
  if (!ready || warming || !navigator.onLine || !owner) return;
  if (!force && Date.now() - lastWarm < 15 * 60_000) return;
  const models = getRealModels();
  if (!models) return;
  warming = true;
  try {
    for (const name of WARM_MODELS) {
      if (!navigator.onLine) return;
      const m = models[name];
      if (!m?.list) continue;
      const items: Row[] = [];
      let token: string | null | undefined;
      let ok = true;
      do {
        let res: Awaited<ReturnType<typeof m.list>>;
        try {
          res = await m.list({ limit: 1000, nextToken: token });
        } catch {
          ok = false;
          break;
        }
        if (res.errors?.length) {
          ok = false;
          break;
        }
        items.push(...((res.data as Row[] | null | undefined) ?? []));
        token = res.nextToken;
      } while (token);
      if (ok) await cachePut(allKey(name), items, name);
    }
    lastWarm = Date.now();
  } finally {
    warming = false;
  }
}

export async function retryFailed() {
  const mine = failedOps.filter((f) => flushable(f.op));
  failedOps = failedOps.filter((f) => !flushable(f.op));
  for (const f of mine) {
    queue.push(f.op);
    await persistQueue(f.op);
  }
  queue.sort((a, b) => a.qid - b.qid);
  await persistFailed();
  publish();
  notifyLocal();
  void flushNow();
}
export async function discardFailed() {
  failedOps = failedOps.filter((f) => !flushable(f.op));
  await persistFailed();
  publish();
}

// ───────────────────────── Fotos y archivos ─────────────────────────
const localUrls = new Map<string, string>();
const revokeLocal = (path: string) => {
  const u = localUrls.get(path);
  if (u) URL.revokeObjectURL(u);
  localUrls.delete(path);
};

// Sube un archivo; sin conexión lo guarda y lo sube cuando vuelva el internet. Devuelve si quedó en cola.
export async function uploadFile(path: string, blob: Blob, contentType = 'image/jpeg'): Promise<'uploaded' | 'queued'> {
  if (navigator.onLine && pendingCount() === 0 && !flushing) {
    try {
      await uploadData({ path, data: blob, options: { contentType } }).result;
      return 'uploaded';
    } catch (e) {
      if (!isNetworkError(e)) throw e;
    }
  }
  const qid = nextQid();
  await dbPut('blobs', qid, blob);
  const o: Op = { qid, kind: 'upload', path, contentType, blobKey: qid, owner, at: Date.now() };
  queue.push(o);
  await persistQueue(o);
  localUrls.set(path, URL.createObjectURL(blob));
  publish();
  notifyLocal();
  return 'queued';
}

export async function removeFile(path: string): Promise<void> {
  void forgetFile(path);
  if (localUrls.has(path)) {
    // Aún no se había subido: se quita de la cola.
    const up = queue.find((o) => o.kind === 'upload' && o.path === path);
    if (up) {
      await done(up);
      if (up.kind === 'upload') await dbDel('blobs', up.blobKey);
    }
    revokeLocal(path);
    publish();
    return;
  }
  if (navigator.onLine && pendingCount() === 0 && !flushing) {
    try {
      await s3remove({ path });
      return;
    } catch (e) {
      if (!isNetworkError(e)) throw e;
    }
  }
  const o: Op = { qid: nextQid(), kind: 'removeFile', path, owner, at: Date.now() };
  queue.push(o);
  await persistQueue(o);
  publish();
}

// Fotos ya vistas: se guardan en el dispositivo (las más recientes) para verlas también sin internet.
const FILE_MAX = 200;
const fileObjUrls = new Map<string, string>();
const objUrl = (path: string, blob: Blob) => {
  const u = URL.createObjectURL(blob);
  fileObjUrls.set(path, u);
  return u;
};
async function rememberFile(path: string, blob: Blob) {
  await dbPut('files', path, blob);
  const idx = (await dbGet<Record<string, number>>('kv', 'filesIdx')) ?? {};
  idx[path] = Date.now();
  const old = Object.entries(idx).sort((a, b) => a[1] - b[1]);
  while (old.length > FILE_MAX) {
    const [p] = old.shift()!;
    delete idx[p];
    await dbDel('files', p);
  }
  await dbPut('kv', 'filesIdx', idx);
}
async function forgetFile(path: string) {
  const u = fileObjUrls.get(path);
  if (u) URL.revokeObjectURL(u);
  fileObjUrls.delete(path);
  await dbDel('files', path);
  const idx = (await dbGet<Record<string, number>>('kv', 'filesIdx')) ?? {};
  if (path in idx) {
    delete idx[path];
    await dbPut('kv', 'filesIdx', idx);
  }
}

// Dirección para mostrar una foto: la copia local si aún no se subió o ya se vio, o la firmada de Storage.
export async function fileUrl(path: string, expiresIn = 3600): Promise<string> {
  const local = localUrls.get(path);
  if (local) return local;
  const known = fileObjUrls.get(path);
  if (known) return known;
  const saved = await dbGet<Blob>('files', path);
  if (saved) return objUrl(path, saved);
  if (!navigator.onLine) throw new Error('Esta foto todavía no se ha descargado en este dispositivo.');
  const url = (await getUrl({ path, options: { expiresIn } })).url.toString();
  try {
    const res = await fetch(url);
    if (res.ok) {
      const blob = await res.blob();
      void rememberFile(path, blob);
      return objUrl(path, blob);
    }
  } catch {
    /* si no se puede guardar, se usa la dirección firmada como antes */
  }
  return url;
}

// ───────────────────────── Envoltorio del cliente de datos ─────────────────────────
const wrapModel = (name: string, real: Record<string, unknown>) =>
  new Proxy(real, {
    get(target, prop) {
      const orig = Reflect.get(target, prop) as unknown;
      if (typeof orig !== 'function') return orig;
      const fn = orig.bind(target) as (...a: unknown[]) => unknown;
      if (prop === 'create' || prop === 'update' || prop === 'delete') {
        return (input: Row, options?: unknown) => mutate(name, prop, input, options, fn as never);
      }
      if (prop === 'get') return (key: Row, options?: unknown) => getRow(name, key, options, fn as never);
      if (prop === 'list') return (opts?: Row) => listRows(name, opts, fn as never);
      if (prop === 'observeQuery') return (opts?: Row) => observe(name, opts, fn as never);
      return fn;
    },
  });

async function listRows(model: string, opts: Row | undefined, call: (o?: Row) => Promise<{ data?: Row[]; errors?: { message?: string }[]; nextToken?: string | null }>) {
  const key = ck(model, opts);
  if (navigator.onLine) {
    try {
      const res = await call(opts);
      if (!res.errors?.length) {
        if (!opts?.nextToken && !res.nextToken) await cachePut(key, res.data ?? [], model);
        return { ...res, data: applyOverlay(model, res.data ?? [], opts?.filter, !res.nextToken) };
      }
      if (!isNetworkError({ errors: res.errors })) return res;
    } catch (e) {
      if (!isNetworkError(e)) throw e;
    }
  }
  const cached = await cachedList(model, key, opts?.filter);
  return { data: applyOverlay(model, cached, opts?.filter), errors: undefined, nextToken: null };
}

async function getRow(model: string, keyObj: Row, options: unknown, call: (k: Row, o?: unknown) => Promise<{ data?: Row | null; errors?: { message?: string }[] }>) {
  const id = String(keyObj.id ?? '');
  if (navigator.onLine && !isTmp(id)) {
    try {
      const res = await call(keyObj, options);
      if (!res.errors?.length) {
        if (res.data) {
          rowIndex.set(`${owner}|${model}|${id}`, res.data);
          await dbPut('cache', rowKey(model, id), JSON.parse(JSON.stringify(res.data)));
        }
        const merged = res.data ? applyOverlay(model, [res.data], undefined, false)[0] : null;
        return { ...res, data: merged ?? null };
      }
      if (!isNetworkError({ errors: res.errors })) return res;
    } catch (e) {
      if (!isNetworkError(e)) throw e;
    }
  }
  const row = await findCachedRow(model, id);
  const pending = queue.find((o) => o.kind === 'model' && o.model === model && o.op === 'create' && o.input.id === id);
  const base = row ?? (pending && pending.kind === 'model' ? { ...pending.input } : undefined);
  const merged = base ? applyOverlay(model, [base], undefined, false)[0] : undefined;
  return { data: merged ?? null, errors: undefined };
}

type Observer = { next?: (v: { items: Row[]; isSynced: boolean }) => void; error?: (e: unknown) => void } | ((v: { items: Row[]; isSynced: boolean }) => void);

function observe(model: string, opts: Row | undefined, call: (o?: Row) => { subscribe: (o: unknown) => { unsubscribe: () => void } }) {
  return {
    subscribe(observer: Observer) {
      const obs = typeof observer === 'function' ? { next: observer } : observer ?? {};
      const key = ck(model, opts);
      let inner: { unsubscribe: () => void } | undefined;
      let raw: Row[] = [];
      let closed = false;
      let retry: number | undefined;

      const out = (isSynced = true) => {
        if (!closed) obs.next?.({ items: applyOverlay(model, raw, opts?.filter), isSynced });
      };
      const fromCache = async () => {
        raw = await cachedList(model, key, opts?.filter);
        out(true);
      };
      const stop = () => {
        inner?.unsubscribe();
        inner = undefined;
        window.clearTimeout(retry);
      };
      const start = () => {
        stop();
        if (closed) return;
        if (!navigator.onLine) {
          void fromCache();
          return;
        }
        inner = call(opts).subscribe({
          next: ({ items, isSynced }: { items: Row[]; isSynced: boolean }) => {
            raw = items;
            if (isSynced) void cachePut(key, items, model);
            out(isSynced);
          },
          error: (e: unknown) => {
            if (isNetworkError(e)) {
              void fromCache();
              retry = window.setTimeout(start, 15_000);
            } else obs.error?.(e);
          },
        });
      };

      const onLocal = () => out(true);
      localListeners.add(onLocal);
      syncListeners.add(start);
      start();

      return {
        get closed() {
          return closed;
        },
        unsubscribe() {
          closed = true;
          stop();
          localListeners.delete(onLocal);
          syncListeners.delete(start);
        },
      };
    },
  };
}

// Importante: no se toca `real.models` al importar este archivo, porque Amplify todavía no está configurado en ese momento.
// Los modelos se piden recién cuando la app los usa por primera vez.
export function wrapClient<T>(real: T): T {
  realClient = real;
  let models: unknown;
  const getModels = () => {
    if (!models) {
      const raw = (real as unknown as { models: Record<string, Record<string, unknown>> }).models;
      models = new Proxy(raw, {
        get(target, prop) {
          const m = Reflect.get(target, prop) as Record<string, unknown> | undefined;
          return typeof prop === 'string' && m && typeof m === 'object' ? wrapModel(prop, m) : m;
        },
      });
    }
    return models;
  };
  return new Proxy(real as object, {
    get(target, prop) {
      return prop === 'models' ? getModels() : Reflect.get(target, prop);
    },
  }) as T;
}

// ───────────────────────── Usuario, sesión y arranque ─────────────────────────
export function setOfflineOwner(email: string) {
  owner = email;
  publish();
  notifyLocal();
  if (navigator.onLine) void flushNow().then(() => (email ? warmCache(true) : undefined));
}

// Identidad guardada para poder abrir la app sin internet.
const ME_KEY = 'soporte_me_cache';
export type MeCache = { email: string; name: string; hasTech: boolean };
export const saveMeCache = (m: MeCache) => {
  try {
    localStorage.setItem(ME_KEY, JSON.stringify(m));
  } catch {
    /* sin almacenamiento */
  }
};
export const loadMeCache = (): MeCache | null => {
  try {
    const v = JSON.parse(localStorage.getItem(ME_KEY) ?? 'null') as MeCache | null;
    return v && typeof v.email === 'string' && v.email ? v : null;
  } catch {
    return null;
  }
};

async function clearReadCache() {
  rowIndex.clear();
  await dbClear('cache');
  await dbClear('files');
  await dbDel('kv', 'filesIdx');
  try {
    localStorage.removeItem(ME_KEY);
  } catch {
    /* sin almacenamiento */
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', async () => {
    publish();
    await flushNow();
    notifySync();
    void warmCache(true);
  });
  window.addEventListener('offline', () => publish());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flushNow();
  });
  window.setInterval(() => {
    if (navigator.onLine && queue.some(flushable)) void flushNow();
    else publish();
    if (document.visibilityState === 'visible') void warmCache();
  }, 20_000);
  // Al cerrar sesión se borra lo guardado para lectura (los cambios pendientes siguen de su dueño y se suben cuando vuelva a entrar).
  Hub.listen('auth', ({ payload }) => {
    if (payload.event === 'signedOut') void clearReadCache();
  });
  void init();
}

// ───────────────────────── Hook para la interfaz ─────────────────────────
const subscribe = (l: () => void) => {
  statusListeners.add(l);
  return () => statusListeners.delete(l);
};
export const useOfflineStatus = () => useSyncExternalStore(subscribe, () => status, () => status);
