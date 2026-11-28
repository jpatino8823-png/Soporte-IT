// Compatibilidad con navegadores más viejos, como Chrome 92 en iPad (en iPad/iPhone todos los navegadores usan el motor
// de Safari, así que depende de la versión de iPadOS: iPadOS 14 o 15). Se carga PRIMERO en main.tsx.
// Solo agrega lo que falta; en navegadores nuevos no hace nada.

const g = globalThis as unknown as Record<string, unknown>;

// crypto.randomUUID (Safari 15.4+): identifica fotos y registros guardados sin conexión.
if (typeof crypto !== 'undefined' && typeof crypto.randomUUID !== 'function') {
  (crypto as unknown as { randomUUID: () => string }).randomUUID = () => {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
}

// createImageBitmap (Safari 15+): reduce las fotos antes de subirlas. Se devuelve la propia imagen, que también se puede dibujar en un canvas.
if (typeof g.createImageBitmap !== 'function') {
  g.createImageBitmap = (src: Blob) =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(src);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        (img as unknown as { close: () => void }).close = () => undefined;
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('No se pudo leer la imagen.'));
      };
      img.src = url;
    });
}

// structuredClone (Safari 15.4+)
if (typeof g.structuredClone !== 'function') {
  g.structuredClone = (v: unknown) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
}

// Object.hasOwn (Safari 15.4+)
if (!('hasOwn' in Object)) {
  (Object as unknown as { hasOwn: (o: object, k: PropertyKey) => boolean }).hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
}

// Array/String .at() y Array .findLast() / .findLastIndex() (Safari 15.4+)
const define = (proto: object, name: string, fn: unknown) => {
  if (!(name in proto)) Object.defineProperty(proto, name, { value: fn, writable: true, configurable: true });
};
const at = function (this: ArrayLike<unknown> | string, n: number) {
  const i = Math.trunc(n) || 0;
  const k = i < 0 ? this.length + i : i;
  return k < 0 || k >= this.length ? undefined : this[k];
};
define(Array.prototype, 'at', at);
define(String.prototype, 'at', at);
define(Array.prototype, 'findLast', function (this: unknown[], f: (v: unknown, i: number, a: unknown[]) => boolean) {
  for (let i = this.length - 1; i >= 0; i--) if (f(this[i], i, this)) return this[i];
  return undefined;
});
define(Array.prototype, 'findLastIndex', function (this: unknown[], f: (v: unknown, i: number, a: unknown[]) => boolean) {
  for (let i = this.length - 1; i >= 0; i--) if (f(this[i], i, this)) return i;
  return -1;
});

// AbortSignal.timeout (Safari 16+)
if (typeof AbortSignal !== 'undefined' && typeof (AbortSignal as unknown as { timeout?: unknown }).timeout !== 'function') {
  (AbortSignal as unknown as { timeout: (ms: number) => AbortSignal }).timeout = (ms) => {
    const c = new AbortController();
    window.setTimeout(() => c.abort(), ms);
    return c.signal;
  };
}

// ---- Safari 12 (iPad Air 1: iPadOS 12.5) ----

// Promise.allSettled (Safari 13+)
if (typeof Promise.allSettled !== 'function') {
  (Promise as unknown as { allSettled: (a: Iterable<unknown>) => Promise<unknown[]> }).allSettled = (items) =>
    Promise.all(
      Array.from(items, (p) =>
        Promise.resolve(p).then(
          (value) => ({ status: 'fulfilled', value }),
          (reason) => ({ status: 'rejected', reason }),
        ),
      ),
    );
}

// String.prototype.replaceAll / matchAll (Safari 13.1 / 13+)
define(String.prototype, 'replaceAll', function (this: string, find: string | RegExp, rep: string | ((...a: string[]) => string)) {
  if (find instanceof RegExp) return this.replace(find.global ? find : new RegExp(find.source, `${find.flags}g`), rep as string);
  return this.split(String(find)).join(typeof rep === 'function' ? (rep as (...a: string[]) => string)(String(find)) : rep);
});
define(String.prototype, 'matchAll', function (this: string, re: RegExp) {
  const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  const out: RegExpExecArray[] = [];
  let m: RegExpExecArray | null;
  while ((m = rx.exec(this))) {
    out.push(m);
    if (m[0] === '') rx.lastIndex++;
  }
  return out[Symbol.iterator]();
});

// Blob.arrayBuffer() / text() (Safari 14+): las usan la subida de fotos y la lectura de archivos
define(Blob.prototype, 'arrayBuffer', function (this: Blob) {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(this);
  });
});
define(Blob.prototype, 'text', function (this: Blob) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(this);
  });
});

// matchMedia(...).addEventListener (Safari 14+; antes solo addListener)
if (typeof window !== 'undefined' && window.matchMedia) {
  const mql = window.matchMedia('all');
  if (!mql.addEventListener) {
    const proto = Object.getPrototypeOf(mql) as MediaQueryList;
    (proto as unknown as Record<string, unknown>).addEventListener = function (this: MediaQueryList, _t: string, cb: (e: MediaQueryListEvent) => void) {
      this.addListener(cb);
    };
    (proto as unknown as Record<string, unknown>).removeEventListener = function (this: MediaQueryList, _t: string, cb: (e: MediaQueryListEvent) => void) {
      this.removeListener(cb);
    };
  }
}

// ResizeObserver (Safari 13.1+): versión mínima para que las pantallas no fallen (no avisa cambios de tamaño)
if (typeof g.ResizeObserver !== 'function') {
  g.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// "gap" en filas flex (Safari 14.1+): si no existe, se marca la página para usar márgenes (ver styles.css)
if (typeof document !== 'undefined') {
  const f = document.createElement('div');
  f.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
  f.appendChild(document.createElement('div'));
  f.appendChild(document.createElement('div'));
  document.documentElement.appendChild(f);
  if (f.scrollHeight !== 1) document.documentElement.classList.add('no-flex-gap'); // sin soporte de gap
  document.documentElement.removeChild(f);
}

export {};
