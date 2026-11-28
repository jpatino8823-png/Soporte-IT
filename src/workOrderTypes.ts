import { getTechProfile } from './techProfileStore';
import { BUSINESS, fmtDate } from './config';
import type { WorkOrder } from './data';

// Órdenes de trabajo: constancia para el cliente del trabajo realizado.
// Cada TIPO DE SERVICIO trae su propia lista de tareas y sus propios datos. Para agregar o cambiar un tipo,
// edita WORK_ORDER_TYPES: el formulario, la vista, el PDF y el resumen para WhatsApp se arman solos a partir de aquí.

export type WoFieldKind = 'text' | 'number' | 'select' | 'yesno';

export type WoField = {
  key: string;
  label: string;
  kind: WoFieldKind;
  options?: string[]; // solo para kind "select"
  placeholder?: string;
  unit?: string; // se muestra junto al valor (m, Mbps, min…)
};

// Qué se va a hacer: una instalación nueva o una revisión (mantenimiento / reparación). Define qué formularios se ofrecen.
export type WoKind = 'INSTALACION' | 'REVISION';
export const KIND_INFO: Record<WoKind, { icon: string; label: string; hint: string }> = {
  INSTALACION: { icon: '🆕', label: 'Instalación nueva', hint: 'Instalar o configurar algo nuevo' },
  REVISION: { icon: '🔍', label: 'Revisión', hint: 'Revisar, mantener o reparar lo que ya existe' },
};

export type WoType = {
  id: string;
  kinds: WoKind[]; // en cuál de las dos opciones aparece este formulario
  icon: string;
  label: string;
  hint: string; // una línea para el selector
  tasks: string[]; // tareas que se marcan como realizadas (el técnico puede agregar más)
  fields: WoField[]; // datos propios de este tipo de servicio
  // Días de garantía de mano de obra que se proponen al crear la orden. 0 = no se indica garantía.
  // Pon aquí los días que ofreces por tipo de servicio; el técnico también puede cambiarlos en cada orden.
  warrantyDays: number;
};

const DEVICE_TYPES = ['Laptop', 'PC de escritorio', 'All-in-one', 'Otro'];

export const WORK_ORDER_TYPES: WoType[] = [
  {
    id: 'CCTV_INSTALL',
    kinds: ['INSTALACION'],
    icon: '📹',
    label: 'Instalación de cámaras (CCTV)',
    hint: 'Cámaras, grabador y acceso remoto',
    tasks: [
      'Montaje y fijación de cámaras',
      'Tendido y canalización de cable',
      'Instalación y configuración del grabador (NVR/DVR)',
      'Instalación del disco de almacenamiento',
      'Ajuste de ángulo y enfoque de cada cámara',
      'Configuración de grabación (continua / por movimiento)',
      'Configuración de acceso remoto desde el celular',
      'Pruebas de imagen y de grabación',
      'Capacitación al cliente sobre el uso del sistema',
      'Limpieza del área de trabajo',
    ],
    fields: [
      { key: 'cameras', label: 'Cámaras instaladas', kind: 'number' },
      { key: 'cameraType', label: 'Tipo / marca de cámaras', kind: 'text', placeholder: 'Ej. Bullet 2MP Hikvision' },
      { key: 'recorder', label: 'Almacenamiento', kind: 'select', options: ['NVR', 'DVR', 'MicroSD', 'Sin grabador'] },
      { key: 'disk', label: 'Disco instalado', kind: 'text', placeholder: 'Ej. 2 TB' },
      { key: 'cableType', label: 'Tipo de cable', kind: 'select', options: ['UTP Cat5e', 'UTP Cat6', 'Coaxial'] },
      { key: 'cableMeters', label: 'Cable utilizado', kind: 'number', unit: 'm' },
      { key: 'power', label: 'Alimentación', kind: 'select', options: ['Fuentes individuales', 'Fuente centralizada', 'PoE'] },
      { key: 'remoteView', label: 'Visualización desde el celular configurada', kind: 'yesno' },
    ],
    warrantyDays: 0,
  },
  {
    id: 'CCTV_SERVICE',
    kinds: ['REVISION'],
    icon: '🔧',
    label: 'Mantenimiento / reparación de CCTV',
    hint: 'Revisión, limpieza y reparación',
    tasks: [
      'Revisión general de cámaras y grabador',
      'Limpieza de lentes y carcasas',
      'Revisión de cableado, conectores y alimentación',
      'Verificación de grabación y espacio de almacenamiento',
      'Ajuste de ángulo y enfoque',
      'Actualización de firmware / configuración',
      'Reemplazo de partes dañadas',
      'Prueba de acceso remoto',
    ],
    fields: [
      { key: 'camerasChecked', label: 'Cámaras revisadas', kind: 'number' },
      { key: 'camerasFailed', label: 'Cámaras con falla', kind: 'number' },
      { key: 'partsReplaced', label: 'Partes o equipos reemplazados', kind: 'text' },
      { key: 'recorderStatus', label: 'Estado del grabador', kind: 'select', options: ['Funciona correctamente', 'Con fallas', 'Reemplazado'] },
      { key: 'recordingOk', label: 'Grabación verificada', kind: 'yesno' },
      { key: 'remoteOk', label: 'Acceso remoto verificado', kind: 'yesno' },
    ],
    warrantyDays: 0,
  },
  {
    id: 'NETWORK',
    kinds: ['INSTALACION', 'REVISION'],
    icon: '📶',
    label: 'Red, internet y Wi-Fi',
    hint: 'Cableado, router, cobertura',
    tasks: [
      'Diagnóstico de la conexión',
      'Revisión de cableado y conectores',
      'Instalación o reubicación de equipos de red',
      'Configuración de router / access point / switch',
      'Configuración de la red Wi-Fi y su seguridad',
      'Pruebas de velocidad y cobertura',
    ],
    fields: [
      { key: 'device', label: 'Equipo configurado', kind: 'text', placeholder: 'Router, AP, switch…' },
      { key: 'provider', label: 'Proveedor de internet', kind: 'text' },
      { key: 'points', label: 'Puntos de red instalados', kind: 'number' },
      { key: 'cableMeters', label: 'Cable utilizado', kind: 'number', unit: 'm' },
      { key: 'speed', label: 'Velocidad medida al terminar', kind: 'number', unit: 'Mbps' },
      { key: 'coverage', label: 'Cobertura', kind: 'select', options: ['Completa', 'Parcial', 'Sin cambios'] },
    ],
    warrantyDays: 0,
  },
  {
    id: 'PC_REPAIR',
    kinds: ['REVISION'],
    icon: '💻',
    label: 'Reparación / mantenimiento de PC o laptop',
    hint: 'Diagnóstico, limpieza y reparación',
    tasks: [
      'Diagnóstico del equipo',
      'Limpieza física interna y externa',
      'Cambio de pasta térmica',
      'Revisión de disco y memoria',
      'Reparación o cambio de piezas',
      'Reparación / reinstalación del sistema operativo',
      'Instalación de controladores (drivers)',
      'Revisión y limpieza de virus',
      'Pruebas finales de funcionamiento',
    ],
    fields: [
      { key: 'deviceType', label: 'Tipo de equipo', kind: 'select', options: DEVICE_TYPES },
      { key: 'brand', label: 'Marca y modelo', kind: 'text' },
      { key: 'serial', label: 'Serie', kind: 'text' },
      { key: 'os', label: 'Sistema operativo', kind: 'text', placeholder: 'Ej. Windows 11' },
      { key: 'partsReplaced', label: 'Piezas cambiadas', kind: 'text' },
      { key: 'backup', label: 'Respaldo de información realizado', kind: 'yesno' },
    ],
    warrantyDays: 0,
  },
  {
    id: 'PC_UPGRADE',
    kinds: ['INSTALACION'],
    icon: '⚙️',
    label: 'Actualización de componentes',
    hint: 'Memoria, disco, SSD y otros',
    tasks: [
      'Verificación de compatibilidad',
      'Respaldo de la información',
      'Instalación del componente',
      'Actualización de BIOS y controladores',
      'Clonación o reinstalación del sistema (si aplica)',
      'Pruebas de rendimiento y estabilidad',
    ],
    fields: [
      { key: 'deviceType', label: 'Tipo de equipo', kind: 'select', options: DEVICE_TYPES },
      { key: 'brand', label: 'Marca y modelo', kind: 'text' },
      { key: 'serial', label: 'Serie del equipo', kind: 'text' },
      { key: 'componentOld', label: 'Componente anterior', kind: 'text', placeholder: 'Ej. Disco HDD 500 GB' },
      { key: 'componentNew', label: 'Componente nuevo', kind: 'text', placeholder: 'Ej. SSD 480 GB Kingston' },
      { key: 'newSerial', label: 'Serie del componente nuevo', kind: 'text' },
      { key: 'backup', label: 'Respaldo de información realizado', kind: 'yesno' },
    ],
    warrantyDays: 0,
  },
  {
    id: 'OFFICE',
    kinds: ['INSTALACION'],
    icon: '🔑',
    label: 'Office: instalación / activación',
    hint: 'Instalación completa o solo activación',
    tasks: [
      'Verificación del equipo y sus requisitos',
      'Descarga e instalación de Office',
      'Activación del producto',
      'Verificación de que las aplicaciones abren correctamente',
      'Configuración de la cuenta de correo (si aplica)',
    ],
    fields: [
      { key: 'mode', label: 'Servicio', kind: 'select', options: ['Instalación completa', 'Solo activación'] },
      { key: 'where', label: 'Modalidad', kind: 'select', options: ['En sitio', 'Remoto'] },
      { key: 'version', label: 'Versión de Office', kind: 'text', placeholder: 'Ej. Office 2021, Microsoft 365' },
      { key: 'os', label: 'Sistema operativo', kind: 'text' },
    ],
    warrantyDays: 0,
  },
  {
    id: 'SOFTWARE',
    kinds: ['INSTALACION', 'REVISION'],
    icon: '💿',
    label: 'Sistema operativo, programas y virus',
    hint: 'Instalación, limpieza y optimización',
    tasks: [
      'Diagnóstico del equipo',
      'Respaldo de la información',
      'Instalación / reinstalación del sistema operativo',
      'Instalación de programas y controladores',
      'Eliminación de virus y malware',
      'Instalación y configuración de antivirus',
      'Optimización y actualizaciones',
      'Pruebas finales',
    ],
    fields: [
      { key: 'os', label: 'Sistema operativo', kind: 'text' },
      { key: 'programs', label: 'Programas instalados', kind: 'text' },
      { key: 'antivirus', label: 'Antivirus instalado', kind: 'text' },
      { key: 'backup', label: 'Respaldo de información realizado', kind: 'yesno' },
    ],
    warrantyDays: 0,
  },
  {
    id: 'REMOTE',
    kinds: ['REVISION'],
    icon: '🖥️',
    label: 'Soporte remoto',
    hint: 'Atención a distancia',
    tasks: [
      'Conexión remota autorizada por el cliente',
      'Diagnóstico del problema',
      'Corrección / configuración realizada',
      'Verificación del resultado con el cliente',
      'Cierre de la sesión remota',
    ],
    fields: [
      { key: 'tool', label: 'Herramienta usada', kind: 'select', options: ['AnyDesk', 'Otra'] },
      { key: 'duration', label: 'Duración de la sesión', kind: 'number', unit: 'min' },
      { key: 'device', label: 'Equipo atendido', kind: 'text' },
    ],
    warrantyDays: 0,
  },
  {
    id: 'OTHER',
    kinds: ['INSTALACION', 'REVISION'],
    icon: '🧩',
    label: 'Otro servicio',
    hint: 'Describe el trabajo con tus propias tareas',
    tasks: [],
    fields: [],
    warrantyDays: 0,
  },
];

export const typeById = (id: string): WoType | undefined => WORK_ORDER_TYPES.find((t) => t.id === id);

export const RESULT_LABEL: Record<string, string> = {
  COMPLETADO: 'Trabajo completado',
  PARCIAL: 'Trabajo parcial',
  PENDIENTE: 'Pendiente / requiere seguimiento',
};

// quoted = la tarea viene de un servicio aprobado en la cotización (el resto son tareas propias del tipo de servicio).
export type WoTask = { label: string; done: boolean; quoted?: boolean };
export type WoMaterial = { description: string; qty: string };

const parse = (raw: unknown): unknown => {
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
};

export const parseTasks = (raw: unknown): WoTask[] => {
  const v = parse(raw);
  return Array.isArray(v)
    ? v
        .map((t) => ({ label: String((t as WoTask).label ?? ''), done: !!(t as WoTask).done, ...((t as WoTask).quoted ? { quoted: true } : {}) }))
        .filter((t) => t.label)
    : [];
};

export const parseMaterials = (raw: unknown): WoMaterial[] => {
  const v = parse(raw);
  return Array.isArray(v)
    ? v
        .map((m) => ({ description: String((m as WoMaterial).description ?? ''), qty: String((m as WoMaterial).qty ?? '') }))
        .filter((m) => m.description.trim())
    : [];
};

// Servicios aprobados guardados en la orden: misma forma que los materiales ({ description, qty }).
export const parseQuoted = parseMaterials;

export const parseDetails = (raw: unknown): Record<string, string> => {
  const v = parse(raw);
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, x == null ? '' : String(x)]));
};

// Datos propios del tipo ya listos para mostrar: solo los que se llenaron, con su unidad.
export const detailRows = (order: Pick<WorkOrder, 'serviceType' | 'details'>): { label: string; value: string }[] => {
  const t = typeById(order.serviceType);
  const d = parseDetails(order.details);
  if (!t) return [];
  return t.fields
    .filter((f) => (d[f.key] ?? '').trim() !== '')
    .map((f) => ({ label: f.label, value: `${d[f.key]}${f.unit ? ` ${f.unit}` : ''}` }));
};

// Tipo de servicio que más se parece a lo cotizado (solo se sugiere: el técnico elige).
export const suggestType = (descriptions: string[]): string => {
  const t = descriptions.join(' ').toLowerCase();
  if (/c[aá]mara|cctv|dvr|nvr|vigilancia/.test(t)) return /instal/.test(t) ? 'CCTV_INSTALL' : 'CCTV_SERVICE';
  if (/office|microsoft 365/.test(t)) return 'OFFICE';
  if (/wi-?fi|router|internet|cableado|\bred\b|switch/.test(t)) return 'NETWORK';
  if (/componente|memoria|\bram\b|ssd|disco/.test(t)) return 'PC_UPGRADE';
  if (/virus|malware|sistema operativo|windows|formate|software|programa/.test(t)) return 'SOFTWARE';
  if (/remot/.test(t)) return 'REMOTE';
  if (/\bpc\b|laptop|computadora|mantenimiento|reparaci|revisi/.test(t)) return 'PC_REPAIR';
  return 'OTHER';
};

export const nextOrderNumber = () => `OT-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;

export const fmtDay = (day?: string | null) =>
  day ? new Date(`${day}T12:00:00`).toLocaleDateString('es-PA', { dateStyle: 'long' }) : '';

export const orderState = (o: Pick<WorkOrder, 'techSignature' | 'clientSignature' | 'sentAt'>) =>
  o.sentAt ? 'ENVIADA' : o.techSignature && o.clientSignature ? 'FIRMADA' : 'BORRADOR';

export const STATE_LABEL: Record<string, string> = { BORRADOR: 'Sin firmar', FIRMADA: 'Firmada', ENVIADA: 'Enviada' };

// Texto para WhatsApp / correo: resumen de la orden (el PDF completo se comparte aparte).
export const orderSummary = (o: WorkOrder): string => {
  const tasks = parseTasks(o.tasks).filter((t) => t.done);
  const mats = parseMaterials(o.materials);
  return [
    `${BUSINESS.name} · ORDEN DE TRABAJO ${o.number}`,
    `Servicio: ${o.serviceLabel}`,
    o.serviceDate ? `Fecha: ${fmtDay(o.serviceDate)}` : fmtDate(o.createdAt),
    o.quoteNumber ? `Cotización aprobada: ${o.quoteNumber}` : '',
    `Cliente: ${o.clientName}`,
    o.equipment ? `Equipo: ${o.equipment}` : '',
    '',
    tasks.length ? 'Trabajos realizados:' : '',
    ...tasks.map((t) => `✔ ${t.label}`),
    mats.length ? '' : '',
    mats.length ? 'Materiales / repuestos:' : '',
    ...mats.map((m) => `• ${m.description}${m.qty ? ` (x${m.qty})` : ''}`),
    '',
    o.result ? `Resultado: ${RESULT_LABEL[o.result] ?? o.result}` : '',
    o.recommendations ? `Recomendaciones: ${o.recommendations}` : '',
    o.warrantyDays ? `Garantía de mano de obra: ${o.warrantyDays} días` : '',
    '',
    `Técnico: ${o.technicianName || getTechProfile().name}`,
    'Gracias por confiar en nosotros.',
  ]
    .filter((l, i, a) => l !== '' || (a[i - 1] !== '' && i > 0))
    .join('\n');
};
