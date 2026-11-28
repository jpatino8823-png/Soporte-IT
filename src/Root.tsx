import { useTechProfileSync } from './techProfile';
import { useState } from 'react';
import { Authenticator } from './local/ui';
import { loadMeCache } from './offline';
import App from './App';
import TechPinGate from './PinLock';
import Clock from './Clock';
import VersionTag from './VersionTag';
import Welcome from './Welcome';
import { BUSINESS } from './config';
import GuestQuote from './GuestQuote';

export type Mode = 'CLIENTE' | 'TECNICO' | 'INVITADO';

const KEY = 'soporte_modo';

const loadMode = (): Mode | null => {
  try {
    const v = sessionStorage.getItem(KEY);
    return v === 'CLIENTE' || v === 'TECNICO' || v === 'INVITADO' ? v : null;
  } catch {
    return null;
  }
};

const saveMode = (m: Mode | null) => {
  try {
    if (m) sessionStorage.setItem(KEY, m);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* sin almacenamiento: se ignora */
  }
};

export default function Root() {
  const [mode, setModeState] = useState<Mode | null>(loadMode());
  // Si la app se abre sin internet y ya había una sesión en este dispositivo, se entra sin pasar por el inicio de sesión
  // (que necesita red). Al volver el internet la sesión se renueva sola al sincronizar.
  const [offlineBoot] = useState(() => !navigator.onLine && !!loadMeCache());
  // Nombre y WhatsApp del técnico: se leen al abrir la app (también para invitados y clientes) y se actualizan solos.
  useTechProfileSync(mode);

  const setMode = (m: Mode | null) => {
    saveMode(m);
    setModeState(m);
  };

  if (!mode) return <Welcome onSelect={setMode} />;

  // Invitado: sin registro ni inicio de sesión.
  if (mode === 'INVITADO') return <GuestQuote onBack={() => setMode(null)} />;

  if (offlineBoot) {
    return (
      <Authenticator.Provider>
        <TechPinGate enabled={mode === 'TECNICO'}>
          <App mode={mode} onChangeMode={setMode} />
        </TechPinGate>
      </Authenticator.Provider>
    );
  }

  const tech = mode === 'TECNICO';
  return (
    <Authenticator
      role={tech ? 'TECNICO' : 'CLIENTE'}
      signUpAttributes={['email']}
      components={{
        Header() {
          return (
            <div className="auth-head">
              <div className="auth-plate">
                <img className="auth-logo" src={`${import.meta.env.BASE_URL}logo.svg`} alt={BUSINESS.name} />
              </div>
              <h1
                className="auth-title"
                style={{ color: '#0a2540', fontWeight: 800, textShadow: 'none', opacity: 1 }}
              >
                {tech ? 'Acceso del técnico' : 'Acceso de clientes'}
              </h1>
              <p
                className="auth-sub"
                style={{ color: '#1f3147', fontWeight: 500, textShadow: 'none', opacity: 1 }}
              >
                {tech
                  ? 'Inicia sesión con tu cuenta de técnico.'
                  : 'Inicia sesión o crea tu cuenta para pedir soporte y ver tus cotizaciones.'}
              </p>
              <div className="auth-role">
                Entrando como <strong>{tech ? 'técnico' : 'cliente'}</strong>
                <button type="button" className="ghost" onClick={() => setMode(null)}>
                  Cambiar
                </button>
              </div>
              <div className="auth-meta">
                <Clock center />
                <VersionTag className="plain" />
              </div>
            </div>
          );
        },
        SignUp: {
          Header() {
            return tech ? null : (
              <p className="auth-hint">Solo necesitas tu correo y una contraseña. Tu nombre lo agrega el técnico después.</p>
            );
          },
        },
      }}
    >
      <TechPinGate enabled={mode === 'TECNICO'}>
          <App mode={mode} onChangeMode={setMode} />
        </TechPinGate>
    </Authenticator>
  );
}
