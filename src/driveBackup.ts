/**
 * Respaldo de la base de datos (y de las fotos/archivos) en Google Drive.
 *
 *  - Permiso: solo "drive.file" → la app únicamente ve lo que ella misma crea en Drive (carpeta «Soporte IT - Respaldo»).
 *  - En el APK de Android el permiso lo pide el componente nativo DriveAuth (Google Play Services, sin contraseñas).
 *    En un navegador se usa «Google Identity Services» y hace falta VITE_GOOGLE_CLIENT_ID (ID de cliente OAuth tipo Web).
 *  - Los datos se guardan como un archivo por día (datos-AAAA-MM-DD.json); se conservan los últimos 14.
 *  - Las fotos y archivos van a la subcarpeta «archivos» (solo se suben los nuevos o cambiados). «programas/» se omite (pesa demasiado).
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { client } from './data';
import { restoreRows, onDataChange } from './local/data';
import { list as listStored, getUrl, uploadData } from './local/storage';

// Modelos que se respaldan (los mismos que usa la app).
export const BACKUP_MODELS = [
  'BankAccount', 'ChatArchive', 'ChatMessage', 'Comment', 'DailyIncome', 'Equipment', 'EquipmentPhoto',
  'FeCliente', 'FeEmpresa', 'FeFactura', 'FeFacturaItem', 'FeProducto', 'GuestQuote', 'GuestRequest',
  'InternalNote', 'Invoice', 'Notice', 'Photo', 'Preinspection', 'Product', 'Quote', 'QuoteResponse',
  'RemoteAccess', 'ServiceItem', 'ServiceSignature', 'TechProfile', 'TechStatus', 'Ticket', 'WorkOrder',
] as const;

const FOLDER_NAME = 'Soporte IT - Respaldo';
const FILES_FOLDER = 'archivos';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const KEEP_BACKUPS = 14;
const MAX_FILE_BYTES = 60 * 1024 * 1024; // archivos más grandes no se suben (se cargan enteros en memoria)
const SKIP_PREFIXES = ['programas/'];

// ── Configuración guardada en este dispositivo ──
export type DriveCfg = { connected: boolean; auto: boolean; files: boolean; lastAt?: string; lastMsg?: string; lastOk?: boolean };
const CFG_KEY = 'soporte_drive_backup';
export const loadCfg = (): DriveCfg => {
  try {
    const v = JSON.parse(localStorage.getItem(CFG_KEY) ?? 'null') as Partial<DriveCfg> | null;
    return { connected: !!v?.connected, auto: v?.auto ?? true, files: v?.files ?? true, lastAt: v?.lastAt, lastMsg: v?.lastMsg, lastOk: v?.lastOk };
  } catch {
    return { connected: false, auto: true, files: true };
  }
};
export const saveCfg = (patch: Partial<DriveCfg>) => {
  const next = { ...loadCfg(), ...patch };
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify(next));
  } catch {
    /* sin almacenamiento */
  }
  window.dispatchEvent(new Event('drive-backup'));
  return next;
};

// ── Autorización ──
type DriveAuthPlugin = { authorize(o: { interactive: boolean }): Promise<{ accessToken: string }> };

const isNative = () => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

const webClientId = () => (import.meta.env as Record<string, string | undefined>).VITE_GOOGLE_CLIENT_ID ?? '';
/** Se puede usar si es la app de Android o si hay un ID de cliente web configurado. */
export const driveAvailable = () => isNative() || !!webClientId();

let cached: { token: string; exp: number } | null = null;

function loadGis(): Promise<void> {
  const w = window as any;
  if (w.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('No se pudo cargar el inicio de sesión de Google. Revisa tu conexión.'));
    document.head.appendChild(s);
  });
}

async function webToken(interactive: boolean): Promise<{ token: string; exp: number }> {
  await loadGis();
  const google = (window as any).google;
  return new Promise((resolve, reject) => {
    const tc = google.accounts.oauth2.initTokenClient({
      client_id: webClientId(),
      scope: SCOPE,
      prompt: interactive ? '' : 'none',
      callback: (r: { access_token?: string; expires_in?: number | string; error?: string }) => {
        if (r.error || !r.access_token) reject(new Error(r.error === 'interaction_required' ? 'NEEDS_CONSENT' : r.error ?? 'Google no entregó el permiso.'));
        else resolve({ token: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 });
      },
      error_callback: (e: { type?: string }) => reject(new Error(e?.type === 'popup_closed' ? 'CANCELLED' : e?.type ?? 'No se pudo abrir Google.')),
    });
    tc.requestAccessToken();
  });
}

/** Devuelve un token de acceso de Drive. interactive=true puede mostrar la pantalla de permiso de Google. */
export async function getToken(interactive: boolean): Promise<string> {
  if (cached && cached.exp - Date.now() > 120_000) return cached.token;
  if (isNative()) {
    const plugin = registerPlugin<DriveAuthPlugin>('DriveAuth');
    const r = await plugin.authorize({ interactive });
    cached = { token: r.accessToken, exp: Date.now() + 50 * 60 * 1000 }; // los tokens duran ~1 hora
  } else if (webClientId()) {
    cached = await webToken(interactive);
  } else {
    throw new Error('Google Drive no está configurado (falta VITE_GOOGLE_CLIENT_ID).');
  }
  return cached.token;
}

export const friendlyError = (e: unknown): string => {
  const m = e instanceof Error ? e.message : String(e);
  if (m === 'CANCELLED') return 'Cancelaste el permiso de Google.';
  if (m === 'NEEDS_CONSENT') return 'Hay que volver a conectar Google Drive (toca «Conectar»).';
  if (/\b(12500|12501|12502)\b|ApiException: 10\b|DEVELOPER_ERROR|sign.?in failed/i.test(m))
    return 'Google rechazó la app: revisa que el ID de cliente OAuth de Android tenga el paquete com.soporteit.cctv y el SHA-1 de la llave de firma.';
  if (/403/.test(m) && /accessNotConfigured|has not been used|disabled/i.test(m)) return 'Falta activar la API de Google Drive en el proyecto de Google Cloud.';
  return m;
};

// ── Llamadas a la API de Drive ──
async function dfetch(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${token}` } });
  if (r.status === 401) cached = null;
  if (!r.ok) throw new Error(`Drive ${r.status}: ${(await r.text().catch(() => '')).slice(0, 240)}`);
  return r;
}

type DFile = { id: string; name: string; size?: string; modifiedTime?: string; appProperties?: Record<string, string> };
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

async function listChildren(token: string, parent: string, extra = ''): Promise<DFile[]> {
  const out: DFile[] = [];
  let page = '';
  do {
    const q = encodeURIComponent(`'${parent}' in parents and trashed=false${extra ? ' and ' + extra : ''}`);
    const fields = encodeURIComponent('nextPageToken,files(id,name,size,modifiedTime,appProperties)');
    const r = await dfetch(token, `${API}/files?q=${q}&fields=${fields}&pageSize=1000&spaces=drive${page ? '&pageToken=' + encodeURIComponent(page) : ''}`);
    const j = (await r.json()) as { files?: DFile[]; nextPageToken?: string };
    out.push(...(j.files ?? []));
    page = j.nextPageToken ?? '';
  } while (page);
  return out;
}

async function findOrCreateFolder(token: string, name: string, parent?: string): Promise<string> {
  const q = encodeURIComponent(`name='${esc(name)}' and mimeType='application/vnd.google-apps.folder' and trashed=false${parent ? ` and '${parent}' in parents` : ''}`);
  const r = await dfetch(token, `${API}/files?q=${q}&fields=files(id)&pageSize=1&spaces=drive`);
  const found = ((await r.json()) as { files?: { id: string }[] }).files?.[0]?.id;
  if (found) return found;
  const c = await dfetch(token, `${API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', ...(parent ? { parents: [parent] } : {}) }),
  });
  return ((await c.json()) as { id: string }).id;
}

/** Crea el archivo (si no hay id) o reemplaza su contenido (si hay id). */
async function putFile(token: string, opts: { id?: string; name: string; parent: string; blob: Blob; type: string; props?: Record<string, string> }): Promise<string> {
  const boundary = `soporte${Date.now()}${Math.random().toString(16).slice(2)}`;
  const meta = opts.id ? { name: opts.name } : { name: opts.name, parents: [opts.parent], ...(opts.props ? { appProperties: opts.props } : {}) };
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${opts.type}\r\n\r\n`,
    opts.blob,
    `\r\n--${boundary}--`,
  ]);
  const url = opts.id ? `${UPLOAD}/files/${opts.id}?uploadType=multipart&fields=id` : `${UPLOAD}/files?uploadType=multipart&fields=id`;
  const r = await dfetch(token, url, { method: opts.id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
  return ((await r.json()) as { id: string }).id;
}

const dayName = (d = new Date()) => `datos-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
const fileKey = (path: string) => encodeURIComponent(path).slice(0, 240);

export type Progress = (msg: string) => void;
export type BackupResult = { name: string; rows: number; models: number; files: number; filesSkipped: number; filesFailed: number };
export type BackupItem = { id: string; name: string; modifiedTime: string; size: number };

type Snapshot = { app: 'soporte-it'; version: 1; createdAt: string; models: Record<string, Record<string, unknown>[]> };

/** Lee todos los registros visibles para el técnico. */
async function collectSnapshot(): Promise<{ snap: Snapshot; rows: number }> {
  const snap: Snapshot = { app: 'soporte-it', version: 1, createdAt: new Date().toISOString(), models: {} };
  let rows = 0;
  for (const m of BACKUP_MODELS) {
    try {
      const res = await (client.models as any)[m].list();
      const data = (res?.data ?? []) as Record<string, unknown>[];
      if (data.length) {
        snap.models[m] = data;
        rows += data.length;
      }
    } catch {
      /* modelo sin acceso o vacío: se omite */
    }
  }
  return { snap, rows };
}

/**
 * Respaldo SIN configurar nada en Google: genera el archivo y abre el menú de compartir de Android para elegir «Drive».
 * (En un navegador descarga el archivo.) No es automático: hay que tocar «Guardar» en Drive cada vez.
 */
export async function shareBackup(): Promise<{ rows: number; name: string }> {
  const { snap, rows } = await collectSnapshot();
  const name = dayName();
  const text = JSON.stringify(snap);
  if (isNative()) {
    const b64 = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
      r.onerror = () => reject(r.error);
      r.readAsDataURL(new Blob([text], { type: 'application/json' }));
    });
    await registerPlugin<{ shareFile(o: { base64: string; filename: string; to: string; subject: string; body: string; mime: string; title: string }): Promise<void> }>('AppUpdate').shareFile({
      base64: b64, filename: name, to: '', subject: name, body: 'Respaldo de Soporte IT', mime: 'application/json', title: 'Guardar respaldo en Drive',
    });
  } else {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  saveCfg({ lastAt: new Date().toISOString(), lastOk: true, lastMsg: `${rows} registros (compartido)` });
  return { rows, name };
}

let running = false;
export const isBusy = () => running;

/** Guarda ahora un respaldo de la base de datos (y de los archivos si files=true). */
export async function backupNow(o: { interactive: boolean; files: boolean; onProgress?: Progress }): Promise<BackupResult> {
  if (running) throw new Error('Ya hay un respaldo en curso.');
  running = true;
  const say = o.onProgress ?? (() => undefined);
  try {
    say('Conectando con Google…');
    const token = await getToken(o.interactive);
    const root = await findOrCreateFolder(token, FOLDER_NAME);

    say('Leyendo la base de datos…');
    const { snap, rows } = await collectSnapshot();

    say(`Subiendo ${rows} registros a Drive…`);
    const name = dayName();
    const existing = await listChildren(token, root, `name='${esc(name)}'`);
    await putFile(token, { id: existing[0]?.id, name, parent: root, blob: new Blob([JSON.stringify(snap)], { type: 'application/json' }), type: 'application/json' });

    // Conserva solo los últimos KEEP_BACKUPS respaldos de datos.
    try {
      const all = (await listChildren(token, root, "name contains 'datos-'")).filter((f) => /^datos-\d{4}-\d{2}-\d{2}\.json$/.test(f.name)).sort((a, b) => b.name.localeCompare(a.name));
      for (const old of all.slice(KEEP_BACKUPS)) await dfetch(token, `${API}/files/${old.id}`, { method: 'DELETE' }).catch(() => undefined);
    } catch {
      /* la limpieza es opcional */
    }

    let files = 0;
    let filesSkipped = 0;
    let filesFailed = 0;
    if (o.files) {
      say('Revisando fotos y archivos…');
      const folder = await findOrCreateFolder(token, FILES_FOLDER, root);
      const onDrive = new Map((await listChildren(token, folder)).map((f) => [f.name, Number(f.size ?? -1)] as [string, number]));
      const stored = (await listStored({ path: '' })).items.filter((i) => !SKIP_PREFIXES.some((p) => i.path.startsWith(p)));
      let n = 0;
      for (const it of stored) {
        n++;
        const key = fileKey(it.path);
        if (onDrive.get(key) === it.size) {
          filesSkipped++;
          continue;
        }
        if (it.size > MAX_FILE_BYTES) {
          filesFailed++;
          continue;
        }
        try {
          say(`Subiendo archivo ${n} de ${stored.length}…`);
          const { url } = await getUrl({ path: it.path });
          const resp = await fetch(url.toString());
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const blob = await resp.blob();
          await putFile(token, { name: key, parent: folder, blob, type: blob.type || 'application/octet-stream', props: { path: it.path } });
          files++;
        } catch {
          filesFailed++;
        }
      }
    }

    const result: BackupResult = { name, rows, models: Object.keys(snap.models).length, files, filesSkipped, filesFailed };
    const extra = o.files ? `, ${files} archivos nuevos${filesFailed ? `, ${filesFailed} con error` : ''}` : '';
    saveCfg({ connected: true, lastAt: new Date().toISOString(), lastOk: true, lastMsg: `${rows} registros${extra}` });
    return result;
  } catch (e) {
    saveCfg({ lastAt: new Date().toISOString(), lastOk: false, lastMsg: friendlyError(e) });
    throw e;
  } finally {
    running = false;
  }
}

/** Lista los respaldos de datos que hay en Drive (el más reciente primero). */
export async function listBackups(interactive = true): Promise<BackupItem[]> {
  const token = await getToken(interactive);
  const root = await findOrCreateFolder(token, FOLDER_NAME);
  const all = await listChildren(token, root, "name contains 'datos-'");
  return all
    .filter((f) => /^datos-\d{4}-\d{2}-\d{2}\.json$/.test(f.name))
    .sort((a, b) => b.name.localeCompare(a.name))
    .map((f) => ({ id: f.id, name: f.name, modifiedTime: f.modifiedTime ?? '', size: Number(f.size ?? 0) }));
}

export type RestoreResult = { rows: number; failed: number; files: number; filesFailed: number };

/** Restaura un respaldo: mezcla los registros (conserva ids y fechas) y devuelve las fotos/archivos que falten. */
export async function restoreBackup(id: string, o: { files: boolean; onProgress?: Progress }): Promise<RestoreResult> {
  if (running) throw new Error('Ya hay un respaldo o restauración en curso.');
  running = true;
  const say = o.onProgress ?? (() => undefined);
  try {
    const token = await getToken(true);
    say('Descargando el respaldo…');
    const snap = (await (await dfetch(token, `${API}/files/${id}?alt=media`)).json()) as Snapshot;
    if (snap?.app !== 'soporte-it' || !snap.models) throw new Error('Ese archivo no es un respaldo de Soporte IT.');

    let rows = 0;
    let failed = 0;
    for (const [model, data] of Object.entries(snap.models)) {
      if (!(BACKUP_MODELS as readonly string[]).includes(model) || !Array.isArray(data)) continue;
      say(`Restaurando ${model} (${data.length})…`);
      const r = await restoreRows(model, data as any);
      rows += r.ok;
      failed += r.failed;
    }

    let files = 0;
    let filesFailed = 0;
    if (o.files) {
      say('Buscando fotos y archivos…');
      const root = await findOrCreateFolder(token, FOLDER_NAME);
      const folder = await findOrCreateFolder(token, FILES_FOLDER, root);
      const have = new Set((await listStored({ path: '' })).items.map((i) => i.path));
      const remote = await listChildren(token, folder);
      let n = 0;
      for (const f of remote) {
        n++;
        const path = f.appProperties?.path;
        if (!path || have.has(path)) continue;
        try {
          say(`Restaurando archivo ${n} de ${remote.length}…`);
          const blob = await (await dfetch(token, `${API}/files/${f.id}?alt=media`)).blob();
          await uploadData({ path, data: blob, options: { contentType: blob.type || undefined } }).result;
          files++;
        } catch {
          filesFailed++;
        }
      }
    }
    saveCfg({ lastMsg: `Restaurado: ${rows} registros${failed ? ` (${failed} con error)` : ''}${o.files ? `, ${files} archivos` : ''}`, lastOk: failed === 0 && filesFailed === 0, lastAt: new Date().toISOString() });
    return { rows, failed, files, filesFailed };
  } finally {
    running = false;
  }
}

/** Quita el permiso guardado en este dispositivo (y lo revoca en Google si hay token). */
export async function disconnect() {
  const t = cached?.token;
  cached = null;
  saveCfg({ connected: false, auto: false });
  if (t) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t)}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).catch(() => undefined);
}

// ── Respaldo automático ──
const QUIET_MS = 5 * 60 * 1000; // espera 5 minutos sin cambios
const MAX_WAIT_MS = 30 * 60 * 1000; // pero como mucho 30 minutos desde el primer cambio
const MIN_GAP_MS = 15 * 60 * 1000; // y no más de uno cada 15 minutos
const DAILY_MS = 24 * 60 * 60 * 1000;

/** Programa los respaldos automáticos mientras la app está abierta. Devuelve la función para detenerlos. */
export function startAutoBackup(): () => void {
  let timer: number | undefined;
  let dirtySince = 0;
  let lastRun = 0;

  const run = async () => {
    timer = undefined;
    const cfg = loadCfg();
    if (!cfg.connected || !cfg.auto || !driveAvailable()) return;
    if (!navigator.onLine || isBusy() || Date.now() - lastRun < MIN_GAP_MS) {
      schedule(MIN_GAP_MS);
      return;
    }
    lastRun = Date.now();
    dirtySince = 0;
    try {
      await backupNow({ interactive: false, files: cfg.files });
    } catch {
      /* queda anotado en la configuración; si pide permiso, el usuario toca «Conectar» */
    }
  };
  const schedule = (ms: number) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void run(), ms);
  };

  const off = onDataChange(() => {
    const cfg = loadCfg();
    if (!cfg.connected || !cfg.auto) return;
    if (!dirtySince) dirtySince = Date.now();
    schedule(Math.max(0, Math.min(QUIET_MS, dirtySince + MAX_WAIT_MS - Date.now())));
  });

  // Al abrir la app: si el último respaldo tiene más de un día, hace uno en cuanto se carguen los datos.
  const cfg0 = loadCfg();
  if (cfg0.connected && cfg0.auto && (!cfg0.lastAt || Date.now() - new Date(cfg0.lastAt).getTime() > DAILY_MS)) schedule(45_000);

  return () => {
    off();
    window.clearTimeout(timer);
  };
}
