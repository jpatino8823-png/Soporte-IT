// Imágenes de productos: búsqueda en fuentes abiertas (sin clave) con control de relevancia, y reducción para guardarlas livianas.
//
// Cómo busca:
//  1. Arma varias formas del nombre (con código/modelo, en inglés, versión corta) porque las fotos de Wikimedia están catalogadas sobre todo en inglés.
//  2. Consulta Wikimedia Commons, Wikipedia (es/en) y, si hacen falta más, Openverse.
//  3. Puntúa cada resultado por cuántas palabras clave del producto aparecen en su título, descripción o categorías (no solo en el título),
//     y descarta logos, mapas, fotos muy pequeñas y lo que no se parece. Si nada coincide bien, NO se inventa una imagen: se avisa.

const TIMEOUT = 5000;
const withTimeout = async <T>(run: (signal: AbortSignal) => Promise<T>, ms = TIMEOUT): Promise<T> => {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    return await run(c.signal);
  } finally {
    clearTimeout(t);
  }
};

const strip = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s.+-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Frases y palabras comunes de tecnología, seguridad y electricidad (español → inglés).
const PHRASES: [string, string][] = [
  ['disco duro', 'hard drive'], ['fuente de poder', 'power supply'], ['control remoto', 'remote control'], ['punto de acceso', 'wireless access point'],
  ['camara de seguridad', 'security camera'], ['camara ip', 'ip camera'], ['tarjeta madre', 'motherboard'], ['tarjeta de video', 'graphics card'],
  ['tarjeta de red', 'network card'], ['cable de red', 'ethernet cable'], ['cable utp', 'ethernet cable'], ['memoria ram', 'ram memory'],
  ['memoria usb', 'usb flash drive'], ['unidad flash', 'usb flash drive'], ['regulador de voltaje', 'voltage regulator'], ['lector de huella', 'fingerprint reader'],
  ['barra de sonido', 'soundbar'], ['caja de registro', 'electrical junction box'], ['patch cord', 'patch cable'],
];
const WORDS: Record<string, string> = {
  camara: 'camera', bala: 'bullet', domo: 'dome', seguridad: 'security', vigilancia: 'surveillance', grabador: 'recorder', monitor: 'monitor',
  teclado: 'keyboard', raton: 'mouse', impresora: 'printer', tinta: 'ink', cartucho: 'cartridge', computadora: 'computer', computador: 'computer', portatil: 'laptop',
  memoria: 'memory', bateria: 'battery', cargador: 'charger', adaptador: 'adapter', conector: 'connector', antena: 'antenna', inalambrico: 'wireless', inalambrica: 'wireless',
  sensor: 'sensor', alarma: 'alarm', sirena: 'siren', cerradura: 'lock', lector: 'reader', huella: 'fingerprint', tarjeta: 'card', pantalla: 'display', proyector: 'projector',
  bocina: 'speaker', parlante: 'speaker', microfono: 'microphone', audifonos: 'headphones', auriculares: 'headphones', cable: 'cable', cables: 'cables', regleta: 'power strip',
  extension: 'extension cord', interruptor: 'switch', enchufe: 'power outlet', tomacorriente: 'power outlet', bombillo: 'light bulb', foco: 'light bulb', lampara: 'lamp',
  ventilador: 'fan', disco: 'disk', solido: 'solid state', rack: 'rack', gabinete: 'cabinet', soporte: 'mount', brazo: 'arm', fuente: 'power supply', router: 'router',
  switch: 'network switch', modem: 'modem', servidor: 'server', pila: 'battery', pilas: 'batteries', herramienta: 'tool', alicate: 'pliers', destornillador: 'screwdriver',
  taladro: 'drill', cinta: 'tape', canaleta: 'cable duct', tubo: 'pipe', caja: 'box', panel: 'panel', solar: 'solar', luz: 'light', reflector: 'floodlight', intercomunicador: 'intercom',
  timbre: 'doorbell', portero: 'intercom', antivirus: 'antivirus', licencia: 'license', software: 'software', telefono: 'telephone', celular: 'smartphone', funda: 'case',
};
const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'para', 'con', 'sin', 'y', 'o', 'en', 'por', 'tipo', 'marca', 'modelo', 'color', 'negro', 'negra', 'blanco', 'blanca', 'nuevo', 'nueva', 'pack', 'kit']);
const JUNK = /\b(logo|logotipo|icon|icono|diagram|diagrama|map|mapa|flag|bandera|coat of arms|escudo|signature|firma|poster|screenshot|captura|stamp|sello)\b/i;

const translate = (text: string): string => {
  let t = ' ' + strip(text) + ' ';
  for (const [es, en] of PHRASES) t = t.split(' ' + es + ' ').join(' ' + en + ' ');
  return t
    .split(' ')
    .filter(Boolean)
    .map((w) => WORDS[w] ?? w)
    .join(' ')
    .trim();
};

// Varias formas de buscar el mismo producto, de la más específica a la más general.
export function buildQueries(name: string, code = ''): string[] {
  const base = strip(name);
  if (!base) return [];
  const toks = base.split(' ').filter((w) => !STOP.has(w));
  const core = toks.filter((w) => !/\d/.test(w)); // sin medidas ni modelos (2mp, 500gb, 1080p)
  // La traducción se hace con el nombre completo (para reconocer frases como "fuente de poder") y después se quitan las palabras sueltas.
  const enAll = translate(base).split(' ').filter((w) => w && !STOP.has(w));
  const enCore = enAll.filter((w) => !/\d/.test(w));
  const list = [code.trim() ? `${toks.join(' ')} ${strip(code)}` : '', toks.join(' '), enAll.join(' '), enCore.join(' '), enCore.slice(0, 2).join(' '), core.slice(0, 2).join(' ')];
  const seen = new Set<string>();
  return list.map((q) => q.trim()).filter((q) => q.length >= 3 && !seen.has(q) && (seen.add(q), true));
}

type Cand = { url: string; title: string; text?: string; w?: number; h?: number; bonus: number };

const plain = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ');

const commons = async (q: string): Promise<Cand[]> => {
  const url =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=12' +
    `&gsrsearch=${encodeURIComponent(q + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiextmetadatafilter=ObjectName|ImageDescription|Categories&iiurlwidth=200`;
  const r = await withTimeout((signal) => fetch(url, { signal }));
  if (!r.ok) return [];
  const j = await r.json();
  type Meta = Record<string, { value?: string } | undefined>;
  const pages = Object.values(
    (j.query?.pages ?? {}) as Record<string, { title?: string; imageinfo?: { thumburl?: string; url?: string; mime?: string; width?: number; height?: number; extmetadata?: Meta }[] }>,
  );
  const out: Cand[] = [];
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (!info || !/^image\/(jpeg|png|webp)$/.test(info.mime ?? '')) continue;
    const u = info.thumburl || info.url;
    if (!u) continue;
    const m = info.extmetadata ?? {};
    const text = plain(`${m.ObjectName?.value ?? ''} ${m.ImageDescription?.value ?? ''} ${(m.Categories?.value ?? '').replace(/\|/g, ' ')}`);
    out.push({ url: u, title: (p.title ?? '').replace(/^File:/i, ''), text, w: info.width, h: info.height, bonus: 0 });
  }
  return out;
};

const wikipedia = async (lang: 'es' | 'en', q: string): Promise<Cand[]> => {
  const url =
    `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=6` +
    `&gsrsearch=${encodeURIComponent(q)}&prop=pageimages|extracts&piprop=thumbnail&pithumbsize=200&exintro=1&explaintext=1&exchars=220&exlimit=6`;
  const r = await withTimeout((signal) => fetch(url, { signal }));
  if (!r.ok) return [];
  const j = await r.json();
  const pages = Object.values((j.query?.pages ?? {}) as Record<string, { title?: string; extract?: string; thumbnail?: { source?: string; width?: number; height?: number } }>);
  return pages
    .filter((p) => p.thumbnail?.source && /\.(jpe?g|png|webp)(\?|$)/i.test(p.thumbnail.source))
    .map((p) => ({ url: p.thumbnail!.source!, title: p.title ?? '', text: p.extract ?? '', w: p.thumbnail!.width, h: p.thumbnail!.height, bonus: 0.03 }));
};

const OV_KEY = 'openverse-pause-until';
const openverse = async (q: string): Promise<Cand[]> => {
  try {
    if (Date.now() < Number(localStorage.getItem(OV_KEY) || 0)) return []; // pausa tras agotar las búsquedas gratis
  } catch {
    /* sin almacenamiento */
  }
  const r = await withTimeout((signal) => fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=10&mature=false`, { signal }));
  if (r.status === 429 || r.status === 401) {
    try {
      localStorage.setItem(OV_KEY, String(Date.now() + 60 * 60 * 1000));
    } catch {
      /* ignorar */
    }
    return [];
  }
  if (!r.ok) return [];
  const j = await r.json();
  return ((j.results ?? []) as { thumbnail?: string; url?: string; title?: string; width?: number; height?: number; tags?: { name?: string }[] }[])
    .map((x) => ({ url: x.thumbnail || x.url || '', title: x.title ?? '', text: (x.tags ?? []).map((t) => t.name ?? '').join(' '), w: x.width, h: x.height, bonus: -0.05 }))
    .filter((c) => c.url.startsWith('http'));
};

// Palabras clave del producto: cada grupo es una idea (en español y su equivalente en inglés); basta con que aparezca una de las dos formas.
function keyGroups(name: string): string[][] {
  let rest = ' ' + strip(name) + ' ';
  const groups: string[][] = [];
  for (const [es, en] of PHRASES) {
    if (rest.includes(' ' + es + ' ')) {
      groups.push([es, en]);
      rest = rest.split(' ' + es + ' ').join(' ');
    }
  }
  for (const w of rest.split(' ')) {
    if (!w || STOP.has(w) || /\d/.test(w) || w.length < 3) continue;
    const en = WORDS[w];
    groups.push(en ? [w, en] : [w]);
  }
  return groups;
}

const hay = (text: string) => ' ' + strip(text).replace(/-/g, ' ') + ' ';
const has = (h: string, v: string) => h.includes(` ${v} `) || h.includes(` ${v}s `) || h.includes(` ${v}es `);
const matched = (h: string, groups: string[][]) => groups.filter((g) => g.some((v) => has(h, v))).length;

// Relevancia mínima: "estricta" para poner la imagen sola; "amplia" para mostrar opciones que el técnico revisa a mano.
const STRICT = 0.6;
const LOOSE = 0.3;

const cache = new Map<string, { hits: ImageHit[]; confident: boolean }>();
export type ImageHit = { url: string; score: number };

// deep = true: todas las variantes del nombre y todas las fuentes (botón "Buscar imagen"), y devuelve también coincidencias aproximadas.
// deep = false: rápida y exigente, para guardar sin demora; solo devuelve coincidencias claras.
export async function searchProductImages(query: string, opts: { code?: string; max?: number; deep?: boolean } = {}): Promise<{ hits: ImageHit[]; confident: boolean }> {
  const { code = '', max = 6, deep = false } = opts;
  const queries = buildQueries(query, code).slice(0, deep ? 6 : 3);
  const groups = keyGroups(query);
  if (!queries.length || !groups.length) return { hits: [], confident: false };
  const key = `${deep ? 'd' : 'q'}|${max}|${queries.join('~')}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const jobs: Promise<Cand[]>[] = [];
  for (const q of queries) {
    jobs.push(commons(q).catch(() => []));
    jobs.push(wikipedia('en', q).catch(() => []));
    if (deep) jobs.push(wikipedia('es', q).catch(() => []));
  }
  let found = (await Promise.all(jobs)).flat();
  // Openverse solo si aún faltan opciones (tiene pocas búsquedas gratis).
  if (deep && found.length < max) found = found.concat(await openverse(queries.find((q) => /^[a-z0-9\s.+-]+$/.test(q)) ?? queries[0]).catch(() => []));

  // Modelos y medidas (2mp, 500gb, código): si aparecen en el texto del resultado, suben su puntuación.
  const models = [...strip(query).split(' '), ...strip(code).split(' ')].filter((w) => w.length >= 3 && /\d/.test(w));
  const score = (c: Cand) => {
    const inTitle = matched(hay(c.title), groups) / groups.length;
    const full = hay(`${c.title} ${c.text ?? ''}`);
    const inText = (0.9 * matched(full, groups)) / groups.length;
    const modelBonus = models.some((m) => full.includes(m)) ? 0.2 : 0;
    return Math.max(inTitle, inText) + modelBonus + c.bonus;
  };
  const floor = deep ? LOOSE : STRICT;
  const seen = new Set<string>();
  const ranked = found
    .filter((c) => !JUNK.test(c.title) && (!c.w || !c.h || Math.min(c.w, c.h) >= 120 || c.bonus > 0))
    .filter((c) => (seen.has(c.url) ? false : (seen.add(c.url), true)))
    .map((c) => ({ url: c.url, score: score(c) }))
    .filter((x) => x.score >= floor)
    .sort((a, b) => b.score - a.score)
    .slice(0, max);
  const result = { hits: ranked, confident: !!ranked.length && ranked[0].score >= STRICT };
  if (ranked.length) cache.set(key, result);
  return result;
}

// Versión simple: solo las direcciones de las imágenes (en modo rápido son únicamente coincidencias claras).
export async function findProductImages(query: string, opts: { code?: string; max?: number; deep?: boolean } = {}): Promise<string[]> {
  return (await searchProductImages(query, opts)).hits.map((h) => h.url);
}

// Reduce a un cuadrado máximo de 160 px (JPEG): las miniaturas se ven a ~60 px, así que queda nítida y muy liviana en la base de datos.
async function shrink(bitmap: ImageBitmap, side = 160): Promise<string> {
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.72);
}

// Descarga la imagen y la guarda reducida (no depende de que el enlace siga vivo). Si el navegador no deja leerla, se guarda el enlace.
export async function toStoredImage(url: string): Promise<string> {
  if (url.startsWith('data:')) return url;
  try {
    const blob = await withTimeout(async (signal) => {
      const r = await fetch(url, { signal });
      if (!r.ok) throw new Error('imagen no disponible');
      return r.blob();
    });
    return await shrink(await createImageBitmap(blob));
  } catch {
    return url;
  }
}

export async function fileToStoredImage(file: File): Promise<string> {
  return shrink(await createImageBitmap(file));
}
