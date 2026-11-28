import { useState, type ReactNode } from 'react';
import { businessLabel } from './techProfileStore';

// Manuales rápidos para el técnico. Para agregar otro, suma un elemento a MANUALS con su contenido.

type Wire = { name: string; base: 'or' | 'gr' | 'bl' | 'br'; striped: boolean };
const HEX = { or: '#f97316', gr: '#16a34a', bl: '#2563eb', br: '#92400e' } as const;
const w = (name: string, base: Wire['base'], striped = false): Wire => ({ name, base, striped });

// Orden de los 8 hilos (pin 1 → pin 8).
const T568B: Wire[] = [
  w('Blanco/Naranja', 'or', true), w('Naranja', 'or'), w('Blanco/Verde', 'gr', true), w('Azul', 'bl'),
  w('Blanco/Azul', 'bl', true), w('Verde', 'gr'), w('Blanco/Marrón', 'br', true), w('Marrón', 'br'),
];
const T568A: Wire[] = [
  w('Blanco/Verde', 'gr', true), w('Verde', 'gr'), w('Blanco/Naranja', 'or', true), w('Azul', 'bl'),
  w('Blanco/Azul', 'bl', true), w('Naranja', 'or'), w('Blanco/Marrón', 'br', true), w('Marrón', 'br'),
];
const FUNCTION = [
  'Datos TX+', 'Datos TX−', 'Datos RX+', 'Par azul (Gigabit / PoE)',
  'Par azul (Gigabit / PoE)', 'Datos RX−', 'Par marrón (Gigabit / PoE)', 'Par marrón (Gigabit / PoE)',
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Dibujo completo (se usa en pantalla y para descargar / compartir / imprimir).
function rj45Svg(): string {
  const patterns = (Object.keys(HEX) as (keyof typeof HEX)[])
    .map(
      (k) =>
        `<pattern id="st-${k}" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="12" fill="#fff"/><rect width="6" height="12" fill="${HEX[k]}"/></pattern>`,
    )
    .join('');

  const panel = (title: string, sub: string, wires: Wire[], oy: number) => {
    const xs = (i: number) => 76 + i * 64; // centro de cada hilo
    const contacts = wires
      .map((_, i) => `<rect x="${xs(i) - 14}" y="${oy + 74}" width="28" height="44" rx="3" fill="#e0b84c" stroke="#9a7b1c"/>`)
      .join('');
    const bars = wires
      .map((x, i) => {
        const fill = x.striped ? `url(#st-${x.base})` : HEX[x.base];
        const [a, b] = x.name.includes('/') ? x.name.split('/') : ['', x.name];
        return `<rect x="${xs(i) - 17}" y="${oy + 128}" width="34" height="118" rx="8" fill="${fill}" stroke="#334155" stroke-width="1.5"/>
<circle cx="${xs(i)}" cy="${oy + 270}" r="14" fill="#0f172a"/><text x="${xs(i)}" y="${oy + 276}" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">${i + 1}</text>
${a ? `<text x="${xs(i)}" y="${oy + 303}" text-anchor="middle" font-size="13" fill="#475569">${esc(a)}</text>` : ''}
<text x="${xs(i)}" y="${oy + 320}" text-anchor="middle" font-size="13" font-weight="600" fill="#0f172a">${esc(b)}</text>`;
      })
      .join('');
    return `<g>
<rect x="14" y="${oy}" width="572" height="338" rx="14" fill="#f8fafc" stroke="#cbd5e1"/>
<text x="34" y="${oy + 34}" font-size="24" font-weight="800" fill="#0f172a">${esc(title)}</text>
<text x="34" y="${oy + 56}" font-size="14" fill="#64748b">${esc(sub)}</text>
<rect x="36" y="${oy + 66}" width="528" height="60" rx="8" fill="#cbd5e1" stroke="#64748b"/>
${contacts}
<path d="M36 ${oy + 126}h528" stroke="#64748b"/>
${bars}
</g>`;
  };

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 810" width="600" height="810" font-family="Segoe UI, Helvetica, Arial, sans-serif">
<defs>${patterns}</defs>
<rect width="600" height="810" fill="#ffffff"/>
<text x="300" y="40" text-anchor="middle" font-size="26" font-weight="800" fill="#0B1F4B">Armado de cable de red RJ45</text>
<text x="300" y="64" text-anchor="middle" font-size="14" fill="#475569">Conector con los contactos hacia ti y el clip hacia abajo: el pin 1 queda a la izquierda</text>
${panel('T568B · la más usada', 'Directo: misma norma en los dos extremos', T568B, 78)}
${panel('T568A', 'Cruzado: T568A en un extremo y T568B en el otro', T568A, 428)}
<text x="300" y="796" text-anchor="middle" font-size="12" fill="#94a3b8">${businessLabel().replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>
</svg>`;
}

const toPng = (svg: string): Promise<Blob> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 1500;
      c.height = 2025;
      const ctx = c.getContext('2d');
      if (!ctx) return reject(new Error('Sin canvas'));
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo crear la imagen'))), 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo dibujar la imagen'));
    };
    img.src = url;
  });

function Swatch({ x }: { x: Wire }) {
  return (
    <span
      className="mn-swatch"
      style={{
        background: x.striped
          ? `repeating-linear-gradient(45deg, #fff 0 4px, ${HEX[x.base]} 4px 8px)`
          : HEX[x.base],
      }}
    />
  );
}

function Rj45Manual() {
  const [msg, setMsg] = useState('');
  const flash = (t: string) => {
    setMsg(t);
    window.setTimeout(() => setMsg(''), 3500);
  };
  const svg = rj45Svg();

  const download = async () => {
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await toPng(svg));
      a.download = 'cable-red-rj45-t568a-t568b.png';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'No se pudo descargar');
    }
  };
  const share = async () => {
    try {
      const file = new File([await toPng(svg)], 'cable-red-rj45-t568a-t568b.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Cable de red RJ45' });
      else {
        await download();
        flash('Tu navegador no puede compartir directo: se descargó la imagen.');
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) flash('No se pudo compartir.');
    }
  };
  const print = () => {
    const win = window.open('', '_blank');
    if (!win) return flash('El navegador bloqueó la ventana de impresión. Permite ventanas emergentes.');
    win.document.write(
      `<!doctype html><html><head><meta charset="utf-8"><title>Cable de red RJ45</title><style>@page{size:A4;margin:10mm}body{margin:0}svg{display:block;width:100%;height:auto;max-width:600px;margin:0 auto}</style></head><body>${svg}<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`,
    );
    win.document.close();
  };

  return (
    <div className="mn-detail">
      <div className="mn-figure" dangerouslySetInnerHTML={{ __html: svg }} role="img" aria-label="Orden de colores de los hilos en un conector RJ45, normas T568B y T568A" />
      <div className="row no-print" style={{ gap: 8, flexWrap: 'wrap', margin: '10px 0' }}>
        <button onClick={share}>📤 Compartir imagen</button>
        <button className="ghost" onClick={download}>⬇️ Descargar imagen</button>
        <button className="ghost" onClick={print}>🖨️ Imprimir</button>
      </div>
      {msg && <p className="muted" role="status">{msg}</p>}

      <h3 className="mn-h">Orden de los hilos</h3>
      <div className="mn-scroll">
        <table className="mn-table">
          <thead>
            <tr><th>Pin</th><th>T568B</th><th>T568A</th><th>Función</th></tr>
          </thead>
          <tbody>
            {T568B.map((b, i) => (
              <tr key={i}>
                <td><strong>{i + 1}</strong></td>
                <td><Swatch x={b} /> {b.name}</td>
                <td><Swatch x={T568A[i]} /> {T568A[i].name}</td>
                <td>{FUNCTION[i]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="mn-h">Qué tipo de cable armar</h3>
      <ul className="mn-list">
        <li><strong>Directo:</strong> la misma norma en los dos extremos (casi siempre T568B). Sirve para conectar PC, cámaras IP, teléfonos o routers a un switch o a un router.</li>
        <li><strong>Cruzado:</strong> T568A en un extremo y T568B en el otro. Se usaba para unir dos equipos iguales (PC con PC, switch con switch); hoy casi todos los equipos lo detectan solos (Auto-MDIX), pero conviene saberlo.</li>
      </ul>

      <h3 className="mn-h">Herramientas y materiales</h3>
      <p style={{ margin: 0 }}>Cable UTP (Cat5e o Cat6), conectores RJ45, pelacables, cortadora, ponchadora (crimpadora) y probador de cables.</p>

      <h3 className="mn-h">Paso a paso</h3>
      <ol className="mn-list">
        <li>Corta el extremo del cable en recto y quita unos 3 cm de la chaqueta sin cortar los hilos.</li>
        <li>Separa los 4 pares, destuércelos y endereza cada hilo con los dedos.</li>
        <li>Ordénalos de izquierda a derecha según la norma que elegiste (mira la imagen).</li>
        <li>Corta los hilos parejos, dejando unos 12 mm (media pulgada) sin cubierta.</li>
        <li>Con el clip hacia abajo, mete los hilos en el conector hasta que todos toquen el fondo. La chaqueta debe entrar un poco para que quede sujeta.</li>
        <li>Ponchar: aprieta fuerte con la ponchadora hasta oír el clic.</li>
        <li>Repite en el otro extremo y prueba el cable con el probador: las 8 luces deben encender en orden 1 al 8 (en un cruzado, 1↔3, 2↔6, 3↔1 y 6↔2).</li>
      </ol>

      <h3 className="mn-h">Consejos</h3>
      <ul className="mn-list">
        <li>Distancia máxima de un tramo: 100 metros.</li>
        <li>No destuerzas los pares más de 13 mm antes de ponchar: pierde calidad y velocidad.</li>
        <li>Para cámaras IP con PoE usa cable de cobre puro y arma los 8 hilos; la corriente viaja por los mismos hilos que los datos.</li>
        <li>Aleja el cable de líneas eléctricas y evita dobleces cerrados o jalones fuertes.</li>
        <li>Si el probador no enciende en orden, corta el conector y vuelve a armarlo; no se puede corregir un conector ya ponchado.</li>
      </ul>
    </div>
  );
}

type Manual = { id: string; icon: string; title: string; summary: string; body: () => ReactNode };
const MANUALS: Manual[] = [
  {
    id: 'rj45',
    icon: '🔌',
    title: 'Cable de red RJ45 (T568A / T568B)',
    summary: 'Imagen del armado, orden de colores, cable directo y cruzado, y paso a paso.',
    body: () => <Rj45Manual />,
  },
];

export default function Manuals({ onBack }: { onBack: () => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = MANUALS.find((m) => m.id === openId);

  if (open) {
    return (
      <div>
        <div className="row no-print" style={{ marginBottom: 8 }}>
          <button className="ghost" onClick={() => setOpenId(null)}>← Manuales</button>
        </div>
        <h2 style={{ margin: '0 0 8px' }}>{open.icon} {open.title}</h2>
        {open.body()}
      </div>
    );
  }
  return (
    <div>
      <div className="mn-grid">
        {MANUALS.map((m) => (
          <button key={m.id} className="mn-card" onClick={() => setOpenId(m.id)}>
            <span className="mn-ico" aria-hidden="true">{m.icon}</span>
            <strong>{m.title}</strong>
            <span className="muted">{m.summary}</span>
          </button>
        ))}
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="ghost" onClick={onBack}>← Volver</button>
      </div>
    </div>
  );
}
