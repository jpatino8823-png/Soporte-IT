import { useEffect, useSyncExternalStore } from 'react';
import { QUOTE_PRESETS } from './config';
import { client, type ServiceItem } from './data';

// Lista de servicios con precio: los fijos de config.ts (QUOTE_PRESETS) + los que el técnico agrega (modelo ServiceItem).
// Una sola suscripción compartida por todas las pantallas (cotizar, facturar y el módulo Facturación).

export type Service = { id: string; icon: string; label: string; price: number; builtin: boolean };

const builtins: Service[] = QUOTE_PRESETS.map((p) => ({ ...p, builtin: true }));
type Snapshot = { services: Service[]; loaded: boolean };
let snapshot: Snapshot = { services: builtins, loaded: false };
const listeners = new Set<() => void>();
let sub: { unsubscribe: () => void } | null = null;
let users = 0;

const publish = (custom: ServiceItem[]) => {
  const extra: Service[] = custom
    .filter((c) => !(c.icon ?? '').startsWith('prod|')) // las filas "prod|…" son productos (módulo Productos)
    .map((c) => ({ id: c.id, icon: c.icon || '🛠️', label: c.name, price: Number(c.price) || 0, builtin: false }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
  snapshot = { services: [...builtins, ...extra], loaded: true };
  listeners.forEach((l) => l());
};

const start = () => {
  if (sub) return;
  sub = client.models.ServiceItem.observeQuery().subscribe({
    next: ({ items }: { items: ServiceItem[] }) => publish(items),
    error: (e: unknown) => console.warn('No se pudo leer la lista de servicios', e),
  });
};
const stop = () => {
  sub?.unsubscribe();
  sub = null;
};

export function useServices(): Snapshot {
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

const norm = (s: string) => s.trim().toLowerCase();
export const serviceExists = (label: string, list: Service[] = snapshot.services) => list.some((s) => norm(s.label) === norm(label));

export async function addService(label: string, price: number, icon?: string): Promise<void> {
  const name = label.trim();
  if (!name) throw new Error('Escribe el nombre del servicio.');
  if (!(price >= 0)) throw new Error('El precio no es válido.');
  if (serviceExists(name)) throw new Error('Ese servicio ya está en la lista.');
  const { errors } = await client.models.ServiceItem.create({ name, price, icon: icon?.trim() || undefined });
  if (errors?.length) throw new Error(errors[0].message);
}

export async function updateService(id: string, patch: { name: string; price: number; icon?: string }): Promise<void> {
  const name = patch.name.trim();
  if (!name) throw new Error('Escribe el nombre del servicio.');
  if (!(patch.price >= 0)) throw new Error('El precio no es válido.');
  if (snapshot.services.some((s) => s.id !== id && norm(s.label) === norm(name))) throw new Error('Ya hay otro servicio con ese nombre.');
  const { errors } = await client.models.ServiceItem.update({ id, name, price: patch.price, icon: patch.icon?.trim() || undefined });
  if (errors?.length) throw new Error(errors[0].message);
}

export async function removeService(id: string): Promise<void> {
  const { errors } = await client.models.ServiceItem.delete({ id });
  if (errors?.length) throw new Error(errors[0].message);
}
