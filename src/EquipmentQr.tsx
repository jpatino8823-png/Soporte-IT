import { useMemo, useState } from 'react';
import { BUSINESS } from './config';
import { qrSvg } from './qr';
import type { Equipment } from './data';

const MAX_BYTES = 360; // el QR admite ~410 bytes; se deja margen para que sea fácil de leer
const bytes = (s: string) => new TextEncoder().encode(s).length;
const shortId = (eq: Equipment) => eq.id.slice(0, 8).toUpperCase();
const day = (d?: string | null) => (d ? d.slice(0, 10) : '');

/** Texto que lleva el código QR de un equipo (se lee con la cámara del celular, sin internet ni sesión). */
export function equipmentQrText(eq: Equipment): string {
  const clip = (v: string | null | undefined, n: number) => {
    const t = (v ?? '').replace(/\s+/g, ' ').trim();
    return t.length > n ? `${t.slice(0, n - 1)}…` : t;
  };
  // [etiqueta, valor, obligatorio]. Si no cabe, se quitan primero los datos menos importantes (los últimos).
  const rows: [string, string, boolean][] = [
    ['Tipo', [eq.type, eq.wifiKind].filter(Boolean).join(' · '), true],
    ['Marca', clip(eq.brand, 30), true],
    ['Modelo', clip(eq.model, 40), true],
    ['Serie', clip(eq.serial, 40), true],
    ['Cliente', clip(eq.clientName, 40), true],
    ['Ubicación', clip(eq.location, 40), false],
    ['Garantía', day(eq.warrantyUntil), false],
    ['Instalado', day(eq.installDate), false],
    ['Tel', clip(eq.clientPhone, 20), false],
    ['Estado', clip(eq.status, 20), false],
  ];
  const build = (list: typeof rows) =>
    [`EQUIPO ${BUSINESS.name}`, `ID: ${shortId(eq)}`, ...list.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`), `Contacto: ${BUSINESS.whatsapp}`].join('\n');
  let list = rows;
  while (bytes(build(list)) > MAX_BYTES) {
    const i = [...list].reverse().findIndex(([, , req]) => !req);
    if (i < 0) break;
    list = list.filter((_r, idx) => idx !== list.length - 1 - i);
  }
  let text = build(list);
  if (bytes(text) > MAX_BYTES) text = text.slice(0, 200); // último recurso (no debería pasar)
  return text;
}

export function EquipmentQr({ eq, size = 120 }: { eq: Equipment; size?: number }) {
  const svg = useMemo(() => qrSvg(equipmentQrText(eq), size), [eq, size]);
  return <div className="eq-qr" role="img" aria-label={`Código QR del equipo ${shortId(eq)}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}

const SIZES: { id: string; label: string; mm: number }[] = [
  { id: 's', label: 'Pequeña (QR de 3 cm)', mm: 30 },
  { id: 'm', label: 'Mediana (QR de 4 cm)', mm: 40 },
  { id: 'l', label: 'Grande (QR de 6 cm)', mm: 60 },
];

/** Pantalla de etiquetas QR: se ven en pantalla y se imprimen (o se guardan como PDF) con el botón. */
export function QrLabelSheet({ items, title, onClose }: { items: Equipment[]; title: string; onClose: () => void }) {
  const [sizeId, setSizeId] = useState('m');
  const mm = SIZES.find((s) => s.id === sizeId)?.mm ?? 40;
  return (
    <div>
      <div className="no-print">
        <button className="ghost" onClick={onClose} style={{ marginBottom: 12 }}>
          ← Volver al inventario
        </button>
        <div className="card">
          <h2 style={{ margin: 0 }}>🏷️ Etiquetas QR</h2>
          <p className="muted" style={{ margin: '6px 0 10px' }}>
            {title} · {items.length} etiqueta{items.length === 1 ? '' : 's'}. Cada código lleva los datos del equipo; al escanearlo con la cámara del celular se leen al instante.
          </p>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div>
              <label>Tamaño de la etiqueta</label>
              <select value={sizeId} onChange={(e) => setSizeId(e.target.value)}>
                {SIZES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <button onClick={() => window.print()}>🖨️ Imprimir etiquetas</button>
          </div>
          <p className="muted" style={{ margin: '10px 0 0', fontSize: 13 }}>
            El QR guarda los datos del momento en que se imprime. Si luego modificas el equipo, vuelve a imprimir su etiqueta; el ID sirve para buscarlo en el inventario.
          </p>
        </div>
      </div>
      <div className="print-area qr-sheet" style={{ ['--qr-mm' as string]: `${mm}mm` }}>
        {items.map((eq) => (
          <div className="qr-label" key={eq.id}>
            <EquipmentQr eq={eq} size={300} />
            <div className="qr-label-txt">
              <strong>
                {eq.type}
                {eq.brand ? ` · ${eq.brand}` : ''}
                {eq.model ? ` ${eq.model}` : ''}
              </strong>
              {eq.serial && <div>Serie: {eq.serial}</div>}
              <div>{eq.clientName}</div>
              <div className="qr-id">ID {shortId(eq)}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export type ScannedEquipment = {
  isEquipment: boolean; // true si el QR salió de este inventario ("EQUIPO …")
  raw: string;
  id: string;
  type: string;
  wifiKind: string;
  brand: string;
  model: string;
  serial: string;
  client: string;
  location: string;
  warrantyUntil: string;
  installDate: string;
  phone: string;
  status: string;
};

/** Lee el texto de un QR de equipo (el que genera equipmentQrText). Cualquier otro QR se devuelve como texto sin interpretar. */
export function parseEquipmentQr(text: string): ScannedEquipment {
  const raw = text.trim();
  const out: ScannedEquipment = { isEquipment: false, raw, id: '', type: '', wifiKind: '', brand: '', model: '', serial: '', client: '', location: '', warrantyUntil: '', installDate: '', phone: '', status: '' };
  const lines = raw.split(/\r?\n/).map((l) => l.trim());
  if (!/^EQUIPO\b/i.test(lines[0] ?? '')) return out;
  out.isEquipment = true;
  for (const l of lines.slice(1)) {
    const i = l.indexOf(':');
    if (i < 1) continue;
    const k = l
      .slice(0, i)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
    const v = l.slice(i + 1).trim();
    if (k === 'id') out.id = v.toUpperCase();
    else if (k === 'tipo') [out.type, out.wifiKind = ''] = v.split(' · ').map((x) => x.trim());
    else if (k === 'marca') out.brand = v;
    else if (k === 'modelo') out.model = v;
    else if (k === 'serie') out.serial = v;
    else if (k === 'cliente') out.client = v;
    else if (k === 'ubicacion') out.location = v;
    else if (k === 'garantia') out.warrantyUntil = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
    else if (k === 'instalado') out.installDate = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
    else if (k === 'tel') out.phone = v;
    else if (k === 'estado') out.status = v;
  }
  return out;
}
