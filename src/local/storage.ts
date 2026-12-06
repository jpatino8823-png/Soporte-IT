/**
 * Archivos (fotos, programas, XML). Con Supabase: Storage (bucket «archivos»). Sin Supabase: Blobs en IndexedDB.
 * Imita aws-amplify/storage (uploadData, getUrl, list, remove).
 */
import { delFile, getFile, listFiles, putFile } from './db';
import { BUCKET, cloudEnabled, supabase } from './cloud';

type Progress = { transferredBytes: number; totalBytes?: number };
type UploadArgs = { path: string; data: Blob | string | ArrayBuffer | File; options?: { contentType?: string; onProgress?: (p: Progress) => void } };

// Supabase no acepta cualquier carácter en el nombre del archivo (tildes, espacios, corchetes…): se convierten de forma
// reversible-estable (aplicarlo dos veces da lo mismo), así getUrl/remove/list siguen encontrando el archivo.
const keyOf = (p: string) => p.replace(/^\/+/, '').replace(/[^A-Za-z0-9._\/-]/g, (c) => `_${c.charCodeAt(0).toString(16)}_`);
const bucket = () => supabase.storage.from(BUCKET);

const toBlob = (args: UploadArgs) => {
  const d = args.data;
  return d instanceof Blob ? d : new Blob([d as BlobPart], { type: args.options?.contentType ?? 'application/octet-stream' });
};

export function uploadData(args: UploadArgs) {
  if (cloudEnabled) {
    const blob = toBlob(args);
    let cancelled = false;
    const result = (async () => {
      if (cancelled) throw Object.assign(new Error('Subida cancelada'), { name: 'CanceledError' });
      const { error } = await bucket().upload(keyOf(args.path), blob, { contentType: args.options?.contentType ?? (blob.type || undefined), upsert: true });
      if (error) throw new Error(/row-level security|not authorized|unauthorized/i.test(error.message) ? 'Sin permiso para subir archivos: inicia sesión y revisa supabase/schema.sql.' : error.message);
      args.options?.onProgress?.({ transferredBytes: blob.size, totalBytes: blob.size }); // Supabase no informa el avance: solo al terminar
      return { path: args.path };
    })();
    return { result, cancel: () => { cancelled = true; }, pause() {}, resume() {}, state: 'IN_PROGRESS' };
  }

  let cancelled = false;
  const result = (async () => {
    const blob = toBlob(args);
    if (cancelled) throw Object.assign(new Error('Subida cancelada'), { name: 'CanceledError' });
    await putFile(args.path, blob);
    args.options?.onProgress?.({ transferredBytes: blob.size, totalBytes: blob.size });
    return { path: args.path };
  })();
  return { result, cancel: () => { cancelled = true; }, pause() {}, resume() {}, state: 'SUCCESS' };
}

const urls = new Map<string, string>();
export async function getUrl(args: { path: string; options?: { expiresIn?: number } }) {
  const expiresAt = new Date(Date.now() + (args.options?.expiresIn ?? 3600) * 1000);
  if (cloudEnabled) {
    const secs = Math.max(60, Math.round(args.options?.expiresIn ?? 3600));
    const { data, error } = await bucket().createSignedUrl(keyOf(args.path), secs);
    if (error || !data?.signedUrl) throw new Error('No se encontró el archivo.');
    return { url: new URL(data.signedUrl), expiresAt };
  }
  const f = getFile(args.path);
  if (!f) throw new Error('No se encontró el archivo.');
  let u = urls.get(args.path);
  if (!u) {
    u = URL.createObjectURL(f.blob);
    urls.set(args.path, u);
  }
  return { url: new URL(u), expiresAt };
}

type Found = { path: string; size: number; lastModified: Date };
async function walk(prefix: string, out: Found[]) {
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await bucket().list(prefix, { limit: 100, offset });
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    for (const it of data) {
      const full = prefix ? `${prefix}/${it.name}` : it.name;
      if (it.id === null) await walk(full, out); // carpeta
      else out.push({ path: full, size: Number((it.metadata as { size?: number } | null)?.size ?? 0), lastModified: new Date(it.updated_at ?? it.created_at ?? Date.now()) });
    }
    if (data.length < 100) break;
  }
}

export async function list(args: { path: string; options?: { listAll?: boolean } }) {
  if (cloudEnabled) {
    const items: Found[] = [];
    await walk(keyOf(args.path).replace(/\/+$/, ''), items);
    return { items, nextToken: undefined as string | undefined };
  }
  return { items: listFiles(args.path), nextToken: undefined as string | undefined };
}

export async function remove(args: { path: string }) {
  if (cloudEnabled) {
    const { error } = await bucket().remove([keyOf(args.path)]);
    if (error) throw new Error(error.message);
    return { path: args.path };
  }
  const u = urls.get(args.path);
  if (u) URL.revokeObjectURL(u);
  urls.delete(args.path);
  await delFile(args.path);
  return { path: args.path };
}
