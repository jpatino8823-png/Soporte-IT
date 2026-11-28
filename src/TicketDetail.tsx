import { useTechProfile } from './techProfile';
import { useEffect, useRef, useState } from 'react';
import { removeFile } from './offline';
import PhotoBlock from './PhotoBlock';
import RemoteAccess from './RemoteAccess';
import QuoteBuilder from './QuoteBuilder';
import SignaturePad from './SignaturePad';
import QuoteView from './QuoteView';
import QuoteAccept from './QuoteAccept';
import InvoiceBuilder from './InvoiceBuilder';
import InvoiceView from './InvoiceView';
import TicketWorkOrders from './TicketWorkOrders';
import {
  CATEGORY_LABEL,
  PRIORITY_LABEL,
  QUOTE_PAYMENT_LABEL,
  STATUS_LABEL,
  fmtDate,
  mapLink,
  money,
  routeLink,
  waLink,
} from './config';
import {
  byCreated,
  client,
  type Comment,
  type InternalNote,
  type Invoice,
  type Me,
  type Photo,
  type Quote,
  type QuoteResponse,
  type ServiceSignature,
  type Ticket,
} from './data';

export default function TicketDetail({
  ticket,
  me,
  startWith,
  onBack,
}: {
  ticket: Ticket;
  me: Me;
  startWith?: 'quote' | 'invoice';
  onBack: () => void;
}) {
  const tp = useTechProfile();
  const [live, setLive] = useState<Ticket>(ticket);
  const [comments, setComments] = useState<Comment[]>([]);
  const [notes, setNotes] = useState<InternalNote[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [responses, setResponses] = useState<QuoteResponse[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [signature, setSignature] = useState<ServiceSignature | null>(null);
  const [signing, setSigning] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [building, setBuilding] = useState(startWith === 'quote');
  const [viewing, setViewing] = useState<Quote | null>(null);
  const [editingQuote, setEditingQuote] = useState<Quote | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [buildingInvoice, setBuildingInvoice] = useState(startWith === 'invoice');
  const builderRef = useRef<HTMLDivElement>(null);

  // Si se llegó desde "Cotizar" o "Facturar", baja hasta el formulario que se abrió.
  useEffect(() => {
    if (!startWith) return;
    const t = window.setTimeout(() => builderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 200);
    return () => window.clearTimeout(t);
  }, [startWith]);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [viewingInvoiceId, setViewingInvoiceId] = useState<string | null>(null);

  useEffect(() => {
    const subs = [
      client.models.Ticket.observeQuery({ filter: { id: { eq: ticket.id } } }).subscribe({
        next: ({ items }) => items[0] && setLive(items[0]),
      }),
      client.models.Comment.observeQuery({ filter: { ticketId: { eq: ticket.id } } }).subscribe({
        next: ({ items }) => setComments([...items].sort(byCreated)),
      }),
      client.models.Quote.observeQuery({ filter: { ticketId: { eq: ticket.id } } }).subscribe({
        next: ({ items }) => setQuotes([...items].sort(byCreated)),
      }),
      client.models.Invoice.observeQuery({ filter: { ticketId: { eq: ticket.id } } }).subscribe({
        next: ({ items }) => setInvoices([...items].sort(byCreated)),
        error: (e: unknown) => console.error(e),
      }),
      client.models.Photo.observeQuery({ filter: { ticketId: { eq: ticket.id } } }).subscribe({
        next: ({ items }) => setPhotos([...items].sort(byCreated)),
      }),
      client.models.ServiceSignature.observeQuery({ filter: { ticketId: { eq: ticket.id } } }).subscribe({
        next: ({ items }) => setSignature(items[0] ?? null),
      }),
      client.models.QuoteResponse.observeQuery().subscribe({
        next: ({ items }) => setResponses([...items].sort(byCreated)),
      }),
    ];
    if (me.isTech) {
      subs.push(
        client.models.InternalNote.observeQuery({ filter: { ticketId: { eq: ticket.id } } }).subscribe({
          next: ({ items }) => setNotes([...items].sort(byCreated)),
        }),
      );
    }
    return () => subs.forEach((s) => s.unsubscribe());
  }, [ticket.id, me.isTech]);

  const sendComment = async () => {
    if (!text.trim() || !live.owner) return;
    await client.models.Comment.create({
      ticketId: live.id,
      ticketOwner: live.owner,
      authorName: me.name,
      authorRole: me.isTech ? 'TECNICO' : 'CLIENTE',
      message: text.trim(),
    });
    setText('');
  };

  const sendNote = async () => {
    if (!note.trim()) return;
    await client.models.InternalNote.create({
      ticketId: live.id,
      authorName: me.name,
      message: note.trim(),
    });
    setNote('');
  };

  const setStatus = async (status: Ticket['status']) => {
    await client.models.Ticket.update({ id: live.id, status });
    // Al marcar como resuelto, se le avisa al cliente que puede firmar la conformidad.
    if (status === 'RESUELTO' && live.status !== 'RESUELTO' && live.owner && !live.walkIn) {
      await client.models.Notice.create({
        ticketId: live.id,
        ticketOwner: live.owner,
        kind: 'FIRMA',
        title: 'Servicio terminado: firma tu conformidad',
        message: live.title,
        read: false,
      });
    }
  };

  const sign = async (dataUrl: string) => {
    if (!live.owner) return;
    setSigning(true);
    try {
      const { errors } = await client.models.ServiceSignature.create({
        ticketId: live.id,
        ticketOwner: live.owner,
        // En un cliente directo firma el cliente en el dispositivo del técnico
        signerName: live.walkIn ? live.clientName : me.name,
        signature: dataUrl,
        signedAt: new Date().toISOString(),
      });
      if (errors?.length) throw new Error(errors[0].message);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'No se pudo guardar la firma.');
    } finally {
      setSigning(false);
    }
  };
  const setPriority = (priority: Ticket['priority']) =>
    client.models.Ticket.update({ id: live.id, priority });

  // Rechazar es directo. Aceptar pasa por QuoteAccept (forma de pago: efectivo o ACH con comprobante).
  const reject = async (quote: Quote) => {
    if (!live.owner) return;
    await client.models.QuoteResponse.create({
      quoteId: quote.id,
      ticketId: live.id,
      ticketOwner: live.owner,
      decision: 'RECHAZADA',
    });
  };

  const [deleting, setDeleting] = useState(false);

  // Trae todas las páginas de un listado (AppSync devuelve por lotes).
  async function listAll<T>(
    fetchPage: (nextToken?: string | null) => Promise<{ data: T[]; nextToken?: string | null }>,
  ): Promise<T[]> {
    const all: T[] = [];
    let token: string | null | undefined;
    do {
      const page = await fetchPage(token);
      all.push(...page.data);
      token = page.nextToken;
    } while (token);
    return all;
  }

  // Solo técnicos: borra la solicitud y todo lo que cuelga de ella (DynamoDB no borra en cascada).
  const deleteTicket = async () => {
    if (!me.isTech || deleting) return;
    if (!navigator.onLine) {
      window.alert('Para eliminar una solicitud completa necesitas conexión a internet. Inténtalo cuando estés en línea.');
      return;
    }
    if (
      !window.confirm(
        `¿Eliminar la solicitud "${live.title}" de ${live.clientName}?\n\nSe borrarán también sus mensajes, notas internas y cotizaciones. Esta acción no se puede deshacer.`,
      )
    )
      return;
    setDeleting(true);
    try {
      const id = live.id;
      const [cs, ns, qs, nts, sgs, pts, invs] = await Promise.all([
        listAll((nextToken) => client.models.Comment.list({ filter: { ticketId: { eq: id } }, nextToken })),
        listAll((nextToken) => client.models.InternalNote.list({ filter: { ticketId: { eq: id } }, nextToken })),
        listAll((nextToken) => client.models.Quote.list({ filter: { ticketId: { eq: id } }, nextToken })),
        listAll((nextToken) => client.models.Notice.list({ filter: { ticketId: { eq: id } }, nextToken })),
        listAll((nextToken) =>
          client.models.ServiceSignature.list({ filter: { ticketId: { eq: id } }, nextToken }),
        ),
        listAll((nextToken) => client.models.Photo.list({ filter: { ticketId: { eq: id } }, nextToken })),
        listAll((nextToken) => client.models.Invoice.list({ filter: { ticketId: { eq: id } }, nextToken })),
      ]);
      // Archivos en Storage (si alguno falla, igual se sigue con el borrado)
      await Promise.all(
        pts.map((p) =>
          removeFile(p.path).catch((e) => console.warn('No se pudo borrar el archivo', p.path, e)),
        ),
      );
      for (const q of qs) {
        const rs = await listAll((nextToken) =>
          client.models.QuoteResponse.list({ filter: { quoteId: { eq: q.id } }, nextToken }),
        );
        await Promise.all(rs.map((r) => client.models.QuoteResponse.delete({ id: r.id })));
      }
      await Promise.all([
        ...cs.map((c) => client.models.Comment.delete({ id: c.id })),
        ...ns.map((n) => client.models.InternalNote.delete({ id: n.id })),
        ...qs.map((q) => client.models.Quote.delete({ id: q.id })),
        ...nts.map((n) => client.models.Notice.delete({ id: n.id })),
        ...sgs.map((g) => client.models.ServiceSignature.delete({ id: g.id })),
        ...pts.map((p) => client.models.Photo.delete({ id: p.id })),
        ...invs.map((i) => client.models.Invoice.delete({ id: i.id })),
      ]);
      const { errors } = await client.models.Ticket.delete({ id });
      if (errors?.length) throw new Error(errors[0].message);
      onBack();
    } catch (err) {
      console.error(err);
      window.alert(err instanceof Error ? err.message : 'No se pudo eliminar la solicitud.');
      setDeleting(false);
    }
  };

  const decisionFor = (q: Quote) => responses.filter((r) => r.quoteId === q.id).pop();

  // Facturas: el técnico ve todas; el cliente solo las que ya le fueron enviadas.
  const shownInvoices = me.isTech ? invoices : invoices.filter((i) => i.sentAt);
  const viewingInvoice = invoices.find((i) => i.id === viewingInvoiceId) ?? null;
  const baseQuote = quotes.find((q) => decisionFor(q)?.decision === 'ACEPTADA') ?? quotes[quotes.length - 1];
  const acceptedResp = baseQuote ? decisionFor(baseQuote) : undefined;
  const acceptedPayment =
    acceptedResp?.decision === 'ACEPTADA' ? (acceptedResp.paymentMethod === 'ACH' ? 'Transferencia' : acceptedResp.paymentMethod === 'KUARA' ? 'Kuara' : 'Efectivo') : undefined;
  // Cliente directo: se puede facturar en cualquier momento. Solicitud de cliente: al terminar la atención.
  const canInvoice = me.isTech && (!!live.walkIn || live.status === 'RESUELTO' || live.status === 'CERRADO');
  // Un cliente directo no tiene cuenta: el técnico registra por él la aceptación / rechazo.
  const canRespond = (r: unknown) => !r && (!me.isTech || !!live.walkIn);

  return (
    <div>
      <button className="ghost" onClick={onBack} style={{ marginBottom: 12 }}>
        ← Volver
      </button>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>{live.title}</h2>
          <div>
            <span className={`pill ${live.status}`}>{STATUS_LABEL[live.status ?? 'NUEVO']}</span>
            <span className={`pill ${live.priority}`}>{PRIORITY_LABEL[live.priority ?? 'MEDIA']}</span>
            {live.walkIn && <span className="pill">Cliente directo</span>}
            <span className="pill">{CATEGORY_LABEL[live.category ?? 'OTRO']}</span>
            {live.subcategory && <span className="pill">{live.subcategory}</span>}
          </div>
        </div>
        <p style={{ whiteSpace: 'pre-wrap' }}>{live.description}</p>
        <div className="muted">
          {live.clientName} · {live.clientEmail}
          {live.clientPhone ? ` · ${live.clientPhone}` : ''}
          {live.address ? ` · ${live.address}` : ''}
          <br />
          Creada: {fmtDate(live.createdAt)} · Actualizada: {fmtDate(live.updatedAt)}
        </div>

        {(live.latitude != null && live.longitude != null) || !me.isTech ? (
          <div className="row" style={{ marginTop: 10 }}>
            {live.latitude != null && live.longitude != null && (
              <>
                <a className="link-btn" href={mapLink(live.latitude, live.longitude)} target="_blank" rel="noopener noreferrer">
                  📍 Ver ubicación en el mapa
                </a>
                {me.isTech && (
                  <a className="link-btn" href={routeLink(live.latitude, live.longitude)} target="_blank" rel="noopener noreferrer">
                    🧭 Cómo llegar
                  </a>
                )}
              </>
            )}
            {!me.isTech && (
              <a
                className="wa-btn"
                href={waLink(tp.whatsapp, `Hola ${tp.name}, te escribo por mi solicitud "${live.title}".`)}
                target="_blank"
                rel="noopener noreferrer"
              >
                💬 WhatsApp con {tp.name}
              </a>
            )}
          </div>
        ) : null}

        {me.isTech && (
          <div className="grid" style={{ marginTop: 14 }}>
            <div>
              <label>Estado</label>
              <select value={live.status ?? 'NUEVO'} onChange={(e) => setStatus(e.target.value as Ticket['status'])}>
                {Object.entries(STATUS_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label>Prioridad</label>
              <select
                value={live.priority ?? 'MEDIA'}
                onChange={(e) => setPriority(e.target.value as Ticket['priority'])}
              >
                {Object.entries(PRIORITY_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ alignSelf: 'end' }}>
              <button className="bad" disabled={deleting} onClick={deleteTicket}>
                {deleting ? 'Eliminando…' : 'Eliminar solicitud'}
              </button>
            </div>
          </div>
        )}
      </div>

      {!live.walkIn && <RemoteAccess ticket={live} me={me} />}

      <div className="card">
        <h3 style={{ margin: 0 }}>Fotos</h3>
        <PhotoBlock
          title="Del problema (enviadas por el cliente)"
          kind="REPORTE"
          photos={photos}
          ticket={live}
          canAdd
          canDelete={me.isTech}
        />
        {(me.isTech || photos.some((p) => p.kind === 'ANTES')) && (
          <PhotoBlock
            title="Antes de la atención"
            kind="ANTES"
            photos={photos}
            ticket={live}
            canAdd={me.isTech}
            canDelete={me.isTech}
          />
        )}
        {photos.some((p) => p.kind === 'COMPROBANTE') && (
          <PhotoBlock
            title="Comprobantes de pago ACH"
            kind="COMPROBANTE"
            photos={photos}
            ticket={live}
            canAdd={false}
            canDelete={false}
          />
        )}
        {(me.isTech || photos.some((p) => p.kind === 'DESPUES')) && (
          <PhotoBlock
            title="Después de resolver"
            kind="DESPUES"
            photos={photos}
            ticket={live}
            canAdd={me.isTech}
            canDelete={me.isTech}
          />
        )}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>Cotizaciones</h3>
          {me.isTech && !building && <button onClick={() => { setEditingQuote(null); setBuilding(true); }}>+ Nueva cotización</button>}
        </div>
        {!quotes.length && !building && <p className="muted">Aún no hay cotizaciones.</p>}
        {quotes.map((q) => {
          const r = decisionFor(q);
          return (
            <div key={q.id}>
            <div className="ticket-item" style={{ cursor: 'default', marginTop: 10 }}>
              <div>
                <strong>{q.number}</strong> · {money(q.total)}
                <div className="muted">
                  {fmtDate(q.createdAt)}
                  {q.validUntil ? ` · válida hasta ${q.validUntil}` : ''}
                </div>
                {r && (
                  <span className={`pill ${r.decision}`}>
                    Cliente: {r.decision === 'ACEPTADA' ? 'aceptó' : 'rechazó'}
                    {r.decision === 'ACEPTADA' && r.paymentMethod ? ` · pago ${QUOTE_PAYMENT_LABEL[r.paymentMethod]}` : ''}
                  </span>
                )}
              </div>
              <div className="row">
                <button className="ghost" onClick={() => setViewing(q)}>
                  Ver / PDF
                </button>
                {me.isTech && !r && (
                  <button className="ghost" onClick={() => { setBuilding(false); setEditingQuote(q); }}>
                    ✏️ Editar
                  </button>
                )}
                {canRespond(r) && (
                  <>
                    <button className="ok" onClick={() => setAcceptingId(q.id)}>
                      Aceptar
                    </button>
                    <button className="bad" onClick={() => reject(q)}>
                      Rechazar
                    </button>
                  </>
                )}
              </div>
            </div>
            {canRespond(r) && acceptingId === q.id && (
              <QuoteAccept quote={q} ticket={live} isTech={me.isTech} onDone={() => setAcceptingId(null)} onCancel={() => setAcceptingId(null)} />
            )}
            </div>
          );
        })}
      </div>

      <TicketWorkOrders ticketId={live.id} me={me} />

      {(canInvoice || shownInvoices.length > 0) && (
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h3 style={{ margin: 0 }}>Factura (no fiscal)</h3>
            {canInvoice && !buildingInvoice && <button onClick={() => setBuildingInvoice(true)}>+ Nueva factura</button>}
          </div>
          {!shownInvoices.length && <p className="muted">Aún no hay facturas.</p>}
          {shownInvoices.map((inv) => (
            <div className="ticket-item" key={inv.id} style={{ cursor: 'default', marginTop: 10 }}>
              <div>
                <strong>{inv.number}</strong> · {money(inv.total)}
                <div className="muted">
                  {fmtDate(inv.createdAt)}
                  {me.isTech && (inv.sentAt ? ` · enviada ${fmtDate(inv.sentAt)}` : ' · sin enviar')}
                </div>
              </div>
              <button className="ghost" onClick={() => setViewingInvoiceId(inv.id)}>
                Ver / Imprimir
              </button>
            </div>
          ))}
        </div>
      )}

      <div ref={builderRef}>
      {buildingInvoice && (
        <InvoiceBuilder
          ticket={live}
          baseQuote={baseQuote}
          defaultPayment={acceptedPayment}
          onDone={() => setBuildingInvoice(false)}
          onCreated={(inv) => {
            setBuildingInvoice(false);
            setViewingInvoiceId(inv.id);
          }}
        />
      )}

      {building && <QuoteBuilder ticket={live} onDone={() => setBuilding(false)} />}
      {editingQuote && !decisionFor(editingQuote) && (
        <QuoteBuilder key={editingQuote.id} ticket={live} quote={editingQuote} onDone={() => setEditingQuote(null)} />
      )}
      </div>

      {(signature || live.status === 'RESUELTO' || live.status === 'CERRADO') && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Conformidad del servicio</h3>
          {signature ? (
            <>
              <img className="sig-img" src={signature.signature} alt={`Firma de ${signature.signerName}`} />
              <div className="muted">
                Firmado por {signature.signerName} · {fmtDate(signature.signedAt)}
              </div>
            </>
          ) : me.isTech && !live.walkIn ? (
            <p className="muted">Pendiente de firma del cliente.</p>
          ) : (
            <>
              <p>{me.isTech ? 'El cliente firma aquí para confirmar que la atención fue terminada.' : 'Firma aquí para confirmar que la atención fue terminada.'}</p>
              <SignaturePad onSign={sign} busy={signing} />
            </>
          )}
        </div>
      )}

      {!live.walkIn && (
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Conversación</h3>
        {!comments.length && <p className="muted">Sin mensajes todavía.</p>}
        {comments.map((c) => (
          <div className={`comment ${c.authorRole}`} key={c.id}>
            <strong>{c.authorName}</strong> <span className="muted">· {fmtDate(c.createdAt)}</span>
            <div style={{ whiteSpace: 'pre-wrap' }}>{c.message}</div>
          </div>
        ))}
        <textarea placeholder="Escribe un mensaje…" value={text} onChange={(e) => setText(e.target.value)} />
        <button style={{ marginTop: 8 }} onClick={sendComment}>
          Enviar
        </button>
      </div>
      )}

      {me.isTech && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Notas internas (el cliente no las ve)</h3>
          {notes.map((n) => (
            <div className="comment note" key={n.id}>
              <strong>{n.authorName}</strong> <span className="muted">· {fmtDate(n.createdAt)}</span>
              <div style={{ whiteSpace: 'pre-wrap' }}>{n.message}</div>
            </div>
          ))}
          <textarea placeholder="Diagnóstico, materiales, pendientes…" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="ghost" style={{ marginTop: 8 }} onClick={sendNote}>
            Guardar nota
          </button>
        </div>
      )}

      {viewingInvoice && (
        <InvoiceView
          invoice={viewingInvoice}
          ticket={live}
          canSend={me.isTech}
          onClose={() => setViewingInvoiceId(null)}
        />
      )}

      {viewing && <QuoteView quote={viewing} ticket={live} canSend={me.isTech} response={decisionFor(viewing)} onClose={() => setViewing(null)} />}
    </div>
  );
}
