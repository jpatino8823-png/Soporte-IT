/**
 * Almacén local (reemplaza a DynamoDB y S3 de AWS Amplify).
 *  - Filas: se guardan en IndexedDB (una entrada por modelo) y se mantienen en memoria.
 *  - Archivos (fotos, programas, XML): Blobs en IndexedDB.
 *  - Si el navegador bloquea IndexedDB (por ejemplo dentro de un iframe), se usa localStorage y, en último caso, solo memoria.
 */
export type Row = Record<string, any> & { id: string };

const DB_NAME = 'soporte-local';
const rowsMem = new Map<string, Row[]>();
const filesMem = new Map<string, { blob: Blob; at: number }>();
let db: IDBDatabase | null = null;
let ready: Promise<void> | null = null;

const idbReq = <T,>(r: IDBRequest<T>) =>
  new Promise<T>((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

const openDb = () =>
  new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('rows');
        req.result.createObjectStore('files');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

const lsGet = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const lsSet = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* sin almacenamiento */
  }
};

/** Se llama una vez antes de pintar la app. */
export function initDb(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      db = cloudMode ? null : await openDb();
      if (cloudMode) return;
      if (db) {
        const tx = db.transaction(['rows', 'files'], 'readonly');
        const rows = tx.objectStore('rows');
        const keys = (await idbReq(rows.getAllKeys())) as string[];
        const vals = (await idbReq(rows.getAll())) as Row[][];
        keys.forEach((k, i) => rowsMem.set(String(k), vals[i] ?? []));
        const files = tx.objectStore('files');
        const fkeys = (await idbReq(files.getAllKeys())) as string[];
        const fvals = (await idbReq(files.getAll())) as { blob: Blob; at: number }[];
        fkeys.forEach((k, i) => filesMem.set(String(k), fvals[i]));
      } else {
        try {
          const all = JSON.parse(lsGet('soporte_local_rows') ?? '{}') as Record<string, Row[]>;
          Object.entries(all).forEach(([k, v]) => rowsMem.set(k, v));
        } catch {
          /* vacío */
        }
      }
    })().catch(() => undefined);
  }
  return ready;
}

/** Modo nube: las filas vienen de Firestore y no se guardan en IndexedDB. */
let cloudMode = false;
export const setCloudMode = (v: boolean) => {
  cloudMode = v;
};
/** Reemplaza las filas en memoria sin persistirlas (lo usa la sincronización con Firestore). */
export function setRowsMem(model: string, rows: Row[]) {
  rowsMem.set(model, rows);
}

const timers = new Map<string, number>();
function persistModel(model: string) {
  if (cloudMode) return;
  window.clearTimeout(timers.get(model));
  timers.set(
    model,
    window.setTimeout(() => {
      const rows = rowsMem.get(model) ?? [];
      if (db) {
        try {
          db.transaction('rows', 'readwrite').objectStore('rows').put(rows, model);
        } catch {
          /* se conserva en memoria */
        }
      } else {
        const all: Record<string, Row[]> = {};
        rowsMem.forEach((v, k) => (all[k] = v));
        lsSet('soporte_local_rows', JSON.stringify(all));
      }
    }, 80),
  );
}

export const getRows = (model: string): Row[] => rowsMem.get(model) ?? [];
export function setRows(model: string, rows: Row[]) {
  rowsMem.set(model, rows);
  persistModel(model);
}

// ── Archivos ──
export async function putFile(path: string, blob: Blob) {
  const rec = { blob, at: Date.now() };
  filesMem.set(path, rec);
  if (db) {
    try {
      db.transaction('files', 'readwrite').objectStore('files').put(rec, path);
    } catch {
      /* se conserva en memoria */
    }
  }
}
export const getFile = (path: string) => filesMem.get(path);
export async function delFile(path: string) {
  filesMem.delete(path);
  if (db) {
    try {
      db.transaction('files', 'readwrite').objectStore('files').delete(path);
    } catch {
      /* nada */
    }
  }
}
export const listFiles = (prefix: string) =>
  [...filesMem.entries()].filter(([p]) => p.startsWith(prefix)).map(([path, v]) => ({ path, size: v.blob.size, lastModified: new Date(v.at) }));

// ── Pequeños valores (sesión, usuarios) ──
export const kvGet = <T,>(k: string, fallback: T): T => {
  try {
    const v = lsGet(`soporte_local_${k}`);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};
export const kvSet = (k: string, v: unknown) => lsSet(`soporte_local_${k}`, JSON.stringify(v));
