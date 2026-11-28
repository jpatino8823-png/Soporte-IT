import { BUSINESS } from './config';

// Perfil del técnico (nombre, WhatsApp y nombre del negocio) que ven los clientes y que sale en cotizaciones, preinspecciones y órdenes.
// Este archivo no usa la red: guarda el perfil vigente en memoria (y una copia en el dispositivo para que se vea al abrir
// sin internet). Quien lo necesita fuera de pantallas (PDF, textos para compartir) lo lee con getTechProfile().

export type TechProfile = { name: string; whatsapp: string; business: string };

// Nombre del negocio de fábrica (config.ts). Se captura antes de aplicar el que guarde el técnico.
export const DEFAULT_BUSINESS_NAME = BUSINESS.name;

// Valores de respaldo (config.ts): se usan mientras el técnico no guarde su perfil.
export const DEFAULT_PROFILE: TechProfile = { name: BUSINESS.owner, whatsapp: BUSINESS.whatsapp, business: DEFAULT_BUSINESS_NAME };

const CACHE_KEY = 'tech_profile_v1';

export const cleanProfile = (p?: Partial<TechProfile> | null): TechProfile => ({
  name: (p?.name ?? '').replace(/\s+/g, ' ').trim() || DEFAULT_PROFILE.name,
  whatsapp: (p?.whatsapp ?? '').replace(/\s+/g, ' ').trim() || DEFAULT_PROFILE.whatsapp,
  business: (p?.business ?? '').replace(/\s+/g, ' ').trim() || DEFAULT_PROFILE.business,
});

// Un WhatsApp válido tiene entre 8 y 15 dígitos (con o sin código de país, guiones o espacios).
export const isValidWhatsapp = (v: string) => {
  const d = v.replace(/\D/g, '');
  return d.length >= 8 && d.length <= 15 && /^[\d\s+()-]+$/.test(v.trim());
};

const load = (): TechProfile => {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(CACHE_KEY);
    return raw ? cleanProfile(JSON.parse(raw) as Partial<TechProfile>) : DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
};

let current: TechProfile = load();
// El nombre del negocio se aplica a BUSINESS.name: así cotizaciones, PDF, facturas, órdenes y mensajes lo toman sin cambiar cada pantalla.
BUSINESS.name = current.business;
const listeners = new Set<() => void>();

export const getTechProfile = (): TechProfile => current;

// Para rótulos decorativos que antes decían "Tekno Soluciones" en minúsculas/mayúsculas mixtas: si el negocio conserva su nombre
// de fábrica se ve igual que antes; si el técnico lo cambió, se muestra el nombre nuevo.
export const businessLabel = (): string => (current.business === DEFAULT_BUSINESS_NAME ? 'Tekno Soluciones' : current.business);

export const subscribeTechProfile = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

// Aplica un perfil nuevo: solo avisa a las pantallas si algo cambió (así no se redibuja de más).
export const setTechProfile = (p: Partial<TechProfile> | null | undefined) => {
  const next = cleanProfile(p);
  if (next.name === current.name && next.whatsapp === current.whatsapp && next.business === current.business) return;
  current = next;
  BUSINESS.name = next.business;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CACHE_KEY, JSON.stringify(next));
  } catch {
    /* sin almacenamiento: se ignora */
  }
  listeners.forEach((l) => l());
};
