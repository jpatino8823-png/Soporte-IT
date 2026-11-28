import { useEffect, useMemo, useRef, useState } from 'react';
import { fileUrl, removeFile } from './offline';
import { MAX_PHOTOS, uploadEquipmentPhotos } from './photos';
import { BUSINESS } from './config';
import { EquipmentQr, QrLabelSheet, parseEquipmentQr, type ScannedEquipment } from './EquipmentQr';
import { QrScanner, ScanResult } from './QrScanner';
import { byCreated, client, type Equipment, type EquipmentPhoto, type Ticket } from './data';

const TYPES = [
  'Cámara bullet',
  'Cámara domo',
  'Cámara PTZ',
  'Cámara WiFi',
  'NVR',
  'DVR',
  'Disco duro',
  'Router',
  'Switch',
  'Access point',
  'UPS',
  'Computadora',
  'Laptop',
  'Impresora',
  'Servidor',
  'Celular',
  'iPhone',
  'iPad',
  'Tablet',
  'Otro',
];

// Marcas disponibles según el tipo de equipo. Siempre se puede elegir "Otra marca" y escribirla.
const CAM_BRANDS = [
  'Hikvision', 'Dahua', 'EZVIZ', 'Imou', 'Uniview (UNV)', 'Axis', 'Hanwha (Samsung Wisenet)', 'Bosch', 'Pelco', 'Honeywell',
  'Vivotek', 'Reolink', 'Amcrest', 'Lorex', 'Swann', 'Annke', 'Provision-ISR', 'TVT', 'Tiandy', 'Ubiquiti (UniFi)',
  'TP-Link (Tapo / VIGI)', 'Wyze', 'Ring', 'Arlo', 'Nest (Google)', 'Eufy', 'Xiaomi', 'Yi', 'Foscam', 'Mobotix', 'Milesight',
  'Epcom', 'Syscom', 'Steren', 'Hiseeu', 'Zosi', 'Sricam', 'Escam', 'Generic / Genérica',
];
const REC_BRANDS = [
  'Hikvision', 'Dahua', 'Uniview (UNV)', 'Axis', 'Hanwha (Samsung Wisenet)', 'Bosch', 'Honeywell', 'Vivotek', 'Reolink',
  'Amcrest', 'Lorex', 'Swann', 'Annke', 'TVT', 'Tiandy', 'Ubiquiti (UniFi)', 'Synology', 'QNAP', 'Milesight', 'Epcom',
  'Provision-ISR', 'Zosi', 'Hiseeu', 'Generic / Genérica',
];
const NET_BRANDS = [
  'TP-Link', 'Ubiquiti (UniFi)', 'MikroTik', 'Cisco', 'Cisco Meraki', 'Netgear', 'D-Link', 'Linksys', 'ASUS', 'Huawei', 'ZTE',
  'Tenda', 'Mercusys', 'Aruba (HPE)', 'HP / HPE', 'Juniper', 'Fortinet', 'Ruckus', 'Zyxel', 'Grandstream', 'Cambium',
  'EnGenius', 'Alcatel-Lucent', 'Dell', 'Extreme Networks', 'Mikrotik', 'Starlink', 'Claro', 'Cable & Wireless (+Móvil)',
];
const PC_BRANDS = [
  'HP', 'Dell', 'Lenovo', 'ASUS', 'Acer', 'Apple', 'Microsoft Surface', 'MSI', 'Samsung', 'LG', 'Toshiba', 'Sony', 'Huawei',
  'Gigabyte', 'Razer', 'Alienware', 'Compaq', 'Intel NUC', 'Clon / Ensamblada',
];
const PRINTER_BRANDS = [
  'HP', 'Epson', 'Canon', 'Brother', 'Xerox', 'Samsung', 'Ricoh', 'Lexmark', 'Kyocera', 'Konica Minolta', 'Sharp', 'OKI',
  'Zebra', 'Star Micronics', 'Bixolon', 'Citizen', 'Rongta', 'Xprinter',
];
const UPS_BRANDS = [
  'APC (Schneider)', 'CyberPower', 'Eaton', 'Tripp Lite', 'Forza', 'Vertiv (Liebert)', 'Powerware', 'Ortea', 'Salicru', 'Riello',
  'Mustek', 'Sola Basic', 'Su-Kam', 'Generic / Genérica',
];
const DISK_BRANDS = [
  'Seagate (SkyHawk)', 'Western Digital (Purple)', 'Western Digital', 'Toshiba', 'Samsung', 'Kingston', 'SanDisk', 'Crucial',
  'Hikvision', 'Dahua', 'Lexar', 'Transcend', 'Hitachi (HGST)', 'Intel', 'Micron', 'PNY',
];
const SERVER_BRANDS = ['Dell', 'HP / HPE', 'Lenovo', 'IBM', 'Supermicro', 'Cisco', 'Fujitsu', 'Synology', 'QNAP', 'Ubiquiti (UniFi)', 'Ensamblado'];
const PHONE_BRANDS = ['Samsung', 'Apple', 'Xiaomi', 'Motorola', 'Huawei', 'Honor', 'OPPO', 'Realme', 'vivo', 'OnePlus', 'Google (Pixel)', 'ZTE', 'Nokia', 'Tecno', 'Infinix', 'Sony', 'LG', 'Alcatel'];
const TABLET_BRANDS = ['Apple', 'Samsung', 'Lenovo', 'Huawei', 'Xiaomi', 'Amazon (Fire)', 'Microsoft (Surface)', 'Alcatel', 'TCL', 'Honor', 'Motorola'];
const BRANDS_BY_TYPE: Record<string, string[]> = {
  'Cámara bullet': CAM_BRANDS,
  'Cámara domo': CAM_BRANDS,
  'Cámara PTZ': CAM_BRANDS,
  'Cámara WiFi': CAM_BRANDS,
  Celular: PHONE_BRANDS,
  iPhone: ['Apple'],
  iPad: ['Apple'],
  Tablet: TABLET_BRANDS,
  NVR: REC_BRANDS,
  DVR: REC_BRANDS,
  'Disco duro': DISK_BRANDS,
  Router: NET_BRANDS,
  Switch: NET_BRANDS,
  'Access point': NET_BRANDS,
  UPS: UPS_BRANDS,
  Computadora: PC_BRANDS,
  Laptop: PC_BRANDS,
  Impresora: PRINTER_BRANDS,
  Servidor: SERVER_BRANDS,
};
const OTHER_BRAND = '__otra__';
// Marcas de todos los tipos (para "Otro" o un tipo sin lista).
const ALL_BRANDS = [...new Set(Object.values(BRANDS_BY_TYPE).flat())].sort((a, b) => a.localeCompare(b, 'es'));
const brandsFor = (type: string) => [...(BRANDS_BY_TYPE[type] ?? ALL_BRANDS)].sort((a, b) => a.localeCompare(b, 'es'));

// Cámara WiFi: subtipo, tarjeta SD y modo de grabación.
const WIFI_TYPE = 'Cámara WiFi';
const WIFI_KINDS = ['Cámara PTZ WiFi', 'Cámara bullet WiFi', 'Cámara domo WiFi'];
const SD_SIZES = ['Sin tarjeta SD', '8 GB', '16 GB', '32 GB', '64 GB', '128 GB', '256 GB', '512 GB'];
const REC_MODES = ['Grabación continua', 'Grabación por movimiento'];

const STATUSES = ['Operativo', 'En revisión', 'Requiere reparación', 'Fuera de servicio', 'Retirado'];

type Form = {
  clientKey: string; // email o nombre de un cliente existente; '' = cliente nuevo
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  address: string;
  type: string;
  brand: string;
  model: string;
  serial: string;
  location: string;
  installDate: string;
  warrantyUntil: string;
  status: string;
  notes: string;
  wifiKind: string;
  sdCard: string;
  recordMode: string;
};

const emptyForm: Form = {
  clientKey: '',
  clientName: '',
  clientEmail: '',
  clientPhone: '',
  address: '',
  type: '',
  brand: '',
  model: '',
  serial: '',
  location: '',
  installDate: '',
  warrantyUntil: '',
  status: 'Operativo',
  notes: '',
  wifiKind: '',
  sdCard: '',
  recordMode: '',
};

type ClientInfo = { key: string; name: string; email: string; phone: string; address: string };

const keyOf = (name: string, email?: string | null) => (email?.trim() || name.trim()).toLowerCase();

const statusColor = (s?: string | null) =>
  s === 'Operativo' ? 'var(--ok, #1a7f37)' : s === 'En revisión' ? '#b7791f' : s ? 'var(--bad)' : 'var(--muted)';

// Miniatura de una foto guardada; con canDelete muestra la ✕ para eliminarla.
function PhotoThumb({ photo, canDelete }: { photo: EquipmentPhoto; canDelete: boolean }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true;
    fileUrl(photo.path)
      .then((u) => alive && setUrl(u))
      .catch((e) => console.error(e));
    return () => {
      alive = false;
    };
  }, [photo.path]);

  const del = async () => {
    if (!window.confirm('¿Eliminar esta foto?')) return;
    try {
      await removeFile(photo.path);
    } catch (e) {
      console.warn(e);
    }
    await client.models.EquipmentPhoto.delete({ id: photo.id });
  };

  return (
    <div className="photo-wrap">
      {url ? (
        <a href={url} target="_blank" rel="noreferrer">
          <img className="photo-thumb" src={url} alt="Foto del equipo" />
        </a>
      ) : (
        <div className="photo-thumb photo-loading" />
      )}
      {canDelete && (
        <button className="bad photo-del no-print" onClick={del} aria-label="Eliminar foto">
          ✕
        </button>
      )}
    </div>
  );
}

// Miniatura de una foto elegida que todavía no se sube (equipo nuevo).
function PendingThumb({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <div className="photo-wrap">
      <img className="photo-thumb" src={url} alt="Foto por subir" />
      <button className="bad photo-del" onClick={onRemove} aria-label="Quitar foto">
        ✕
      </button>
    </div>
  );
}

// Botones para elegir fotos de la galería o tomarlas con la cámara.
function PhotoPicker({ busy, label, onFiles }: { busy?: boolean; label: string; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/'));
    e.target.value = '';
    if (files.length) onFiles(files.slice(0, MAX_PHOTOS));
  };
  return (
    <>
      <button className="ghost" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Subiendo…' : label}
      </button>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={pick} />
      <label className="cam-btn" style={{ margin: 0 }}>
        📷 Cámara
        <input type="file" accept="image/*" capture="environment" hidden disabled={busy} onChange={pick} />
      </label>
    </>
  );
}

const fmtDate = (d?: string | null) => (d ? new Date(d.length <= 10 ? `${d}T12:00:00` : d).toLocaleDateString('es-PA', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

// Foto de la ficha del equipo: se ve más grande y abre en una pestaña nueva.
function DetailPhoto({ photo }: { photo: EquipmentPhoto }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true;
    fileUrl(photo.path)
      .then((u) => alive && setUrl(u))
      .catch((e) => console.error(e));
    return () => {
      alive = false;
    };
  }, [photo.path]);
  return url ? (
    <a href={url} target="_blank" rel="noreferrer">
      <img className="photo-thumb eq-photo" src={url} alt="Foto del equipo" />
    </a>
  ) : (
    <div className="photo-thumb photo-loading" />
  );
}

// Ficha con toda la información de un equipo del cliente.
function EquipmentDetail({
  eq,
  photos,
  tickets,
  warranty,
  onClose,
  onEdit,
  onLabel,
}: {
  eq: Equipment;
  photos: EquipmentPhoto[];
  tickets: Ticket[];
  warranty: string;
  onClose: () => void;
  onEdit: () => void;
  onLabel: () => void;
}) {
  const key = keyOf(eq.clientName, eq.clientEmail);
  const related = tickets.filter((t) => keyOf(t.clientName, t.clientEmail) === key).slice(0, 5);
  const rows: [string, string | null | undefined][] = [
    ['Tipo de equipo', eq.type],
    ['Tipo de cámara WiFi', eq.wifiKind],
    ['Memoria SD', eq.sdCard],
    ['Tipo de grabación', eq.recordMode],
    ['Marca', eq.brand],
    ['Modelo', eq.model],
    ['Número de serie', eq.serial],
    ['Ubicación en el sitio', eq.location],
    ['Fecha de instalación', fmtDate(eq.installDate)],
    ['Garantía hasta', eq.warrantyUntil ? `${fmtDate(eq.warrantyUntil)}${warranty ? ` · ${warranty}` : ''}` : ''],
    ['Registrado el', fmtDate(eq.createdAt)],
    ['Última modificación', fmtDate(eq.updatedAt)],
  ];
  return (
    <div className="modal-bg no-print" onClick={onClose}>
      <div className="modal eq-detail" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h2 style={{ margin: 0 }}>
              {eq.type}
              {eq.brand ? ` · ${eq.brand}` : ''}
              {eq.model ? ` ${eq.model}` : ''}
            </h2>
            <span style={{ color: statusColor(eq.status), fontWeight: 600 }}>{eq.status ?? 'Sin estado'}</span>
          </div>
          <button className="ghost" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>

        <h3 className="eq-sec">Datos del equipo</h3>
        <dl className="eq-dl">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>
        {eq.notes && (
          <>
            <h3 className="eq-sec">Observaciones</h3>
            <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{eq.notes}</p>
          </>
        )}

        <h3 className="eq-sec">Código QR</h3>
        <div className="eq-qr-row">
          <EquipmentQr eq={eq} size={150} />
          <div>
            <p className="muted" style={{ margin: '0 0 8px' }}>
              Lleva los datos del equipo. Pégalo en el equipo y escanéalo con la cámara del celular.
            </p>
            <button onClick={onLabel}>🖨️ Imprimir etiqueta QR</button>
          </div>
        </div>

        <h3 className="eq-sec">Cliente</h3>
        <dl className="eq-dl">
          <div>
            <dt>Nombre</dt>
            <dd>{eq.clientName}</dd>
          </div>
          {eq.clientPhone && (
            <div>
              <dt>Teléfono</dt>
              <dd>
                <a href={`tel:${eq.clientPhone}`}>{eq.clientPhone}</a>
              </dd>
            </div>
          )}
          {eq.clientEmail && (
            <div>
              <dt>Correo</dt>
              <dd>
                <a href={`mailto:${eq.clientEmail}`}>{eq.clientEmail}</a>
              </dd>
            </div>
          )}
          {eq.address && (
            <div>
              <dt>Dirección</dt>
              <dd>{eq.address}</dd>
            </div>
          )}
        </dl>

        <h3 className="eq-sec">Fotos ({photos.length})</h3>
        {photos.length ? (
          <div className="eq-photos">
            {photos.map((p) => (
              <DetailPhoto key={p.id} photo={p} />
            ))}
          </div>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            Este equipo no tiene fotos.
          </p>
        )}

        {!!related.length && (
          <>
            <h3 className="eq-sec">Últimas solicitudes del cliente</h3>
            <ul className="eq-list">
              {related.map((t) => (
                <li key={t.id}>
                  {t.title} <span className="muted">· {String(t.status ?? '').replace('_', ' ').toLowerCase()}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="row" style={{ marginTop: 16 }}>
          <button onClick={onEdit}>✏️ Modificar</button>
          <button className="ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

// Módulo del técnico: inventario de equipos que tiene cada cliente.
export default function Inventory({ tickets, onBack }: { tickets: Ticket[]; onBack: () => void }) {
  const [items, setItems] = useState<Equipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [form, setForm] = useState<Form>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [printKey, setPrintKey] = useState<string | null>(null);
  const [scanOpen, setScanOpen] = useState(false); // cámara para leer un QR
  const [scanned, setScanned] = useState<ScannedEquipment | null>(null); // lo que dijo el QR leído
  const [labels, setLabels] = useState<{ title: string; list: Equipment[] } | null>(null); // pantalla de etiquetas QR
  // true cuando la marca no está en la lista y se escribe a mano ("Otra marca").
  const [customBrand, setCustomBrand] = useState(false);
  const [photos, setPhotos] = useState<EquipmentPhoto[]>([]);
  const [pending, setPending] = useState<File[]>([]); // fotos elegidas del equipo que se está creando/editando
  const [viewId, setViewId] = useState<string | null>(null); // equipo cuya ficha está abierta
  const [photoBusy, setPhotoBusy] = useState<string | null>(null); // id del equipo que está subiendo fotos

  useEffect(() => {
    const sub = client.models.Equipment.observeQuery().subscribe({
      next: ({ items: list }) => {
        setItems([...list].sort(byCreated));
        setLoading(false);
      },
      error: (e: unknown) => {
        console.error(e);
        setError('No se pudo cargar el inventario.');
        setLoading(false);
      },
    });
    return () => sub.unsubscribe();
  }, []);

  useEffect(() => {
    const sub = client.models.EquipmentPhoto.observeQuery().subscribe({
      next: ({ items: list }) => setPhotos([...list].sort(byCreated)),
      error: (e: unknown) => console.error(e),
    });
    return () => sub.unsubscribe();
  }, []);

  const photosBy = useMemo(() => {
    const m = new Map<string, EquipmentPhoto[]>();
    for (const p of photos) m.set(p.equipmentId, [...(m.get(p.equipmentId) ?? []), p]);
    return m;
  }, [photos]);

  // Sube fotos a un equipo ya guardado (botón de la tarjeta).
  const addPhotos = async (equipmentId: string, files: File[]) => {
    setPhotoBusy(equipmentId);
    setError('');
    try {
      await uploadEquipmentPhotos(files, equipmentId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron subir las fotos.');
    } finally {
      setPhotoBusy(null);
    }
  };

  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(''), 4000);
    return () => window.clearTimeout(t);
  }, [msg]);

  // Clientes conocidos: los de las solicitudes y los que ya tienen equipos.
  const knownClients = useMemo(() => {
    const map = new Map<string, ClientInfo>();
    for (const t of tickets) {
      const key = keyOf(t.clientName, t.clientEmail);
      if (!map.has(key))
        map.set(key, {
          key,
          name: t.clientName,
          email: t.clientEmail ?? '',
          phone: t.clientPhone ?? '',
          address: t.address ?? '',
        });
    }
    for (const e of items) {
      const key = keyOf(e.clientName, e.clientEmail);
      if (!map.has(key))
        map.set(key, {
          key,
          name: e.clientName,
          email: e.clientEmail ?? '',
          phone: e.clientPhone ?? '',
          address: e.address ?? '',
        });
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [tickets, items]);

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, { info: ClientInfo; list: Equipment[] }>();
    for (const e of items) {
      if (typeFilter && e.type !== typeFilter) continue;
      const hay = [e.clientName, e.clientEmail, e.type, e.wifiKind, e.brand, e.model, e.serial, e.location, e.id.slice(0, 8)]
        .join(' ')
        .toLowerCase();
      if (q && !hay.includes(q)) continue;
      const key = keyOf(e.clientName, e.clientEmail);
      const g = map.get(key) ?? {
        info: knownClients.find((c) => c.key === key) ?? {
          key,
          name: e.clientName,
          email: e.clientEmail ?? '',
          phone: e.clientPhone ?? '',
          address: e.address ?? '',
        },
        list: [],
      };
      g.list.push(e);
      map.set(key, g);
    }
    return [...map.values()].sort((a, b) => a.info.name.localeCompare(b.info.name, 'es'));
  }, [items, search, typeFilter, knownClients]);

  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  // Al cambiar el tipo, la marca se conserva solo si también existe en la lista del nuevo tipo.
  const changeType = (type: string) => {
    setForm((f) => ({
      ...f,
      type,
      brand: customBrand || brandsFor(type).includes(f.brand) ? f.brand : '',
      ...(type === WIFI_TYPE ? {} : { wifiKind: '', sdCard: '', recordMode: '' }),
    }));
  };

  const pickClient = (key: string) => {
    const c = knownClients.find((x) => x.key === key);
    setForm((f) =>
      c
        ? { ...f, clientKey: key, clientName: c.name, clientEmail: c.email, clientPhone: c.phone, address: c.address }
        : { ...f, clientKey: '', clientName: '', clientEmail: '', clientPhone: '', address: '' },
    );
  };

  const startNew = (c?: ClientInfo) => {
    setEditingId(null);
    setError('');
    setForm(
      c
        ? { ...emptyForm, clientKey: c.key, clientName: c.name, clientEmail: c.email, clientPhone: c.phone, address: c.address }
        : emptyForm,
    );
    setCustomBrand(false);
    setPending([]);
    setOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startEdit = (e: Equipment) => {
    setEditingId(e.id);
    setError('');
    setForm({
      clientKey: keyOf(e.clientName, e.clientEmail),
      clientName: e.clientName,
      clientEmail: e.clientEmail ?? '',
      clientPhone: e.clientPhone ?? '',
      address: e.address ?? '',
      type: e.type,
      brand: e.brand ?? '',
      model: e.model ?? '',
      serial: e.serial ?? '',
      location: e.location ?? '',
      installDate: e.installDate ?? '',
      warrantyUntil: e.warrantyUntil ?? '',
      status: e.status ?? 'Operativo',
      notes: e.notes ?? '',
      wifiKind: e.wifiKind ?? '',
      sdCard: e.sdCard ?? '',
      recordMode: e.recordMode ?? '',
    });
    setCustomBrand(!!e.brand && !brandsFor(e.type).includes(e.brand));
    setPending([]);
    setOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // QR leído: ¿ya existe en el inventario? (por ID de la etiqueta o por número de serie del mismo tipo)
  const norm = (v?: string | null) => (v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const existingFor = (sc: ScannedEquipment) =>
    sc.isEquipment
      ? items.find((e) => (sc.id && e.id.slice(0, 8).toUpperCase() === sc.id) || (sc.serial && norm(e.serial) === norm(sc.serial) && norm(e.type) === norm(sc.type)))
      : undefined;

  const onScanned = (text: string) => {
    setScanOpen(false);
    setScanned(parseEquipmentQr(text));
  };

  // Abre el formulario "Nuevo equipo" con los datos del QR para revisarlos y guardar.
  const addFromScan = (sc: ScannedEquipment) => {
    const type = TYPES.find((t) => norm(t) === norm(sc.type)) ?? (sc.isEquipment ? 'Otro' : '');
    const known = knownClients.find((c) => norm(c.name) === norm(sc.client));
    const notes = !sc.isEquipment
      ? `Leído del QR: ${sc.raw}`
      : type === 'Otro' && sc.type && norm(sc.type) !== 'otro'
        ? `Tipo leído del QR: ${sc.type}`
        : '';
    setEditingId(null);
    setError('');
    setForm({
      ...emptyForm,
      clientKey: known?.key ?? '',
      clientName: known?.name ?? sc.client,
      clientEmail: known?.email ?? '',
      clientPhone: known?.phone || sc.phone,
      address: known?.address ?? '',
      type,
      brand: sc.brand,
      model: sc.model,
      serial: sc.serial,
      location: sc.location,
      installDate: sc.installDate,
      warrantyUntil: sc.warrantyUntil,
      status: STATUSES.find((x) => norm(x) === norm(sc.status)) ?? 'Operativo',
      notes,
      wifiKind: type === WIFI_TYPE ? WIFI_KINDS.find((x) => norm(x) === norm(sc.wifiKind)) ?? '' : '',
    });
    setCustomBrand(!!sc.brand && !brandsFor(type).includes(sc.brand));
    setPending([]);
    setScanned(null);
    setOpen(true);
    setMsg('Datos leídos del QR. Revisa, completa lo que falte y guarda para agregarlo al inventario.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancel = () => {
    setPending([]);
    setOpen(false);
    setEditingId(null);
    setError('');
  };

  const save = async () => {
    const clientName = form.clientName.trim();
    if (!clientName || !form.type.trim()) {
      setError('El cliente y el tipo de equipo son obligatorios.');
      return;
    }
    const opt = (v: string) => v.trim() || undefined;
    const data = {
      clientName,
      clientEmail: opt(form.clientEmail),
      clientPhone: opt(form.clientPhone),
      address: opt(form.address),
      type: form.type.trim(),
      brand: opt(form.brand),
      model: opt(form.model),
      serial: opt(form.serial),
      location: opt(form.location),
      installDate: opt(form.installDate),
      warrantyUntil: opt(form.warrantyUntil),
      status: opt(form.status),
      notes: opt(form.notes),
      // null borra el dato al editar si el equipo dejó de ser Cámara WiFi.
      wifiKind: form.type === WIFI_TYPE ? opt(form.wifiKind) ?? null : null,
      sdCard: form.type === WIFI_TYPE ? opt(form.sdCard) ?? null : null,
      recordMode: form.type === WIFI_TYPE ? opt(form.recordMode) ?? null : null,
    };
    setBusy(true);
    setError('');
    try {
      const res = editingId
        ? await client.models.Equipment.update({ id: editingId, ...data })
        : await client.models.Equipment.create(data);
      if (res.errors?.length) throw new Error(res.errors[0].message);
      const equipmentId = editingId ?? res.data?.id;
      const wasEditing = !!editingId;
      let photoError = '';
      if (equipmentId && pending.length) {
        try {
          await uploadEquipmentPhotos(pending, equipmentId);
        } catch (pe) {
          photoError = pe instanceof Error ? pe.message : 'No se pudieron subir las fotos.';
        }
      }
      setMsg(wasEditing ? 'Equipo actualizado.' : 'Equipo agregado al inventario.');
      cancel();
      if (photoError) setError(`El equipo se guardó, pero las fotos fallaron: ${photoError}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el equipo.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (e: Equipment) => {
    if (!window.confirm(`¿Eliminar ${e.type}${e.brand ? ` ${e.brand}` : ''} de ${e.clientName}?`)) return;
    setBusy(true);
    setError('');
    try {
      for (const p of photosBy.get(e.id) ?? []) {
        try {
          await removeFile(p.path);
        } catch (fe) {
          console.warn(fe);
        }
        await client.models.EquipmentPhoto.delete({ id: p.id });
      }
      const res = await client.models.Equipment.delete({ id: e.id });
      if (res.errors?.length) throw new Error(res.errors[0].message);
      setMsg('Equipo eliminado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el equipo.');
    } finally {
      setBusy(false);
    }
  };

  const printClient = (key: string) => {
    setPrintKey(key);
    window.setTimeout(() => {
      window.print();
      setPrintKey(null);
    }, 100);
  };

  const warrantyState = (d?: string | null) => {
    if (!d) return '';
    const days = Math.ceil((new Date(d).getTime() - Date.now()) / 86400000);
    return days < 0 ? 'Garantía vencida' : days <= 30 ? `Garantía vence en ${days} d` : '';
  };

  const total = items.length;
  const shownItems = groups.flatMap((g) => g.list);
  const shown = printKey ? groups.filter((g) => g.info.key === printKey) : groups;

  if (labels) return <QrLabelSheet items={labels.list} title={labels.title} onClose={() => setLabels(null)} />;

  return (
    <div>
      <div className="no-print">
        <button className="ghost" onClick={onBack} style={{ marginBottom: 12 }}>
          ← Volver
        </button>
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0 }}>🖥️ Inventario de equipos</h2>
            {!open && (
              <div className="row" style={{ gap: 6 }}>
                {!!shownItems.length && (
                  <button className="ghost" onClick={() => setLabels({ title: 'Todos los equipos mostrados', list: shownItems })}>
                    🏷️ Etiquetas QR
                  </button>
                )}
                <button className="ghost" onClick={() => setScanOpen(true)}>
                  📷 Escanear QR
                </button>
                <button onClick={() => startNew()}>+ Agregar equipo</button>
              </div>
            )}
          </div>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            Equipos que tiene cada cliente. {total} equipo{total === 1 ? '' : 's'} en {new Set(items.map((e) => keyOf(e.clientName, e.clientEmail))).size} cliente(s).
          </p>
        </div>

        {msg && (
          <div className="card" style={{ borderColor: 'var(--ok, #1a7f37)' }}>
            {msg}
          </div>
        )}
        {error && (
          <div className="card" style={{ borderColor: 'var(--bad)' }}>
            <span style={{ color: 'var(--bad)' }}>{error}</span>
          </div>
        )}

        {open && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>{editingId ? 'Modificar equipo' : 'Nuevo equipo'}</h3>
            <div className="grid">
              <div>
                <label>Cliente existente</label>
                <select value={form.clientKey} onChange={(e) => pickClient(e.target.value)}>
                  <option value="">— Cliente nuevo —</option>
                  {knownClients.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name}
                      {c.email ? ` · ${c.email}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>Nombre del cliente *</label>
                <input value={form.clientName} onChange={(e) => set('clientName', e.target.value)} />
              </div>
              <div>
                <label>Correo</label>
                <input type="email" value={form.clientEmail} onChange={(e) => set('clientEmail', e.target.value)} />
              </div>
              <div>
                <label>Teléfono</label>
                <input value={form.clientPhone} onChange={(e) => set('clientPhone', e.target.value)} />
              </div>
              <div>
                <label>Dirección del cliente</label>
                <input value={form.address} onChange={(e) => set('address', e.target.value)} />
              </div>
            </div>
            <hr style={{ margin: '14px 0', border: 0, borderTop: '1px solid var(--border)' }} />
            <div className="grid">
              <div>
                <label>Tipo de equipo *</label>
                <select value={form.type} onChange={(e) => changeType(e.target.value)}>
                  <option value="">Seleccione</option>
                  {(form.type && !TYPES.includes(form.type) ? [form.type, ...TYPES] : TYPES).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              {form.type === WIFI_TYPE && (
                <>
                  <div>
                    <label>Tipo de cámara WiFi</label>
                    <select value={form.wifiKind} onChange={(e) => set('wifiKind', e.target.value)}>
                      <option value="">Seleccione</option>
                      {WIFI_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label>Memoria SD</label>
                    <select value={form.sdCard} onChange={(e) => set('sdCard', e.target.value)}>
                      <option value="">Seleccione</option>
                      {SD_SIZES.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label>Tipo de grabación</label>
                    <select value={form.recordMode} onChange={(e) => set('recordMode', e.target.value)}>
                      <option value="">Seleccione</option>
                      {REC_MODES.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              <div>
                <label>Marca</label>
                <select
                  value={customBrand ? OTHER_BRAND : form.brand}
                  disabled={!form.type}
                  onChange={(e) => {
                    if (e.target.value === OTHER_BRAND) {
                      setCustomBrand(true);
                      set('brand', '');
                    } else {
                      setCustomBrand(false);
                      set('brand', e.target.value);
                    }
                  }}
                >
                  <option value="">{form.type ? 'Seleccione' : 'Seleccione primero el tipo'}</option>
                  {brandsFor(form.type).map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                  <option value={OTHER_BRAND}>Otra marca (escribir)…</option>
                </select>
                {customBrand && (
                  <input
                    style={{ marginTop: 6 }}
                    value={form.brand}
                    onChange={(e) => set('brand', e.target.value)}
                    placeholder="Escribe la marca"
                  />
                )}
              </div>
              <div>
                <label>Modelo</label>
                <input value={form.model} onChange={(e) => set('model', e.target.value)} />
              </div>
              <div>
                <label>Número de serie</label>
                <input value={form.serial} onChange={(e) => set('serial', e.target.value)} />
              </div>
              <div>
                <label>Ubicación en el sitio</label>
                <input value={form.location} onChange={(e) => set('location', e.target.value)} placeholder="Entrada, bodega, oficina…" />
              </div>
              <div>
                <label>Estado</label>
                <select value={form.status} onChange={(e) => set('status', e.target.value)}>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>Fecha de instalación</label>
                <input type="date" value={form.installDate} onChange={(e) => set('installDate', e.target.value)} />
              </div>
              <div>
                <label>Garantía hasta</label>
                <input type="date" value={form.warrantyUntil} onChange={(e) => set('warrantyUntil', e.target.value)} />
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <label>Observaciones</label>
              <textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} />
            </div>
            <div style={{ marginTop: 12 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <label style={{ margin: 0 }}>Fotos del equipo</label>
                <PhotoPicker label="+ Agregar fotos" busy={busy} onFiles={(f) => setPending((p) => [...p, ...f])} />
              </div>
              {!pending.length && !(editingId && photosBy.get(editingId)?.length) && (
                <p className="muted" style={{ margin: '6px 0 0' }}>
                  Sin fotos. Se suben al guardar el equipo.
                </p>
              )}
              <div className="photo-grid">
                {editingId && (photosBy.get(editingId) ?? []).map((p) => <PhotoThumb key={p.id} photo={p} canDelete />)}
                {pending.map((f, i) => (
                  <PendingThumb key={`${f.name}-${f.size}-${i}`} file={f} onRemove={() => setPending((l) => l.filter((_, j) => j !== i))} />
                ))}
              </div>
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <button disabled={busy} onClick={save}>
                {busy ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Agregar equipo'}
              </button>
              <button className="ghost" disabled={busy} onClick={cancel}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        <div className="card">
          <div className="grid">
            <div>
              <label>Buscar</label>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cliente, marca, modelo, serie…" />
            </div>
            <div>
              <label>Tipo de equipo</label>
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                <option value="">Todos</option>
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {loading && <p className="muted">Cargando inventario…</p>}
        {!loading && !groups.length && (
          <p className="muted">{total ? 'No hay equipos que coincidan.' : 'Aún no hay equipos en el inventario. Agrega el primero.'}</p>
        )}
      </div>

      {shown.map((g) => (
        <div className="card" key={g.info.key}>
          {printKey === g.info.key && (
            <div className="print-only" style={{ marginBottom: 8 }}>
              <strong>{BUSINESS.name}</strong> — Inventario de equipos · {new Date().toLocaleDateString('es-PA')}
            </div>
          )}
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <h3 style={{ margin: 0 }}>{g.info.name}</h3>
              <div className="muted">
                {[g.info.email, g.info.phone, g.info.address].filter(Boolean).join(' · ')}
              </div>
              <div className="muted">
                {g.list.length} equipo{g.list.length === 1 ? '' : 's'}
              </div>
            </div>
            <div className="row no-print" style={{ gap: 6 }}>
              <button className="ghost" onClick={() => startNew(g.info)}>
                + Equipo
              </button>
              <button className="ghost" onClick={() => setLabels({ title: g.info.name, list: g.list })}>
                🏷️ QR
              </button>
              <button className="ghost" onClick={() => printClient(g.info.key)}>
                🖨️ Imprimir
              </button>
            </div>
          </div>
          {g.list.map((e) => {
            const w = warrantyState(e.warrantyUntil);
            return (
              <div className="bank-card" key={e.id} style={{ background: '#fff' }}>
                <button
                  className="eq-qr-mini no-print"
                  onClick={() => setLabels({ title: `${e.type}${e.brand ? ` ${e.brand}` : ''} · ${e.clientName}`, list: [e] })}
                  aria-label="Ver e imprimir el código QR de este equipo"
                >
                  <EquipmentQr eq={e} size={84} />
                </button>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <strong>
                    {e.type}
                    {e.brand ? ` · ${e.brand}` : ''}
                    {e.model ? ` ${e.model}` : ''}
                  </strong>
                  <span style={{ color: statusColor(e.status), fontWeight: 600 }}>{e.status}</span>
                </div>
                {e.wifiKind && <div>Tipo: {e.wifiKind}</div>}
                {e.sdCard && <div>Memoria SD: {e.sdCard}</div>}
                {e.recordMode && <div>{e.recordMode}</div>}
                {e.serial && <div>Serie: {e.serial}</div>}
                {e.location && <div>Ubicación: {e.location}</div>}
                {w && <div style={{ color: 'var(--bad)' }}>{w}</div>}
                {!!photosBy.get(e.id)?.length && (
                  <div className="muted">📷 {photosBy.get(e.id)!.length} foto(s)</div>
                )}
                <div className="row no-print" style={{ gap: 6, marginTop: 6 }}>
                  <button onClick={() => setViewId(e.id)}>👁️ Ver información</button>
                  <PhotoPicker busy={photoBusy === e.id} label="📎 Fotos" onFiles={(f) => addPhotos(e.id, f)} />
                  <button className="ghost" disabled={busy} onClick={() => startEdit(e)}>
                    ✏️ Modificar
                  </button>
                  <button className="ghost" disabled={busy} onClick={() => remove(e)} style={{ color: 'var(--bad)' }}>
                    🗑️ Eliminar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ))}
      {scanOpen && <QrScanner onResult={onScanned} onClose={() => setScanOpen(false)} />}
      {scanned && (
        <ScanResult
          scanned={scanned}
          existing={existingFor(scanned)}
          onAdd={() => addFromScan(scanned)}
          onView={() => {
            const ex = existingFor(scanned);
            setScanned(null);
            if (ex) setViewId(ex.id);
          }}
          onRescan={() => {
            setScanned(null);
            setScanOpen(true);
          }}
          onClose={() => setScanned(null)}
        />
      )}
      {viewId &&
        (() => {
          const eq = items.find((x) => x.id === viewId);
          if (!eq) return null;
          return (
            <EquipmentDetail
              eq={eq}
              photos={photosBy.get(eq.id) ?? []}
              tickets={tickets}
              warranty={warrantyState(eq.warrantyUntil)}
              onClose={() => setViewId(null)}
              onLabel={() => {
                setViewId(null);
                setLabels({ title: `${eq.type}${eq.brand ? ` ${eq.brand}` : ''} · ${eq.clientName}`, list: [eq] });
              }}
              onEdit={() => {
                setViewId(null);
                startEdit(eq);
              }}
            />
          );
        })()}
    </div>
  );
}
