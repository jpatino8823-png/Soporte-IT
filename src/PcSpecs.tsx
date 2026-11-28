import { useEffect, useMemo, useState } from 'react';
import { client, type Equipment, type Ticket } from './data';
import { downloadReaderBat } from './specScript';

// Reporte normalizado de un equipo. Sale del navegador (limitado) o del lector completo de Windows (archivo .json).
type Report = {
  source: 'navegador' | 'windows';
  collectedAt: string;
  host?: string;
  kind?: string;
  manufacturer?: string;
  model?: string;
  serial?: string;
  os?: string;
  arch?: string;
  cpu: string[];
  ram?: string;
  ramModules: string[];
  gpus: string[];
  disks: string[];
  board?: string;
  bios?: string;
  net: string[];
  extra: [string, string][];
};

// Cliente que ya tiene equipos en el inventario.
type InvClient = { key: string; name: string; email: string; phone: string; address: string; count: number };
const keyOf = (name: string, email?: string | null) => (email?.trim() || name.trim()).toLowerCase();

const arr = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : x ? [x as T] : []);
const s = (x: unknown) => (x === null || x === undefined ? '' : String(x).trim());
const clean = (x: unknown) => {
  const v = s(x);
  return /^(to be filled|default string|none|n\/a|o\.e\.m\.?|system serial number|0)$/i.test(v) ? '' : v;
};

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// Convierte el .json que genera el lector de Windows.
function fromWindows(j: Json): Report {
  const cpu = arr<Json>(j.cpu).map((c) => `${s(c.name)} · ${c.cores ?? '?'} núcleos / ${c.threads ?? '?'} hilos${c.mhz ? ` · ${(Number(c.mhz) / 1000).toFixed(2)} GHz` : ''}`);
  const mods = arr<Json>(j.ram).map(
    (m) => `${s(m.slot) || 'Ranura'}: ${m.gb ?? '?'} GB ${[s(m.type), m.mhz ? `${m.mhz} MHz` : ''].filter(Boolean).join(' ')}${s(m.maker) ? ` · ${s(m.maker)}` : ''}${s(m.part) ? ` ${s(m.part)}` : ''}`,
  );
  const disks = arr<Json>(j.disks).map(
    (d) => `${s(d.model)} · ${d.gb ?? '?'} GB${[s(d.type), s(d.bus)].filter((x) => x && x !== 'Unspecified').length ? ` · ${[s(d.type), s(d.bus)].filter((x) => x && x !== 'Unspecified').join(' / ')}` : ''}${clean(d.serial) ? ` · S/N ${clean(d.serial)}` : ''}`,
  );
  const gpus = arr<Json>(j.gpus).map((g) => `${s(g.name)}${g.vramGB ? ` · ${g.vramGB} GB` : ''}${s(g.driver) ? ` · driver ${s(g.driver)}` : ''}`);
  const net = arr<Json>(j.net).map((n) => `${s(n.name)}${s(n.mac) ? ` · MAC ${s(n.mac)}` : ''}${s(n.ip) ? ` · ${s(n.ip)}` : ''}`);
  const b = (j.board ?? {}) as Json;
  const bios = (j.bios ?? {}) as Json;
  const extra: [string, string][] = [];
  if (j.battery !== null && j.battery !== undefined) extra.push(['Batería', `${j.battery} %`]);
  return {
    source: 'windows',
    collectedAt: s(j.collectedAt) || new Date().toISOString(),
    host: s(j.host),
    kind: s(j.kind) || 'Computadora',
    manufacturer: clean(j.manufacturer),
    model: clean(j.model),
    serial: clean(j.serial),
    os: [s(j.os), s(j.osVersion) ? `(${s(j.osVersion)})` : ''].filter(Boolean).join(' '),
    arch: s(j.arch),
    cpu,
    ram: j.ramGB ? `${j.ramGB} GB` : undefined,
    ramModules: mods,
    gpus,
    disks,
    board: [clean(b.maker), clean(b.product), clean(b.serial) ? `S/N ${clean(b.serial)}` : ''].filter(Boolean).join(' · '),
    bios: [clean(bios.version), s(bios.date)].filter(Boolean).join(' · '),
    net,
    extra,
  };
}

// Lo que el navegador deja leer (sin serie, placa, módulos de RAM ni discos: eso solo lo da el lector completo).
async function readBrowser(): Promise<Report> {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    userAgentData?: { platform?: string; mobile?: boolean; getHighEntropyValues?: (h: string[]) => Promise<Json> };
    getBattery?: () => Promise<{ level: number; charging: boolean }>;
    connection?: { effectiveType?: string; downlink?: number };
  };
  let os = nav.userAgentData?.platform || nav.platform || '';
  let arch = '';
  let model = '';
  try {
    const h = await nav.userAgentData?.getHighEntropyValues?.(['platform', 'platformVersion', 'architecture', 'bitness', 'model']);
    if (h) {
      const major = parseInt(String(h.platformVersion || '0').split('.')[0], 10);
      os = h.platform === 'Windows' ? (major >= 13 ? 'Windows 11' : 'Windows 10') : s(h.platform) || os;
      arch = [s(h.architecture), s(h.bitness) ? `${s(h.bitness)} bits` : ''].filter(Boolean).join(' ');
      model = s(h.model);
    }
  } catch {
    /* el navegador no lo permite */
  }
  if (!os) {
    const ua = navigator.userAgent;
    os = /android/i.test(ua) ? 'Android' : /iphone|ipad|ipod/i.test(ua) ? 'iOS' : /mac/i.test(ua) ? 'macOS' : /linux/i.test(ua) ? 'Linux' : '';
  }
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    if (gl && ext) gpu = s(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  } catch {
    /* sin WebGL */
  }
  const extra: [string, string][] = [];
  const dpr = window.devicePixelRatio || 1;
  extra.push(['Pantalla', `${Math.round(screen.width * dpr)} × ${Math.round(screen.height * dpr)} px`]);
  try {
    const bat = await nav.getBattery?.();
    if (bat) extra.push(['Batería', `${Math.round(bat.level * 100)} %${bat.charging ? ' (cargando)' : ''}`]);
  } catch {
    /* sin batería */
  }
  if (nav.connection?.effectiveType) extra.push(['Conexión', `${nav.connection.effectiveType}${nav.connection.downlink ? ` · ~${nav.connection.downlink} Mbps` : ''}`]);
  const mobile = nav.userAgentData?.mobile ?? /android|iphone|ipad|ipod/i.test(navigator.userAgent);
  const mem = nav.deviceMemory;
  return {
    source: 'navegador',
    collectedAt: new Date().toISOString(),
    kind: mobile ? mobileKind() : 'Computadora',
    model,
    os,
    arch,
    cpu: nav.hardwareConcurrency ? [`${nav.hardwareConcurrency} hilos de procesador`] : [],
    ram: mem ? (mem >= 8 ? '8 GB o más (el navegador no da más detalle)' : `~${mem} GB`) : undefined,
    ramModules: [],
    gpus: gpu ? [gpu] : [],
    disks: [],
    net: [],
    extra,
  };
}

const rows = (r: Report): [string, string][] => {
  const list: [string, string | undefined][] = [
    ['Nombre del equipo', r.host],
    ['Fabricante', r.manufacturer],
    ['Modelo', r.model],
    ['Número de serie', r.serial],
    ['Sistema operativo', [r.os, r.arch].filter(Boolean).join(' · ')],
    ['Procesador', r.cpu.join('\n')],
    ['Memoria RAM', r.ram],
    ['Módulos de RAM', r.ramModules.join('\n')],
    ['Tarjeta de video', r.gpus.join('\n')],
    ['Discos', r.disks.join('\n')],
    ['Placa madre', r.board],
    ['BIOS', r.bios],
    ['Red', r.net.join('\n')],
    ...r.extra.map(([k, v]) => [k, v] as [string, string]),
  ];
  return list.filter(([, v]) => v && v.trim()) as [string, string][];
};

const summary = (r: Report) =>
  [`Lectura (${r.source === 'windows' ? 'lector de Windows' : 'navegador'}) ${r.collectedAt.slice(0, 10)}`, ...rows(r).map(([k, v]) => `${k}: ${v.replace(/\n/g, ' | ')}`)].join('\n');

function SpecCard({ r, tickets, clients, onSaved }: { r: Report; tickets: Ticket[]; clients: InvClient[]; onSaved: (msg: string) => void }) {
  const [saving, setSaving] = useState(false);
  // 'existing' = elegir un cliente que ya está en el inventario; 'new' = agregarlo como cliente nuevo.
  const [picked, setMode] = useState<'existing' | 'new' | null>(null);
  // Mientras el usuario no elija, se muestra la lista si ya hay clientes (el inventario carga un instante después).
  const mode: 'existing' | 'new' = picked ?? (clients.length ? 'existing' : 'new');
  const [pickedKey, setPickedKey] = useState('');
  const [filter, setFilter] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [address, setAddress] = useState('');
  const [type, setType] = useState(TYPE_OPTIONS.includes(r.kind ?? '') ? (r.kind as string) : 'Otro');
  const [location, setLocation] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const list = rows(r);
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? clients.filter((c) => `${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(q)) : clients;
  }, [clients, filter]);
  const names = useMemo(() => [...new Set(tickets.map((t) => t.clientName).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [tickets]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summary(r));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copia el resumen:', summary(r));
    }
  };

  // Al escribir el nombre de un cliente nuevo, si ya tiene solicitudes se completan sus datos.
  const onNewName = (v: string) => {
    setClientName(v);
    const t = tickets.find((x) => x.clientName.trim().toLowerCase() === v.trim().toLowerCase());
    if (t) {
      setClientPhone((p) => p || t.clientPhone || '');
      setClientEmail((m) => m || t.clientEmail || '');
      setAddress((a) => a || t.address || '');
    }
  };

  const save = async () => {
    let info: { name: string; email: string; phone: string; address: string };
    if (mode === 'existing') {
      const c = clients.find((x) => x.key === pickedKey);
      if (!c) {
        setError('Elige el cliente de la lista o agrega uno nuevo.');
        return;
      }
      info = c;
    } else {
      if (!clientName.trim()) {
        setError('Escribe el nombre del cliente nuevo.');
        return;
      }
      info = { name: clientName.trim(), email: clientEmail.trim(), phone: clientPhone.trim(), address: address.trim() };
    }
    setSaving(true);
    setError('');
    try {
      const res = await client.models.Equipment.create({
        clientName: info.name,
        clientEmail: info.email || undefined,
        clientPhone: info.phone || undefined,
        address: info.address || undefined,
        type,
        brand: r.manufacturer || undefined,
        model: r.model || undefined,
        serial: r.serial || undefined,
        location: location.trim() || undefined,
        status: 'Operativo',
        notes: summary(r),
      });
      if (res.errors?.length) throw new Error(res.errors[0].message);
      onSaved(`Equipo guardado en el inventario de ${info.name}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el equipo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>{r.source === 'windows' ? '💻 Lectura completa (Windows)' : '📲 Este dispositivo (navegador)'}</strong>
        <button className="ghost" onClick={copy}>{copied ? '✓ Copiado' : 'Copiar resumen'}</button>
      </div>
      {r.source === 'navegador' && (
        <p className="muted" style={{ margin: '6px 0' }}>
          El navegador solo deja ver lo básico: no muestra serie, placa, módulos de RAM ni discos. Para el detalle completo de una PC usa el lector de Windows.
        </p>
      )}
      <table className="spec-table">
        <tbody>
          {list.map(([k, v]) => (
            <tr key={k}>
              <th>{k}</th>
              <td style={{ whiteSpace: 'pre-line' }}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="spec-save">
        <strong>Guardar en el inventario</strong>
        <div className="row" style={{ marginTop: 6 }}>
          <button type="button" className={mode === 'existing' ? '' : 'ghost'} aria-pressed={mode === 'existing'} onClick={() => setMode('existing')}>
            Cliente del inventario ({clients.length})
          </button>
          <button type="button" className={mode === 'new' ? '' : 'ghost'} aria-pressed={mode === 'new'} onClick={() => setMode('new')}>
            ➕ Cliente nuevo
          </button>
        </div>

        {mode === 'existing' && (
          <div style={{ marginTop: 8 }}>
            {clients.length === 0 ? (
              <p className="muted">Todavía no hay clientes en el inventario. Agrega uno nuevo.</p>
            ) : (
              <>
                {clients.length > 6 && <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Buscar cliente…" style={{ marginBottom: 6 }} />}
                <div className="spec-clients">
                  {shown.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      className={`spec-client${pickedKey === c.key ? ' on' : ''}`}
                      aria-pressed={pickedKey === c.key}
                      onClick={() => setPickedKey(c.key)}
                    >
                      <strong>{c.name}</strong>
                      <span className="muted">{[c.phone, c.email].filter(Boolean).join(' · ') || 'Sin datos de contacto'}</span>
                      <span className="muted">{c.count} {c.count === 1 ? 'equipo' : 'equipos'}</span>
                    </button>
                  ))}
                  {shown.length === 0 && (
                    <p className="muted" style={{ margin: 0 }}>
                      No hay coincidencias. Si no está, usa <b>➕ Cliente nuevo</b>.
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {mode === 'new' && (
          <div className="grid" style={{ marginTop: 8 }}>
            <div>
              <label>Nombre del cliente *</label>
              <input list="spec-clients" value={clientName} onChange={(e) => onNewName(e.target.value)} placeholder="Nombre del cliente" />
              <datalist id="spec-clients">
                {names.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>
            <div>
              <label>Teléfono</label>
              <input type="tel" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} />
            </div>
            <div>
              <label>Correo</label>
              <input type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} />
            </div>
            <div>
              <label>Dirección</label>
              <input value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
          </div>
        )}

        <div className="grid" style={{ marginTop: 8 }}>
          <div>
            <label>Tipo de equipo</label>
            <select value={type} onChange={(e) => setType(e.target.value)}>
              {TYPE_OPTIONS.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </div>
          <div>
            <label>Ubicación (opcional)</label>
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Oficina, caja, sala…" />
          </div>
        </div>
        {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
        <div className="row" style={{ marginTop: 8 }}>
          <button className="ok" disabled={saving} onClick={save}>{saving ? 'Guardando…' : '💾 Guardar en inventario'}</button>
        </div>
        <p className="muted" style={{ margin: '6px 0 0' }}>Todas las características se guardan en las notas del equipo.</p>
      </div>
    </div>
  );
}

// Tipos de equipo que se pueden guardar en el inventario desde "Leer equipos".
const TYPE_OPTIONS = ['Computadora', 'Laptop', 'Servidor', 'Celular', 'iPhone', 'iPad', 'Tablet', 'Otro'];

// Un celular o tableta abierto en el navegador: se adivina si es iPhone, iPad, Tablet o Celular.
function mobileKind(): string {
  const ua = navigator.userAgent;
  const touchMac = /macintosh/i.test(ua) && navigator.maxTouchPoints > 1; // iPad que se presenta como Mac
  if (/iphone|ipod/i.test(ua)) return 'iPhone';
  if (/ipad/i.test(ua) || touchMac) return 'iPad';
  if (/android/i.test(ua)) return /mobile/i.test(ua) ? 'Celular' : 'Tablet';
  return 'Otro';
}

export default function PcSpecs({ tickets, onBack }: { tickets: Ticket[]; onBack: () => void }) {
  const [local, setLocal] = useState<Report | null>(null);
  const [imported, setImported] = useState<Report | null>(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [equipment, setEquipment] = useState<Equipment[]>([]);

  // Clientes que ya tienen equipos en el inventario (se actualiza solo al guardar uno nuevo).
  useEffect(() => {
    const sub = client.models.Equipment.observeQuery().subscribe({
      next: ({ items }) => setEquipment([...items]),
      error: (e: unknown) => console.warn('No se pudo leer el inventario', e),
    });
    return () => sub.unsubscribe();
  }, []);
  const clients = useMemo<InvClient[]>(() => {
    const map = new Map<string, InvClient>();
    for (const e of equipment) {
      const key = keyOf(e.clientName, e.clientEmail);
      const cur = map.get(key);
      if (cur) {
        cur.count += 1;
        cur.phone ||= e.clientPhone ?? '';
        cur.address ||= e.address ?? '';
      } else {
        map.set(key, { key, name: e.clientName, email: e.clientEmail ?? '', phone: e.clientPhone ?? '', address: e.address ?? '', count: 1 });
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [equipment]);

  useEffect(() => {
    readBrowser().then(setLocal).catch((e) => console.warn(e));
  }, []);

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setMsg('');
    try {
      const text = (await file.text()).replace(/^\uFEFF/, '');
      const j = JSON.parse(text) as Json;
      if (!j || typeof j !== 'object' || !('cpu' in j || 'ramGB' in j || 'ram' in j)) throw new Error('formato');
      setImported(fromWindows(j));
    } catch {
      setError('Ese archivo no es un reporte del lector de equipos. Ejecuta Leer-equipo.bat en la PC y elige el archivo .json que crea en el Escritorio.');
    }
  };

  return (
    <div>
      {msg && <p style={{ color: 'var(--ok)' }}>{msg}</p>}

      <div className="card">
        <strong>💻 Lector completo para Windows</strong>
        <ol className="spec-steps">
          <li>Descarga el lector y llévalo a la PC del cliente (memoria USB, correo o WhatsApp).</li>
          <li>Haz doble clic en <b>Leer-equipo.bat</b>. Si Windows avisa que es de un editor desconocido, elige <i>Más información → Ejecutar de todos modos</i>.</li>
          <li>Se crea <b>Equipo-NOMBRE.json</b> en el Escritorio. Pásalo a tu celular o PC y tócalo en <b>Importar reporte</b>.</li>
        </ol>
        <div className="row">
          <button onClick={downloadReaderBat}>⬇ Descargar lector (.bat)</button>
          <label className="cam-btn" style={{ margin: 0 }}>
            📂 Importar reporte (.json)
            <input type="file" accept=".json,application/json" hidden onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </div>
        <p className="muted" style={{ margin: '8px 0 0' }}>
          Solo lee los datos del equipo (procesador, RAM, discos, video, placa, serie, red); no instala nada ni envía información a internet.
        </p>
        {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
      </div>

      {imported && <SpecCard key={imported.collectedAt + (imported.host ?? '')} r={imported} tickets={tickets} clients={clients} onSaved={(m) => { setMsg(m); setImported(null); }} />}
      {local && <SpecCard key="local" r={local} tickets={tickets} clients={clients} onSaved={(m) => setMsg(m)} />}

      <div className="row" style={{ marginTop: 12 }}>
        <button className="ghost" onClick={onBack}>← Volver</button>
      </div>
    </div>
  );
}
