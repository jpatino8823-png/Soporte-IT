import { useState } from 'react';
import { PAYMENT_METHODS } from './config';
import InvoiceItemsEditor, { calcTotals, emptyItem } from './InvoiceItemsEditor';
import { client, parseItems, type Invoice, type Quote, type QuoteItem, type Ticket } from './data';

export default function InvoiceBuilder({
  ticket,
  baseQuote,
  defaultPayment,
  onDone,
  onCreated,
}: {
  ticket: Ticket;
  /** Cotización aceptada (o la última) para precargar los conceptos. */
  baseQuote?: Quote;
  /** Forma de pago elegida por el cliente al aceptar la cotización. */
  defaultPayment?: string;
  onDone: () => void;
  onCreated: (inv: Invoice) => void;
}) {
  const initial = baseQuote ? parseItems(baseQuote.items) : [];
  const [items, setItems] = useState<QuoteItem[]>(initial.length ? initial : [emptyItem()]);
  const [itbms, setItbms] = useState(baseQuote ? !!baseQuote.itbmsApplies : true);
  const [payment, setPayment] = useState(defaultPayment ?? PAYMENT_METHODS[0]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const { subtotal, tax, total } = calcTotals(items, itbms);

  const save = async () => {
    const valid = items.filter((i) => i.description.trim());
    if (!valid.length) {
      setError('Agrega al menos un concepto con descripción.');
      return;
    }
    if (!ticket.owner) {
      setError('La solicitud no tiene un dueño asignado.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const number = `FAC-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
      const { data, errors } = await client.models.Invoice.create({
        ticketId: ticket.id,
        ticketOwner: ticket.owner,
        number,
        items: JSON.stringify(valid),
        itbmsApplies: itbms,
        subtotal,
        tax,
        total,
        paymentMethod: payment,
        notes: notes || undefined,
      });
      if (errors?.length || !data) throw new Error(errors?.[0]?.message ?? 'No se pudo guardar la factura.');
      onCreated(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la factura.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Nueva factura (no fiscal)</h3>
      <p className="muted">
        {baseQuote ? `Conceptos precargados de la cotización ${baseQuote.number}; puedes editarlos. ` : ''}
        Al guardarla podrás imprimirla o enviarla al cliente.
      </p>

      <InvoiceItemsEditor
        items={items}
        setItems={setItems}
        itbms={itbms}
        setItbms={setItbms}
        payment={payment}
        setPayment={setPayment}
        notes={notes}
        setNotes={setNotes}
      />

      {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button disabled={saving} onClick={save}>
          {saving ? 'Guardando…' : 'Guardar factura'}
        </button>
        <button className="ghost" onClick={onDone}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
