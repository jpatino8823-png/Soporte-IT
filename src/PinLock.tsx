import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useAuthenticator } from './local/ui';
import { loadMeCache } from './offline';

// Bloqueo con PIN (de 4, 6, 8, 10 o 12 dígitos, a elección del técnico) para el MÓDULO DEL TÉCNICO: 5 minutos después de iniciar sesión se tapa la pantalla y se pide el PIN
// (el tiempo cuenta desde el inicio de sesión, aunque se esté usando la app). Al desbloquear vuelven a contar 5 minutos.
// - El PIN se crea la primera vez que el técnico entra (en cada dispositivo) y se guarda cifrado (PBKDF2-SHA256), nunca en claro.
// - Los clientes e invitados no lo ven.
// - Si olvidas el PIN: "Cerrar sesión", entrar de nuevo con tu contraseña y crear uno nuevo.

export const IDLE_MS = 5 * 60 * 1000;
const LENGTHS = [4, 6, 8, 10, 12]; // largos de PIN que se pueden elegir
const DEFAULT_LEN = 8;
const ACTIVE_KEY = 'soporte_pin_active'; // hora en que se inició sesión o se desbloqueó (compartida entre pestañas)
const FRESH_KEY = 'soporte_pin_fresh'; // se marca al cerrar sesión: el siguiente inicio de sesión no pide el PIN de inmediato
const FAIL_KEY = 'soporte_pin_fail';
const recKey = (u: string) => `soporte_pin_v1:${u}`;

type Rec = { s: string; h: string; i: number; n?: number }; // n = cantidad de dígitos del PIN (sin n: 8)
type Fail = { n: number; until: number };

const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* sin almacenamiento */
  }
};
const readActive = () => Number(get(ACTIVE_KEY)) || 0;
const readRec = (u: string): Rec | null => {
  try {
    const r = JSON.parse(get(recKey(u)) ?? 'null') as Rec | null;
    return r && r.s && r.h ? r : null;
  } catch {
    return null;
  }
};
const readFail = (): Fail => {
  try {
    const f = JSON.parse(get(FAIL_KEY) ?? 'null') as Fail | null;
    return f && typeof f.n === 'number' ? f : { n: 0, until: 0 };
  } catch {
    return { n: 0, until: 0 };
  }
};

/** Llamar al cerrar sesión con el botón "Salir": el siguiente inicio de sesión entra sin pedir el PIN enseguida. */
export const markFreshLogin = () => set(FRESH_KEY, '1');

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...Array.from(b)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(pin: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256);
  return b64(new Uint8Array(bits));
}
async function makeRec(pin: string): Promise<Rec> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const i = 100000;
  return { s: b64(salt), h: await derive(pin, salt, i), i, n: pin.length };
}
const checkPin = async (pin: string, r: Rec) => (await derive(pin, unb64(r.s), r.i)) === r.h;

// PINs demasiado fáciles de adivinar
const weak = (p: string) => /^(\d)\1+$/.test(p) || '012345678901'.includes(p) || '987654321098'.includes(p);

export default function TechPinGate({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  if (!enabled) return <>{children}</>;
  return <Gate>{children}</Gate>;
}

type Phase = 'setup' | 'locked' | 'open' | 'change';

function Gate({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuthenticator((c) => [c.user]);
  const userKey = (user?.signInDetails?.loginId || loadMeCache()?.email || user?.username || 'tecnico').toLowerCase();
  const [rec, setRec] = useState<Rec | null>(() => readRec(userKey));
  const [phase, setPhase] = useState<Phase>(() => {
    if (!readRec(userKey)) return 'setup';
    if (get(FRESH_KEY)) {
      set(FRESH_KEY, null);
      set(ACTIVE_KEY, String(Date.now()));
      return 'open';
    }
    return Date.now() - readActive() >= IDLE_MS ? 'locked' : 'open';
  });

  // Mientras está abierto: a los 5 minutos de haber iniciado sesión (o desbloqueado) se bloquea, se use o no la app.
  useEffect(() => {
    if (phase !== 'open') return;
    if (!readActive()) set(ACTIVE_KEY, String(Date.now()));
    const check = () => {
      if (Date.now() - readActive() >= IDLE_MS) setPhase('locked');
    };
    const onVis = () => {
      if (!document.hidden) check();
    };
    document.addEventListener('visibilitychange', onVis);
    const iv = window.setInterval(check, 1000);
    check();
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(iv);
    };
  }, [phase]);

  useEffect(() => {
    (window as unknown as { __bc?: string[] }).__bc?.push(`pin:${phase}`);
  }, [phase]);

  // Botones de "Mi perfil": bloquear ya / cambiar PIN
  useEffect(() => {
    const lock = () => setPhase((p) => (p === 'open' ? 'locked' : p));
    const change = () => setPhase((p) => (p === 'open' ? 'change' : p));
    window.addEventListener('soporte-pin-lock', lock);
    window.addEventListener('soporte-pin-change', change);
    return () => {
      window.removeEventListener('soporte-pin-lock', lock);
      window.removeEventListener('soporte-pin-change', change);
    };
  }, []);

  const unlocked = () => {
    set(FAIL_KEY, null);
    set(ACTIVE_KEY, String(Date.now())); // vuelven a contar 5 minutos
    setPhase('open');
  };
  const forgot = () => {
    if (!window.confirm('¿Olvidaste el PIN?\n\nSe cerrará tu sesión. Al entrar de nuevo con tu contraseña podrás crear un PIN nuevo.')) return;
    set(recKey(userKey), null);
    set(FAIL_KEY, null);
    set(FRESH_KEY, '1');
    signOut();
  };

  const hidden = phase !== 'open';
  return (
    <>
      <div style={hidden ? { visibility: 'hidden' } : undefined} aria-hidden={hidden}>
        {children}
      </div>
      {hidden && (
        <PinScreen
          phase={phase}
          rec={rec}
          onSaved={(r) => {
            set(recKey(userKey), JSON.stringify(r));
            setRec(r);
            unlocked();
          }}
          onUnlocked={unlocked}
          onCancelChange={() => setPhase('open')}
          onForgot={forgot}
        />
      )}
    </>
  );
}

function PinScreen({
  phase,
  rec,
  onSaved,
  onUnlocked,
  onCancelChange,
  onForgot,
}: {
  phase: Phase;
  rec: Rec | null;
  onSaved: (r: Rec) => void;
  onUnlocked: () => void;
  onCancelChange: () => void;
  onForgot: () => void;
}) {
  const [cur, setCur] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(() => Math.max(0, Math.ceil((readFail().until - Date.now()) / 1000)));
  const needCurrent = phase === 'locked' || phase === 'change';
  const needNew = phase === 'setup' || phase === 'change';
  const curLen = rec?.n ?? DEFAULT_LEN; // largo del PIN actual
  const [len, setLen] = useState(rec?.n ?? DEFAULT_LEN); // largo del PIN nuevo

  useEffect(() => {
    if (wait <= 0) return;
    const iv = window.setInterval(() => setWait(Math.max(0, Math.ceil((readFail().until - Date.now()) / 1000))), 1000);
    return () => window.clearInterval(iv);
  }, [wait > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const digits = (v: string, max: number) => v.replace(/\D/g, '').slice(0, max);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy || wait > 0) return;
    setError('');
    if (needCurrent && cur.length !== curLen) return setError(`El PIN tiene ${curLen} dígitos.`);
    if (needNew) {
      if (pin.length !== len) return setError(`El PIN nuevo debe tener ${len} dígitos.`);
      if (weak(pin)) return setError('Ese PIN es muy fácil de adivinar (repetido o consecutivo). Elige otro.');
      if (pin !== pin2) return setError('Los dos PIN no coinciden.');
    }
    if (!crypto?.subtle) return setError('Este navegador no permite crear el PIN de forma segura.');
    setBusy(true);
    try {
      if (needCurrent && rec) {
        const ok = await checkPin(cur, rec);
        if (!ok) {
          const f = readFail();
          const n = f.n + 1;
          const until = n >= 5 ? Date.now() + Math.min(900, 30 * 2 ** (n - 5)) * 1000 : 0;
          set(FAIL_KEY, JSON.stringify({ n, until }));
          setCur('');
          setWait(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
          setError(n >= 5 ? 'PIN incorrecto. Espera para intentar otra vez.' : `PIN incorrecto (${n} de 5 intentos).`);
          return;
        }
      }
      if (needNew) onSaved(await makeRec(pin));
      else onUnlocked();
    } catch {
      setError('No se pudo verificar el PIN. Intenta otra vez.');
    } finally {
      setBusy(false);
    }
  };

  const title = phase === 'setup' ? 'Crea tu PIN de seguridad' : phase === 'change' ? 'Cambiar PIN' : 'Módulo bloqueado';
  const sub =
    phase === 'setup'
      ? 'Elige cuántos dígitos tendrá tu PIN y créalo. Se pedirá cada 5 minutos, contados desde que inicias sesión.'
      : phase === 'change'
        ? 'Escribe tu PIN actual y el nuevo.'
        : `Pasaron 5 minutos desde que iniciaste sesión. Escribe tu PIN de ${curLen} dígitos para continuar.`;

  const field = (label: string, v: string, setV: (s: string) => void, max: number, auto = false, done?: () => void) => (
    <div>
      <label>{label}</label>
      <input
        className="pin-input"
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        maxLength={max}
        value={v}
        autoFocus={auto}
        disabled={busy || wait > 0}
        onChange={(e) => {
          const d = digits(e.target.value, max);
          setV(d);
          if (d.length === max) done?.();
        }}
        aria-label={label}
      />
    </div>
  );

  return (
    <div className="pin-lock" role="dialog" aria-modal="true" aria-label={title}>
      <form className="pin-card" onSubmit={submit}>
        <div style={{ fontSize: 40 }} aria-hidden="true">
          🔒
        </div>
        <h2 style={{ margin: '4px 0' }}>{title}</h2>
        <p className="muted" style={{ margin: '0 0 12px' }}>
          {sub}
        </p>
        {needCurrent && field(phase === 'change' ? 'PIN actual' : 'PIN', cur, setCur, curLen, true, phase === 'locked' ? () => window.setTimeout(() => document.getElementById('pin-go')?.click(), 0) : undefined)}
        {needNew && (
          <div style={{ margin: '4px 0 10px' }}>
            <label>Dígitos del PIN{phase === 'change' ? ' nuevo' : ''}</label>
            <div className="row" style={{ justifyContent: 'center', gap: 6 }} role="group" aria-label="Cantidad de dígitos">
              {LENGTHS.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={n === len ? '' : 'ghost'}
                  aria-pressed={n === len}
                  disabled={busy}
                  onClick={() => {
                    setLen(n);
                    setPin((v) => v.slice(0, n));
                    setPin2((v) => v.slice(0, n));
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}
        {needNew && field(phase === 'change' ? 'PIN nuevo' : 'PIN', pin, setPin, len, phase === 'setup')}
        {needNew && field('Repite el PIN', pin2, setPin2, len)}
        {wait > 0 && <p style={{ color: 'var(--bad)' }}>Demasiados intentos. Espera {wait >= 60 ? `${Math.ceil(wait / 60)} min` : `${wait} s`}.</p>}
        {error && wait <= 0 && <p style={{ color: 'var(--bad)' }}>{error}</p>}
        <div className="row" style={{ marginTop: 12, justifyContent: 'center' }}>
          <button id="pin-go" type="submit" disabled={busy || wait > 0}>
            {busy ? 'Verificando…' : phase === 'setup' ? 'Guardar PIN' : phase === 'change' ? 'Cambiar PIN' : 'Desbloquear'}
          </button>
          {phase === 'change' && (
            <button type="button" className="ghost" onClick={onCancelChange}>
              Cancelar
            </button>
          )}
        </div>
        {phase !== 'change' && (
          <p style={{ margin: '14px 0 0' }}>
            <button type="button" className="ghost" onClick={onForgot}>
              {phase === 'setup' ? 'Cerrar sesión' : '¿Olvidaste el PIN? Cerrar sesión'}
            </button>
          </p>
        )}
      </form>
    </div>
  );
}
