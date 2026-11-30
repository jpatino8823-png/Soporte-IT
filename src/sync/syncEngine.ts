// Motor de sincronización bidireccional entre dos almacenes (local/Firestore ↔ AWS Amplify).
// Sin dependencias del navegador: se prueba con almacenes en memoria (scripts/test-sync.mjs).
// Regla: gana el cambio más reciente (updatedAt). «Empezar sin migrar»: lo que ya existía al activar la
// sincronización no se copia; solo se sincronizan los registros nuevos o modificados desde entonces.

export type SRow = Record<string, any> & { id: string };
export interface Store {
  list(): Promise<SRow[]>;
  create(row: SRow): Promise<SRow>; // devuelve el registro tal como quedó (con su updatedAt)
  update(row: SRow): Promise<SRow>;
  remove(id: string): Promise<void>;
}
export class SkipError extends Error {}

export type Stamp = { l?: string; r?: string }; // updatedAt de cada lado en la última sincronización
export type ModelState = Record<string, Stamp>;
export type ModelResult = { pushed: number; pulled: number; deleted: number; skipped: number; errors: string[] };

const maxDeletes = (known: number) => Math.max(5, Math.floor(known * 0.25));
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const stampOf = (r?: SRow) => r?.updatedAt ?? r?.createdAt ?? '';

/** Primera vez: anota lo existente sin copiarlo. */
export function baseline(local: SRow[], remote: SRow[]): ModelState {
  const st: ModelState = {};
  for (const r of local) st[r.id] = { ...st[r.id], l: stampOf(r) };
  for (const r of remote) st[r.id] = { ...st[r.id], r: stampOf(r) };
  return st;
}

export async function syncModel(local: Store, remote: Store, state: ModelState): Promise<ModelResult> {
  const res: ModelResult = { pushed: 0, pulled: 0, deleted: 0, skipped: 0, errors: [] };
  const L = new Map((await local.list()).map((r) => [r.id, r]));
  const R = new Map((await remote.list()).map((r) => [r.id, r]));
  const ids = new Set<string>([...L.keys(), ...R.keys(), ...Object.keys(state)]);
  const known = Object.keys(state).length;
  let deletes = 0;
  const wantDeleteLocal: string[] = [];
  const wantDeleteRemote: string[] = [];

  const push = async (l: SRow, exists: boolean, id: string) => {
    const out = await (exists ? remote.update(l) : remote.create(l));
    state[id] = { l: stampOf(l), r: stampOf(out) };
    res.pushed++;
  };
  const pull = async (r: SRow, exists: boolean, id: string) => {
    const out = await (exists ? local.update(r) : local.create(r));
    state[id] = { l: stampOf(out), r: stampOf(r) };
    res.pulled++;
  };

  for (const id of ids) {
    const l = L.get(id);
    const r = R.get(id);
    const s = state[id];
    try {
      if (!l && !r) {
        delete state[id];
        continue;
      }
      if (!s) {
        // Nuevo desde el inicio de la sincronización.
        if (l && !r) await push(l, false, id);
        else if (r && !l) await pull(r, false, id);
        else if (l && r) {
          if (stampOf(l) >= stampOf(r)) await push(l, true, id);
          else await pull(r, true, id);
        }
        continue;
      }
      if (l && r) {
        const lc = stampOf(l) !== s.l;
        const rc = stampOf(r) !== s.r;
        if (lc && rc) {
          if (stampOf(l) >= stampOf(r)) await push(l, true, id);
          else await pull(r, true, id);
        } else if (lc) await push(l, true, id);
        else if (rc) await pull(r, true, id);
        continue;
      }
      if (l && !r) {
        if (s.r !== undefined) wantDeleteLocal.push(id); // existía en AWS y ya no: lo borraron allá
        else if (stampOf(l) !== s.l) await push(l, false, id); // solo local, modificado después de la línea base
        continue;
      }
      if (r && !l) {
        if (s.l !== undefined) wantDeleteRemote.push(id); // existía aquí y ya no: lo borraron aquí
        else if (stampOf(r) !== s.r) await pull(r, false, id);
        continue;
      }
    } catch (e) {
      if (e instanceof SkipError) res.skipped++;
      else res.errors.push(`${id}: ${msg(e)}`);
    }
  }

  // Borrados: con tope de seguridad por si una lista llegó incompleta.
  const total = wantDeleteLocal.length + wantDeleteRemote.length;
  if (total > maxDeletes(known)) {
    res.errors.push(`Se omitieron ${total} borrados por seguridad (demasiados de una vez).`);
  } else {
    for (const id of wantDeleteLocal) {
      try {
        await local.remove(id);
        delete state[id];
        res.deleted++;
      } catch (e) {
        res.errors.push(`${id}: ${msg(e)}`);
      }
    }
    for (const id of wantDeleteRemote) {
      try {
        await remote.remove(id);
        delete state[id];
        res.deleted++;
      } catch (e) {
        res.errors.push(`${id}: ${msg(e)}`);
      }
    }
  }
  deletes = total;
  void deletes;
  return res;
}
