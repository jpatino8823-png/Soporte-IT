/**
 * Configuración de Supabase (base de datos gratuita: PostgreSQL + cuentas + archivos).
 * Supabase → tu proyecto → Project Settings → API:
 *   url     = "Project URL"            (https://xxxxxxxx.supabase.co)
 *   anonKey = "anon public" key        (empieza con eyJ...)
 * Estos valores NO son secretos (van en el navegador); la seguridad la dan las políticas RLS de `supabase/schema.sql`.
 * NUNCA pegues aquí la clave "service_role".
 * También se pueden dar como variables VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.
 * Si quedan vacías, la app funciona en modo local (datos solo en este dispositivo).
 */
export const supabaseConfig = {
  url: 'https://lndcoljfzmfannhpzota.supabase.co/rest/v1/',
  anonKey: 'sb_publishable_ZJsCjwn9p-UAZga4qtwALw_Zz73iipM',
};
