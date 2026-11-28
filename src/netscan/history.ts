// Historial de escaneos guardado en el dispositivo, para ver qué equipos aparecieron o desaparecieron entre un escaneo y otro.
export type SavedHost = { ip: string; hostname?: string; open: number[]; kind: string };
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
