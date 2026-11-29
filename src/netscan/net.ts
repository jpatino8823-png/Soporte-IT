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
export function classify(open: number[], opts: { self?: boolean; gateway?: boolean; vendor?: string; mac?: string; hostname?: string } = {}): DeviceKind {
  const has = (...p: number[]) => p.some((x) => open.includes(x));
  if (opts.self) return { icon: '📱', label: 'Este teléfono' };
  if (opts.gateway) return { icon: '📶', label: 'Router / puerta de enlace' };
  if (opts.vendor === 'Hikvision') return { icon: '🎥', label: 'Cámara/NVR Hikvision' };
  if (opts.vendor === 'Dahua') return { icon: '🎥', label: 'Cámara/NVR Dahua' };
  if (opts.vendor === 'Raspberry Pi') return { icon: '🖧', label: 'Raspberry Pi' };
  if (opts.vendor === 'TP-Link' || opts.vendor === 'Ubiquiti' || opts.vendor === 'MikroTik') return { icon: '📶', label: `Red (${opts.vendor})` };
  if (/iphone|ipad|android|galaxy|redmi|xiaomi|huawei|oppo|pixel|moto/i.test(opts.hostname ?? '')) return { icon: '📱', label: 'Teléfono / tableta' };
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

// Fabricante probable según los 3 primeros bytes de la MAC (lista corta, solo marcas habituales en CCTV y redes; es una pista).
const OUI: Record<string, string> = {
  '4419B6': 'Hikvision', 'BCAD28': 'Hikvision', 'C056E3': 'Hikvision', '2857BE': 'Hikvision', '4CBD8F': 'Hikvision', 'A41437': 'Hikvision', '54C415': 'Hikvision',
  '3CEF8C': 'Dahua', '4C11BF': 'Dahua', '9002A9': 'Dahua', 'E0508B': 'Dahua', '14A78B': 'Dahua', '38AF29': 'Dahua',
  'B827EB': 'Raspberry Pi', 'DCA632': 'Raspberry Pi', 'E45F01': 'Raspberry Pi',
  '50C7BF': 'TP-Link', 'F4F26D': 'TP-Link', '98DAC4': 'TP-Link', 'EC086B': 'TP-Link', '14CC20': 'TP-Link',
  '245A4C': 'Ubiquiti', '788A20': 'Ubiquiti', 'FCECDA': 'Ubiquiti', '74ACB9': 'Ubiquiti', '0418D6': 'Ubiquiti',
  '4C5E0C': 'MikroTik', 'E48D8C': 'MikroTik', '2CC81B': 'MikroTik',
};

/** Fabricante probable de una MAC, o 'MAC privada' si es una dirección aleatoria (típico de teléfonos modernos). */
export function vendorOf(mac?: string): string | undefined {
  if (!mac) return undefined;
  const hex = mac.replace(/[^0-9a-f]/gi, '').toUpperCase();
  if (hex.length < 6) return undefined;
  if (OUI[hex.slice(0, 6)]) return OUI[hex.slice(0, 6)];
  if (parseInt(hex.slice(0, 2), 16) & 2) return 'MAC privada (teléfono)';
  return undefined;
}
