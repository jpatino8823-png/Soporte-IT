// Historial de escaneos guardado en el dispositivo, para ver qué equipos aparecieron o desaparecieron entre un escaneo y otro.
export type SavedHost = { ip: string; hostname?: string; open: number[]; kind: string; mac?: string; name?: string };
export type SavedScan = { id: string; at: string; range: string; hosts: SavedHost[] };

const KEY = 'soporte_netscans';
const MAX = 15;

export function loadScans(): SavedScan[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function saveScan(s: SavedScan): SavedScan[] {
  const list = [s, ...loadScans()].slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* sin almacenamiento */
  }
  return list;
}

export function clearScans() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nada */
  }
}

/** Compara un escaneo con el anterior del mismo rango. */
export function diffScans(now: SavedHost[], prev: SavedScan | undefined) {
  if (!prev) return { added: [] as string[], removed: [] as SavedHost[], hasPrev: false };
  const before = new Set(prev.hosts.map((h) => h.ip));
  const after = new Set(now.map((h) => h.ip));
  return {
    hasPrev: true,
    added: now.filter((h) => !before.has(h.ip)).map((h) => h.ip),
    removed: prev.hosts.filter((h) => !after.has(h.ip)),
  };
}

// Nombres que el técnico le pone a los equipos (por MAC si se conoce; si no, por IP), guardados en este teléfono.
const NAMES = 'soporte_netnames';
export const deviceKey = (h: { ip: string; mac?: string }) => (h.mac ? h.mac.toUpperCase() : h.ip);

export function loadNames(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(NAMES) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export function saveName(key: string, name: string): Record<string, string> {
  const all = loadNames();
  if (name.trim()) all[key] = name.trim();
  else delete all[key];
  try {
    localStorage.setItem(NAMES, JSON.stringify(all));
  } catch {
    /* sin almacenamiento */
  }
  return all;
}
