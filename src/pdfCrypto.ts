// Protección de PDF: cifrado estándar AES-128 (AESV2, PDF 1.6) con contraseña de usuario vacía (cualquiera lo abre)
// y permisos que BLOQUEAN modificar, anotar, llenar formularios y reorganizar páginas. Se permite imprimir y copiar.
// La contraseña de propietario es aleatoria y no se guarda: nadie puede volver a darle permisos desde el archivo.
// Sin dependencias: MD5, RC4 y AES-128-CBC están implementados aquí.

// ---------- MD5 ----------
const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11,
  16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);

export function md5(msg: Uint8Array): Uint8Array {
  const len = msg.length;
  const total = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, (len * 8) >>> 0, true);
  dv.setUint32(total - 4, Math.floor(len / 0x20000000), true);
  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const M = new Uint32Array(16);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) M[i] = dv.getUint32(off + i * 4, true);
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + MD5_K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + ((F << MD5_S[i]) | (F >>> (32 - MD5_S[i])))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }
  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, a0, true);
  ov.setUint32(4, b0, true);
  ov.setUint32(8, c0, true);
  ov.setUint32(12, d0, true);
  return out;
}

// ---------- RC4 (solo para calcular las entradas O y U del diccionario de cifrado) ----------
export function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = new Uint8Array(data.length);
  let a = 0;
  let b = 0;
  for (let k = 0; k < data.length; k++) {
    a = (a + 1) & 255;
    b = (b + s[a]) & 255;
    [s[a], s[b]] = [s[b], s[a]];
    out[k] = data[k] ^ s[(s[a] + s[b]) & 255];
  }
  return out;
}

// ---------- AES-128 en modo CBC con relleno PKCS#7 ----------
const SBOX = new Uint8Array(256);
(() => {
  let p = 1;
  let q = 1;
  const rotl8 = (x: number, n: number) => ((x << n) | (x >> (8 - n))) & 0xff;
  do {
    p = (p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0)) & 0xff; // p * 3
    q = (q ^ (q << 1)) & 0xff; // q / 3
    q = (q ^ (q << 2)) & 0xff;
    q = (q ^ (q << 4)) & 0xff;
    if (q & 0x80) q ^= 0x09;
    SBOX[p] = (q ^ rotl8(q, 1) ^ rotl8(q, 2) ^ rotl8(q, 3) ^ rotl8(q, 4) ^ 0x63) & 0xff;
  } while (p !== 1);
  SBOX[0] = 0x63;
})();

function expandKey(key: Uint8Array): Uint8Array {
  const w = new Uint8Array(176);
  w.set(key);
  let rcon = 1;
  for (let i = 16; i < 176; i += 4) {
    let t0 = w[i - 4];
    let t1 = w[i - 3];
    let t2 = w[i - 2];
    let t3 = w[i - 1];
    if (i % 16 === 0) {
      [t0, t1, t2, t3] = [SBOX[t1] ^ rcon, SBOX[t2], SBOX[t3], SBOX[t0]];
      rcon = ((rcon << 1) ^ (rcon & 0x80 ? 0x11b : 0)) & 0xff;
    }
    w[i] = w[i - 16] ^ t0;
    w[i + 1] = w[i - 15] ^ t1;
    w[i + 2] = w[i - 14] ^ t2;
    w[i + 3] = w[i - 13] ^ t3;
  }
  return w;
}

const xtime = (x: number) => ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 0xff;

function encryptBlock(w: Uint8Array, s: Uint8Array) {
  const t = new Uint8Array(16);
  for (let i = 0; i < 16; i++) s[i] ^= w[i];
  for (let round = 1; round <= 10; round++) {
    for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
    // ShiftRows (estado en orden de columnas: s[4*col + fila])
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) t[4 * c + r] = s[4 * ((c + r) % 4) + r];
    if (round < 10) {
      for (let c = 0; c < 4; c++) {
        const a0 = t[4 * c];
        const a1 = t[4 * c + 1];
        const a2 = t[4 * c + 2];
        const a3 = t[4 * c + 3];
        s[4 * c] = xtime(a0) ^ (xtime(a1) ^ a1) ^ a2 ^ a3;
        s[4 * c + 1] = a0 ^ xtime(a1) ^ (xtime(a2) ^ a2) ^ a3;
        s[4 * c + 2] = a0 ^ a1 ^ xtime(a2) ^ (xtime(a3) ^ a3);
        s[4 * c + 3] = (xtime(a0) ^ a0) ^ a1 ^ a2 ^ xtime(a3);
      }
    } else {
      s.set(t);
    }
    for (let i = 0; i < 16; i++) s[i] ^= w[round * 16 + i];
  }
}

export function aes128cbc(key: Uint8Array, iv: Uint8Array, data: Uint8Array): Uint8Array {
  const w = expandKey(key);
  const pad = 16 - (data.length % 16);
  const out = new Uint8Array(data.length + pad);
  out.set(data);
  out.fill(pad, data.length);
  let prev = iv;
  const block = new Uint8Array(16);
  for (let off = 0; off < out.length; off += 16) {
    for (let i = 0; i < 16; i++) block[i] = out[off + i] ^ prev[i];
    encryptBlock(w, block);
    out.set(block, off);
    prev = out.subarray(off, off + 16);
  }
  return out;
}

// ---------- Cifrado estándar de PDF ----------
const PAD = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08, 0x2e, 0x2e, 0x00, 0xb6, 0xd0,
  0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

// Permitido: imprimir (bit 3), copiar (5), accesibilidad (10) e impresión de alta calidad (12).
// Bloqueado: modificar (4), anotar (6), llenar formularios (9) y ensamblar páginas (11).
export const PDF_PERMISSIONS = (0xfffff0c0 | 0x4 | 0x10 | 0x200 | 0x800) | 0;

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
const hex = (u: Uint8Array) => Array.from(u, (b) => b.toString(16).padStart(2, '0')).join('');
const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const xorKey = (key: Uint8Array, i: number) => key.map((b) => b ^ i);

export type PdfEncryption = {
  /** Contenido del diccionario /Encrypt (sin los << >>). */
  dict: string;
  /** Valor para /ID [<id> <id>] en el trailer (hexadecimal). */
  idHex: string;
  /** Cifra los bytes de un stream del objeto `num`; devuelve IV + datos cifrados. */
  encrypt: (num: number, data: Uint8Array) => Uint8Array;
};

export function createEncryption(P = PDF_PERMISSIONS): PdfEncryption {
  const id = rnd(16);
  const owner = rnd(32); // contraseña de propietario aleatoria; nunca se guarda

  // Algoritmo 3: entrada O
  let h = md5(owner);
  for (let i = 0; i < 50; i++) h = md5(h);
  const okey = h.slice(0, 16);
  let o = rc4(okey, PAD); // contraseña de usuario vacía = relleno estándar
  for (let i = 1; i <= 19; i++) o = rc4(xorKey(okey, i), o);

  // Algoritmo 2: clave de cifrado
  const pBytes = new Uint8Array([P & 255, (P >> 8) & 255, (P >> 16) & 255, (P >>> 24) & 255]);
  let k = md5(concat(PAD, o, pBytes, id));
  for (let i = 0; i < 50; i++) k = md5(k.slice(0, 16));
  const key = k.slice(0, 16);

  // Algoritmo 5: entrada U
  let u = rc4(key, md5(concat(PAD, id)));
  for (let i = 1; i <= 19; i++) u = rc4(xorKey(key, i), u);
  const U = concat(u, rnd(16));

  return {
    dict:
      `/Filter /Standard /V 4 /R 4 /Length 128 /CF << /StdCF << /AuthEvent /DocOpen /CFM /AESV2 /Length 16 >> >> ` +
      `/StmF /StdCF /StrF /StdCF /O <${hex(o)}> /U <${hex(U)}> /P ${P}`,
    idHex: hex(id),
    encrypt: (num, data) => {
      const objKey = md5(
        concat(key, new Uint8Array([num & 255, (num >> 8) & 255, (num >> 16) & 255, 0, 0, 0x73, 0x41, 0x6c, 0x54])),
      ).slice(0, 16);
      const iv = rnd(16);
      return concat(iv, aes128cbc(objKey, iv, data));
    },
  };
}
