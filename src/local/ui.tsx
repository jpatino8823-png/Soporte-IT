/**
 * Reemplazo de @aws-amplify/ui-react (Authenticator y useAuthenticator): cuentas de Firebase o locales.
 * Reutiliza las clases del diseño original para que la pantalla de acceso se vea igual.
 */
import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { currentUser, localSignIn, localSignUp, onSessionChange, signOut as doSignOut } from './auth';

export const translations = {};

type Ctx = { user: { username: string; userId: string; signInDetails: { loginId: string } } | undefined; signOut: () => void; authStatus: 'authenticated' | 'unauthenticated' };

function snapshot(): Ctx {
  const u = currentUser();
  return {
    user: u ? { username: u.email, userId: u.sub, signInDetails: { loginId: u.email } } : undefined,
    signOut: () => void doSignOut(),
    authStatus: u ? 'authenticated' : 'unauthenticated',
  };
}

const AuthCtx = createContext<Ctx | null>(null);

function useSession(): Ctx {
  const [, tick] = useState(0);
  useEffect(() => onSessionChange(() => tick((n) => n + 1)), []);
  return snapshot();
}

export function useAuthenticator(_selector?: (c: Ctx) => unknown[]): Ctx {
  const fromCtx = useContext(AuthCtx);
  const live = useSession();
  return fromCtx ?? live;
}

type Components = { Header?: () => ReactNode; SignUp?: { Header?: () => ReactNode } };

function Form({ tech, components }: { tech: boolean; components?: Components }) {
  const [tab, setTab] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (tab === 'up' && pw !== pw2) return setErr('Las contraseñas no coinciden.');
    setBusy(true);
    try {
      if (tab === 'up') await localSignUp(email, pw, tech);
      else await localSignIn(email, pw, tech);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'No se pudo iniciar la sesión.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-amplify-authenticator="">
      <div data-amplify-container="">
        <div data-amplify-router="">
          {components?.Header?.()}
          <div className="amplify-tabs__list" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'in'} data-state={tab === 'in' ? 'active' : ''} className="amplify-tabs__item" onClick={() => setTab('in')}>
              Iniciar sesión
            </button>
            <button type="button" role="tab" aria-selected={tab === 'up'} data-state={tab === 'up' ? 'active' : ''} className="amplify-tabs__item" onClick={() => setTab('up')}>
              Crear cuenta
            </button>
          </div>
          {tab === 'up' && components?.SignUp?.Header?.()}
          <form data-amplify-form="" className="local-auth-form" onSubmit={submit}>
            <label className="amplify-label" htmlFor="la-email">Correo electrónico</label>
            <input id="la-email" className="amplify-input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="correo@ejemplo.com" />
            <label className="amplify-label" htmlFor="la-pw">Contraseña</label>
            <div className="local-auth-pw">
              <input id="la-pw" className="amplify-input" type={show ? 'text' : 'password'} autoComplete={tab === 'up' ? 'new-password' : 'current-password'} required minLength={6} value={pw} onChange={(e) => setPw(e.target.value)} />
              <button type="button" className="amplify-field__show-password" onClick={() => setShow((s) => !s)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                {show ? '🙈' : '👁️'}
              </button>
            </div>
            {tab === 'up' && (
              <>
                <label className="amplify-label" htmlFor="la-pw2">Confirmar contraseña</label>
                <input id="la-pw2" className="amplify-input" type={show ? 'text' : 'password'} autoComplete="new-password" required minLength={6} value={pw2} onChange={(e) => setPw2(e.target.value)} />
              </>
            )}
            {err && <div className="amplify-alert" role="alert" style={{ background: '#fde8e5', color: '#7a1f14', padding: '10px 12px' }}>{err}</div>}
            <button type="submit" className="amplify-button--primary" disabled={busy}>
              {busy ? 'Un momento…' : tab === 'up' ? 'Crear cuenta' : 'Entrar'}
            </button>
            {tech && tab === 'up' && (
              <p className="auth-hint" style={{ margin: 0 }}>Al entrar por este acceso, tu cuenta se agrega al grupo de técnicos.</p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}

export function Authenticator({ children, components, role }: { children?: ReactNode; components?: Components; signUpAttributes?: string[]; role?: 'TECNICO' | 'CLIENTE' }) {
  const session = useSession();
  if (session.authStatus !== 'authenticated') return <Form tech={role === 'TECNICO'} components={components} />;
  return <AuthCtx.Provider value={session}>{children}</AuthCtx.Provider>;
}

Authenticator.Provider = function Provider({ children }: { children?: ReactNode }) {
  const session = useSession();
  return <AuthCtx.Provider value={session}>{children}</AuthCtx.Provider>;
};
