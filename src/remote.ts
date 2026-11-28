// Utilidades del acceso remoto (AnyDesk).

/** Devuelve el ID limpio (9 o 10 dígitos, o alias usuario@ad) o null si no es válido. */
export const normalizeAnydeskId = (raw: string): string | null => {
  const v = raw.trim();
  const digits = v.replace(/[\s.-]/g, '');
  if (/^\d{9,10}$/.test(digits)) return digits;
  const alias = v.replace(/\s/g, '').toLowerCase();
  if (/^[a-z0-9._-]{3,}@ad$/.test(alias)) return alias;
  return null;
};

/** 123456789 → "123 456 789" (los alias se dejan igual). */
export const formatAnydeskId = (id: string): string => (/^\d+$/.test(id) ? id.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : id);

/** Enlace que abre AnyDesk con ese ID (si AnyDesk está instalado en el equipo). */
export const anydeskUri = (id: string): string => `anydesk:${id}`;

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

// ===== Permiso del cliente para el acceso remoto =====
export const REMOTE_AUTH_HOURS = 4; // el permiso vence solo

export const REMOTE_PERMS = [
  { id: 'VER', icon: '👁️', label: 'Ver mi pantalla' },
  { id: 'CONTROL', icon: '🖱️', label: 'Controlar teclado y mouse' },
  { id: 'ARCHIVOS', icon: '📁', label: 'Transferir archivos' },
  { id: 'REINICIAR', icon: '🔄', label: 'Reiniciar el equipo y reconectarse' },
  { id: 'INSTALAR', icon: '⚙️', label: 'Instalar, configurar o quitar programas' },
] as const;
export const ALL_PERMS: string[] = REMOTE_PERMS.map((p) => p.id);
export const permsText = (ids: (string | null)[] | null | undefined): string => {
  const list = (ids ?? []).filter(Boolean) as string[];
  if (list.length >= ALL_PERMS.length) return 'permiso total';
  return REMOTE_PERMS.filter((p) => list.includes(p.id)).map((p) => p.label.toLowerCase()).join(', ') || 'sin permisos';
};

export type RemoteState = 'COMPARTIDO' | 'SOLICITADA' | 'AUTORIZADA' | 'RECHAZADA' | 'FINALIZADA' | 'VENCIDA';
export const STATE_LABEL: Record<RemoteState, string> = {
  COMPARTIDO: 'ID compartido',
  SOLICITADA: 'Esperando autorización',
  AUTORIZADA: 'Autorizada',
  RECHAZADA: 'No autorizada',
  FINALIZADA: 'Finalizada',
  VENCIDA: 'Permiso vencido',
};

type StateRow = { state?: string | null; authorizedAt?: string | null };
/** Estado real: una autorización vence a las REMOTE_AUTH_HOURS horas. */
export const remoteState = (r: StateRow, now = Date.now()): RemoteState => {
  const s = (r.state as RemoteState | null | undefined) ?? 'COMPARTIDO';
  if (s === 'AUTORIZADA') {
    const t = r.authorizedAt ? Date.parse(r.authorizedAt) : NaN;
    if (!(now - t < REMOTE_AUTH_HOURS * 3_600_000)) return 'VENCIDA';
  }
  return s;
};
export const authorizedUntil = (r: StateRow): string =>
  new Date(Date.parse(r.authorizedAt ?? '') + REMOTE_AUTH_HOURS * 3_600_000).toISOString();
