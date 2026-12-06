/**
 * Conexión con Supabase (Auth + PostgreSQL + Storage). Solo se activa si hay configuración en src/supabaseConfig.ts.
 * Todos los modelos viven en la tabla `rows` (model, id, data jsonb). Cada modelo se mantiene en una caché en memoria
 * sincronizada con la base (lectura inicial + Realtime), de modo que el resto de la app lee igual que en el modo local.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseConfig } from '../supabaseConfig';
import { getRows, setRowsMem, type Row } from './db';

const env = import.meta.env as Record<string, string | undefined>;
// Deja solo «https://REF.supabase.co». Acepta que peguen la URL con ruta (…/rest/v1/, …/auth/v1), con comillas o espacios,
// la dirección del panel (supabase.com/dashboard/project/REF/…) o solo el REF del proyecto.
export function normalizeSupabaseUrl(raw: string): string {
  const t = (raw || '').trim().replace(/^["'`]+|["'`]+$/g, '');
  if (!t) return '';
  const dash = t.match(/supabase\.com\/dashboard\/project\/([a-z0-9]{15,25})/i);
  if (dash) return `https://${dash[1].toLowerCase()}.supabase.co`;
  if (/^[a-z0-9]{15,25}$/i.test(t)) return `https://${t.toLowerCase()}.supabase.co`;
  try {
    return new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`).origin;
  } catch {
    return t.replace(/\/+$/, '');
  }
}

export const cfg = {
  url: normalizeSupabaseUrl(env.VITE_SUPABASE_URL || supabaseConfig.url),
  anonKey: (env.VITE_SUPABASE_ANON_KEY || supabaseConfig.anonKey).trim().replace(/^["'`]+|["'`]+$/g, ''),
};
export const cloudEnabled = !!(cfg.url && cfg.anonKey);
/** Nombre corto del proyecto (para mostrarlo). */
export const projectRef = (() => {
  try {
    return new URL(cfg.url).hostname.split('.')[0];
  } catch {
    return cfg.url;
  }
})();

export const BUCKET = 'archivos';

export let supabase: SupabaseClient;
if (cloudEnabled) {
  supabase = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
}

// ── Quién puede LEER qué (debe coincidir con supabase/schema.sql) ──
export const OWNER_FIELD = new Set(['Ticket', 'PushSubscription', 'ChatMessage']); // dueño = campo "owner"
export const TICKET_OWNER = new Set(['Comment', 'Quote', 'QuoteResponse', 'Notice', 'Photo', 'Invoice', 'WorkOrder', 'RemoteAccess', 'ServiceSignature']);
export const PUBLIC_READ = new Set(['TechStatus', 'TechProfile']);
export const SIGNED_IN_READ = new Set(['BankAccount']);

type U = { sub: string; groups: string[] } | null;
type Scope = { all: true } | { field: string; value: string } | null;
export function readScope(model: string, u: U): Scope {
  if (PUBLIC_READ.has(model)) return { all: true };
  if (!u) return null;
  if (u.groups.includes('Tecnicos') || SIGNED_IN_READ.has(model)) return { all: true };
  if (OWNER_FIELD.has(model)) return { field: 'owner', value: u.sub };
  if (TICKET_OWNER.has(model)) return { field: 'ticketOwner', value: u.sub };
  return null;
}
const colOf = (field: string) => (field === 'ticketOwner' ? 'ticket_owner' : 'owner');

// ── Sincronización de colecciones ──
export type SyncEvent = { kind: 'create' | 'update' | 'delete'; row: Row };
let handler: (model: string, events: SyncEvent[]) => void = () => undefined;
export const setSyncHandler = (fn: typeof handler) => {
  handler = fn;
};

const PAGE = 1000;
async function fetchAll(model: string, scope: Scope): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase
      .from('rows')
      .select('data')
      .eq('model', model)
      .order('id')
      .range(from, from + PAGE - 1);
    if (scope && 'field' in scope) q = q.eq(colOf(scope.field), scope.value);
    const { data, error } = await q;
    if (error) throw error;
    const page = (data ?? []).map((r: { data: Row }) => r.data);
    out.push(...page);
    if (page.length < PAGE) break;
  }
  return out;
}

/** Aplica una fila (creada/cambiada aquí o en otro dispositivo) a la caché. Si ya estaba igual, no hace nada. */
export function applyRow(model: string, row: Row) {
  const rows = getRows(model);
  const i = rows.findIndex((r) => r.id === row.id);
  if (i >= 0 && rows[i].updatedAt && rows[i].updatedAt === row.updatedAt) return;
  setRowsMem(model, i >= 0 ? rows.map((r, k) => (k === i ? row : r)) : [...rows, row]);
  handler(model, [{ kind: i >= 0 ? 'update' : 'create', row }]);
}

export function removeRowLocal(model: string, id: string) {
  const rows = getRows(model);
  const cur = rows.find((r) => r.id === id);
  if (!cur) return;
  setRowsMem(model, rows.filter((r) => r.id !== id));
  handler(model, [{ kind: 'delete', row: cur }]);
}

const dbRow = (model: string, row: Row) => ({
  model,
  id: row.id,
  data: row,
  owner: typeof row.owner === 'string' ? row.owner : null,
  ticket_owner: typeof row.ticketOwner === 'string' ? row.ticketOwner : null,
});

/** Guarda (crea o reemplaza) una fila. Lanza error si la base la rechaza. */
export async function cloudUpsert(model: string, row: Row) {
  const { error } = await supabase.from('rows').upsert(dbRow(model, row), { onConflict: 'model,id' });
  if (error) throw new Error(friendlyDb(error));
  applyRow(model, row);
}

export async function cloudDelete(model: string, id: string) {
  const { error } = await supabase.from('rows').delete().eq('model', model).eq('id', id);
  if (error) throw new Error(friendlyDb(error));
  removeRowLocal(model, id);
}

export function friendlyDb(e: { message?: string; code?: string }): string {
  const m = e.message ?? '';
  if (e.code === '42501' || /row-level security|permission denied/i.test(m)) return `La base de datos negó el permiso (${m || e.code}). Ejecuta de nuevo supabase/schema.sql completo (incluye los GRANT) y entra con «Soy técnico».`;
  if (e.code === 'PGRST205' || e.code === '42P01' || /could not find the table|does not exist/i.test(m)) return 'Faltan las tablas en Supabase: ejecuta `supabase/schema.sql` en el SQL Editor.';
  if (/invalid path specified/i.test(m)) return 'La URL de Supabase está mal: en src/supabaseConfig.ts debe ser solo https://TUPROYECTO.supabase.co (sin /rest/v1 ni nada después).';
  if (/invalid api key|no api key/i.test(m)) return 'La clave de Supabase está mal: copia la clave «anon public» o «Publishable» completa (no la service_role).';
  if (/failed to fetch|network/i.test(m)) return 'Sin conexión. Revisa tu internet.';
  return m || 'No se pudo completar la operación.';
}

const subs = new Map<string, { unsub: () => void; first: Promise<void> }>();

export function ensureSync(model: string, u: U): Promise<void> {
  const cur = subs.get(model);
  if (cur) return cur.first;
  const scope = readScope(model, u);
  if (!scope) {
    const s = { unsub: () => undefined, first: Promise.resolve() };
    subs.set(model, s);
    setRowsMem(model, []);
    return s.first;
  }
  let done!: () => void;
  const first = new Promise<void>((r) => (done = r));
  let alive = true;

  const load = async () => {
    try {
      const rows = await fetchAll(model, scope);
      if (!alive) return;
      setRowsMem(model, rows);
    } catch (err) {
      console.warn(`No se pudo leer ${model}:`, err);
      if (alive && !getRows(model).length) setRowsMem(model, []);
    }
    done();
    if (alive) handler(model, []); // lista completa nueva: se vuelven a pintar las pantallas
  };
  void load();

  // Cambios en vivo (de este u otros dispositivos). Realtime respeta las políticas RLS: cada usuario solo recibe lo suyo.
  let subscribedOnce = false;
  const channel = supabase
    .channel(`rows-${model}-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rows', filter: `model=eq.${model}` }, (p: any) => {
      if (!alive) return;
      if (p.eventType === 'DELETE') {
        const id = p.old?.id;
        if (typeof id === 'string') removeRowLocal(model, id);
        return;
      }
      const row = p.new?.data as Row | undefined;
      if (row && typeof row.id === 'string') applyRow(model, row);
    })
    .subscribe((status: string) => {
      if (status !== 'SUBSCRIBED') return;
      if (subscribedOnce) void load(); // se reconectó: recupera lo que se pudo perder
      subscribedOnce = true;
    });

  subs.set(model, {
    unsub: () => {
      alive = false;
      void supabase.removeChannel(channel);
    },
    first,
  });
  return first;
}

/** Al cambiar la sesión se cierran las lecturas y se vacía la caché (cada usuario ve cosas distintas). */
export function stopAllSync() {
  subs.forEach((s, model) => {
    s.unsub();
    setRowsMem(model, []);
  });
  subs.clear();
}

// ── Código de avisos de este celular (para las notificaciones con la app cerrada) ──
const ALERT_KEY = 'soporte-alert-token';
const rnd = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)).replace(/-/g, '');

/** Crea (una vez por celular) y registra el código de avisos del usuario con sesión. Devuelve null si no se pudo. */
export async function registerAlertDevice(userId: string): Promise<string | null> {
  if (!cloudEnabled) return null;
  let token = '';
  try {
    token = localStorage.getItem(ALERT_KEY) ?? '';
  } catch {
    /* sin almacenamiento */
  }
  if (token.length < 32) token = rnd() + rnd();
  const { error } = await supabase.from('alert_devices').upsert({ token, user_id: userId }, { onConflict: 'token' });
  if (error) {
    console.warn('No se pudo registrar el celular para avisos:', error.message);
    return null;
  }
  try {
    localStorage.setItem(ALERT_KEY, token);
  } catch {
    /* sin almacenamiento */
  }
  return token;
}

/** Borra el código de este celular (al cerrar sesión) para que deje de recibir avisos de ese usuario. */
export async function unregisterAlertDevice(): Promise<void> {
  if (!cloudEnabled) return;
  try {
    const token = localStorage.getItem(ALERT_KEY);
    if (token) await supabase.from('alert_devices').delete().eq('token', token);
    localStorage.removeItem(ALERT_KEY);
  } catch {
    /* ya no había sesión */
  }
}
