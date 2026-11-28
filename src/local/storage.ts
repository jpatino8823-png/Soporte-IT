/**
 * Archivos (fotos, programas, XML). Con Firebase: Cloud Storage. Sin Firebase: Blobs en IndexedDB.
 * Imita aws-amplify/storage (uploadData, getUrl, list, remove).
 */
import { deleteObject, getDownloadURL, getMetadata, listAll, ref, uploadBytesResumable, type StorageReference } from 'firebase/storage';
import { delFile, getFile, listFiles, putFile } from './db';
import { cloudEnabled, fbStorage } from './cloud';

type Progress = { transferredBytes: number; totalBytes?: number };
type UploadArgs = { path: string; data: Blob | string | ArrayBuffer | File; options?: { contentType?: string; onProgress?: (p: Progress) => void } };

const toBlob = (args: UploadArgs) => {
  const d = args.data;
  return d instanceof Blob ? d : new Blob([d as BlobPart], { type: args.options?.contentType ?? 'application/octet-stream' });
};

export function uploadData(args: UploadArgs) {
  if (cloudEnabled) {
    const blob = toBlob(args);
    const task = uploadBytesResumable(ref(fbStorage, args.path), blob, { contentType: args.options?.contentType ?? (blob.type || undefined) });
    const result = new Promise<{ path: string }>((resolve, reject) => {
      task.on(
        'state_changed',
        (s) => args.options?.onProgress?.({ transferredBytes: s.bytesTransferred, totalBytes: s.totalBytes }),
        (err) => reject(err.code === 'storage/canceled' ? Object.assign(new Error('Subida cancelada'), { name: 'CanceledError' }) : err),
        () => resolve({ path: args.path }),
      );
    });
    return { result, cancel: () => void task.cancel(), pause: () => void task.pause(), resume: () => void task.resume(), state: 'IN_PROGRESS' };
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
  if (cloudEnabled) return { url: new URL(await getDownloadURL(ref(fbStorage, args.path))), expiresAt };
  const f = getFile(args.path);
  if (!f) throw new Error('No se encontró el archivo.');
  let u = urls.get(args.path);
  if (!u) {
    u = URL.createObjectURL(f.blob);
    urls.set(args.path, u);
  }
  return { url: new URL(u), expiresAt };
}

async function walk(r: StorageReference, out: StorageReference[]) {
  const l = await listAll(r);
  out.push(...l.items);
  for (const p of l.prefixes) await walk(p, out);
}

export async function list(args: { path: string; options?: { listAll?: boolean } }) {
  if (cloudEnabled) {
    const refs: StorageReference[] = [];
    await walk(ref(fbStorage, args.path.replace(/\/+$/, '')), refs);
    const items = await Promise.all(
      refs.map(async (r) => {
        const m = await getMetadata(r);
        return { path: r.fullPath, size: m.size, lastModified: new Date(m.updated) };
      }),
    );
    return { items, nextToken: undefined as string | undefined };
  }
  return { items: listFiles(args.path), nextToken: undefined as string | undefined };
}

export async function remove(args: { path: string }) {
  if (cloudEnabled) {
    await deleteObject(ref(fbStorage, args.path));
    return { path: args.path };
  }
  const u = urls.get(args.path);
  if (u) URL.revokeObjectURL(u);
  urls.delete(args.path);
  await delFile(args.path);
  return { path: args.path };
}
