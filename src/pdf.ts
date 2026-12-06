import { getTechProfile } from './techProfileStore';
import { BUSINESS, KUARA_NUMBER } from './config';
import { createEncryption } from './pdfCrypto';

// Generador mínimo de PDF (sin librerías): texto con Helvetica, líneas y rellenos. Páginas A4.
// Los textos se codifican en WinAnsi (sirve para tildes, ñ, ¿ ¡); los emojis se omiten.

const W = 595;
const H = 842;

// Anchos de Helvetica (unidades de 1/1000 em) para los caracteres 32–126.
const HELV = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556,
  556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334,
  260, 334, 584,
];

const clean = (s: string) =>
  s
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '-')
    .replace(/[\u{10000}-\u{10FFFF}]/gu, '') // emojis
    .replace(/[\u2190-\u2BFF\uFE0F\u200D]/g, '')
    .replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '?');

const charW = (c: number) => (c >= 32 && c <= 126 ? HELV[c - 32] : 556);
const width = (s: string, size: number, bold = false) => {
  let w = 0;
  for (let i = 0; i < s.length; i++) w += charW(s.charCodeAt(i));
  return (w / 1000) * size * (bold ? 1.04 : 1);
};
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

const wrap = (text: string, max: number, size: number, bold = false) => {
  const lines: string[] = [];
  for (const para of clean(text).split('\n')) {
    let cur = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${word}` : word;
      if (width(next, size, bold) <= max || !cur) cur = next;
      else {
        lines.push(cur);
        cur = word;
      }
    }
    lines.push(cur);
  }
  return lines;
};

class Doc {
  pages: string[] = [];
  ops: string[] = [];
  logo: PdfLogo | null = null; // imagen JPEG que se puede dibujar en cualquier página con image()
  kuara: PdfLogo | null = null; // icono de Kuara (segunda imagen, /Im2)
  extra: PdfLogo[] = []; // imágenes adicionales (p. ej. firmas): /Im3, /Im4…
  y = 0;
  constructor() {
    this.newPage();
  }
  newPage() {
    if (this.ops.length) this.pages.push(this.ops.join('\n'));
    this.ops = [];
    this.y = 50;
  }
  text(x: number, y: number, s: string, size = 10, opts: { bold?: boolean; align?: 'l' | 'r'; gray?: boolean } = {}) {
    const t = clean(s);
    const w = width(t, size, opts.bold);
    const px = opts.align === 'r' ? x - w : x;
    this.ops.push(
      `BT /${opts.bold ? 'F2' : 'F1'} ${size} Tf ${opts.gray ? '0.4 g' : '0 g'} ${px.toFixed(2)} ${(H - y).toFixed(2)} Td (${esc(t)}) Tj ET`,
    );
  }
  line(x1: number, y1: number, x2: number, y2: number) {
    this.ops.push(`0.75 G 0.8 w ${x1} ${H - y1} m ${x2} ${H - y2} l S`);
  }
  image(x: number, y: number, w: number, h: number) {
    this.ops.push(`q ${w} 0 0 ${h} ${x} ${H - y - h} cm /Im1 Do Q`);
  }
  image2(x: number, y: number, w: number, h: number) {
    this.ops.push(`q ${w} 0 0 ${h} ${x} ${H - y - h} cm /Im2 Do Q`);
  }
  // Dibuja la imagen extra n (0 = /Im3, 1 = /Im4…).
  imageN(n: number, x: number, y: number, w: number, h: number) {
    this.ops.push(`q ${w} 0 0 ${h} ${x} ${H - y - h} cm /Im${3 + n} Do Q`);
  }
  fill(x: number, y: number, w: number, h: number, rgb: string) {
    this.ops.push(`${rgb} rg ${x} ${H - y - h} ${w} ${h} re f`);
  }
  // protect: cifra el PDF con permisos que impiden modificarlo (ver pdfCrypto.ts). Por defecto todos los PDF salen protegidos.
  finish(protect = true): Blob {
    this.pages.push(this.ops.join('\n'));
    type Obj = string | { dict: string; data: string }; // data = bytes como cadena (un carácter por byte)
    const objs: Obj[] = [];
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[2] = `<< /Type /Pages /Kids [${this.pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] /Count ${this.pages.length} >>`;
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    const imgObj = 5 + this.pages.length * 2;
    const kIdx = this.logo ? imgObj + 1 : imgObj; // el icono de Kuara va justo después del logo (o en su lugar si no hay logo)
    const eBase = kIdx + (this.kuara ? 1 : 0); // las imágenes extra van después del logo y del icono de Kuara
    const xobj =
      this.logo || this.kuara || this.extra.length
        ? ` /XObject << ${this.logo ? `/Im1 ${imgObj} 0 R ` : ''}${this.kuara ? `/Im2 ${kIdx} 0 R ` : ''}${this.extra
            .map((_, i) => `/Im${3 + i} ${eBase + i} 0 R `)
            .join('')}>>`
        : '';
    this.pages.forEach((content, i) => {
      const p = 5 + i * 2;
      objs[p] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobj} >> /Contents ${p + 1} 0 R >>`;
      objs[p + 1] = { dict: '', data: content };
    });
    if (this.logo) {
      const l = this.logo;
      objs[imgObj] = {
        dict: `/Type /XObject /Subtype /Image /Width ${l.w} /Height ${l.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,
        data: l.data,
      };
    }
    if (this.kuara) {
      const k = this.kuara;
      objs[kIdx] = {
        dict: `/Type /XObject /Subtype /Image /Width ${k.w} /Height ${k.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,
        data: k.data,
      };
    }
    this.extra.forEach((img, i) => {
      objs[eBase + i] = {
        dict: `/Type /XObject /Subtype /Image /Width ${img.w} /Height ${img.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,
        data: img.data,
      };
    });
    const enc = protect ? createEncryption() : null;
    const encObj = objs.length;
    if (enc) objs[encObj] = `<< ${enc.dict} >>`; // el diccionario de cifrado no se cifra

    const toBytes = (str: string) => {
      const u = new Uint8Array(str.length);
      for (let i = 0; i < str.length; i++) u[i] = str.charCodeAt(i) & 0xff;
      return u;
    };
    const toStr = (u: Uint8Array) => {
      let str = '';
      for (let i = 0; i < u.length; i += 8192) str += String.fromCharCode(...u.subarray(i, i + 8192));
      return str;
    };

    let out = enc ? '%PDF-1.6\n' : '%PDF-1.4\n';
    const offs: number[] = [];
    for (let i = 1; i < objs.length; i++) {
      offs[i] = out.length;
      const o = objs[i];
      let body: string;
      if (typeof o === 'string') body = o;
      else {
        const data = enc ? toStr(enc.encrypt(i, toBytes(o.data))) : o.data;
        body = `<< ${o.dict} /Length ${data.length} >>\nstream\n${data}\nendstream`;
      }
      out += `${i} 0 obj\n${body}\nendobj\n`;
    }
    const xref = out.length;
    out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
    for (let i = 1; i < objs.length; i++) out += `${String(offs[i]).padStart(10, '0')} 00000 n \n`;
    const trailerExtra = enc ? ` /Encrypt ${encObj} 0 R /ID [<${enc.idHex}> <${enc.idHex}>]` : '';
    out += `trailer\n<< /Size ${objs.length} /Root 1 0 R${trailerExtra} >>\nstartxref\n${xref}\n%%EOF`;
    return new Blob([toBytes(out)], { type: 'application/pdf' });
  }
}

// Logo para el PDF: JPEG como cadena binaria (un carácter por byte), listo para incrustar.
export type PdfLogo = { w: number; h: number; data: string };

let logoCache: Promise<PdfLogo | null> | null = null;

// Convierte public/logo.svg a JPEG con un canvas. Si algo falla devuelve null y el PDF usa el nombre del negocio en texto.
function loadMainLogo(): Promise<PdfLogo | null> {
  if (!logoCache) {
    logoCache = (async () => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}logo.svg`);
        if (!res.ok) return null;
        const url = URL.createObjectURL(new Blob([await res.text()], { type: 'image/svg+xml' }));
        try {
          const img = new Image();
          img.src = url;
          await img.decode();
          const w = 720;
          const h = 320; // misma proporción que el logo (540 x 240)
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return null;
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const b64 = canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
          return b64 ? { w, h, data: atob(b64) } : null;
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch (e) {
        console.warn('No se pudo cargar el logo para el PDF', e);
        logoCache = null; // reintenta la próxima vez
        return null;
      }
    })();
  }
  return logoCache;
}

// Icono de Kuara (public/kuara.svg) como JPEG. Si no se puede, el PDF muestra solo el texto.
let kuaraCache: Promise<PdfLogo | null> | null = null;
let kuaraReady: PdfLogo | null = null;
function loadKuaraLogo(): Promise<PdfLogo | null> {
  if (!kuaraCache) {
    kuaraCache = (async () => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}kuara.svg`);
        if (!res.ok) return null;
        const url = URL.createObjectURL(new Blob([await res.text()], { type: 'image/svg+xml' }));
        try {
          const img = new Image();
          img.src = url;
          await img.decode();
          const w = 192;
          const h = 192;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return null;
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const b64 = canvas.toDataURL('image/jpeg', 0.95).split(',')[1];
          return b64 ? { w, h, data: atob(b64) } : null;
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch (e) {
        console.warn('No se pudo cargar el icono de Kuara para el PDF', e);
        kuaraCache = null;
        return null;
      }
    })();
  }
  return kuaraCache;
}

// Logo del negocio para el PDF. También deja listo el icono de Kuara, para que buildQuotePdf lo dibuje si el pago es por Kuara.
export async function loadPdfLogo(): Promise<PdfLogo | null> {
  const [logo, kuara] = await Promise.all([loadMainLogo(), loadKuaraLogo()]);
  kuaraReady = kuara;
  return logo;
}

export const pdfMoney = (n: number) => {
  const [i, d] = Math.abs(n || 0).toFixed(2).split('.');
  return `${n < 0 ? '-' : ''}$${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${d}`;
};

export type QuotePdfData = {
  number: string;
  createdAt?: string | null;
  validUntil?: string | null;
  clientName: string;
  phone?: string | null;
  email?: string | null;
  services: string[];
  items: { description: string; qty: number; unitPrice: number }[];
  itbmsApplies: boolean;
  subtotal: number;
  tax: number;
  total: number;
  notes?: string | null;
  paymentMethod?: 'EFECTIVO' | 'ACH' | 'KUARA' | null;
  logo?: PdfLogo | null;
  kuaraLogo?: PdfLogo | null;
  bank?: { bank: string; holder: string; type?: string | null; number: string } | null;
};

const fmtDay = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-PA', { dateStyle: 'medium' }) : '';

export function buildQuotePdf(q: QuotePdfData): Blob {
  const d = new Doc();
  const L = 40;
  const R = W - 40;

  if (q.logo) {
    d.logo = q.logo;
    d.image(L, 34, 150, 150 * (q.logo.h / q.logo.w)); // solo el logo, como en la factura
  } else {
    d.text(L, 52, BUSINESS.name, 17, { bold: true });
    d.text(L, 68, BUSINESS.service, 9, { gray: true });
    d.text(L, 81, `Técnico: ${getTechProfile().name} · WhatsApp: ${getTechProfile().whatsapp}`, 9, { gray: true });
  }
  d.text(R, 52, 'COTIZACIÓN', 17, { bold: true, align: 'r' });
  d.text(R, 68, q.number, 10, { align: 'r' });
  d.text(R, 81, `Fecha: ${fmtDay(q.createdAt ?? new Date().toISOString())}`, 9, { gray: true, align: 'r' });
  if (q.validUntil) d.text(R, 93, `Válida hasta: ${q.validUntil}`, 9, { gray: true, align: 'r' });
  d.line(L, 105, R, 105);

  let y = 126;
  d.text(L, y, 'Cliente:', 10, { bold: true });
  d.text(L + 50, y, q.clientName, 10);
  d.text(R, y, `Técnico: ${getTechProfile().name}`, 9, { gray: true, align: 'r' });
  y += 14;
  const contact = [q.phone, q.email].filter(Boolean).join('  ·  ');
  if (contact) {
    d.text(L + 50, y, contact, 9, { gray: true });
    y += 14;
  }
  const svc = wrap(`Servicios solicitados: ${q.services.join(', ')}`, R - L, 9);
  for (const l of svc) {
    d.text(L, y, l, 9);
    y += 12;
  }
  y += 10;

  // Tabla
  const cQty = 360;
  const cPrice = 450;
  const cAmt = R - 6;
  const header = () => {
    d.fill(L, y - 12, R - L, 20, '0.90 0.93 0.97');
    d.text(L + 6, y + 2, 'Descripción', 9, { bold: true });
    d.text(cQty, y + 2, 'Cant.', 9, { bold: true, align: 'r' });
    d.text(cPrice, y + 2, 'Precio', 9, { bold: true, align: 'r' });
    d.text(cAmt, y + 2, 'Importe', 9, { bold: true, align: 'r' });
    y += 22;
  };
  header();
  for (const it of q.items) {
    const lines = wrap(it.description, cQty - L - 50, 10);
    const rowH = lines.length * 13 + 6;
    if (y + rowH > H - 150) {
      d.newPage();
      y = 60;
      header();
    }
    lines.forEach((l, i) => d.text(L + 6, y + i * 13, l, 10));
    d.text(cQty, y, String(it.qty), 10, { align: 'r' });
    d.text(cPrice, y, pdfMoney(it.unitPrice), 10, { align: 'r' });
    d.text(cAmt, y, pdfMoney(it.qty * it.unitPrice), 10, { align: 'r' });
    y += rowH;
    d.line(L, y - 8, R, y - 8);
  }

  // Totales
  if (y > H - 170) {
    d.newPage();
    y = 60;
  }
  y += 10;
  d.text(cPrice, y, 'Subtotal', 10, { align: 'r' });
  d.text(cAmt, y, pdfMoney(q.subtotal), 10, { align: 'r' });
  y += 15;
  d.text(cPrice, y, `ITBMS (7%)${q.itbmsApplies ? '' : ' - no aplica'}`, 10, { align: 'r' });
  d.text(cAmt, y, pdfMoney(q.tax), 10, { align: 'r' });
  y += 8;
  d.line(cPrice - 110, y, R, y);
  y += 17;
  d.text(cPrice, y, 'TOTAL', 13, { bold: true, align: 'r' });
  d.text(cAmt, y, pdfMoney(q.total), 13, { bold: true, align: 'r' });
  y += 28;

  if (q.notes?.trim()) {
    d.text(L, y, 'Notas:', 10, { bold: true });
    y += 14;
    for (const l of wrap(q.notes, R - L, 9)) {
      if (y > H - 80) {
        d.newPage();
        y = 60;
      }
      d.text(L, y, l, 9);
      y += 12;
    }
  }

  if (q.paymentMethod) {
    if (y > H - 150) {
      d.newPage();
      y = 60;
    }
    y += 6;
    d.text(L, y, 'Forma de pago:', 10, { bold: true });
    d.text(L + 80, y, q.paymentMethod === 'ACH' ? 'ACH (transferencia)' : q.paymentMethod === 'KUARA' ? 'Kuara' : 'Efectivo', 10);
    y += 14;
    if (q.paymentMethod === 'KUARA') {
      const k = q.kuaraLogo ?? kuaraReady;
      if (k) {
        d.kuara = k;
        d.image2(L, y - 2, 30, 30);
      }
      const tx = k ? L + 38 : L;
      d.text(tx, y + 11, 'Pago con Kuara', 9);
      d.text(tx, y + 24, `Número Kuara: ${KUARA_NUMBER}`, 10, { bold: true });
      y += 36;
    }
    if (q.paymentMethod === 'ACH' && q.bank) {
      d.text(L, y, `${q.bank.bank}${q.bank.type ? ' · ' + q.bank.type : ''}`, 9);
      y += 12;
      d.text(L, y, `Nombre: ${q.bank.holder}`, 9);
      y += 12;
      d.text(L, y, `Número: ${q.bank.number}`, 9, { bold: true });
      y += 12;
    }
  }

  d.line(L, H - 62, R, H - 62);
  d.text(L, H - 48, `Para aceptar esta cotización o resolver dudas, escríbenos por WhatsApp: ${getTechProfile().whatsapp}`, 9, {
    gray: true,
  });
  d.text(L, H - 35, `${BUSINESS.name} · ${BUSINESS.service} · Técnico: ${getTechProfile().name}`, 8, { gray: true });

  return d.finish();
}

// ───────────────────────── Comprobante auxiliar (DGI Panamá) ─────────────────────────

export type EFacturaPdfData = {
  numero: string;
  fecha: string;
  estado?: string | null;
  formaPago?: string | null; // texto ya listo: Efectivo, ACH o Kuara
  emisor?: { razonSocial: string; ruc: string; dv: string; direccion?: string | null; telefono?: string | null; correo?: string | null } | null;
  receptor: { nombre: string; tipo?: string | null; ruc?: string | null; dv?: string | null; correo?: string | null; telefono?: string | null };
  items: { descripcion: string; cantidad: number; precioUnitario: number; descuento: number; tasaLabel: string; totalLinea: number }[];
  subtotal: number;
  descuento: number;
  itbms: number;
  total: number;
  logo?: PdfLogo | null;
};

export function buildEFacturaPdf(f: EFacturaPdfData): Blob {
  const d = new Doc();
  const L = 40;
  const R = W - 40;

  if (f.logo) {
    d.logo = f.logo;
    d.image(L, 34, 150, 150 * (f.logo.h / f.logo.w));
  } else {
    d.text(L, 52, f.emisor?.razonSocial || BUSINESS.name, 15, { bold: true });
  }
  d.text(R, 52, 'COMPROBANTE AUXILIAR', 16, { bold: true, align: 'r' });
  d.text(R, 68, `No. ${f.numero}`, 10, { align: 'r' });
  d.text(R, 81, `Fecha: ${fmtDay(f.fecha)}`, 9, { gray: true, align: 'r' });
  d.line(L, 105, R, 105);

  let y = 124;
  if (f.emisor) {
    d.text(L, y, 'Emisor:', 10, { bold: true });
    d.text(L + 50, y, f.emisor.razonSocial, 10);
    y += 13;
    d.text(L + 50, y, `RUC: ${f.emisor.ruc}  DV: ${f.emisor.dv}`, 9, { gray: true });
    y += 12;
    const ec = [f.emisor.direccion, f.emisor.telefono, f.emisor.correo].filter(Boolean).join('  ·  ');
    if (ec) {
      for (const l of wrap(ec, R - L - 50, 9)) {
        d.text(L + 50, y, l, 9, { gray: true });
        y += 12;
      }
    }
    y += 6;
  }
  d.text(L, y, 'Cliente:', 10, { bold: true });
  d.text(L + 50, y, f.receptor.nombre, 10);
  y += 13;
  const fiscal = [f.receptor.tipo, f.receptor.ruc ? `RUC/Cédula: ${f.receptor.ruc}${f.receptor.dv ? ` DV ${f.receptor.dv}` : ''}` : ''].filter(Boolean).join('  ·  ');
  if (fiscal) {
    d.text(L + 50, y, fiscal, 9, { gray: true });
    y += 12;
  }
  const rc = [f.receptor.telefono, f.receptor.correo].filter(Boolean).join('  ·  ');
  if (rc) {
    d.text(L + 50, y, rc, 9, { gray: true });
    y += 12;
  }
  y += 14;

  const cQty = 330;
  const cPrice = 395;
  const cItbms = 455;
  const cAmt = R - 6;
  const header = () => {
    d.fill(L, y - 12, R - L, 20, '0.90 0.93 0.97');
    d.text(L + 6, y + 2, 'Descripción', 9, { bold: true });
    d.text(cQty, y + 2, 'Cant.', 9, { bold: true, align: 'r' });
    d.text(cPrice, y + 2, 'Precio', 9, { bold: true, align: 'r' });
    d.text(cItbms, y + 2, 'ITBMS', 9, { bold: true, align: 'r' });
    d.text(cAmt, y + 2, 'Total', 9, { bold: true, align: 'r' });
    y += 22;
  };
  header();
  for (const it of f.items) {
    const lines = wrap(it.descripcion + (it.descuento > 0 ? ` (desc. ${pdfMoney(it.descuento)})` : ''), cQty - L - 50, 10);
    const rowH = lines.length * 13 + 6;
    if (y + rowH > H - 170) {
      d.newPage();
      y = 60;
      header();
    }
    lines.forEach((l, i) => d.text(L + 6, y + i * 13, l, 10));
    d.text(cQty, y, String(it.cantidad), 10, { align: 'r' });
    d.text(cPrice, y, pdfMoney(it.precioUnitario), 10, { align: 'r' });
    d.text(cItbms, y, it.tasaLabel, 10, { align: 'r' });
    d.text(cAmt, y, pdfMoney(it.totalLinea), 10, { align: 'r' });
    y += rowH;
    d.line(L, y - 8, R, y - 8);
  }

  if (y > H - 190) {
    d.newPage();
    y = 60;
  }
  y += 10;
  d.text(cItbms, y, 'Subtotal', 10, { align: 'r' });
  d.text(cAmt, y, pdfMoney(f.subtotal), 10, { align: 'r' });
  y += 15;
  if (f.descuento > 0) {
    d.text(cItbms, y, 'Descuentos', 10, { align: 'r' });
    d.text(cAmt, y, pdfMoney(f.descuento), 10, { align: 'r' });
    y += 15;
  }
  d.text(cItbms, y, 'ITBMS', 10, { align: 'r' });
  d.text(cAmt, y, pdfMoney(f.itbms), 10, { align: 'r' });
  y += 8;
  d.line(cItbms - 110, y, R, y);
  y += 17;
  d.text(cItbms, y, 'TOTAL', 13, { bold: true, align: 'r' });
  d.text(cAmt, y, pdfMoney(f.total), 13, { bold: true, align: 'r' });
  y += 30;

  if (f.formaPago) {
    if (y > H - 120) {
      d.newPage();
      y = 60;
    }
    d.text(L, y, 'Forma de pago:', 10, { bold: true });
    d.text(L + 82, y, f.formaPago, 10);
    y += 14;
  }

  d.line(L, H - 62, R, H - 62);
  d.text(L, H - 48, `Gracias por su preferencia. Consultas por WhatsApp: ${getTechProfile().whatsapp}`, 9, { gray: true });
  d.text(L, H - 35, `${BUSINESS.name} · ${BUSINESS.service}`, 8, { gray: true });

  return d.finish();
}

// ───────────────────────── Orden de trabajo ─────────────────────────

// Firma (PNG con fondo transparente) → JPEG con fondo blanco, listo para incrustar en el PDF. Si falla devuelve null.
export async function loadSignatureImage(dataUrl?: string | null): Promise<PdfLogo | null> {
  if (!dataUrl) return null;
  try {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const w = img.naturalWidth || 600;
    const h = img.naturalHeight || 200;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const b64 = canvas.toDataURL('image/jpeg', 0.92).split(',')[1];
    return b64 ? { w, h, data: atob(b64) } : null;
  } catch (e) {
    console.warn('No se pudo preparar la firma para el PDF', e);
    return null;
  }
}

export type WorkOrderPdfData = {
  number: string;
  serviceLabel: string;
  quoteNumber?: string | null; // cotización aprobada de la que salió la orden
  serviceDate?: string | null; // texto ya formateado
  arrivalTime?: string | null;
  departureTime?: string | null;
  clientName: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  technician?: string | null;
  equipment?: string | null;
  problem?: string | null;
  diagnosis?: string | null;
  tasks: string[]; // solo las realizadas
  details: { label: string; value: string }[];
  materials: { description: string; qty: string }[];
  result?: string | null; // texto ya traducido
  recommendations?: string | null;
  warrantyDays?: number | null;
  clientSigner?: string | null;
  techSignature?: PdfLogo | null;
  clientSignature?: PdfLogo | null;
  logo?: PdfLogo | null;
};

export function buildWorkOrderPdf(o: WorkOrderPdfData): Blob {
  const d = new Doc();
  const L = 40;
  const R = W - 40;
  const BOTTOM = H - 80;

  if (o.logo) {
    d.logo = o.logo;
    d.image(L, 34, 150, 150 * (o.logo.h / o.logo.w));
  } else {
    d.text(L, 52, BUSINESS.name, 17, { bold: true });
    d.text(L, 68, BUSINESS.service, 9, { gray: true });
    d.text(L, 81, `Técnico: ${getTechProfile().name} · WhatsApp: ${getTechProfile().whatsapp}`, 9, { gray: true });
  }
  d.text(R, 52, 'ORDEN DE TRABAJO', 17, { bold: true, align: 'r' });
  d.text(R, 68, o.number, 10, { align: 'r' });
  if (o.serviceDate) d.text(R, 81, `Fecha: ${o.serviceDate}`, 9, { gray: true, align: 'r' });
  d.line(L, 105, R, 105);

  let y = 126;
  // Página nueva con una línea que identifica la orden (así ninguna hoja queda suelta, p. ej. la de las firmas).
  const nextPage = () => {
    d.newPage();
    d.text(L, 40, `Orden de trabajo ${o.number} · ${o.clientName} (continuación)`, 8.5, { gray: true });
    d.line(L, 48, R, 48);
    y = 68;
  };
  const ensure = (h: number) => {
    if (y + h > BOTTOM) nextPage();
  };
  const heading = (t: string) => {
    ensure(40);
    y += 4;
    d.fill(L, y - 11, R - L, 16, '0.90 0.93 0.97');
    d.text(L + 6, y + 1, t, 10, { bold: true });
    y += 19;
  };
  // Rótulo (en negrita, con salto de línea si es largo) y valor en columnas.
  const pair = (k: string, v?: string | null, keyW = 110) => {
    if (!v || !v.trim()) return;
    const kl = wrap(k, keyW - 8, 9.5, true);
    const vl = wrap(v, R - L - keyW - 8, 9.5);
    const n = Math.max(kl.length, vl.length);
    ensure(n * 12.5 + 2);
    kl.forEach((l, i) => d.text(L + 4, y + i * 12.5, l, 9.5, { bold: true }));
    vl.forEach((l, i) => d.text(L + keyW, y + i * 12.5, l, 9.5));
    y += n * 12.5 + 2;
  };

  heading('Cliente');
  pair('Nombre:', o.clientName);
  pair('Contacto:', [o.phone, o.email].filter(Boolean).join('  ·  '));
  pair('Dirección:', o.address);

  heading('Servicio');
  pair('Tipo:', o.serviceLabel);
  pair('Cotización:', o.quoteNumber ? `${o.quoteNumber} (aprobada)` : null);
  const hours = [o.arrivalTime ? `Llegada ${o.arrivalTime}` : '', o.departureTime ? `Salida ${o.departureTime}` : '']
    .filter(Boolean)
    .join('   ');
  pair('Horario:', hours);
  pair('Técnico:', o.technician);
  pair('Equipo:', o.equipment);
  pair('Problema:', o.problem);
  pair('Diagnóstico:', o.diagnosis);

  if (o.tasks.length) {
    heading('Trabajos realizados');
    for (const t of o.tasks) {
      const lines = wrap(t, R - L - 34, 9.5);
      ensure(lines.length * 12.5 + 2);
      d.text(L + 4, y, '[X]', 9, { bold: true });
      lines.forEach((l, i) => d.text(L + 30, y + i * 12.5, l, 9.5));
      y += lines.length * 12.5 + 2;
    }
  }

  if (o.details.length) {
    heading('Datos del servicio');
    for (const r of o.details) pair(`${r.label}:`, r.value, 215);
  }

  if (o.materials.length) {
    heading('Materiales y repuestos utilizados');
    for (const m of o.materials) {
      const lines = wrap(m.description, R - L - 80, 9.5);
      ensure(lines.length * 12.5 + 2);
      lines.forEach((l, i) => d.text(L + 8, y + i * 12.5, i === 0 ? `- ${l}` : `  ${l}`, 9.5));
      if (m.qty) d.text(R - 6, y, `x${m.qty}`, 9.5, { align: 'r' });
      y += lines.length * 12.5 + 2;
    }
  }

  heading('Resultado');
  pair('Estado:', o.result);
  pair('Recomendaciones:', o.recommendations);
  if (o.warrantyDays) pair('Garantía:', `${o.warrantyDays} días de garantía sobre la mano de obra realizada.`);

  // Firmas (si no caben en la página, pasan completas a la siguiente)
  if (y + 118 > H - 68) nextPage();
  y += 14;
  d.text(L + 4, y, 'Con su firma, el cliente confirma que el trabajo descrito fue realizado y recibido.', 8.5, { gray: true });
  y += 14;
  const boxW = 210;
  const sigH = 54;
  const slots: { x: number; img: PdfLogo | null | undefined; label: string; name?: string | null }[] = [
    { x: L + 10, img: o.techSignature, label: 'Firma del técnico', name: o.technician },
    { x: R - boxW - 10, img: o.clientSignature, label: 'Firma del cliente', name: o.clientSigner || o.clientName },
  ];
  for (const s of slots) {
    if (s.img) {
      const n = d.extra.push(s.img) - 1;
      const w = Math.min(boxW, sigH * (s.img.w / s.img.h));
      d.imageN(n, s.x + (boxW - w) / 2, y, w, w / (s.img.w / s.img.h));
    }
    d.line(s.x, y + sigH + 4, s.x + boxW, y + sigH + 4);
    d.text(s.x + boxW / 2 - width(clean(s.label), 9, true) / 2, y + sigH + 17, s.label, 9, { bold: true });
    if (s.name) d.text(s.x + boxW / 2 - width(clean(s.name), 8.5) / 2, y + sigH + 29, s.name, 8.5, { gray: true });
  }

  d.line(L, H - 62, R, H - 62);
  d.text(L, H - 48, `Dudas sobre este servicio: WhatsApp ${getTechProfile().whatsapp}`, 9, { gray: true });
  d.text(L, H - 35, `${BUSINESS.name} · ${BUSINESS.service} · Técnico: ${getTechProfile().name}`, 8, { gray: true });

  return d.finish();
}

// ───────────────────────── Factura no fiscal ─────────────────────────
export type InvoicePdfData = {
  number: string;
  createdAt?: string | null;
  clientName: string;
  phone?: string | null;
  email?: string | null;
  items: { description: string; qty: number; unitPrice: number }[];
  itbmsApplies: boolean;
  subtotal: number;
  tax: number;
  total: number;
  paymentMethod?: string | null;
  notes?: string | null;
  logo?: PdfLogo | null;
};

export function buildInvoicePdf(f: InvoicePdfData): Blob {
  const d = new Doc();
  const L = 40;
  const R = W - 40;
  if (f.logo) {
    d.logo = f.logo;
    d.image(L, 34, 150, 150 * (f.logo.h / f.logo.w));
  } else {
    d.text(L, 52, BUSINESS.name, 17, { bold: true });
    d.text(L, 68, BUSINESS.service, 9, { gray: true });
    d.text(L, 81, `Técnico: ${getTechProfile().name} · WhatsApp: ${getTechProfile().whatsapp}`, 9, { gray: true });
  }
  d.text(R, 52, 'FACTURA NO FISCAL', 17, { bold: true, align: 'r' });
  d.text(R, 68, f.number, 10, { align: 'r' });
  d.text(R, 81, `Fecha: ${fmtDay(f.createdAt ?? new Date().toISOString())}`, 9, { gray: true, align: 'r' });
  d.line(L, 105, R, 105);

  let y = 126;
  d.text(L, y, 'Cliente:', 10, { bold: true });
  d.text(L + 50, y, f.clientName, 10);
  y += 14;
  const contact = [f.phone, f.email].filter(Boolean).join('  ·  ');
  if (contact) {
    d.text(L + 50, y, contact, 9, { gray: true });
    y += 14;
  }
  y += 12;

  const cQty = 360;
  const cPrice = 450;
  const cAmt = R - 6;
  const header = () => {
    d.fill(L, y - 12, R - L, 20, '0.90 0.93 0.97');
    d.text(L + 6, y + 2, 'Descripción', 9, { bold: true });
    d.text(cQty, y + 2, 'Cant.', 9, { bold: true, align: 'r' });
    d.text(cPrice, y + 2, 'Precio', 9, { bold: true, align: 'r' });
    d.text(cAmt, y + 2, 'Importe', 9, { bold: true, align: 'r' });
    y += 22;
  };
  header();
  for (const it of f.items) {
    const lines = wrap(it.description, cQty - L - 50, 10);
    const rowH = lines.length * 13 + 6;
    if (y + rowH > H - 150) {
      d.newPage();
      y = 60;
      header();
    }
    lines.forEach((l, i) => d.text(L + 6, y + i * 13, l, 10));
    d.text(cQty, y, String(it.qty), 10, { align: 'r' });
    d.text(cPrice, y, pdfMoney(it.unitPrice), 10, { align: 'r' });
    d.text(cAmt, y, pdfMoney(it.qty * it.unitPrice), 10, { align: 'r' });
    y += rowH;
    d.line(L, y - 8, R, y - 8);
  }
  if (y > H - 170) {
    d.newPage();
    y = 60;
  }
  y += 10;
  d.text(cPrice, y, 'Subtotal', 10, { align: 'r' });
  d.text(cAmt, y, pdfMoney(f.subtotal), 10, { align: 'r' });
  y += 15;
  d.text(cPrice, y, `ITBMS (7%)${f.itbmsApplies ? '' : ' - no aplica'}`, 10, { align: 'r' });
  d.text(cAmt, y, pdfMoney(f.tax), 10, { align: 'r' });
  y += 8;
  d.line(cPrice - 110, y, R, y);
  y += 17;
  d.text(cPrice, y, 'TOTAL', 13, { bold: true, align: 'r' });
  d.text(cAmt, y, pdfMoney(f.total), 13, { bold: true, align: 'r' });
  y += 28;
  if (f.paymentMethod) {
    d.text(L, y, 'Forma de pago:', 10, { bold: true });
    d.text(L + 80, y, f.paymentMethod, 10);
    y += 16;
  }
  if (f.notes?.trim()) {
    d.text(L, y, 'Notas:', 10, { bold: true });
    y += 14;
    for (const l of wrap(f.notes, R - L, 9)) {
      if (y > H - 80) {
        d.newPage();
        y = 60;
      }
      d.text(L, y, l, 9);
      y += 12;
    }
  }
  d.line(L, H - 62, R, H - 62);
  d.text(L, H - 48, 'Documento sin validez fiscal. ¡Gracias por su preferencia!', 9, { gray: true });
  d.text(L, H - 35, `${BUSINESS.name} · ${BUSINESS.service} · Técnico: ${getTechProfile().name} · WhatsApp: ${getTechProfile().whatsapp}`, 8, { gray: true });
  return d.finish();
}

// ───────────────────────── Preinspección de cámaras ─────────────────────────
export type PreinspectionPdfData = {
  number: string;
  clientName: string;
  sections: { title: string; rows: { label: string; value: string }[] }[];
  cameras: { type: string; qty: string; location: string }[];
  cameraTotal: number;
  notes?: string | null;
  techName?: string | null;
  techSignature?: PdfLogo | null;
  clientSignature?: PdfLogo | null;
  logo?: PdfLogo | null;
};

export function buildPreinspectionPdf(o: PreinspectionPdfData): Blob {
  const d = new Doc();
  const L = 40;
  const R = W - 40;
  const BOTTOM = H - 80;
  if (o.logo) {
    d.logo = o.logo;
    d.image(L, 34, 150, 150 * (o.logo.h / o.logo.w));
  } else {
    d.text(L, 52, BUSINESS.name, 17, { bold: true });
    d.text(L, 68, BUSINESS.service, 9, { gray: true });
  }
  d.text(R, 52, 'PREINSPECCIÓN', 17, { bold: true, align: 'r' });
  d.text(R, 68, 'Instalación de cámaras de seguridad', 9, { align: 'r' });
  d.text(R, 81, o.number, 9, { gray: true, align: 'r' });
  d.line(L, 105, R, 105);

  let y = 126;
  const nextPage = () => {
    d.newPage();
    d.text(L, 40, `Preinspección ${o.number} · ${o.clientName} (continuación)`, 8.5, { gray: true });
    d.line(L, 48, R, 48);
    y = 68;
  };
  const ensure = (h: number) => {
    if (y + h > BOTTOM) nextPage();
  };
  const heading = (t: string) => {
    ensure(40);
    y += 4;
    d.fill(L, y - 11, R - L, 16, '0.90 0.93 0.97');
    d.text(L + 6, y + 1, t, 10, { bold: true });
    y += 19;
  };
  const pair = (k: string, v: string, keyW = 170) => {
    const kl = wrap(k, keyW - 8, 9.5, true);
    const vl = wrap(v || '-', R - L - keyW - 8, 9.5);
    const n = Math.max(kl.length, vl.length);
    ensure(n * 12.5 + 2);
    kl.forEach((l, i) => d.text(L + 4, y + i * 12.5, l, 9.5, { bold: true }));
    vl.forEach((l, i) => d.text(L + keyW, y + i * 12.5, l, 9.5));
    y += n * 12.5 + 2;
  };

  const first = o.sections[0];
  if (first) {
    heading(first.title);
    for (const r of first.rows) pair(r.label, r.value);
  }
  heading('Cámaras');
  if (o.cameras.length) {
    for (const c of o.cameras) {
      const lines = wrap(c.location || '-', R - L - 250, 9.5);
      ensure(lines.length * 12.5 + 2);
      d.text(L + 6, y, c.type || '-', 9.5);
      d.text(L + 214, y, `x${c.qty || '-'}`, 9.5, { align: 'r' });
      lines.forEach((l, i) => d.text(L + 232, y + i * 12.5, l, 9.5));
      y += lines.length * 12.5 + 2;
    }
    ensure(16);
    d.line(L, y - 2, R, y - 2);
    y += 10;
    d.text(L + 6, y, 'Total de cámaras', 9.5, { bold: true });
    d.text(L + 214, y, String(o.cameraTotal), 9.5, { bold: true, align: 'r' });
    y += 14;
  } else {
    d.text(L + 6, y, 'Sin cámaras registradas.', 9.5, { gray: true });
    y += 14;
  }
  for (const sec of o.sections.slice(1)) {
    heading(sec.title);
    for (const r of sec.rows) pair(r.label, r.value);
  }
  if (o.notes?.trim()) {
    heading('Observaciones');
    for (const l of wrap(o.notes, R - L - 8, 9.5)) {
      ensure(13);
      d.text(L + 4, y, l, 9.5);
      y += 12.5;
    }
  }

  if (y + 118 > H - 68) nextPage();
  y += 18;
  const boxW = 210;
  const sigH = 54;
  const slots: { x: number; img: PdfLogo | null | undefined; label: string; name?: string | null }[] = [
    { x: L + 10, img: o.techSignature, label: 'Firma del técnico', name: o.techName },
    { x: R - boxW - 10, img: o.clientSignature, label: 'Firma del cliente', name: o.clientName },
  ];
  for (const s of slots) {
    if (s.img) {
      const n = d.extra.push(s.img) - 1;
      const w = Math.min(boxW, sigH * (s.img.w / s.img.h));
      d.imageN(n, s.x + (boxW - w) / 2, y, w, w / (s.img.w / s.img.h));
    }
    d.line(s.x, y + sigH + 4, s.x + boxW, y + sigH + 4);
    d.text(s.x + boxW / 2 - width(clean(s.label), 9, true) / 2, y + sigH + 17, s.label, 9, { bold: true });
    if (s.name) d.text(s.x + boxW / 2 - width(clean(s.name), 8.5) / 2, y + sigH + 29, s.name, 8.5, { gray: true });
  }
  d.line(L, H - 62, R, H - 62);
  d.text(L, H - 48, `Dudas: WhatsApp ${getTechProfile().whatsapp}`, 9, { gray: true });
  d.text(L, H - 35, `${BUSINESS.name} · ${BUSINESS.service} · Técnico: ${getTechProfile().name}`, 8, { gray: true });
  return d.finish();
}

// PDF de una sola página A4 con la tarjeta digital (imagen JPEG) centrada sobre el fondo de la tarjeta. Sin cifrado: se puede imprimir en cualquier visor.
export function buildCardPdf(img: PdfLogo): Blob {
  const d = new Doc();
  d.logo = img;
  d.fill(0, 0, W, H, '0.051 0.082 0.153');
  const h = W * (img.h / img.w);
  d.image(0, (H - h) / 2, W, h);
  return d.finish(false);
}
