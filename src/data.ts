import { generateClient } from './local/data';
import type { Schema } from './local/schema';
import { wrapClient } from './offline';

// Cliente de datos con modo sin conexión: guarda lo último visto y pone en cola los cambios hechos sin internet.
export const client = wrapClient(generateClient<Schema>());

export type Ticket = Schema['Ticket']['type'];
export type Comment = Schema['Comment']['type'];
export type InternalNote = Schema['InternalNote']['type'];
export type Quote = Schema['Quote']['type'];
export type QuoteResponse = Schema['QuoteResponse']['type'];

export type Invoice = Schema['Invoice']['type'];
export type ServiceItem = Schema['ServiceItem']['type'];
export type Product = Schema['Product']['type'];
export type RemoteAccess = Schema['RemoteAccess']['type'];
export type Photo = Schema['Photo']['type'];
export type Notice = Schema['Notice']['type'];
export type ServiceSignature = Schema['ServiceSignature']['type'];
export type Preinspection = Schema['Preinspection']['type'];
export type Equipment = Schema['Equipment']['type'];
export type EquipmentPhoto = Schema['EquipmentPhoto']['type'];
export type GuestQuote = Schema['GuestQuote']['type'];
export type ChatMessage = Schema['ChatMessage']['type'];
export type ChatArchive = Schema['ChatArchive']['type'];
export type WorkOrder = Schema['WorkOrder']['type'];
export type DailyIncome = Schema['DailyIncome']['type'];
export type FeEmpresa = Schema['FeEmpresa']['type'];
export type FeCliente = Schema['FeCliente']['type'];
export type FeProducto = Schema['FeProducto']['type'];
export type FeFactura = Schema['FeFactura']['type'];
export type FeFacturaItem = Schema['FeFacturaItem']['type'];
export type BankAccountRow = Schema['BankAccount']['type'];

export type QuoteItem = { description: string; qty: number; unitPrice: number };

export type Me = { name: string; email: string; isTech: boolean };

export const parseItems = (raw: unknown): QuoteItem[] => {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(v) ? (v as QuoteItem[]) : [];
  } catch {
    return [];
  }
};

export const parseList = (raw: unknown): string[] => {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
};

export const byCreated = <T extends { createdAt?: string | null }>(a: T, b: T) =>
  (a.createdAt ?? '').localeCompare(b.createdAt ?? '');
