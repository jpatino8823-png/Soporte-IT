/**
 * Sesión y cuentas.
 *  - Con Supabase configurado: Supabase Auth (correo + contraseña) y un perfil en la tabla `profiles`
 *    con el grupo "Tecnicos". Quien entra por el acceso de técnico se agrega a sí mismo a ese grupo.
 *  - Sin Supabase: cuentas locales en este navegador.
 */
import { kvGet, kvSet } from './db';
import { Hub } from './utils';
import { cloudEnabled, friendlyDb, supabase, unregisterAlertDevice } from './cloud';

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
  createdAt: d?.created_at ?? new Date().toISOString(),
  salt: '',
  hash: '',
  enabled: d?.enabled !== false,
});

async function loadProfile(uid: string, email: string, tech: boolean): Promise<LocalUser> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
  if (error) throw error;
  let u: LocalUser;
  if (data) {
    u = profileOf(uid, email, data);
    if (tech && !u.groups.includes('Tecnicos')) {
      u.groups = [...u.groups, 'Tecnicos'];
      const r = await supabase.from('profiles').update({ groups: u.groups }).eq('id', uid);
      if (r.error) throw r.error;
    }
  } else {
    u = profileOf(uid, email, { email, groups: tech ? ['Tecnicos'] : [], enabled: true });
    const r = await supabase.from('profiles').insert({ id: uid, email: u.email, name: u.name, groups: u.groups, enabled: true });
    if (r.error) throw r.error;
  }
  return u;
}

function friendly(e: unknown): Error {
  const m = (e as { message?: string })?.message ?? '';
  if (/invalid login credentials/i.test(m)) return new Error('Correo o contraseña incorrectos.');
  if (/already registered|already been registered/i.test(m)) return new Error('Ya existe una cuenta con ese correo. Inicia sesión.');
  if (/password should be at least|weak password/i.test(m)) return new Error('La contraseña debe tener al menos 6 caracteres.');
  if (/invalid.*email|unable to validate email/i.test(m)) return new Error('Escribe un correo válido.');
  if (/email not confirmed/i.test(m)) return new Error('Falta confirmar el correo. En Supabase desactiva «Confirm email» (Authentication → Providers → Email) o abre el enlace que llegó al correo.');
  if (/rate limit|too many/i.test(m)) return new Error('Demasiados intentos. Espera unos minutos e inténtalo de nuevo.');
  if (/signups not allowed|signup is disabled/i.test(m)) return new Error('En Supabase están desactivados los registros (Authentication → Sign In / Providers).');
  return new Error(friendlyDb(e as { message?: string; code?: string }));
}

/** Se llama antes de pintar: restaura la sesión de Supabase si ya había una. */
export async function initAuth(): Promise<void> {
  if (!cloudEnabled) return;
  try {
    const { data } = await supabase.auth.getSession();
    const su = data.session?.user;
    if (su) cloudUser = await loadProfile(su.id, su.email ?? '', false);
  } catch (e) {
    console.warn('No se pudo restaurar la sesión', e);
  }
  supabase.auth.onAuthStateChange((event) => {
    // Cierre de sesión desde otra pestaña o sesión vencida (sin llamar a Supabase aquí dentro).
    if (event === 'SIGNED_OUT' && cloudUser) {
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
      const { data, error } = await supabase.auth.signUp({ email: e, password });
      if (error) throw error;
      if (!data.user) throw new Error('No se pudo crear la cuenta.');
      if (!data.session) throw new Error('Cuenta creada, pero falta confirmar el correo. Abre el enlace que llegó a tu correo, o en Supabase desactiva «Confirm email» (Authentication → Providers → Email).');
      const u = profileOf(data.user.id, e, { email: e, name, groups: tech ? ['Tecnicos'] : [], enabled: true });
      const r = await supabase.from('profiles').insert({ id: u.sub, email: u.email, name: u.name, groups: u.groups, enabled: true });
      if (r.error) throw r.error;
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
      const { data, error } = await supabase.auth.signInWithPassword({ email: e, password });
      if (error) throw error;
      cloudUser = await loadProfile(data.user.id, e, tech); // por el acceso de técnico, la cuenta se agrega al grupo "Tecnicos"
    } catch (ex) {
      throw friendly(ex);
    }
    if (!cloudUser.enabled) {
      cloudUser = null;
      await supabase.auth.signOut();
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
    await unregisterAlertDevice(); // con la sesión aún abierta
    cloudUser = null;
    try {
      await supabase.auth.signOut();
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
    const { error } = await supabase.from('profiles').update(patch).eq('id', sub);
    if (error) throw new Error(friendlyDb(error));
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
    const { data, error } = await supabase.from('profiles').select('*');
    if (error) throw new Error(friendlyDb(error));
    return (data ?? []).map((d: Record<string, any>) => profileOf(d.id, '', d));
  }
  return loadUsers();
}
