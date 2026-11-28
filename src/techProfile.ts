import { useEffect, useSyncExternalStore } from 'react';
import { client } from './data';
import { cleanProfile, getTechProfile, isValidWhatsapp, setTechProfile, subscribeTechProfile, type TechProfile } from './techProfileStore';

export { getTechProfile, type TechProfile } from './techProfileStore';

const ID = 'main';
type Mode = 'userPool' | 'identityPool' | 'apiKey';
let workingMode: Mode | undefined;

// Perfil vigente; la pantalla se redibuja sola cuando el técnico lo cambia.
export const useTechProfile = (): TechProfile => useSyncExternalStore(subscribeTechProfile, getTechProfile, getTechProfile);

// Lee el perfil probando primero el acceso que ya funcionó: sesión iniciada → invitado → clave de API
// (el invitado y quien aún no inicia sesión también deben ver el WhatsApp del técnico).
// undefined = no se pudo leer · null = el técnico aún no guardó su perfil.
async function readProfile(): Promise<TechProfile | null | undefined> {
  const order = Array.from(new Set<Mode>([...(workingMode ? [workingMode] : []), 'userPool', 'identityPool', 'apiKey']));
  for (const authMode of order) {
    try {
      const { data, errors } = await client.models.TechProfile.get({ id: ID }, { authMode });
      if (errors?.length) continue;
      workingMode = authMode;
      return data ? cleanProfile({ name: data.name, whatsapp: data.whatsapp, business: data.businessName ?? '' }) : null;
    } catch {
      /* se prueba el siguiente medio de acceso */
    }
  }
  return undefined;
}

export async function refreshTechProfile(): Promise<void> {
  const r = await readProfile();
  if (r !== undefined) setTechProfile(r); // null = sin perfil guardado: valores de config.ts
}

// El técnico guarda su perfil: se aplica de inmediato en su pantalla y los clientes lo reciben en su próxima lectura (≤ 1 min).
export async function saveTechProfile(input: TechProfile): Promise<void> {
  const name = input.name.replace(/\s+/g, ' ').trim();
  const whatsapp = input.whatsapp.replace(/\s+/g, ' ').trim();
  const business = input.business.replace(/\s+/g, ' ').trim();
  if (name.length < 2) throw new Error('Escribe tu nombre (mínimo 2 letras).');
  if (name.length > 60) throw new Error('El nombre es muy largo (máximo 60 caracteres).');
  if (business.length < 2) throw new Error('Escribe el nombre del negocio (mínimo 2 letras).');
  if (business.length > 60) throw new Error('El nombre del negocio es muy largo (máximo 60 caracteres).');
  if (!isValidWhatsapp(whatsapp)) throw new Error('El WhatsApp debe tener entre 8 y 15 dígitos (puede llevar guion, espacios o +).');
  const { data: cur, errors: readErrors } = await client.models.TechProfile.get({ id: ID });
  if (readErrors?.length) throw new Error(readErrors[0].message);
  const res = cur
    ? await client.models.TechProfile.update({ id: ID, name, whatsapp, businessName: business })
    : await client.models.TechProfile.create({ id: ID, name, whatsapp, businessName: business });
  if (res.errors?.length) throw new Error(res.errors[0].message);
  setTechProfile({ name, whatsapp, business });
}

// Se usa una vez en la raíz de la app: lee el perfil al abrir, cada minuto y al volver a la pestaña.
// "mode" vuelve a leerlo al cambiar de pantalla (por ejemplo, tras iniciar sesión).
export function useTechProfileSync(mode: unknown) {
  useEffect(() => {
    void refreshTechProfile();
    const t = window.setInterval(() => void refreshTechProfile(), 60_000);
    const onVisible = () => document.visibilityState === 'visible' && void refreshTechProfile();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [mode]);
}
