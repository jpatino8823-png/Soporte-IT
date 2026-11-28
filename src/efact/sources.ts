import { useCallback, useEffect, useMemo, useState } from 'react';
import { client, type Equipment, type FeCliente, type FeProducto, type Ticket } from '../data';
import { useProducts } from '../productsStore';
import { useServices } from '../services';
import type { Tasa } from './itbms';

// Fuentes del comprobante auxiliar: leen en vivo lo que el técnico ya tiene en la app.
//  · Productos: el catálogo del módulo "Productos" (precio sin ITBMS) + los agregados solo para facturar.
//  · Clientes: los de las solicitudes (con cuenta y directos), los del inventario, las cuentas registradas y los agregados solo para facturar.
// Lo que el técnico agregue en esos módulos aparece solo aquí. Los datos fiscales (RUC, tipo de receptor, tasa de ITBMS) se guardan
// en FeCliente / FeProducto, que se crean al facturar o al editarlos en las pestañas Clientes y Productos.

export type EKind = 'APP' | 'DIRECTO' | 'INVENTARIO' | 'FISCAL';
export const KIND_LABEL: Record<EKind, string> = { APP: 'Con cuenta', DIRECTO: 'Directo', INVENTARIO: 'Inventario', FISCAL: 'Solo facturación' };

export type EClient = { key: string; name: string; phone: string; email: string; address: string; kind: EKind; last: string; fe?: FeCliente };
export type EProd = { key: string; name: string; code: string; price: number; tasa: Tasa; src: 'CATALOGO' | 'FISCAL' | 'SERVICIO'; fe?: FeProducto };

export const DEFAULT_TASA: Tasa = 'ITBMS_7';

const norm = (s?: string | null) => (s ?? '').trim().toLowerCase();
const digits = (s?: string | null) => (s ?? '').replace(/\D/g, '');
export const validEmail = (s?: string | null) => /^\S+@\S+\.\S+$/.test((s ?? '').trim());
const keyOf = (name: string, email?: string | null, phone?: string | null) =>
  (email ?? '').trim() ? `e:${(email ?? '').trim().toLowerCase()}` : `n:${norm(name)}|${digits(phone)}`;

type Account = { name: string; email: string };

export function useFeData(tickets: Ticket[]) {
  const catalog = useProducts();
  const serviceList = useServices();
  const [feClients, setFeClients] = useState<FeCliente[]>([]);
  const [feProducts, setFeProducts] = useState<FeProducto[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);

  useEffect(() => {
    const subs = [
      client.models.FeCliente.observeQuery().subscribe({ next: ({ items }) => setFeClients([...items]), error: (e: unknown) => console.warn('Comprobante auxiliar: clientes', e) }),
      client.models.FeProducto.observeQuery().subscribe({ next: ({ items }) => setFeProducts([...items]), error: (e: unknown) => console.warn('Comprobante auxiliar: productos', e) }),
      client.models.Equipment.observeQuery().subscribe({ next: ({ items }) => setEquipment([...items]), error: (e: unknown) => console.info('Comprobante auxiliar: inventario', e) }),
    ];
    return () => subs.forEach((s) => s.unsubscribe());
  }, []);

  // Cuentas registradas en la app (necesita internet): clientes que aún no tienen solicitudes.
  const loadAccounts = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      const res = await client.queries.listClients();
      const body = JSON.parse(String(res.data ?? '{}')) as { ok?: boolean; clients?: { name?: string; email?: string; isTech?: boolean }[] };
      if (body.ok) setAccounts((body.clients ?? []).filter((c) => !c.isTech && (c.name ?? '').trim()).map((c) => ({ name: (c.name ?? '').trim(), email: c.email ?? '' })));
    } catch {
      /* sin conexión o sin permiso: se usan los demás clientes */
    }
  }, []);
  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const clients = useMemo<EClient[]>(() => {
    const map = new Map<string, EClient>();
    const add = (r: { name?: string | null; phone?: string | null; email?: string | null; address?: string | null; at?: string | null; kind: EKind; fe?: FeCliente }) => {
      const name = (r.name ?? '').trim();
      if (!name) return;
      const key = keyOf(name, r.email, r.phone);
      const at = r.at ?? '';
      const cur = map.get(key);
      if (!cur) {
        map.set(key, { key, name, phone: r.phone ?? '', email: (r.email ?? '').trim(), address: r.address ?? '', kind: r.kind, last: at, fe: r.fe });
        return;
      }
      if (r.kind === 'APP') cur.kind = 'APP';
      if (at > cur.last) {
        cur.last = at;
        cur.name = name;
        cur.phone = r.phone || cur.phone;
        cur.email = (r.email ?? '').trim() || cur.email;
        cur.address = r.address || cur.address;
      } else {
        cur.phone ||= r.phone ?? '';
        cur.email ||= (r.email ?? '').trim();
        cur.address ||= r.address ?? '';
      }
    };
    tickets.forEach((t) => add({ name: t.clientName, phone: t.clientPhone, email: t.clientEmail, address: t.address, at: t.createdAt, kind: t.walkIn ? 'DIRECTO' : 'APP' }));
    equipment.forEach((e) => add({ name: e.clientName, phone: e.clientPhone, email: e.clientEmail, address: e.address, at: e.createdAt, kind: 'INVENTARIO' }));
    accounts.forEach((a) => add({ name: a.name, email: a.email, kind: 'APP' }));

    // Datos fiscales ya guardados: se unen al cliente (por correo, o por nombre y teléfono; si no, solo por nombre).
    for (const fe of feClients) {
      const key = keyOf(fe.nombre, fe.correo, fe.telefono);
      let target = map.get(key);
      if (!target) {
        const sameName = [...map.values()].filter((c) => norm(c.name) === norm(fe.nombre));
        if (sameName.length === 1) target = sameName[0];
      }
      if (target && !target.fe) {
        target.fe = fe;
        continue;
      }
      map.set(`f:${fe.id}`, { key: `f:${fe.id}`, name: fe.nombre, phone: fe.telefono ?? '', email: fe.correo ?? '', address: fe.direccion ?? '', kind: 'FISCAL', last: fe.createdAt ?? '', fe });
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [tickets, equipment, accounts, feClients]);

  const products = useMemo<EProd[]>(() => {
    const out = new Map<string, EProd>();
    const fe = new Map<string, FeProducto>();
    for (const p of feProducts) if (p.activo !== false) fe.set(norm(p.descripcion), p);
    for (const p of catalog.products) {
      const f = fe.get(norm(p.name));
      out.set(norm(p.name), { key: `c:${p.id}`, name: p.name, code: p.code || f?.codigo || '', price: p.price, tasa: (f?.tasaItbms ?? DEFAULT_TASA) as Tasa, src: 'CATALOGO', fe: f });
      fe.delete(norm(p.name));
    }
    for (const [n, f] of fe) out.set(n, { key: `f:${f.id}`, name: f.descripcion, code: f.codigo, price: f.precio, tasa: (f.tasaItbms ?? DEFAULT_TASA) as Tasa, src: 'FISCAL', fe: f });
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [catalog.products, feProducts]);

  // Servicios con precio que ya existen en la app (los fijos y los que agregó el técnico). La tasa de ITBMS es la de un producto
  // con el mismo nombre si lo hay; si no, 7 % (se puede cambiar en cada línea de la factura).
  const services = useMemo<EProd[]>(() => {
    const byName = new Map<string, FeProducto>();
    for (const p of feProducts) if (p.activo !== false) byName.set(norm(p.descripcion), p);
    return serviceList.services.map((s) => {
      const f = byName.get(norm(s.label));
      return { key: `s:${s.id}`, name: s.label, code: f?.codigo ?? '', price: s.price, tasa: (f?.tasaItbms ?? DEFAULT_TASA) as Tasa, src: 'SERVICIO' as const, fe: f };
    });
  }, [serviceList.services, feProducts]);

  return { clients, products, services, productsLoaded: catalog.loaded, reloadAccounts: loadAccounts };
}

export type FeData = ReturnType<typeof useFeData>;
