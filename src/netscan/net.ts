// Utilidades del escaneo de red: rangos de IP, nombres de puertos y tipo probable de dispositivo.

export const ipToInt = (ip: string): number => ip.split('.').reduce((a, o) => a * 256 + Number(o), 0);
export const intToIp = (n: number): string => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
const validIp = (s: string) => /^(\d{1,3})(\.\d{1,3}){3}$/.test(s) && s.split('.').every((o) => Number(o) <= 255);

export const MAX_HOSTS = 1024;

/** Acepta "192.168.1.0/24", "192.168.1.10-50" o "192.168.1.10-192.168.1.80". Devuelve las IP a revisar o un error. */
export function parseRange(text: string): { hosts: string[] } | { error: string } {
  const t = text.trim();
  if (!t) return { error: 'Escribe un rango, por ejemplo 192.168.1.0/24.' };
  let start: number;
  let end: number;
  const cidr = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(t);
  const dash = /^(\d{1,3}(?:\.\d{1,3}){3})\s*-\s*(\d{1,3}(?:\.\d{1,3}){3}|\d{1,3})$/.exec(t);
  if (cidr) {
    if (!validIp(cidr[1])) return { error: 'La dirección IP no es válida.' };
    const bits = Number(cidr[2]);
    if (bits < 16 || bits > 32) return { error: 'La máscara debe estar entre /16 y /32.' };
    const size = 2 ** (32 - bits);
    const base = Math.floor(ipToInt(cidr[1]) / size) * size;
    start = bits >= 31 ? base : base + 1; // sin dirección de red ni de difusión
    end = bits >= 31 ? base + size - 1 : base + size - 2;
  } else if (dash) {
    if (!validIp(dash[1])) return { error: 'La dirección IP inicial no es válida.' };
    start = ipToInt(dash[1]);
    if (dash[2].includes('.')) {
      if (!validIp(dash[2])) return { error: 'La dirección IP final no es válida.' };
      end = ipToInt(dash[2]);
    } else {
      const last = Number(dash[2]);
      if (last > 255) return { error: 'El último número debe ser de 0 a 255.' };
      end = Math.floor(start / 256) * 256 + last;
    }
  } else if (validIp(t)) {
    start = end = ipToInt(t);
  } else {
    return { error: 'Formato no válido. Usa 192.168.1.0/24 o 192.168.1.10-50.' };
  }
  if (end < start) return { error: 'La IP final es menor que la inicial.' };
  if (end - start + 1 > MAX_HOSTS) return { error: `Rango demasiado grande (máximo ${MAX_HOSTS} direcciones, es decir /22).` };
  const hosts: string[] = [];
  for (let n = start; n <= end; n++) hosts.push(intToIp(n));
  return { hosts };
}

/** Rango sugerido a partir de la IP del teléfono y su máscara (se limita a /24 para que sea rápido). */
export function suggestRange(ip: string, prefix: number): string {
  const bits = Math.max(prefix, 24);
  const size = 2 ** (32 - bits);
  const base = Math.floor(ipToInt(ip) / size) * size;
  return `${intToIp(base)}/${bits}`;
}

// Puertos para descubrir equipos (rápido) y puertos que se revisan en cada equipo encontrado.
export const DISCOVERY_PORTS = [80, 443, 445, 22, 554, 8000, 37777, 139, 135, 8080, 53, 9100];
export const DETAIL_PORTS = [21, 22, 23, 53, 80, 81, 135, 139, 443, 445, 554, 631, 1883, 3389, 5000, 5900, 7001, 8000, 8080, 8081, 8443, 8554, 9000, 9100, 10554, 34567, 37777, 37778];

export const PORT_NAMES: Record<number, string> = {
  21: 'FTP', 22: 'SSH', 23: 'Telnet', 53: 'DNS', 80: 'HTTP', 81: 'HTTP alt.', 135: 'RPC Windows', 139: 'NetBIOS', 443: 'HTTPS', 445: 'SMB',
  554: 'RTSP (video)', 631: 'IPP (impresión)', 1883: 'MQTT', 3389: 'Escritorio remoto', 5000: 'UPnP/NAS', 5900: 'VNC', 7001: 'Cámara/DVR',
  8000: 'Hikvision (SDK)', 8080: 'HTTP alt.', 8081: 'HTTP alt.', 8443: 'HTTPS alt.', 8554: 'RTSP alt.', 9000: 'DVR/Web', 9100: 'Impresora (RAW)',
  10554: 'RTSP alt.', 34567: 'DVR Xiongmai', 37777: 'Dahua (SDK)', 37778: 'Dahua (UDP/SDK)',
};

export type DeviceKind = { icon: string; label: string };

/** Adivina qué es el equipo según los puertos abiertos (es una pista, no una certeza). */
export function classify(open: number[], opts: { self?: boolean; gateway?: boolean } = {}): DeviceKind {
  const has = (...p: number[]) => p.some((x) => open.includes(x));
  if (opts.self) return { icon: '📱', label: 'Este teléfono' };
  if (opts.gateway) return { icon: '📶', label: 'Router / puerta de enlace' };
  if (has(37777, 37778)) return { icon: '🎥', label: 'Cámara/NVR Dahua' };
  if (has(8000) && has(554, 80, 443)) return { icon: '🎥', label: 'Cámara/NVR Hikvision' };
  if (has(34567)) return { icon: '📼', label: 'DVR (Xiongmai/genérico)' };
  if (has(554, 8554, 10554)) return { icon: '🎥', label: 'Cámara IP / NVR (RTSP)' };
  if (has(9100, 631)) return { icon: '🖨️', label: 'Impresora' };
  if (has(3389) || (has(445) && has(135, 139))) return { icon: '💻', label: 'PC Windows' };
  if (has(5000) && has(445)) return { icon: '🗄️', label: 'NAS / almacenamiento' };
  if (has(5900)) return { icon: '🖥️', label: 'Equipo con VNC' };
  if (has(53) && has(80, 443)) return { icon: '📶', label: 'Router / DNS' };
  if (has(22)) return { icon: '🖧', label: 'Servidor / equipo Linux (SSH)' };
  if (has(445, 139)) return { icon: '💻', label: 'Equipo con carpetas compartidas' };
  if (has(80, 443, 8080, 8081, 8443, 9000)) return { icon: '🌐', label: 'Dispositivo con página web' };
  return { icon: '❔', label: 'Equipo (sin puertos conocidos)' };
}

export const portLabel = (p: number) => (PORT_NAMES[p] ? `${p} · ${PORT_NAMES[p]}` : String(p));
