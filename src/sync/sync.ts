// Orquesta la sincronización: arma los almacenes (local ↔ AWS), lleva el estado y reporta el resultado.
import { client } from '../data';
import { adminListUsers } from '../local/auth';
import { baseline, SkipError, syncModel, type ModelResult, type ModelState, type SRow, type Store } from './syncEngine';
import { awsSignIn, gql, introspect, loadAwsCfg, remoteStore, saveAwsCfg, type AwsCfg, type OwnerMap } from './awsApi';

// Los archivos (fotos) no se copian entre sistemas; PushSubscription es propia de cada dispositivo.
export const EXCLUDED = new Set(['Photo', 'EquipmentPhoto', 'PushSubscription', 'GuestRequest']);

const STATE_KEY = 'sync-aws-state';
export type SyncState = { baselineAt?: string; lastRun?: string; lastOk?: boolean; lastError?: string; last?: Record<string, ModelResult>; models: Record<string, ModelState>; enabled?: boolean };

export const loadState = (): SyncState => {
  try {
    const v = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
    return v && v.models ? v : { models: {} };
  } catch {
    return { models: {} };
  }
};
const saveState = (s: SyncState) => {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(s));
  } catch {
    /* sin almacenamiento */
  }
  window.dispatchEvent(new Event('aws-sync'));
};
export const resetState = () => {
  try {
    localStorage.removeItem(STATE_KEY);
  } catch {
    /* nada */
  }
  window.dispatchEvent(new Event('aws-sync'));
};
export const setEnabled = (v: boolean) => {
  const s = loadState();
  s.enabled = v;
  saveState(s);
};

function localStore(model: string): Store {
  const api = (client.models as any)[model];
  const must = (r: any) => {
    if (r?.errors?.length) throw new Error(r.errors[0].message);
    return r.data as SRow;
  };
  const prep = (row: SRow) => {
    if ((row as any).__skip) throw new SkipError('sin cuenta equivalente');
    return row;
  };
  return {
    async list() {
      const out: SRow[] = [];
      let next: string | null | undefined;
      do {
        const r: any = await api.list({ limit: 1000, nextToken: next });
        out.push(...(r.data || []));
        next = r.nextToken;
      } while (next);
      return out;
    },
    create: async (row) => must(await api.create(prep(row))),
    update: async (row) => must(await api.update(prep(row))),
    remove: async (id) => {
      must(await api.delete({ id }));
    },
  };
}

async function buildOwners(cfg: AwsCfg): Promise<OwnerMap> {
  const local = await adminListUsers();
  const d = await gql<{ listClients: string }>(cfg, '{ listClients }');
  const parsed = JSON.parse(d.listClients || '{}');
  const remote: { username: string; email: string }[] = parsed.clients || [];
  const lc = (s: string) => (s || '').trim().toLowerCase();
  const localByEmail = new Map(local.map((u) => [lc(u.email), u.sub]));
  const remoteByEmail = new Map(remote.map((u) => [lc(u.email), u.username]));
  const emailOfLocal = new Map(local.map((u) => [u.sub, lc(u.email)]));
  const emailOfRemote = new Map(remote.map((u) => [u.username, lc(u.email)]));
  return {
    toRemote(o) {
      const email = emailOfLocal.get(o);
      const un = email ? remoteByEmail.get(email) : undefined;
      return un ? `${un}::${un}` : null;
    },
    toLocal(o) {
      const un = o.includes('::') ? o.split('::')[1] || o.split('::')[0] : o;
      const email = emailOfRemote.get(un);
      return (email && localByEmail.get(email)) || null;
    },
  };
}

let running = false;
export const isRunning = () => running;

export async function runSync(): Promise<SyncState> {
  const st = loadState();
  if (running) return st;
  const cfg = loadAwsCfg();
  if (!cfg) throw new Error('Primero conecta tu cuenta de AWS.');
  running = true;
  window.dispatchEvent(new Event('aws-sync'));
  try {
    const names = Object.keys(client.models as any).filter((m) => !EXCLUDED.has(m));
    const remote = await introspect(cfg, names);
    const owners = await buildOwners(cfg);
    const result: Record<string, ModelResult> = {};
    const first = !st.baselineAt;
    for (const m of Object.keys(remote)) {
      const l = localStore(m);
      const r = remoteStore(cfg, remote[m], owners);
      if (first) {
        st.models[m] = baseline(await l.list(), await r.list());
        continue;
      }
      st.models[m] = st.models[m] || {};
      result[m] = await syncModel(l, r, st.models[m]);
    }
    if (first) st.baselineAt = new Date().toISOString();
    st.last = first ? {} : result;
    const errs = Object.values(result).flatMap((x) => x.errors);
    st.lastOk = errs.length === 0;
    st.lastError = errs[0];
    st.lastRun = new Date().toISOString();
    saveState(st);
    return st;
  } catch (e) {
    st.lastOk = false;
    st.lastError = e instanceof Error ? e.message : String(e);
    st.lastRun = new Date().toISOString();
    saveState(st);
    throw e;
  } finally {
    running = false;
    window.dispatchEvent(new Event('aws-sync'));
  }
}

export async function connectAws(base: { url: string; region: string; clientId: string }, email: string, password: string) {
  await awsSignIn(base, email, password);
}
export const disconnectAws = () => {
  saveAwsCfg(null);
  resetState();
};

// Sincronización automática mientras la app está abierta con el técnico dentro.
export function startAutoSync(): () => void {
  const tick = () => {
    const s = loadState();
    if (!s.enabled || !loadAwsCfg() || !navigator.onLine || running) return;
    runSync().catch(() => undefined);
  };
  const t0 = window.setTimeout(tick, 8000);
  const iv = window.setInterval(tick, 2 * 60 * 1000);
  const on = () => tick();
  window.addEventListener('online', on);
  return () => {
    clearTimeout(t0);
    clearInterval(iv);
    window.removeEventListener('online', on);
  };
}
