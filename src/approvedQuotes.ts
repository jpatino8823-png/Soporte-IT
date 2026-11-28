import type { Invoice, Quote, QuoteResponse, Ticket } from './data';

// Cotizaciones aprobadas (aceptadas por el cliente) que se pueden facturar.
export type ApprovedQuote = {
  quote: Quote;
  ticket?: Ticket;
  payment: string; // forma de pago que eligió el cliente, ya en el nombre que usa la factura
  invoiced: boolean; // la solicitud ya tiene al menos una factura
};

const PAYMENT: Record<string, string> = { ACH: 'Transferencia', KUARA: 'Kuara', EFECTIVO: 'Efectivo' };

// Una cotización cuenta como aprobada si la ÚLTIMA respuesta del cliente es "ACEPTADA".
export function buildApproved(quotes: Quote[], responses: QuoteResponse[], invoices: Invoice[], tickets: Ticket[]): ApprovedQuote[] {
  const lastResp = new Map<string, QuoteResponse>();
  for (const r of responses) {
    const cur = lastResp.get(r.quoteId);
    if (!cur || (r.createdAt ?? '') >= (cur.createdAt ?? '')) lastResp.set(r.quoteId, r);
  }
  const byTicket = new Map(tickets.map((t) => [t.id, t]));
  const invoiced = new Set(invoices.map((i) => i.ticketId));
  return quotes
    .filter((q) => lastResp.get(q.id)?.decision === 'ACEPTADA')
    .map((q) => ({
      quote: q,
      ticket: byTicket.get(q.ticketId),
      payment: PAYMENT[lastResp.get(q.id)?.paymentMethod ?? ''] ?? 'Efectivo',
      invoiced: invoiced.has(q.ticketId),
    }))
    .sort((a, b) => (b.quote.createdAt ?? '').localeCompare(a.quote.createdAt ?? ''));
}

// Lee todas las páginas de una lista (hasta 5 de 1000).
export async function listAll<T>(page: (token?: string | null) => Promise<{ data?: T[] | null; nextToken?: string | null }>): Promise<T[]> {
  const out: T[] = [];
  let token: string | null | undefined;
  for (let i = 0; i < 5; i++) {
    const res = await page(token);
    out.push(...(res.data ?? []));
    token = res.nextToken;
    if (!token) break;
  }
  return out;
}
