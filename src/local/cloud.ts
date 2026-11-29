/**
 * Conexión con Firebase (Auth + Firestore + Storage). Solo se activa si hay configuración en src/firebaseConfig.ts.
 * Los datos de cada modelo se mantienen en una caché en memoria sincronizada con Firestore (onSnapshot),
 * de modo que el resto de la app lee igual que en el modo local.
 */
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { collection, initializeFirestore, onSnapshot, query, where, type Firestore } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import { firebaseConfig } from '../firebaseConfig';
import { setRowsMem, type Row } from './db';

const env = import.meta.env as Record<string, string | undefined>;
export const cfg = {
  apiKey: env.VITE_FIREBASE_API_KEY || firebaseConfig.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || firebaseConfig.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfig.messagingSenderId,
  appId: env.VITE_FIREBASE_APP_ID || firebaseConfig.appId,
};

export const cloudEnabled = !!(cfg.apiKey && cfg.projectId);

let app: FirebaseApp | undefined;
export let fbAuth: Auth;
export let fs: Firestore;
export let fbStorage: FirebaseStorage;
if (cloudEnabled) {
  app = initializeApp(cfg);
  fbAuth = getAuth(app);
  // Detección automática de long polling: ayuda detrás de proxies e iframes (vista previa de AI Studio).
  fs = initializeFirestore(app, { ignoreUndefinedProperties: true, experimentalAutoDetectLongPolling: true });
  fbStorage = getStorage(app);
}

// ── Quién puede LEER qué (debe coincidir con firebase/firestore.rules) ──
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

// ── Sincronización de colecciones ──
export type SyncEvent = { kind: 'create' | 'update' | 'delete'; row: Row };
let handler: (model: string, events: SyncEvent[]) => void = () => undefined;
export const setSyncHandler = (fn: typeof handler) => {
  handler = fn;
};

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
  const col = collection(fs, model);
  const q = 'all' in scope ? col : query(col, where(scope.field, '==', scope.value));
  let initial = true;
  let done!: () => void;
  const first = new Promise<void>((r) => (done = r));
  const unsub = onSnapshot(
    q,
    (snap) => {
      setRowsMem(
        model,
        snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Row),
      );
      const events: SyncEvent[] = initial
        ? []
        : snap.docChanges().map((c) => ({
            kind: c.type === 'added' ? 'create' : c.type === 'modified' ? 'update' : 'delete',
            row: { ...c.doc.data(), id: c.doc.id } as Row,
          }));
      initial = false;
      done();
      handler(model, events);
    },
    (err) => {
      console.warn(`No se pudo leer ${model}:`, err);
      setRowsMem(model, []);
      initial = false;
      done();
      handler(model, []);
    },
  );
  subs.set(model, { unsub, first });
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
