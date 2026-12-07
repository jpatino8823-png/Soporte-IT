import { useTechProfile } from './techProfile';
import { businessLabel, getTechProfile } from './techProfileStore';
import { useEffect, useMemo, useState } from 'react';
import { BUSINESS, WEB_APP_URL, waLink } from './config';
import { makeQr } from './qr';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { buildCardPdf } from './pdf';
import { openExternal, shareText as shareTextNative } from './shareLink';
import ShareApp from './ShareApp';

// Tarjeta de presentación digital de Tekno Soluciones: se arma como SVG para verla, compartirla, descargarla o imprimirla.

const MAX_QR_CHARS = 106; // límite del generador de QR de la app
const KEY = 'tekno-card-v1';

type Mode = 'wa' | 'app' | 'mail' | 'custom';
type Settings = { mode: Mode; waText: string; custom: string; label: string; size: number; color: string };

const DEFAULTS: Settings = {
  mode: 'wa',
  waText: '',
  custom: '',
  label: 'Escanear para contacto',
  size: 108,
  color: '#000000',
};

const COLORS = [
  { v: '#000000', n: 'Negro' },
  { v: '#0B1F4B', n: 'Azul oscuro' },
  { v: '#1F4BFF', n: 'Azul' },
];

const SERVICES = [
  {
    icon: '💻',
    title: 'Soporte Técnico Especializado',
    lines: ['Diagnóstico, mantenimiento preventivo y correctivo de equipos de', 'cómputo, redes e infraestructura informática.'],
  },
  {
    icon: '📹',
    title: 'CCTV & Videovigilancia',
    lines: ['Instalación, configuración y monitoreo remoto de sistemas de', 'cámaras de seguridad para residencias y comercios.'],
  },
  {
    icon: '🌐',
    title: 'Gestión de Dominios & Correo Corporativo',
    lines: ['Configuración, migración y administración profesional de cuentas', 'de correo empresarial y dominios web.'],
  },
];

// Dentro del APK la dirección propia es https://localhost (no sirve): se usa la dirección pública de WEB_APP_URL (src/config.ts).
const appUrl = () => (WEB_APP_URL ? (WEB_APP_URL.endsWith('/') ? WEB_APP_URL : `${WEB_APP_URL}/`) : `${window.location.origin}${import.meta.env.BASE_URL}`);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const qrContent = (s: Settings) =>
  s.mode === 'wa'
    ? waLink(getTechProfile().whatsapp, s.waText.trim() || undefined)
    : s.mode === 'app'
      ? appUrl()
      : s.mode === 'mail'
        ? `mailto:${BUSINESS.email}`
        : s.custom.trim();

const toBase64 = (text: string) => btoa(unescape(encodeURIComponent(text)));

// Arma la tarjeta completa (600 x 790). Se usa igual para la vista previa y para exportar.
function buildCard(s: Settings, logoData: string, content: string): { svg: string; error: string } {
  let error = '';
  let qr = '';
  try {
    if (!content) throw new Error('Escribe el texto o enlace del QR.');
    const m = makeQr(content);
    const n = m.length;
    const total = n + 8; // 4 módulos de margen a cada lado
    const unit = s.size / total;
    const x0 = 447 - s.size / 2;
    const y0 = 548;
    let d = '';
    m.forEach((row, y) =>
      row.forEach((v, x) => {
        if (v) d += `M${(x0 + (x + 4) * unit).toFixed(2)} ${(y0 + (y + 4) * unit).toFixed(2)}h${unit.toFixed(3)}v${unit.toFixed(3)}h-${unit.toFixed(3)}z`;
      }),
    );
    qr = `<rect x="${x0}" y="${y0}" width="${s.size}" height="${s.size}" rx="6" fill="#fff"/><path d="${d}" fill="${s.color}"/>`;
  } catch (e) {
    error = e instanceof Error ? e.message : 'No se pudo generar el QR.';
    qr = `<text x="447" y="610" text-anchor="middle" font-size="12" fill="#f87171">QR no disponible</text>`;
  }

  const cards = SERVICES.map((v, i) => {
    const y = 194 + i * 108;
    return `<rect x="28" y="${y}" width="544" height="96" rx="12" fill="#1a2438" stroke="#2a3652"/>
<rect x="44" y="${y + 22}" width="52" height="52" rx="10" fill="#0d1527" stroke="#2a3652"/>
<text x="70" y="${y + 58}" text-anchor="middle" font-size="26">${v.icon}</text>
<text x="112" y="${y + 36}" font-size="17" font-weight="700" fill="#38bdf8">${esc(v.title)}</text>
<text x="112" y="${y + 58}" font-size="12" fill="#cbd5e1">${esc(v.lines[0])}</text>
<text x="112" y="${y + 75}" font-size="12" fill="#cbd5e1">${esc(v.lines[1])}</text>`;
  }).join('\n');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 790" width="600" height="790" font-family="Segoe UI, Helvetica, Arial, sans-serif">
<rect width="600" height="790" fill="#0d1527"/>
<rect x="28" y="28" width="544" height="150" rx="14" fill="#1a2438" stroke="#2a3652"/>
<rect x="28" y="28" width="6" height="150" rx="3" fill="#22b8f0"/>
<rect x="48" y="40" width="300" height="126" rx="12" fill="#fff"/>
${logoData ? `<image x="58" y="43" width="280" height="120" href="${logoData}" preserveAspectRatio="xMidYMid meet"/>` : `<text x="198" y="112" text-anchor="middle" font-size="26" font-weight="800" fill="#0B1F4B">${esc(BUSINESS.name)}</text>`}
<text x="368" y="92" font-size="13" letter-spacing="2" fill="#94a3b8">TU ALIADO</text>
<text x="368" y="112" font-size="13" letter-spacing="2" fill="#94a3b8">ESTRATÉGICO EN</text>
<text x="368" y="132" font-size="13" letter-spacing="2" fill="#94a3b8">TECNOLOGÍA Y</text>
<text x="368" y="152" font-size="13" letter-spacing="2" fill="#94a3b8">SEGURIDAD</text>
${cards}
<rect x="28" y="522" width="544" height="190" rx="12" fill="#1a2438" stroke="#0ea5e9"/>
<text x="48" y="566" font-size="15" font-weight="700" fill="#fff">📲 WhatsApp: <tspan fill="#38bdf8">${esc(getTechProfile().whatsapp)}</tspan></text>
<text x="48" y="602" font-size="15" font-weight="700" fill="#fff">✉️ Correo: <tspan fill="#38bdf8">${esc(BUSINESS.email)}</tspan></text>
<rect x="48" y="630" width="272" height="44" rx="8" fill="#10b981"/>
<text x="184" y="658" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">💬 Chatear por WhatsApp Directo</text>
<rect x="340" y="534" width="214" height="164" rx="10" fill="#0d1527" stroke="#2a3652"/>
${qr}
<text x="447" y="${548 + s.size + 18}" text-anchor="middle" font-size="12" fill="#38bdf8">${esc(s.label)}</text>
<line x1="28" y1="738" x2="572" y2="738" stroke="#2a3652"/>
<text x="28" y="764" font-size="12" fill="#64748b">${esc(businessLabel())} — Servicios Tecnológicos</text>
<text x="572" y="764" text-anchor="end" font-size="12" fill="#64748b">Tarjeta Digital</text>
</svg>`;
  return { svg, error };
}

const loadSettings = (): Settings => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
};

const drawCard = (svg: string): Promise<HTMLCanvasElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 1200;
      c.height = 1580;
      const ctx = c.getContext('2d');
      if (!ctx) return reject(new Error('Sin canvas'));
      ctx.fillStyle = '#0d1527';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo dibujar la tarjeta'));
    };
    img.src = url;
  });

const toPng = async (svg: string): Promise<Blob> => {
  const c = await drawCard(svg);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo crear la imagen'))), 'image/png'));
};

// PDF A4 con la tarjeta (imagen JPEG incrustada).
const toPdf = async (svg: string): Promise<Blob> => {
  const c = await drawCard(svg);
  const b64 = c.toDataURL('image/jpeg', 0.95).split(',')[1];
  if (!b64) throw new Error('No se pudo crear el PDF');
  return buildCardPdf({ w: c.width, h: c.height, data: atob(b64) });
};

const isNative = () => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const blobToBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

// Guarda un archivo: en el navegador lo descarga; en la app de Android abre el menú de compartir
// (ahí se elige Guardar en el teléfono, Drive, Imprimir, WhatsApp…), porque el WebView no descarga archivos.
async function saveFile(blob: Blob, filename: string, mime: string, title: string, text: string) {
  if (isNative()) {
    await registerPlugin<{ shareFile(o: Record<string, unknown>): Promise<void> }>('AppUpdate').shareFile({
      base64: await blobToBase64(blob),
      filename,
      mime,
      title,
      subject: title,
      body: text,
    });
    return;
  }
  const file = new File([blob], filename, { type: mime });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (isIos() && nav.canShare?.({ files: [file] })) {
    // Safari de iPhone no descarga bien con enlaces: el menú de compartir ofrece «Guardar imagen», «Guardar en Archivos» e «Imprimir».
    try {
      await navigator.share({ files: [file], title });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) throw e;
    }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export default function BusinessCard({ onBack }: { onBack: () => void }) {
  useTechProfile(); // vuelve a dibujar la tarjeta si el técnico cambia su WhatsApp
  const [s, setS] = useState<Settings>(loadSettings);
  const [logo, setLogo] = useState('');
  const [msg, setMsg] = useState('');
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* sin almacenamiento */
    }
  }, [s]);

  // El logo se incrusta como imagen en base64 para que también salga en la descarga.
  useEffect(() => {
    let alive = true;
    fetch(`${import.meta.env.BASE_URL}logo.svg`)
      .then((r) => r.text())
      .then((t) => alive && setLogo(`data:image/svg+xml;base64,${toBase64(t)}`))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const content = qrContent(s);
  const { svg, error } = useMemo(() => buildCard(s, logo, content), [s, logo, content]);
  const shareText = `${BUSINESS.name} — Soporte técnico, CCTV y correo corporativo.\nWhatsApp: ${getTechProfile().whatsapp}\nCorreo: ${BUSINESS.email}\n${waLink(getTechProfile().whatsapp)}`;

  const flash = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(''), 3500);
  };

  const download = async () => {
    try {
      await saveFile(await toPng(svg), 'tarjeta-tekno-soluciones.png', 'image/png', 'Tarjeta digital', shareText);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'No se pudo descargar');
    }
  };

  const downloadPdf = async () => {
    try {
      await saveFile(await toPdf(svg), 'tarjeta-tekno-soluciones.pdf', 'application/pdf', 'Tarjeta digital', shareText);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'No se pudo crear el PDF');
    }
  };

  const share = async () => {
    try {
      const blob = await toPng(svg);
      if (isNative()) {
        // El WebView de Android no comparte archivos con navigator.share: se usa el menú nativo (WhatsApp, Drive, correo…).
        await saveFile(blob, 'tarjeta-tekno-soluciones.png', 'image/png', BUSINESS.name, shareText);
        return;
      }
      const file = new File([blob], 'tarjeta-tekno-soluciones.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: BUSINESS.name, text: shareText });
      } else if (navigator.share) {
        await navigator.share({ title: BUSINESS.name, text: shareText });
      } else {
        await download();
        flash('Tu navegador no puede compartir directo: se descargó la imagen.');
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      // Último recurso: compartir solo el texto con los datos de contacto.
      const r = await shareTextNative(BUSINESS.name, shareText);
      flash(r === 'copied' ? 'Texto copiado: pégalo donde quieras compartirlo.' : r === 'failed' ? 'No se pudo compartir. Prueba con "Descargar imagen".' : '');
    }
  };

  const print = async () => {
    if (isNative() || isIos()) {
      // El WebView de Android y la app instalada en iPhone no imprimen directo: se abre el menú con el PDF (elige "Imprimir" o tu app de impresión).
      try {
        await saveFile(await toPdf(svg), 'tarjeta-tekno-soluciones.pdf', 'application/pdf', 'Imprimir tarjeta', shareText);
      } catch (e) {
        flash(e instanceof Error ? e.message : 'No se pudo preparar la impresión');
      }
      return;
    }
    const w = window.open('', '_blank');
    if (!w) return flash('El navegador bloqueó la ventana de impresión. Permite ventanas emergentes e inténtalo de nuevo.');
    w.document.write(
      `<!doctype html><html><head><meta charset="utf-8"><title>Tarjeta ${esc(businessLabel())}</title><style>@page{size:A4;margin:0}html,body{margin:0;background:#0d1527}svg{display:block;width:100%;height:auto;max-width:600px;margin:0 auto;-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${svg}<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`,
    );
    w.document.close();
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      flash('Texto copiado.');
    } catch {
      flash('No se pudo copiar.');
    }
  };

  const len = content.length;

  return (
    <div className="bc-wrap">
      <div className="bc-preview" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="bc-side no-print">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Compartir tarjeta</h3>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <button onClick={share}>📤 Compartir</button>
            <button type="button" className="ghost" onClick={() => void openExternal(`https://wa.me/?text=${encodeURIComponent(shareText)}`)}>💬 Por WhatsApp</button>
            <button className="ghost" onClick={download}>🖼️ Descargar imagen (PNG)</button>
            <button className="ghost" onClick={downloadPdf}>📄 Descargar PDF</button>
            <button className="ghost" onClick={print}>🖨️ Imprimir</button>
            <button className="ghost" onClick={copy}>📋 Copiar texto</button>
          </div>
          {msg && (
            <p className="muted" role="status" style={{ margin: '8px 0 0' }}>
              {msg}
            </p>
          )}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Compartir la aplicación</h3>
          <ShareApp />
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Ajustar código QR</h3>
          <label>El QR lleva a</label>
          <select value={s.mode} onChange={(e) => set('mode', e.target.value as Mode)}>
            <option value="wa">WhatsApp directo ({getTechProfile().whatsapp})</option>
            <option value="app">Enlace de la app</option>
            <option value="mail">Correo ({BUSINESS.email})</option>
            <option value="custom">Texto o enlace personalizado</option>
          </select>
          {s.mode === 'wa' && (
            <>
              <label>Mensaje inicial (opcional)</label>
              <input value={s.waText} onChange={(e) => set('waText', e.target.value)} placeholder="Hola, quiero información" maxLength={60} />
            </>
          )}
          {s.mode === 'custom' && (
            <>
              <label>Texto o enlace</label>
              <input value={s.custom} onChange={(e) => set('custom', e.target.value)} placeholder="https://..." />
            </>
          )}
          <label>Texto debajo del QR</label>
          <input value={s.label} onChange={(e) => set('label', e.target.value)} maxLength={34} />
          <label>Tamaño del QR: {s.size}</label>
          <input type="range" min={80} max={116} step={2} value={s.size} onChange={(e) => set('size', Number(e.target.value))} />
          <label>Color del QR</label>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {COLORS.map((c) => (
              <button
                key={c.v}
                type="button"
                className={s.color === c.v ? '' : 'ghost'}
                onClick={() => set('color', c.v)}
                aria-pressed={s.color === c.v}
              >
                <span style={{ display: 'inline-block', width: 12, height: 12, background: c.v, borderRadius: 3, marginRight: 6, border: '1px solid #fff' }} />
                {c.n}
              </button>
            ))}
          </div>
          <p className="muted" style={{ margin: '8px 0 0', fontSize: 12, color: len > MAX_QR_CHARS ? 'var(--bad)' : undefined }}>
            {len}/{MAX_QR_CHARS} caracteres{error ? ` · ${error}` : ''}
          </p>
          <div className="row" style={{ marginTop: 8 }}>
            <button className="ghost" onClick={() => setS(DEFAULTS)}>↩️ Restablecer</button>
            <button className="ghost" onClick={onBack}>← Volver</button>
          </div>
        </div>
      </div>
    </div>
  );
}
