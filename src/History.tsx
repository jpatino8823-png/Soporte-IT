import { useEffect, useMemo, useState } from 'react';
import { fileUrl } from './offline';
import { FxTile } from './FxTile';
import InvoiceView from './InvoiceView';
import QuoteView from './QuoteView';
import { QUOTE_PAYMENT_LABEL, fmtDate, money } from './config';
import { byCreated, client, type Invoice, type Quote, type QuoteResponse, type Ticket } from './data';

type Tab = 'FACTURAS' | 'COTIZACIONES' | 'ACH';

function ProofThumb({ path }: { path: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true;
    fileUrl(path)
      .then((u) => alive && setUrl(u))
      .catch((e) => console.error(e));
    return () => {
      alive = false;
    };
  }, [path]);
  return url ? (
    <a href={url} target="_blank" rel="noreferrer" title="Abrir comprobante" onClick={(e) => e.stopPropagation()}>
      <img className="photo-thumb" src={url} alt="Comprobante ACH" style={{ width: 90, height: 90 }} />
    </a>
  ) : (
    <div className="photo-thumb photo-loading" style={{ width: 90, height: 90 }} />
  );
}

// Historial del técnico: facturas emitidas, cotizaciones (aceptadas / rechazadas) y pagos por ACH con su comprobante.
export default function History({
  tickets,
  onBack,
  onOpenTicket,
}: {
  tickets: Ticket[];
  onBack: () => void;
  onOpenTicket: (id: string) => void;
}) {
  const [tab, setTab] = useState<Tab>('FACTURAS');
  const [search, setSearch] = useState('');
  const [quoteFilter, setQuoteFilter] = useState('');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [responses, setResponses] = useState<QuoteResponse[]>([]);
  const [viewInvoice, setViewInvoice] = useState<Invoice | null>(null);
  const [viewQuote, setViewQuote] = useState<Quote | null>(null);

  useEffect(() => {
    const err = (e: unknown) => console.error(e);
    const subs = [
      client.models.Invoice.observeQuery().subscribe({
        next: ({ items }) => setInvoices([...items].sort(byCreated).reverse()),
        error: err,
      }),
      client.models.Quote.observeQuery().subscribe({
        next: ({ items }) => setQuotes([...items].sort(byCreated).reverse()),
        error: err,
      }),
      client.models.QuoteResponse.observeQuery().subscribe({
        next: ({ items }) => setResponses([...items].sort(byCreated).reverse()),
        error: err,
      }),
    ];
    return () => subs.forEach((s) => s.unsubscribe());
  }, []);

  const ticketOf = (id: string) => tickets.find((t) => t.id === id);
  const clientOf = (id: string) => ticketOf(id)?.clientName ?? '—';
  const q = search.trim().toLowerCase();
  const match = (...parts: (string | null | undefined)[]) => !q || parts.join(' ').toLowerCase().includes(q);

  // Última respuesta del cliente a cada cotización
  const responseOf = (quote: Quote) => responses.find((r) => r.quoteId === quote.id);

  const invRows = useMemo(
    () => invoices.filter((i) => match(i.number, clientOf(i.ticketId), i.paymentMethod)),
    [invoices, tickets, q], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const quoteRows = useMemo(
    () =>
      quotes
        .filter((x) => match(x.number, clientOf(x.ticketId)))
        .filter((x) => {
          const r = responses.find((rr) => rr.quoteId === x.id);
          if (quoteFilter === 'ACEPTADA') return r?.decision === 'ACEPTADA';
          if (quoteFilter === 'RECHAZADA') return r?.decision === 'RECHAZADA';
          if (quoteFilter === 'PENDIENTE') return !r;
          return true;
        }),
    [quotes, responses, tickets, q, quoteFilter], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const achRows = useMemo(
    () =>
      responses
        .filter((r) => r.decision === 'ACEPTADA' && r.paymentMethod === 'ACH')
        .map((r) => ({ r, quote: quotes.find((x) => x.id === r.quoteId) }))
        .filter(({ r, quote }) => match(quote?.number, clientOf(r.ticketId ?? quote?.ticketId ?? ''))),
    [responses, quotes, tickets, q], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const sum = (nums: number[]) => nums.reduce((s, n) => s + (n || 0), 0);

  return (
    <div>
      <button className="ghost" onClick={onBack} style={{ marginBottom: 12 }}>
        ← Volver
      </button>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Historial</h2>
        <div className="fx-grid">
          <FxTile icon="🧾" label="Facturas" count={invoices.length} active={tab === 'FACTURAS'} onClick={() => setTab('FACTURAS')} />
          <FxTile icon="📄" label="Cotizaciones" count={quotes.length} active={tab === 'COTIZACIONES'} onClick={() => setTab('COTIZACIONES')} />
          <FxTile icon="🏦" label="Pagos ACH" count={achRows.length} active={tab === 'ACH'} onClick={() => setTab('ACH')} />
        </div>
        <div className="grid" style={{ marginTop: 12 }}>
          <input placeholder="Buscar por cliente o número…" value={search} onChange={(e) => setSearch(e.target.value)} />
          {tab === 'COTIZACIONES' && (
            <select value={quoteFilter} onChange={(e) => setQuoteFilter(e.target.value)}>
              <option value="">Todas</option>
              <option value="ACEPTADA">Aceptadas</option>
              <option value="RECHAZADA">Rechazadas</option>
              <option value="PENDIENTE">Sin respuesta</option>
            </select>
          )}
        </div>
      </div>

      {tab === 'FACTURAS' && (
        <>
          <p className="muted">
            {invRows.length} factura(s) · Total {money(sum(invRows.map((i) => i.total)))}
          </p>
          {!invRows.length && <p className="muted">No hay facturas para mostrar.</p>}
          {invRows.map((i, idx) => (
            <div className="ticket-item fx-item" key={i.id} style={{ cursor: ticketOf(i.ticketId) ? 'pointer' : 'default', animationDelay: `${Math.min(idx, 12) * 40}ms` }} onClick={() => ticketOf(i.ticketId) && setViewInvoice(i)}>
              <div>
                <strong>{i.number}</strong> · {money(i.total)}
                <div className="muted">
                  {clientOf(i.ticketId)} · {fmtDate(i.createdAt)}
                  {i.paymentMethod ? ` · ${i.paymentMethod}` : ''}
                  {i.sentAt ? ` · enviada ${fmtDate(i.sentAt)}` : ' · sin enviar'}
                </div>
              </div>
              <div className="row" onClick={(e) => e.stopPropagation()}>
                <button className="ghost" disabled={!ticketOf(i.ticketId)} onClick={() => setViewInvoice(i)}>
                  Ver / Imprimir
                </button>
                <button className="ghost" onClick={() => onOpenTicket(i.ticketId)}>
                  Abrir solicitud
                </button>
              </div>
            </div>
          ))}
        </>
      )}

      {tab === 'COTIZACIONES' && (
        <>
          <p className="muted">
            {quoteRows.length} cotización(es) · Total {money(sum(quoteRows.map((x) => x.total)))}
          </p>
          {!quoteRows.length && <p className="muted">No hay cotizaciones para mostrar.</p>}
          {quoteRows.map((x, idx) => {
            const r = responseOf(x);
            return (
              <div className="ticket-item fx-item" key={x.id} style={{ cursor: ticketOf(x.ticketId) ? 'pointer' : 'default', animationDelay: `${Math.min(idx, 12) * 40}ms` }} onClick={() => ticketOf(x.ticketId) && setViewQuote(x)}>
                <div>
                  <strong>{x.number}</strong> · {money(x.total)}
                  <div className="muted">
                    {clientOf(x.ticketId)} · {fmtDate(x.createdAt)}
                  </div>
                  {r ? (
                    <span className={`pill ${r.decision}`}>
                      {r.decision === 'ACEPTADA' ? 'Aceptada' : 'Rechazada'}
                      {r.decision === 'ACEPTADA' && r.paymentMethod ? ` · ${QUOTE_PAYMENT_LABEL[r.paymentMethod]}` : ''}
                      {` · ${fmtDate(r.createdAt)}`}
                    </span>
                  ) : (
                    <span className="pill">Sin respuesta</span>
                  )}
                </div>
                <div className="row" onClick={(e) => e.stopPropagation()}>
                  <button className="ghost" disabled={!ticketOf(x.ticketId)} onClick={() => setViewQuote(x)}>
                    Ver / PDF
                  </button>
                  <button className="ghost" onClick={() => onOpenTicket(x.ticketId)}>
                    Abrir solicitud
                  </button>
                </div>
              </div>
            );
          })}
        </>
      )}

      {tab === 'ACH' && (
        <>
          <p className="muted">
            {achRows.length} pago(s) por ACH · Total {money(sum(achRows.map(({ quote }) => quote?.total ?? 0)))}
          </p>
          {!achRows.length && <p className="muted">No hay pagos por ACH para mostrar.</p>}
          {achRows.map(({ r, quote }, idx) => (
            <div className="ticket-item fx-item" key={r.id} style={{ cursor: (r.ticketId ?? quote?.ticketId) ? 'pointer' : 'default', animationDelay: `${Math.min(idx, 12) * 40}ms` }} onClick={() => (r.ticketId ?? quote?.ticketId) && onOpenTicket((r.ticketId ?? quote?.ticketId) as string)}>
              <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                {r.proofPath ? (
                  <ProofThumb path={r.proofPath} />
                ) : (
                  <div className="muted" style={{ width: 90 }}>
                    Sin foto
                  </div>
                )}
                <div>
                  <strong>{quote?.number ?? 'Cotización'}</strong> · {money(quote?.total ?? 0)}
                  <div className="muted">
                    {clientOf(r.ticketId ?? quote?.ticketId ?? '')} · {fmtDate(r.createdAt)}
                  </div>
                </div>
              </div>
              <button
                className="ghost"
                disabled={!(r.ticketId ?? quote?.ticketId)}
                onClick={(e) => { e.stopPropagation(); onOpenTicket((r.ticketId ?? quote?.ticketId) as string); }}
              >
                Abrir solicitud
              </button>
            </div>
          ))}
        </>
      )}

      {viewInvoice && ticketOf(viewInvoice.ticketId) && (
        <InvoiceView
          invoice={viewInvoice}
          ticket={ticketOf(viewInvoice.ticketId)!}
          canSend
          onClose={() => setViewInvoice(null)}
        />
      )}
      {viewQuote && ticketOf(viewQuote.ticketId) && (
        <QuoteView quote={viewQuote} ticket={ticketOf(viewQuote.ticketId)!} onClose={() => setViewQuote(null)} />
      )}
    </div>
  );
}
