/**
 * Cliente de datos local: imita la parte de `generateClient()` de AWS Amplify que usa la app
 * (models.X.list / get / create / update / delete / observeQuery / onCreate / onUpdate / onDelete, queries y mutations).
 * Los datos viven en este navegador (IndexedDB).
 */
import { getRows, setRows, type Row } from './db';
import { currentUser, adminListUsers, adminUpdateUser, onSessionChange } from './auth';
import { cloudEnabled, ensureSync, fs, OWNER_FIELD, PUBLIC_READ, SIGNED_IN_READ, setSyncHandler, stopAllSync, TICKET_OWNER } from './cloud';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';

type Opts = { filter?: any; limit?: number; nextToken?: string | null; authMode?: string; selectionSet?: string[] };

// Quién puede LEER qué (equivale a las reglas de autorización del esquema de Amplify).

const isTech = () => !!currentUser()?.groups.includes('Tecnicos');

function visible(model: string, r: Row): boolean {
  if (PUBLIC_READ.has(model)) return true;
  const u = currentUser();
  if (!u) return false;
  if (u.groups.includes('Tecnicos')) return true;
  if (SIGNED_IN_READ.has(model)) return true;
  if (OWNER_FIELD.has(model)) return r.owner === u.sub;
  if (TICKET_OWNER.has(model)) return r.ticketOwner === u.sub;
  return false;
}

// ── Filtros (eq, ne, contains, beginsWith, gt, lt, ge, le, between, and, or, not) ──
function cmp(v: any, cond: any): boolean {
  if (cond === null || typeof cond !== 'object') return v === cond;
  return Object.entries(cond).every(([op, x]: [string, any]) => {
    switch (op) {
      case 'eq': return v === x;
      case 'ne': return v !== x;
      case 'gt': return v > x;
      case 'ge': return v >= x;
      case 'lt': return v < x;
      case 'le': return v <= x;
      case 'between': return Array.isArray(x) && v >= x[0] && v <= x[1];
      case 'beginsWith': return typeof v === 'string' && v.startsWith(x);
      case 'contains': return Array.isArray(v) ? v.includes(x) : typeof v === 'string' && v.includes(x);
      case 'notContains': return Array.isArray(v) ? !v.includes(x) : !(typeof v === 'string' && v.includes(x));
      case 'attributeExists': return x ? v != null : v == null;
      default: return true;
    }
  });
}
function matches(r: Row, f: any): boolean {
  if (!f) return true;
  return Object.entries(f).every(([k, c]: [string, any]) => {
    if (k === 'and') return (c as any[]).every((x) => matches(r, x));
    if (k === 'or') return (c as any[]).some((x) => matches(r, x));
    if (k === 'not') return !matches(r, c);
    return cmp(r[k], c);
  });
}

const clone = <T,>(x: T): T => (typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x)));

// ── Avisos de cambios ──
type Change = { model: string; kind: 'create' | 'update' | 'delete' | 'sync'; row: Row };
const changeListeners = new Set<(c: Change) => void>();
const emitChange = (c: Change) => changeListeners.forEach((l) => l(c));
// Al iniciar o cerrar sesión, lo que cada usuario puede ver cambia: se vuelven a pintar las listas.
const sessionTick = new Set<() => void>();
onSessionChange(() => {
  if (cloudEnabled) stopAllSync();
  sessionTick.forEach((l) => l());
});
// Cambios que llegan de Firestore (de este u otros dispositivos).
if (cloudEnabled) {
  setSyncHandler((model, events) => {
    events.forEach((e) => emitChange({ model, kind: e.kind, row: e.row }));
    if (!events.length) emitChange({ model, kind: 'sync', row: { id: '' } });
  });
}
const sanitize = (r: Row) => JSON.parse(JSON.stringify(r));
const sync = (model: string) => (cloudEnabled ? ensureSync(model, currentUser()) : Promise.resolve());

const nowIso = () => new Date().toISOString();
const ok = <T,>(data: T) => ({ data, errors: undefined as undefined | { message: string }[] });
const fail = (message: string) => ({ data: null as any, errors: [{ message }] });

function modelApi(model: string) {
  const all = () => getRows(model);

  const select = (rows: Row[], o?: Opts) => rows.filter((r) => visible(model, r) && matches(r, o?.filter)).map(clone);

  return {
    async list(o?: Opts) {
      await sync(model);
      const rows = select(all(), o);
      const limit = o?.limit && o.limit > 0 ? o.limit : rows.length;
      const start = o?.nextToken ? Number(o.nextToken) || 0 : 0;
      const page = rows.slice(start, start + limit);
      const next = start + limit < rows.length ? String(start + limit) : null;
      return { ...ok(page), nextToken: next };
    },
    async get(key: { id: string }, _o?: Opts) {
      await sync(model);
      const r = all().find((x) => x.id === key.id);
      return ok(r && visible(model, r) ? clone(r) : null);
    },
    async create(input: Record<string, any>, _o?: Opts) {
      const u = currentUser();
      if (!u && !(model === 'GuestQuote' || model === 'GuestRequest')) return fail('Debes iniciar sesión.');
      const t = nowIso();
      const row: Row = { ...clone(input), id: input.id ?? crypto.randomUUID(), createdAt: input.createdAt ?? t, updatedAt: input.updatedAt ?? t }; // createdAt/updatedAt solo vienen de la sincronización con AWS
      if (OWNER_FIELD.has(model) && !row.owner && u) row.owner = u.sub;
      if (cloudEnabled) {
        try {
          await setDoc(doc(fs, model, row.id), sanitize(row));
        } catch (e) {
          return fail(e instanceof Error ? e.message : 'No se pudo guardar.');
        }
        return ok(clone(row));
      }
      if (all().some((x) => x.id === row.id)) return fail('Ya existe un registro con ese id.');
      setRows(model, [...all(), row]);
      emitChange({ model, kind: 'create', row });
      return ok(clone(row));
    },
    async update(input: Record<string, any>, _o?: Opts) {
      const cur = all().find((x) => x.id === input.id);
      if (!cur || !visible(model, cur)) return fail('No se encontró el registro.');
      const row: Row = { ...cur };
      for (const [k, v] of Object.entries(clone(input))) {
        if (v !== undefined) row[k] = v;
      }
      row.updatedAt = input.updatedAt ?? nowIso();
      if (cloudEnabled) {
        try {
          await setDoc(doc(fs, model, row.id), sanitize(row), { merge: true });
        } catch (e) {
          return fail(e instanceof Error ? e.message : 'No se pudo guardar.');
        }
        return ok(clone(row));
      }
      setRows(model, all().map((x) => (x.id === row.id ? row : x)));
      emitChange({ model, kind: 'update', row });
      return ok(clone(row));
    },
    async delete(input: { id: string }, _o?: Opts) {
      const cur = all().find((x) => x.id === input.id);
      if (!cur) return fail('No se encontró el registro.');
      if (cloudEnabled) {
        try {
          await deleteDoc(doc(fs, model, input.id));
        } catch (e) {
          return fail(e instanceof Error ? e.message : 'No se pudo borrar.');
        }
        return ok(clone(cur));
      }
      setRows(model, all().filter((x) => x.id !== input.id));
      emitChange({ model, kind: 'delete', row: cur });
      return ok(clone(cur));
    },
    observeQuery(o?: Opts) {
      return {
        subscribe(observer: any) {
          const obs = typeof observer === 'function' ? { next: observer } : observer ?? {};
          let closed = false;
          const push = () => {
            if (closed) return;
            if (cloudEnabled) void ensureSync(model, currentUser()); // reanuda la lectura tras un cambio de sesión
            obs.next?.({ items: select(all(), o), isSynced: true });
          };
          const onChange = (c: Change) => c.model === model && push();
          changeListeners.add(onChange);
          sessionTick.add(push);
          if (cloudEnabled) void sync(model).then(push);
          else queueMicrotask(push);
          return {
            get closed() { return closed; },
            unsubscribe() {
              closed = true;
              changeListeners.delete(onChange);
              sessionTick.delete(push);
            },
          };
        },
      };
    },
    ...(['onCreate', 'onUpdate', 'onDelete'] as const).reduce((acc, name) => {
      const kind = name === 'onCreate' ? 'create' : name === 'onUpdate' ? 'update' : 'delete';
      (acc as any)[name] = (o?: Opts) => ({
        subscribe(observer: any) {
          const obs = typeof observer === 'function' ? { next: observer } : observer ?? {};
          const l = (c: Change) => {
            if (c.model === model && c.kind === kind && visible(model, c.row) && matches(c.row, o?.filter)) obs.next?.(clone(c.row));
          };
          changeListeners.add(l);
          void sync(model);
          return { unsubscribe: () => changeListeners.delete(l) };
        },
      });
      return acc;
    }, {} as Record<string, any>),
  };
}

/** Avisa cuando cambian los datos (los respaldos automáticos a Google Drive se programan con esto). Devuelve la función para dejar de escuchar. */
export function onDataChange(fn: () => void): () => void {
  const l = () => fn();
  changeListeners.add(l);
  return () => changeListeners.delete(l);
}

/**
 * Restaura filas de un respaldo conservando sus ids y fechas originales.
 * Con Firebase las escribe en Firestore (mezcla con lo existente); sin Firebase, las mezcla en el almacén local.
 * Devuelve cuántas se escribieron y cuántas fallaron (por ejemplo, por reglas de seguridad).
 */
export async function restoreRows(model: string, rows: Row[]): Promise<{ ok: number; failed: number }> {
  let ok = 0;
  let failed = 0;
  if (cloudEnabled) {
    for (const r of rows) {
      if (!r || typeof r.id !== 'string' || !r.id) { failed++; continue; }
      try {
        await setDoc(doc(fs, model, r.id), sanitize(r), { merge: true });
        ok++;
      } catch {
        failed++;
      }
    }
    return { ok, failed };
  }
  const cur = new Map(getRows(model).map((x) => [x.id, x] as [string, Row]));
  for (const r of rows) {
    if (!r || typeof r.id !== 'string' || !r.id) { failed++; continue; }
    cur.set(r.id, { ...(cur.get(r.id) ?? {}), ...r });
    ok++;
  }
  setRows(model, [...cur.values()]);
  emitChange({ model, kind: 'sync', row: { id: '' } });
  return { ok, failed };
}

// ── Funciones del servidor (en AWS eran funciones Lambda) ──
const queries = {
  async listClients() {
    if (!isTech()) return ok(JSON.stringify({ ok: false, error: 'Solo el técnico puede ver los usuarios.' }));
    try {
      const users = await adminListUsers();
      const clients = users
        .map((u) => ({ username: u.sub, email: u.email, name: u.name, createdAt: u.createdAt, status: 'CONFIRMED', enabled: u.enabled, isTech: u.groups.includes('Tecnicos') }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return ok(JSON.stringify({ ok: true, clients }));
    } catch (e) {
      return ok(JSON.stringify({ ok: false, error: e instanceof Error ? e.message : 'No se pudo leer la lista.' }));
    }
  },
  async deployStatus() {
    return ok(JSON.stringify({ ok: true, status: 'NONE' })); // no hay despliegue de Amplify en esta versión
  },
};
const mutations = {
  async renameClient(args: { username: string; name: string }) {
    if (!isTech()) return ok(JSON.stringify({ ok: false, error: 'Solo el técnico puede editar usuarios.' }));
    const name = String(args.name ?? '').replace(/\s+/g, ' ').trim();
    if (name.length < 2 || name.length > 100) return ok(JSON.stringify({ ok: false, error: 'El nombre debe tener entre 2 y 100 letras.' }));
    try {
      const done = await adminUpdateUser(args.username, { name });
      return ok(JSON.stringify(done ? { ok: true, name } : { ok: false, error: 'No existe ese usuario.' }));
    } catch (e) {
      return ok(JSON.stringify({ ok: false, error: e instanceof Error ? e.message : 'No se pudo guardar.' }));
    }
  },
  // Comprobante auxiliar: en la versión local solo existe el modo de PRUEBA (sin validez fiscal ni conexión con la DGI).
  async emitirFacturaElectronica(args: { payload: string }) {
    try {
      const doc = JSON.parse(args.payload);
      if (!doc?.numero || !doc?.emisor || !doc?.items) return ok(JSON.stringify({ ok: false, error: 'Faltan datos obligatorios del documento' }));
      return ok(JSON.stringify({ ok: true, simulado: true, cufe: `SIMULADO-${crypto.randomUUID()}`, xml: `<!-- documento simulado ${doc.numero}, sin validez fiscal -->` }));
    } catch {
      return ok(JSON.stringify({ ok: false, error: 'Payload inválido' }));
    }
  },
};

export function generateClient<_S = unknown>(_o?: unknown) {
  const cache = new Map<string, ReturnType<typeof modelApi>>();
  const models = new Proxy({} as Record<string, ReturnType<typeof modelApi>>, {
    get(_t, prop) {
      if (typeof prop !== 'string') return undefined;
      if (!cache.has(prop)) cache.set(prop, modelApi(prop));
      return cache.get(prop);
    },
  });
  return { models, queries, mutations } as any;
}
