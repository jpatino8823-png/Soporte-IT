import { useEffect, useSyncExternalStore } from 'react';
import { client, type Product, type ServiceItem } from './data';

// Catálogo de productos con precio que agrega el técnico.
// Los productos pueden estar guardados en dos lugares y aquí se leen los dos, para que ninguno se pierda:
//  · tabla Product (si el backend ya la tiene publicada), y
//  · tabla ServiceItem, marcados con icon = "prod|código|unidad|imagen" (la lista de servicios los ignora).
// Los nuevos se guardan en ServiceItem (ahí cabe la imagen del producto). Los que ya estaban en Product se siguen leyendo y editando;
// si a uno de ellos se le agrega una imagen, se pasa a ServiceItem. Una sola suscripción compartida por todas las pantallas.

type Src = 'product' | 'service';
export type ProductRow = { id: string; name: string; price: number; code: string; unit: string; image: string; src: Src };
type Snapshot = { products: ProductRow[]; loaded: boolean; failed: boolean; unavailable: boolean };

let snapshot: Snapshot = { products: [], loaded: false, failed: false, unavailable: false };
let fromProduct: ProductRow[] = [];
let fromService: ProductRow[] = [];
let ready = { product: false, service: false };
let errors = { product: false, service: false };
const listeners = new Set<() => void>();
let subs: { unsubscribe: () => void }[] = [];
let users = 0;

// Los modelos pueden no existir si el backend publicado es más viejo: se usan solo los que haya.
const productModel = () => client.models.Product as typeof client.models.Product | undefined;
const serviceModel = () => client.models.ServiceItem as typeof client.models.ServiceItem | undefined;

const MARK = 'prod|';
const encode = (code?: string, unit?: string, image?: string) =>
  `${MARK}${(code ?? '').replace(/\|/g, ' ')}|${(unit ?? '').replace(/\|/g, ' ')}|${image ?? ''}`;
const isProductRow = (i: ServiceItem) => (i.icon ?? '').startsWith(MARK);
const norm = (s: string) => s.trim().toLowerCase();
const UNAVAILABLE = 'El catálogo de productos no está disponible en este momento.';

const rebuild = () => {
  // Si un mismo producto está en las dos tablas, se muestra una sola vez (gana el más nuevo: el de ServiceItem).
  const seen = new Set<string>();
  const products = [...fromService, ...fromProduct]
    .filter((p) => (seen.has(norm(p.name)) ? false : (seen.add(norm(p.name)), true)))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const pm = !!productModel();
  const sm = !!serviceModel();
  const waiting = (pm && !ready.product && !errors.product) || (sm && !ready.service && !errors.service);
  const bothFailed = (!pm || errors.product) && (!sm || errors.service);
  snapshot = { products, loaded: !waiting, failed: bothFailed, unavailable: !pm && !sm };
  listeners.forEach((l) => l());
};

const start = () => {
  if (subs.length) return;
  ready = { product: false, service: false };
  errors = { product: false, service: false };
  const pm = productModel();
  const sm = serviceModel();
  if (!pm && !sm) {
    rebuild();
    return;
  }
  if (pm) {
    subs.push(
      pm.observeQuery().subscribe({
        next: ({ items }: { items: Product[] }) => {
          ready.product = true;
          errors.product = false;
          fromProduct = items.map((p) => ({ id: p.id, name: p.name, price: Number(p.price) || 0, code: p.code ?? '', unit: p.unit ?? '', image: '', src: 'product' as const }));
          rebuild();
        },
        error: (e: unknown) => {
          console.warn('No se pudo leer la tabla Product', e);
          errors.product = true;
          rebuild();
        },
      }),
    );
  }
  if (sm) {
    subs.push(
      sm.observeQuery().subscribe({
        next: ({ items }: { items: ServiceItem[] }) => {
          ready.service = true;
          errors.service = false;
          fromService = items.filter(isProductRow).map((p) => {
            const [, code = '', unit = '', ...rest] = (p.icon ?? '').split('|');
            return { id: p.id, name: p.name, price: Number(p.price) || 0, code, unit, image: rest.join('|'), src: 'service' as const };
          });
          rebuild();
        },
        error: (e: unknown) => {
          console.warn('No se pudieron leer los productos guardados como servicios', e);
          errors.service = true;
          rebuild();
        },
      }),
    );
  }
};
const stop = () => {
  subs.forEach((s) => s.unsubscribe());
  subs = [];
};

export function useProducts(): Snapshot {
  useEffect(() => {
    users += 1;
    start();
    return () => {
      users -= 1;
      if (users === 0) stop();
    };
  }, []);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
    () => snapshot,
  );
}

type Draft = { name: string; price: number; code?: string; unit?: string; image?: string };
const clean = (d: Draft, ignoreId?: string) => {
  const name = d.name.trim();
  if (!name) throw new Error('Escribe el nombre del producto.');
  if (!Number.isFinite(d.price) || d.price < 0) throw new Error('El precio no es válido.');
  if (snapshot.products.some((p) => p.id !== ignoreId && norm(p.name) === norm(name))) throw new Error('Ya hay un producto con ese nombre.');
  return { name, price: Math.round(d.price * 100) / 100, code: d.code?.trim() || undefined, unit: d.unit?.trim() || undefined, image: d.image || '' };
};
const check = (errs?: readonly { message: string }[]) => {
  if (errs?.length) throw new Error(errs[0].message);
};

type Clean = ReturnType<typeof clean>;
const serviceRow = (c: Clean) => ({ name: c.name, price: c.price, icon: encode(c.code, c.unit, c.image) });

export async function addProduct(d: Draft): Promise<void> {
  const c = clean(d);
  const sm = serviceModel();
  if (sm) return check((await sm.create(serviceRow(c))).errors);
  const pm = productModel();
  if (!pm) throw new Error(UNAVAILABLE);
  check((await pm.create({ name: c.name, price: c.price, code: c.code, unit: c.unit })).errors);
}

// Se edita en la tabla donde el producto ya está guardado, para no duplicarlo ni perderlo.
// Un producto viejo (tabla Product) al que se le pone imagen se pasa a ServiceItem: primero se crea el nuevo y solo después se borra el viejo.
export async function updateProduct(id: string, d: Draft): Promise<void> {
  const c = clean(d, id);
  const cur = snapshot.products.find((p) => p.id === id);
  const sm = serviceModel();
  if (cur?.src === 'service') {
    if (!sm) throw new Error(UNAVAILABLE);
    return check((await sm.update({ id, ...serviceRow(c) })).errors);
  }
  const pm = productModel();
  if (!pm) throw new Error(UNAVAILABLE);
  if (c.image && sm) {
    check((await sm.create(serviceRow(c))).errors);
    check((await pm.delete({ id })).errors);
    return;
  }
  check((await pm.update({ id, name: c.name, price: c.price, code: c.code, unit: c.unit })).errors);
}

export async function removeProduct(id: string): Promise<void> {
  const cur = snapshot.products.find((p) => p.id === id);
  const m = cur?.src === 'service' ? serviceModel() : productModel();
  if (!m) throw new Error(UNAVAILABLE);
  check((await m.delete({ id })).errors);
}
