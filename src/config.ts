export type BankAcc = { id?: string; bank: string; holder: string; type?: string | null; number: string; email?: string | null };

export const BUSINESS = {
  name: 'TEKNO SOLUCIONES', // aparece en cotizaciones, facturas y mensajes
  owner: 'José Patiño',
  service: 'Soporte técnico y CCTV · Disponible 24/7',
  whatsapp: '6351-6480',
  email: 'jpatino8823@gmail.com',
};

// Número de Kuara al que el cliente envía el pago. Sale en las cotizaciones cuando la forma de pago es Kuara.
// Dirección PÚBLICA de la versión web de la app (la de Netlify/Amplify/GitHub Pages, con https). Se usa para compartir el enlace
// y el código QR desde el APK, donde la dirección propia (https://localhost) no sirve. Ejemplo: 'https://soporte.midominio.com/'
export const WEB_APP_URL = '';
// Repositorio de GitHub donde se compila el APK ('usuario/repositorio'). Sirve para el enlace de descarga del APK al compartir.
// Si se compila con GitHub Actions se toma solo; ponlo aquí si compartes desde la versión web.
export const GITHUB_REPO = '';

// Repositorio de GitHub donde se compila la app NetScan ('usuario/repositorio', debe ser público). Se usa para abrir su descarga
// desde el módulo «Escaneo de red» cuando NetScan no está instalada. NetScan va en su PROPIO repositorio (no mezclar con este).
export const NETSCAN_REPO = '';

export const KUARA_NUMBER = '63516480';

// Cuentas ACH predeterminadas: se usan solo si el técnico aún no ha guardado ninguna en "Cuentas ACH".
export const DEFAULT_BANK_ACCOUNTS: BankAcc[] = [
  {
    bank: 'Global Bank',
    holder: 'JOSE JHANS PATINO SANJUR',
    type: 'Cuenta de ahorro',
    number: '65354352530',
    email: 'JPATINO23@OUTLOOK.COM',
  },
  {
    bank: 'Credicorp Bank',
    holder: 'JOSE JHANS PATINO SANJUR',
    type: 'Cuenta de ahorro',
    number: '4022110053',
    email: 'JPATINO23@OUTLOOK.COM',
  },
  {
    bank: 'Caja de Ahorros',
    holder: 'JOSE JHANS PATINO SANJUR',
    type: 'Cuenta de ahorro fácil',
    number: '032600190722',
    email: 'JPATINO8823@GMAIL.COM',
  },
];

// Lugar del clima que se muestra en la pantalla principal (cámbialo si el negocio está en otra zona).
export const WEATHER_PLACE = { name: 'Panamá', lat: 8.98, lon: -79.52, tz: 'America/Panama' };

// Avisos de sismos (USGS, gratis y sin clave): alrededor de WEATHER_PLACE.
export const QUAKE_WATCH = {
  radiusKm: 600, // zona vigilada
  alertMag: 4.0, // magnitud mínima para mostrar el aviso
  alertHours: 24, // el aviso dura estas horas
  notifyMag: 4.5, // magnitud mínima para avisar con notificación (si la app está abierta y hay permiso)
  listDays: 7,
  listMinMag: 3.5,
};

// Descargas oficiales de AnyDesk para el soporte remoto del cliente.
export const ANYDESK = {
  windows: 'https://download.anydesk.com/AnyDesk.exe',
  mac: 'https://download.anydesk.com/AnyDesk.dmg',
  site: 'https://anydesk.com/es/downloads',
};

// Texto con el que se identifica una solicitud de soporte remoto (aparece como subcategoría).
export const REMOTE_SUBCATEGORY = 'Soporte remoto (AnyDesk)';

export const ITBMS_RATE = 0.07;

// Enlace de WhatsApp (Panamá: si el número tiene 8 dígitos se le antepone 507).
export const waLink = (phone: string, text?: string) => {
  let p = phone.replace(/\D/g, '');
  if (p.length === 8) p = `507${p}`;
  return `https://wa.me/${p}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};

// Enlaces de mapa para una ubicación GPS.
export const mapLink = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`;
export const routeLink = (lat: number, lng: number) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

// Días sin respuesta del cliente para considerar vencida una cotización (recordatorio al técnico).
export const STALE_DAYS = 13;

// Medidas del recibo térmico. Ajusta aquí si cambia la impresora o el rollo.
export const RECEIPT = {
  paperWidthMm: 58, // ancho del papel
  printWidthMm: 48, // ancho útil de impresión (el resto son márgenes)
  lineHeight: 1.25, // interlineado del texto
};

// Forma de pago que elige el cliente al aceptar una cotización.
export const QUOTE_PAYMENT_LABEL: Record<string, string> = { EFECTIVO: 'Efectivo', ACH: 'ACH', KUARA: 'Kuara' };

export const PAYMENT_METHODS = ['Efectivo', 'Kuara', 'Transferencia', 'Tarjeta'];

export const STATUS_LABEL: Record<string, string> = {
  NUEVO: 'Nuevo',
  EN_REVISION: 'En revisión',
  EN_PROCESO: 'En proceso',
  COTIZADO: 'Cotizado',
  RESUELTO: 'Resuelto',
  CERRADO: 'Cerrado',
};

export const PRIORITY_LABEL: Record<string, string> = {
  BAJA: 'Baja',
  MEDIA: 'Media',
  ALTA: 'Alta',
  URGENTE: 'Urgente',
};

export const CATEGORY_LABEL: Record<string, string> = {
  CCTV: 'CCTV / Cámaras',
  RED: 'Red / Internet',
  HARDWARE: 'Hardware',
  SOFTWARE: 'Software',
  OTRO: 'Otro',
};

export const CATEGORY_ICON: Record<string, string> = {
  CCTV: '📹',
  RED: '📶',
  HARDWARE: '🖥️',
  SOFTWARE: '💿',
  OTRO: '🧩',
};

export const PRIORITY_ICON: Record<string, string> = { BAJA: '🟢', MEDIA: '🟡', ALTA: '🟠', URGENTE: '🔴' };

// Subcategorías según el tipo de problema (se guarda el texto tal cual).
export const SUBCATEGORIES: Record<string, string[]> = {
  CCTV: [
    'Cámara sin imagen',
    'Imagen borrosa o con interferencia',
    'DVR/NVR no graba',
    'No se ve desde el celular',
    'Instalación nueva',
    'Mantenimiento / limpieza',
    'Otro',
  ],
  RED: [
    'Sin internet',
    'Internet lento',
    'Problemas de Wi-Fi / cobertura',
    'Router / switch / access point',
    'Cableado de red',
    'Configuración de red',
    'Otro',
  ],
  HARDWARE: [
    'No enciende',
    'Pantalla',
    'Disco duro / memoria',
    'Lentitud o sobrecalentamiento',
    'Impresora',
    'Teclado / mouse / periféricos',
    'Otro',
  ],
  SOFTWARE: [
    'Sistema operativo',
    'Virus / malware',
    'Instalación de programas',
    'Correo electrónico',
    'Respaldo de información',
    'Licencias / activación',
    'Otro',
  ],
  OTRO: ['Consulta general', 'Otro'],
};

// Redondeo a centavos: evita diferencias como 10.299999999 al sumar cantidades por precios.
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// Totales de una cotización o factura (un solo cálculo para toda la app). Cantidades y precios negativos cuentan como 0.
export const calcTotals = (items: { qty: number; unitPrice: number }[], itbms: boolean) => {
  const subtotal = round2(items.reduce((s, i) => s + Math.max(0, Number(i.qty) || 0) * Math.max(0, Number(i.unitPrice) || 0), 0));
  const tax = itbms ? round2(subtotal * ITBMS_RATE) : 0;
  return { subtotal, tax, total: round2(subtotal + tax) };
};

export const money = (n: number) =>
  new Intl.NumberFormat('es-PA', { style: 'currency', currency: 'USD' }).format(n || 0);

export const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('es-PA', { dateStyle: 'medium', timeStyle: 'short' }) : '';

// Servicios con precio fijo: son los mismos para el técnico (botones al crear una cotización o factura) y para el
// invitado (módulo "Soy invitado"). Cambiar un precio aquí lo actualiza en los dos lados.
export const QUOTE_PRESETS: { id: string; icon: string; label: string; price: number }[] = [
  { id: 'office-activate', icon: '🔑', label: 'Activación de Office', price: 15 },
  { id: 'office-activate-remote', icon: '🖥️', label: 'Activación remota de Office', price: 10 },
  { id: 'office-install-full', icon: '📦', label: 'Instalación de Office completa', price: 25 },
  { id: 'pc-review', icon: '🔍', label: 'Revisión de PC', price: 15 },
];

// Servicios que el invitado (sin registro) puede cotizar: los de precio fijo y los que cotiza el técnico (sin price).
export const GUEST_SERVICES: { id: string; icon: string; label: string; price?: number }[] = [
  ...QUOTE_PRESETS,
  { id: 'cctv-install', icon: '📹', label: 'Instalación de cámaras' },
  { id: 'maintenance', icon: '🧹', label: 'Mantenimiento' },
  { id: 'upgrade', icon: '⚙️', label: 'Actualización de componentes' },
];

// Nombres anteriores de servicios: las solicitudes de invitados ya guardadas con esos nombres conservan su precio.
const LEGACY_GUEST_PRICES: Record<string, number> = { 'Instalación de Office': 25, 'Revisión de PC / Laptop': 15 };

export const guestPrice = (label: string): number | undefined =>
  GUEST_SERVICES.find((g) => g.label === label)?.price ?? LEGACY_GUEST_PRICES[label];

export const GUEST_STATUS_LABEL: Record<string, string> = { NUEVA: 'Nueva', COTIZADA: 'Cotizada', ENVIADA: 'Enviada' };
