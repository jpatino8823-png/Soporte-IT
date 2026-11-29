import { buildPreinspectionPdf, loadPdfLogo, loadSignatureImage } from './pdf';
import { askEmail, emailPdfSafe } from './sendPdf';
import { useTechProfile } from './techProfile';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import SignatureField from './SignatureField';
import { BUSINESS, fmtDate } from './config';
import { byCreated, client, type Preinspection, type Ticket } from './data';

type Cam = { type: string; qty: string; location: string };

const CAMERA_TYPES = [
  'Cámara bullet',
  'Cámara domo',
  'Cámara PTZ',
  'Cámara PTZ WiFi',
  'Cámara bullet WiFi',
  'Cámara domo WiFi',
  'Cámara tipo ojo de pez (fisheye)',
  'Cámara cubo / mini',
  'Cámara turret',
  'Otro',
];
const STORAGE_TYPES = ['NVR', 'MicroSD'];
const NVR_CHANNELS = ['2', '4', '8', '16', '32'];
const NVR_DISKS = ['1 TB', '2 TB', '4 TB', '8 TB', '10 TB', '18 TB'];
const SD_CAPACITIES = ['32 GB', '64 GB', '128 GB', '256 GB', '512 GB'];
const SD_CLASSES = ['Clase 10', 'U1', 'U3', 'V30 (alta resistencia)'];
const SD_MODES = ['Grabación continua', 'Solo por detección de movimiento'];
const SWITCHES = ['PoE 8 puertos', 'PoE 16 puertos', 'PoE 24 puertos', 'No PoE', 'No requiere / ya existe'];
const ROUTERS = ['Existente en sitio', 'Se requiere instalar', 'No requiere'];
const UPS = ['600VA', '1000VA', '1500VA', 'No requiere'];
const CABLES = ['UTP Cat5e', 'UTP Cat6', 'Coaxial'];
const CONDUITS = ['PVC 1/2"', 'PVC 3/4"', 'Conduit metálico', 'No requiere'];
const CABINETS = ['Gabinete de pared 6U', 'Gabinete de pared 9U', 'Gabinete de piso', 'No requiere'];
const PATCH = ['12 puertos', '24 puertos', 'No requiere'];

const CONDITIONS: { key: 'hasPower' | 'hasInternet' | 'solidStructure' | 'heightWork' | 'specialPermits'; label: string }[] = [
  { key: 'hasPower', label: 'Acceso a energía eléctrica' },
  { key: 'hasInternet', label: 'Señal WiFi/Internet disponible' },
  { key: 'solidStructure', label: 'Estructura apta para fijación' },
  { key: 'heightWork', label: 'Requiere trabajo en altura' },
  { key: 'specialPermits', label: 'Requiere permisos especiales' },
];

type Form = {
  ticketId: string;
  clientName: string;
  address: string;
  inspectionDate: string;
  technicianName: string;
  phone: string;
  email: string;
  cameras: Cam[];
  storageType: string;
  nvrChannels: string;
  nvrDisk: string;
  nvrLocation: string;
  sdCapacity: string;
  sdQty: string;
  sdClass: string;
  sdRecordMode: string;
  switchType: string;
  routerType: string;
  upsType: string;
  cableType: string;
  cableMeters: string;
  conduit: string;
  junctionBoxes: string;
  elbows: string;
  cabinet: string;
  patchPanel: string;
  hasPower: boolean;
  hasInternet: boolean;
  solidStructure: boolean;
  heightWork: boolean;
  specialPermits: boolean;
  notes: string;
  techSignature: string;
  clientSignature: string;
};

const today = () => new Date().toISOString().slice(0, 10);
const emptyCam = (): Cam => ({ type: '', qty: '', location: '' });
const str = (v: unknown) => (v == null ? '' : String(v));
const numOrNull = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? null : Number(s));

function parseCams(raw: unknown): Cam[] {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(v)) return [];
    return v.map((c) => ({
      type: str((c as Cam).type),
      qty: str((c as Cam).qty),
      location: str((c as Cam).location),
    }));
  } catch {
    return [];
  }
}

const camTotal = (cams: Cam[]) => cams.reduce((s, c) => s + (Number(c.qty) || 0), 0);

function toForm(p: Preinspection | null, techName: string): Form {
  if (!p) {
    return {
      ticketId: '',
      clientName: '',
      address: '',
      inspectionDate: today(),
      technicianName: techName,
      phone: '',
      email: '',
      cameras: [emptyCam()],
      storageType: '',
      nvrChannels: '',
      nvrDisk: '',
      nvrLocation: '',
      sdCapacity: '',
      sdQty: '',
      sdClass: '',
      sdRecordMode: '',
      switchType: '',
      routerType: '',
      upsType: '',
      cableType: '',
      cableMeters: '',
      conduit: '',
      junctionBoxes: '',
      elbows: '',
      cabinet: '',
      patchPanel: '',
      hasPower: false,
      hasInternet: false,
      solidStructure: false,
      heightWork: false,
      specialPermits: false,
      notes: '',
      techSignature: '',
      clientSignature: '',
    };
  }
  const cams = parseCams(p.cameras);
  return {
    ticketId: str(p.ticketId),
    clientName: str(p.clientName),
    address: str(p.address),
    inspectionDate: str(p.inspectionDate),
    technicianName: str(p.technicianName),
    phone: str(p.phone),
    email: str(p.email),
    cameras: cams.length ? cams : [emptyCam()],
    // Registros anteriores sin tipo de almacenamiento: si tenían datos de NVR se consideran NVR.
    storageType: str(p.storageType) || (p.nvrChannels || p.nvrDisk || p.nvrLocation ? 'NVR' : ''),
    nvrChannels: str(p.nvrChannels),
    nvrDisk: str(p.nvrDisk),
    nvrLocation: str(p.nvrLocation),
    sdCapacity: str(p.sdCapacity),
    sdQty: str(p.sdQty),
    sdClass: str(p.sdClass),
    sdRecordMode: str(p.sdRecordMode),
    switchType: str(p.switchType),
    routerType: str(p.routerType),
    upsType: str(p.upsType),
    cableType: str(p.cableType),
    cableMeters: str(p.cableMeters),
    conduit: str(p.conduit),
    junctionBoxes: str(p.junctionBoxes),
    elbows: str(p.elbows),
    cabinet: str(p.cabinet),
    patchPanel: str(p.patchPanel),
    hasPower: !!p.hasPower,
    hasInternet: !!p.hasInternet,
    solidStructure: !!p.solidStructure,
    heightWork: !!p.heightWork,
    specialPermits: !!p.specialPermits,
    notes: str(p.notes),
    techSignature: str(p.techSignature),
    clientSignature: str(p.clientSignature),
  };
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  // Si el valor guardado ya no está en la lista, se conserva como opción.
  const opts = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <div>
      <label>{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Seleccione</option>
        {opts.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </div>
  );
}

function PreForm({
  initial,
  tickets,
  techName,
  onCancel,
  onSaved,
}: {
  initial: Preinspection | null;
  tickets: Ticket[];
  techName: string;
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [f, setF] = useState<Form>(() => toForm(initial, techName));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((prev) => ({ ...prev, [k]: v }));

  const pickTicket = (id: string) => {
    const t = tickets.find((x) => x.id === id);
    setF((prev) => ({
      ...prev,
      ticketId: id,
      ...(t
        ? {
            clientName: t.clientName ?? prev.clientName,
            address: t.address ?? prev.address,
            phone: t.clientPhone ?? prev.phone,
            email: t.clientEmail ?? prev.email,
          }
        : {}),
    }));
  };

  const setCam = (i: number, patch: Partial<Cam>) =>
    setF((prev) => ({ ...prev, cameras: prev.cameras.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));

  const save = async () => {
    if (!f.clientName.trim()) {
      setError('Escribe el nombre del cliente.');
      return;
    }
    setSaving(true);
    setError('');
    const cams = f.cameras.filter((c) => c.type || c.qty || c.location.trim());
    const payload = {
      ticketId: f.ticketId || null,
      clientName: f.clientName.trim(),
      address: f.address.trim(),
      inspectionDate: f.inspectionDate,
      technicianName: f.technicianName.trim(),
      phone: f.phone.trim(),
      email: f.email.trim(),
      cameras: JSON.stringify(cams),
      storageType: f.storageType,
      nvrChannels: f.storageType === 'NVR' ? numOrNull(f.nvrChannels) : null,
      nvrDisk: f.storageType === 'NVR' ? f.nvrDisk.trim() : '',
      nvrLocation: f.storageType === 'NVR' ? f.nvrLocation.trim() : '',
      sdCapacity: f.storageType === 'MicroSD' ? f.sdCapacity : '',
      sdQty: f.storageType === 'MicroSD' ? numOrNull(f.sdQty) : null,
      sdClass: f.storageType === 'MicroSD' ? f.sdClass : '',
      sdRecordMode: f.storageType === 'MicroSD' ? f.sdRecordMode : '',
      switchType: f.switchType,
      routerType: f.routerType,
      upsType: f.upsType,
      cableType: f.cableType,
      cableMeters: numOrNull(f.cableMeters),
      conduit: f.conduit,
      junctionBoxes: numOrNull(f.junctionBoxes),
      elbows: numOrNull(f.elbows),
      cabinet: f.cabinet,
      patchPanel: f.patchPanel,
      hasPower: f.hasPower,
      hasInternet: f.hasInternet,
      solidStructure: f.solidStructure,
      heightWork: f.heightWork,
      specialPermits: f.specialPermits,
      notes: f.notes.trim(),
      techSignature: f.techSignature,
      clientSignature: f.clientSignature,
    };
    try {
      const res = initial
        ? await client.models.Preinspection.update({ id: initial.id, ...payload })
        : await client.models.Preinspection.create({
            number: `PRE-${Date.now().toString(36).toUpperCase().slice(-6)}`,
            ...payload,
          });
      if (res.errors?.length) throw new Error(res.errors[0].message);
      onSaved(initial ? 'Preinspección actualizada.' : 'Preinspección guardada.');
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : 'No se pudo guardar la preinspección.');
      setSaving(false);
    }
  };

  return (
    <div>
      <button className="ghost" onClick={onCancel} style={{ marginBottom: 12 }}>
        ← Volver
      </button>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>{initial ? `Editar ${initial.number}` : 'Nueva preinspección'}</h2>
        <p className="muted" style={{ margin: 0 }}>
          Instalación de cámaras de seguridad
        </p>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Datos generales</h3>
        <div style={{ marginBottom: 12 }}>
          <label>Vincular con una solicitud (opcional, rellena los datos del cliente)</label>
          <select value={f.ticketId} onChange={(e) => pickTicket(e.target.value)}>
            <option value="">— Sin vincular —</option>
            {tickets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.clientName} · {t.title}
              </option>
            ))}
          </select>
        </div>
        <div className="grid">
          <div>
            <label>Cliente *</label>
            <input value={f.clientName} onChange={(e) => set('clientName', e.target.value)} />
          </div>
          <div>
            <label>Dirección del inmueble</label>
            <input value={f.address} onChange={(e) => set('address', e.target.value)} />
          </div>
          <div>
            <label>Fecha de inspección</label>
            <input type="date" value={f.inspectionDate} onChange={(e) => set('inspectionDate', e.target.value)} />
          </div>
          <div>
            <label>Técnico responsable</label>
            <input value={f.technicianName} onChange={(e) => set('technicianName', e.target.value)} />
          </div>
          <div>
            <label>Teléfono de contacto</label>
            <input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} />
          </div>
          <div>
            <label>Correo electrónico</label>
            <input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Cámaras</h3>
        {f.cameras.map((c, i) => (
          <div className="pre-cam-row" key={i}>
            <Select label="Tipo de cámara" value={c.type} options={CAMERA_TYPES} onChange={(v) => setCam(i, { type: v })} />
            <div>
              <label>Cantidad</label>
              <input type="number" min={0} value={c.qty} onChange={(e) => setCam(i, { qty: e.target.value })} />
            </div>
            <div>
              <label>Ubicación propuesta</label>
              <input value={c.location} onChange={(e) => setCam(i, { location: e.target.value })} />
            </div>
            <button
              type="button"
              className="ghost"
              aria-label="Quitar cámara"
              disabled={f.cameras.length === 1}
              onClick={() => setF((prev) => ({ ...prev, cameras: prev.cameras.filter((_, j) => j !== i) }))}
            >
              ✕
            </button>
          </div>
        ))}
        <div className="row">
          <button type="button" className="ghost" onClick={() => setF((prev) => ({ ...prev, cameras: [...prev.cameras, emptyCam()] }))}>
            + Agregar cámara
          </button>
          <span className="muted">Total de cámaras: {camTotal(f.cameras)}</span>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Almacenamiento (NVR o MicroSD)</h3>
        <div className="grid">
          <Select label="Tipo de almacenamiento" value={f.storageType} options={STORAGE_TYPES} onChange={(v) => set('storageType', v)} />
        </div>
        {f.storageType === 'NVR' && (
          <div style={{ marginTop: 12 }}>
            <h4 style={{ margin: '0 0 8px' }}>Características del NVR / Grabador</h4>
            <div className="grid">
              <Select label="Cantidad de canales" value={f.nvrChannels} options={NVR_CHANNELS} onChange={(v) => set('nvrChannels', v)} />
              <Select label="Capacidad de disco duro" value={f.nvrDisk} options={NVR_DISKS} onChange={(v) => set('nvrDisk', v)} />
              <div>
                <label>Ubicación propuesta</label>
                <input value={f.nvrLocation} onChange={(e) => set('nvrLocation', e.target.value)} />
              </div>
            </div>
          </div>
        )}
        {f.storageType === 'MicroSD' && (
          <div style={{ marginTop: 12 }}>
            <h4 style={{ margin: '0 0 8px' }}>Características de la MicroSD</h4>
            <div className="grid">
              <Select label="Capacidad por tarjeta" value={f.sdCapacity} options={SD_CAPACITIES} onChange={(v) => set('sdCapacity', v)} />
              <div>
                <label>Cantidad de tarjetas (una por cámara)</label>
                <input type="number" min={0} value={f.sdQty} placeholder={String(camTotal(f.cameras) || '')} onChange={(e) => set('sdQty', e.target.value)} />
              </div>
              <Select label="Clase / velocidad" value={f.sdClass} options={SD_CLASSES} onChange={(v) => set('sdClass', v)} />
              <Select label="Modo de grabación" value={f.sdRecordMode} options={SD_MODES} onChange={(v) => set('sdRecordMode', v)} />
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Red y energía</h3>
        <div className="grid">
          <Select label="Switch" value={f.switchType} options={SWITCHES} onChange={(v) => set('switchType', v)} />
          <Select label="Router" value={f.routerType} options={ROUTERS} onChange={(v) => set('routerType', v)} />
          <Select label="UPS" value={f.upsType} options={UPS} onChange={(v) => set('upsType', v)} />
          <Select label="Cable (tipo)" value={f.cableType} options={CABLES} onChange={(v) => set('cableType', v)} />
          <div>
            <label>Metros de cable estimados</label>
            <input type="number" min={0} value={f.cableMeters} onChange={(e) => set('cableMeters', e.target.value)} />
          </div>
          <Select label="Tubería" value={f.conduit} options={CONDUITS} onChange={(v) => set('conduit', v)} />
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Materiales complementarios</h3>
        <div className="grid">
          <div>
            <label>Cajillas (cantidad)</label>
            <input type="number" min={0} value={f.junctionBoxes} onChange={(e) => set('junctionBoxes', e.target.value)} />
          </div>
          <div>
            <label>Codos (cantidad)</label>
            <input type="number" min={0} value={f.elbows} onChange={(e) => set('elbows', e.target.value)} />
          </div>
          <Select label="Gabinete" value={f.cabinet} options={CABINETS} onChange={(v) => set('cabinet', v)} />
          <Select label="Patch panel" value={f.patchPanel} options={PATCH} onChange={(v) => set('patchPanel', v)} />
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Condiciones del sitio</h3>
        <div className="pre-checks">
          {CONDITIONS.map((c) => (
            <label className="pre-check" key={c.key}>
              <input type="checkbox" checked={f[c.key]} onChange={(e) => set(c.key, e.target.checked)} /> {c.label}
            </label>
          ))}
        </div>
        <div style={{ marginTop: 12 }}>
          <label>Observaciones generales</label>
          <textarea value={f.notes} onChange={(e) => set('notes', e.target.value)} />
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Firmas</h3>
        <div className="grid">
          <SignatureField label="Firma del técnico" value={f.techSignature} onChange={(v) => set('techSignature', v)} />
          <SignatureField label="Firma del cliente" value={f.clientSignature} onChange={(v) => set('clientSignature', v)} />
        </div>
      </div>

      {error && (
        <div className="card" style={{ borderColor: 'var(--bad)', color: 'var(--bad)' }}>
          {error}
        </div>
      )}
      <div className="row">
        <button disabled={saving} onClick={save}>
          {saving ? 'Guardando…' : 'Guardar preinspección'}
        </button>
        <button className="ghost" disabled={saving} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

const yesNo = (b: boolean | null | undefined) => (b ? '✔ Sí' : '✘ No');

function PreView({ p, onClose }: { p: Preinspection; onClose: () => void }) {
  const tp = useTechProfile();
  const cams = parseCams(p.cameras).filter((c) => c.type || c.qty || c.location);
  const dash = (v: unknown) => (v == null || v === '' ? '—' : String(v));
  // Al imprimir se oculta el resto de la app (clase en <body>) para que la hoja salga completa y en varias páginas si hace falta.
  useEffect(() => {
    document.body.classList.add('print-pre');
    return () => document.body.classList.remove('print-pre');
  }, []);
  // Envía la preinspección en PDF por correo (con el PDF adjunto en la app de Android).
  const [mailBusy, setMailBusy] = useState(false);
  const emailIt = async () => {
    const to = askEmail(p.email);
    if (to === null) return;
    setMailBusy(true);
    try {
      const v = (x: unknown) => (x == null || x === '' ? '-' : String(x));
      const storage = p.storageType || (p.nvrChannels || p.nvrDisk || p.nvrLocation ? 'NVR' : '');
      const blob = buildPreinspectionPdf({
        logo: await loadPdfLogo(),
        number: p.number,
        clientName: v(p.clientName),
        cameras: cams,
        cameraTotal: camTotal(cams),
        notes: p.notes,
        techName: p.technicianName,
        techSignature: await loadSignatureImage(p.techSignature),
        clientSignature: await loadSignatureImage(p.clientSignature),
        sections: [
          {
            title: 'Datos generales',
            rows: [
              { label: 'Cliente', value: v(p.clientName) },
              { label: 'Dirección del inmueble', value: v(p.address) },
              { label: 'Fecha de inspección', value: v(p.inspectionDate) },
              { label: 'Técnico responsable', value: v(p.technicianName) },
              { label: 'Teléfono de contacto', value: v(p.phone) },
              { label: 'Correo electrónico', value: v(p.email) },
            ],
          },
          {
            title: 'Almacenamiento',
            rows:
              storage === 'MicroSD'
                ? [
                    { label: 'Tipo de almacenamiento', value: v(storage) },
                    { label: 'Capacidad por tarjeta', value: v(p.sdCapacity) },
                    { label: 'Cantidad de tarjetas', value: v(p.sdQty) },
                    { label: 'Clase / velocidad', value: v(p.sdClass) },
                    { label: 'Modo de grabación', value: v(p.sdRecordMode) },
                  ]
                : [
                    { label: 'Tipo de almacenamiento', value: v(storage) },
                    { label: 'Cantidad de canales', value: v(p.nvrChannels) },
                    { label: 'Capacidad de disco duro', value: v(p.nvrDisk) },
                    { label: 'Ubicación propuesta', value: v(p.nvrLocation) },
                  ],
          },
          {
            title: 'Red y energía',
            rows: [
              { label: 'Switch', value: v(p.switchType) },
              { label: 'Router', value: v(p.routerType) },
              { label: 'UPS', value: v(p.upsType) },
              { label: 'Cable (tipo)', value: v(p.cableType) },
              { label: 'Metros de cable estimados', value: v(p.cableMeters) },
              { label: 'Tubería', value: v(p.conduit) },
            ],
          },
          {
            title: 'Materiales complementarios',
            rows: [
              { label: 'Cajillas', value: v(p.junctionBoxes) },
              { label: 'Codos', value: v(p.elbows) },
              { label: 'Gabinete', value: v(p.cabinet) },
              { label: 'Patch panel', value: v(p.patchPanel) },
            ],
          },
          { title: 'Condiciones del sitio', rows: CONDITIONS.map((c) => ({ label: c.label, value: p[c.key] ? 'Sí' : 'No' })) },
        ],
      });
      await emailPdfSafe({
        blob,
        filename: `Preinspeccion-${p.number}.pdf`,
        to,
        subject: `Preinspección ${p.number} - ${BUSINESS.name}`,
        body: `Hola ${p.clientName ?? ''},\n\nAdjunto la preinspección ${p.number} para la instalación de cámaras de seguridad.\n\n${tp.name} · ${BUSINESS.name}\nWhatsApp: ${tp.whatsapp}`,
      });
    } finally {
      setMailBusy(false);
    }
  };
  const Row = ({ k, v }: { k: string; v: unknown }) => (
    <tr>
      <td style={{ width: '45%' }}>
        <strong>{k}</strong>
      </td>
      <td>{dash(v)}</td>
    </tr>
  );
  return createPortal(
    <div className="modal-bg">
      <div className="modal">
        <div className="print-area">
          <div className="quote-head">
            <div>
              <h2 style={{ margin: 0 }}>{BUSINESS.name}</h2>
              <div className="muted">{BUSINESS.service}</div>
              <div className="muted">Técnico: {tp.name} · WhatsApp: {tp.whatsapp}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <h2 style={{ margin: 0 }}>PREINSPECCIÓN</h2>
              <div>Instalación de cámaras de seguridad</div>
              <div className="muted">{p.number}</div>
            </div>
          </div>

          <h3>Datos generales</h3>
          <table>
            <tbody>
              <Row k="Cliente" v={p.clientName} />
              <Row k="Dirección del inmueble" v={p.address} />
              <Row k="Fecha de inspección" v={p.inspectionDate} />
              <Row k="Técnico responsable" v={p.technicianName} />
              <Row k="Teléfono de contacto" v={p.phone} />
              <Row k="Correo electrónico" v={p.email} />
            </tbody>
          </table>

          <h3>Cámaras</h3>
          {cams.length ? (
            <table>
              <thead>
                <tr>
                  <th>Tipo</th>
                  <th className="num">Cant.</th>
                  <th>Ubicación propuesta</th>
                </tr>
              </thead>
              <tbody>
                {cams.map((c, i) => (
                  <tr key={i}>
                    <td>{dash(c.type)}</td>
                    <td className="num">{dash(c.qty)}</td>
                    <td>{dash(c.location)}</td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <strong>Total</strong>
                  </td>
                  <td className="num">
                    <strong>{camTotal(cams)}</strong>
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
          ) : (
            <p className="muted">Sin cámaras registradas.</p>
          )}

          <h3>Almacenamiento</h3>
          <table>
            <tbody>
              <Row k="Tipo de almacenamiento" v={p.storageType || (p.nvrChannels || p.nvrDisk || p.nvrLocation ? 'NVR' : '')} />
              {(p.storageType === 'MicroSD') ? (
                <>
                  <Row k="Capacidad por tarjeta" v={p.sdCapacity} />
                  <Row k="Cantidad de tarjetas" v={p.sdQty} />
                  <Row k="Clase / velocidad" v={p.sdClass} />
                  <Row k="Modo de grabación" v={p.sdRecordMode} />
                </>
              ) : (
                <>
                  <Row k="Cantidad de canales" v={p.nvrChannels} />
                  <Row k="Capacidad de disco duro" v={p.nvrDisk} />
                  <Row k="Ubicación propuesta" v={p.nvrLocation} />
                </>
              )}
            </tbody>
          </table>

          <h3>Red y energía</h3>
          <table>
            <tbody>
              <Row k="Switch" v={p.switchType} />
              <Row k="Router" v={p.routerType} />
              <Row k="UPS" v={p.upsType} />
              <Row k="Cable (tipo)" v={p.cableType} />
              <Row k="Metros de cable estimados" v={p.cableMeters} />
              <Row k="Tubería" v={p.conduit} />
            </tbody>
          </table>

          <h3>Materiales complementarios</h3>
          <table>
            <tbody>
              <Row k="Cajillas" v={p.junctionBoxes} />
              <Row k="Codos" v={p.elbows} />
              <Row k="Gabinete" v={p.cabinet} />
              <Row k="Patch panel" v={p.patchPanel} />
            </tbody>
          </table>

          <h3>Condiciones del sitio</h3>
          <table>
            <tbody>
              {CONDITIONS.map((c) => (
                <Row key={c.key} k={c.label} v={yesNo(p[c.key])} />
              ))}
            </tbody>
          </table>
          {p.notes && (
            <p>
              <strong>Observaciones:</strong> {p.notes}
            </p>
          )}

          <div className="pre-sign-row">
            {[
              ['Firma del técnico', p.techSignature],
              ['Firma del cliente', p.clientSignature],
            ].map(([label, sig]) => (
              <div className="pre-sign" key={label}>
                {sig ? <img className="pre-sig-img" src={sig} alt={label ?? ''} /> : <div style={{ height: 70 }} />}
                <div className="pre-sign-line">{label}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="row no-print" style={{ marginTop: 16 }}>
          <button onClick={() => window.print()}>Imprimir / Guardar PDF</button>
          <button className="ok" disabled={mailBusy} onClick={() => void emailIt()} title="Abre el correo con la preinspección en PDF adjunta">
            {mailBusy ? 'Preparando…' : '✉️ Enviar PDF por correo'}
          </button>
          <button className="ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Preinspección de instalación de cámaras (solo técnico): lista, crea, edita, elimina e imprime / guarda en PDF.
export default function PreinspectionModule({
  tickets,
  techName,
  onBack,
}: {
  tickets: Ticket[];
  techName: string;
  onBack: () => void;
}) {
  const [items, setItems] = useState<Preinspection[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Preinspection | null>(null);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<Preinspection | null>(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const sub = client.models.Preinspection.observeQuery().subscribe({
      next: ({ items: list }) => {
        setItems([...list].sort(byCreated).reverse());
        setLoading(false);
      },
      error: (e: unknown) => {
        console.error(e);
        setError('No se pudieron cargar las preinspecciones.');
        setLoading(false);
      },
    });
    return () => sub.unsubscribe();
  }, []);

  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(''), 4000);
    return () => window.clearTimeout(t);
  }, [msg]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (p) => !q || [p.number, p.clientName, p.address, p.technicianName].join(' ').toLowerCase().includes(q),
    );
  }, [items, search]);

  const remove = async (p: Preinspection) => {
    if (!window.confirm(`¿Eliminar la preinspección ${p.number} de ${p.clientName}? Esta acción no se puede deshacer.`)) return;
    try {
      const { errors } = await client.models.Preinspection.delete({ id: p.id });
      if (errors?.length) throw new Error(errors[0].message);
      setMsg('Preinspección eliminada.');
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : 'No se pudo eliminar.');
    }
  };

  if (creating || editing) {
    return (
      <PreForm
        key={editing?.id ?? 'new'}
        initial={editing}
        tickets={tickets}
        techName={techName}
        onCancel={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={(m) => {
          setCreating(false);
          setEditing(null);
          setMsg(m);
        }}
      />
    );
  }

  return (
    <div>
      <button className="ghost" onClick={onBack} style={{ marginBottom: 12 }}>
        ← Volver
      </button>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>📋 Preinspecciones de cámaras</h2>
          <button onClick={() => setCreating(true)}>+ Nueva preinspección</button>
        </div>
        <div style={{ marginTop: 12 }}>
          <input type="search" aria-label="Buscar preinspección" placeholder="Buscar por cliente, dirección o número…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {msg && <p role="status" style={{ color: 'var(--ok)', margin: '10px 0 0' }}>✓ {msg}</p>}
        {error && <p role="alert" style={{ color: 'var(--bad)', margin: '10px 0 0' }}>{error}</p>}
      </div>

      {loading && <p className="muted">Cargando…</p>}
      {!loading && !rows.length && <p className="muted">No hay preinspecciones para mostrar.</p>}
      {rows.map((p) => {
        const n = camTotal(parseCams(p.cameras));
        return (
          <div className="ticket-item" key={p.id} style={{ cursor: 'default' }}>
            <div>
              <strong>{p.number}</strong> · {p.clientName}
              <div className="muted">
                {p.address ? `${p.address} · ` : ''}
                {p.inspectionDate ? `Inspección ${p.inspectionDate}` : fmtDate(p.createdAt)} · {n} cámara(s)
              </div>
              <span className={`pill ${p.techSignature && p.clientSignature ? 'RESUELTO' : ''}`}>
                {p.techSignature && p.clientSignature ? 'Firmada' : 'Sin firmar'}
              </span>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button className="ghost btn-sm" aria-label={`Ver o descargar PDF de ${p.number}`} onClick={() => setViewing(p)}>
                Ver / PDF
              </button>
              <button className="ghost btn-sm" aria-label={`Editar ${p.number}`} onClick={() => setEditing(p)}>
                Editar
              </button>
              <button className="bad btn-sm" aria-label={`Eliminar ${p.number}`} onClick={() => remove(p)}>
                Eliminar
              </button>
            </div>
          </div>
        );
      })}

      {viewing && <PreView p={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
