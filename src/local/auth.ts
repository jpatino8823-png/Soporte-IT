/**
 * Sesión y cuentas.
 *  - Con Firebase configurado: Firebase Authentication (correo + contraseña) y un perfil en Firestore `users/{uid}`
 *    con el grupo "Tecnicos". Quien entra por el acceso de técnico se agrega a sí mismo a ese grupo.
 *  - Sin Firebase: cuentas locales en este navegador.
 */
import { kvGet, kvSet } from './db';
import { Hub } from './utils';
import { cloudEnabled, fbAuth, fs } from './cloud';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut as fbSignOut, onAuthStateChanged } from 'firebase/auth';
import { collection, doc, getDocs, getDoc, setDoc, updateDoc } from 'firebase/firestore';

export type LocalUser = { sub: string; email: string; name: string; groups: string[]; createdAt: string; salt: string; hash: string; enabled: boolean };

const USERS = 'users';
const SESSION = 'session';

export const loadUsers = (): LocalUser[] => kvGet<LocalUser[]>(USERS, []);
export const saveUsers = (u: LocalUser[]) => kvSet(USERS, u);

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function hashPw(pw: string, salt: string) {
  try {
    const data = new TextEncoder().encode(`${salt}:${pw}`);
    return hex(await crypto.subtle.digest('SHA-256', data));
  } catch {
    return `plain:${salt}:${pw}`; // contexto sin crypto.subtle
  }
}

type Listener = () => void;
const listeners = new Set<Listener>();
export const onSessionChange = (l: Listener) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const emit = () => listeners.forEach((l) => l());

// ── Nube ──
let cloudUser: LocalUser | null = null;

const profileOf = (uid: string, email: string, d: Record<string, any> | undefined): LocalUser => ({
  sub: uid,
  email: d?.email ?? email,
  name: d?.name ?? '',
  groups: Array.isArray(d?.groups) ? d!.groups : [],
  createdAt: d?.createdAt ?? new Date().toISOString(),
  salt: '',
  hash: '',
  enabled: d?.enabled !== false,
});

async function loadProfile(uid: string, email: string, tech: boolean): Promise<LocalUser> {
  const ref = doc(fs, 'users', uid);
  const snap = await getDoc(ref);
  let u: LocalUser;
  if (snap.exists()) {
    u = profileOf(uid, email, snap.data());
    if (tech && !u.groups.includes('Tecnicos')) {
      u.groups = [...u.groups, 'Tecnicos'];
      await updateDoc(ref, { groups: u.groups });
    }
  } else {
    u = profileOf(uid, email, { email, groups: tech ? ['Tecnicos'] : [], enabled: true });
    await setDoc(ref, { email: u.email, name: u.name, groups: u.groups, createdAt: u.createdAt, enabled: true });
  }
  return u;
}

function friendly(e: unknown): Error {
  const code = (e as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-credential': 'Correo o contraseña incorrectos.',
    'auth/wrong-password': 'Correo o contraseña incorrectos.',
    'auth/user-not-found': 'Correo o contraseña incorrectos.',
    'auth/invalid-email': 'Escribe un correo válido.',
    'auth/email-already-in-use': 'Ya existe una cuenta con ese correo. Inicia sesión.',
    'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
    'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
    'auth/network-request-failed': 'Sin conexión. Revisa tu internet.',
    'auth/operation-not-allowed': 'En Firebase falta activar el acceso con correo y contraseña (Authentication → Sign-in method).',
    'permission-denied': 'Firebase negó el permiso: revisa que las reglas de Firestore estén publicadas.',
  };
  return new Error(map[code] ?? (e instanceof Error ? e.message : 'No se pudo completar la operación.'));
}

/** Se llama antes de pintar: restaura la sesión de Firebase si ya había una. */
export async function initAuth(): Promise<void> {
  if (!cloudEnabled) return;
  try {
    await fbAuth.authStateReady();
    const fu = fbAuth.currentUser;
    if (fu) cloudUser = await loadProfile(fu.uid, fu.email ?? '', false);
  } catch (e) {
    console.warn('No se pudo restaurar la sesión', e);
  }
  onAuthStateChanged(fbAuth, (fu) => {
    // Cierre de sesión desde otra pestaña o sesión vencida.
    if (!fu && cloudUser) {
      cloudUser = null;
      Hub.dispatch('auth', { event: 'signedOut' });
      emit();
    }
  });
}

export const currentUser = (): LocalUser | null => {
  if (cloudEnabled) return cloudUser?.enabled ? cloudUser : null;
  const sub = kvGet<string | null>(SESSION, null);
  return sub ? loadUsers().find((u) => u.sub === sub && u.enabled) ?? null : null;
};

export async function localSignUp(email: string, password: string, tech: boolean, name = ''): Promise<void> {
  const e = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('Escribe un correo válido.');
  if (password.length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');

  if (cloudEnabled) {
    try {
      const cred = await createUserWithEmailAndPassword(fbAuth, e, password);
      const u = profileOf(cred.user.uid, e, { email: e, name, groups: tech ? ['Tecnicos'] : [], enabled: true });
      await setDoc(doc(fs, 'users', u.sub), { email: u.email, name: u.name, groups: u.groups, createdAt: u.createdAt, enabled: true });
      cloudUser = u;
    } catch (ex) {
      throw friendly(ex);
    }
    Hub.dispatch('auth', { event: 'signedIn' });
    emit();
    return;
  }

  const users = loadUsers();
  if (users.some((u) => u.email === e)) throw new Error('Ya existe una cuenta con ese correo. Inicia sesión.');
  const salt = crypto.randomUUID();
  const user: LocalUser = {
    sub: crypto.randomUUID(),
    email: e,
    name,
    groups: tech ? ['Tecnicos'] : [],
    createdAt: new Date().toISOString(),
    salt,
    hash: await hashPw(password, salt),
    enabled: true,
  };
  saveUsers([...users, user]);
  kvSet(SESSION, user.sub);
  Hub.dispatch('auth', { event: 'signedIn' });
  emit();
}

export async function localSignIn(email: string, password: string, tech: boolean): Promise<void> {
  const e = email.trim().toLowerCase();

  if (cloudEnabled) {
    try {
      const cred = await signInWithEmailAndPassword(fbAuth, e, password);
      cloudUser = await loadProfile(cred.user.uid, e, tech); // por el acceso de técnico, la cuenta se agrega al grupo "Tecnicos"
    } catch (ex) {
      throw friendly(ex);
    }
    if (!cloudUser.enabled) {
      cloudUser = null;
      await fbSignOut(fbAuth);
      throw new Error('Esta cuenta está desactivada.');
    }
    Hub.dispatch('auth', { event: 'signedIn' });
    emit();
    return;
  }

  const users = loadUsers();
  const u = users.find((x) => x.email === e);
  if (!u || (await hashPw(password, u.salt)) !== u.hash) throw new Error('Correo o contraseña incorrectos.');
  // Quien entra por "técnico" con una cuenta que aún no es técnico y aún no hay ningún técnico: se promueve (primer uso).
  if (tech && !u.groups.includes('Tecnicos') && !users.some((x) => x.groups.includes('Tecnicos'))) {
    u.groups = [...u.groups, 'Tecnicos'];
    saveUsers(users);
  }
  kvSet(SESSION, u.sub);
  Hub.dispatch('auth', { event: 'signedIn' });
  emit();
}

export async function signOut(): Promise<void> {
  if (cloudEnabled) {
    cloudUser = null;
    try {
      await fbSignOut(fbAuth);
    } catch {
      /* ya estaba cerrada */
    }
  } else {
    kvSet(SESSION, null);
  }
  Hub.dispatch('auth', { event: 'signedOut' });
  emit();
}

export async function getCurrentUser() {
  const u = currentUser();
  if (!u) throw new Error('No hay sesión.');
  return { username: u.email, userId: u.sub };
}

export async function fetchAuthSession() {
  const u = currentUser();
  if (!u) return { tokens: undefined };
  return {
    tokens: {
      accessToken: { payload: { 'cognito:groups': u.groups, sub: u.sub } as Record<string, unknown> },
      idToken: { payload: { email: u.email, sub: u.sub } as Record<string, unknown> },
    },
    userSub: u.sub,
  };
}

export async function fetchUserAttributes(): Promise<{ email?: string; name?: string; sub?: string }> {
  const u = currentUser();
  if (!u) throw new Error('No hay sesión.');
  return { email: u.email, name: u.name, sub: u.sub };
}

/** Ajusta nombre/estado de otro usuario (solo técnico). */
export async function adminUpdateUser(sub: string, patch: { name?: string }): Promise<boolean> {
  if (cloudEnabled) {
    await updateDoc(doc(fs, 'users', sub), patch);
    return true;
  }
  const users = loadUsers();
  const u = users.find((x) => x.sub === sub);
  if (!u) return false;
  Object.assign(u, patch);
  saveUsers(users);
  return true;
}

export async function adminListUsers(): Promise<LocalUser[]> {
  if (cloudEnabled) {
    const snap = await getDocs(collection(fs, 'users'));
    return snap.docs.map((d) => profileOf(d.id, '', d.data()));
  }
  return loadUsers();
}
