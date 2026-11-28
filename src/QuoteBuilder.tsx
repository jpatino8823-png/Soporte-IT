import { useEffect, useState } from 'react';
import { useBankAccounts } from './bankAccounts';
import { calcTotals, money } from './config';
import ProductPicker from './ProductPicker';
import ServicePicker from './ServicePicker';
import ServicePresets, { addPresetItem } from './ServicePresets';
import { client, parseItems, type Quote, type QuoteItem, type Ticket } from './data';

const emptyItem = (): QuoteItem => ({ description: '', qty: 1, unitPrice: 0 });

const defaultValidUntil = () => {
  const d = new Date();
  d.setDate(d.getDate() + 15);
  return d.toISOString().slice(0, 10);
};

export default function QuoteBuilder({
  ticket,
  quote,
  onDone,
}: {
  ticket: Ticket;
  /** Si se pasa, se edita esa cotización (solo mientras el cliente no la haya aceptado ni rechazado). */
  quote?: Quote;
  onDone: () => void;
}) {
  const editing = !!quote;
  const { accounts: bankAccounts } = useBankAccounts();
  const [items, setItems] = useState<QuoteItem[]>(() => {
    const prev = quote ? parseItems(quote.items) : [];
    return prev.length ? prev.map((i) => ({ ...i })) : [emptyItem()];
  });
  const [itbms, setItbms] = useState(quote ? !!quote.itbmsApplies : true);
  const [validUntil, setValidUntil] = useState(quote?.validUntil || defaultValidUntil());
  const [notes, setNotes] = useState(quote?.notes ?? '');
  const [bank, setBank] = useState(quote?.bankAccount ?? '');
  // Al editar se respeta la cuenta guardada (o "sin cuenta"): no se vuelve a poner la primera por defecto.
  const [bankTouched, setBankTouched] = useState(editing);
  // Por defecto se adjunta la primera cuenta, para que el cliente la vea de una vez.
  useEffect(() => {
    if (!bankTouched && !bank && bankAccounts[0]) setBank(bankAccounts[0].number);
  }, [bankAccounts, bankTouched, bank]);
  const [comment, setComment] = useState(quote?.comment ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const { subtotal, tax, total } = calcTotals(items, itbms);

  const setItem = (idx: number, patch: Partial<QuoteItem>) =>
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));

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
      if (quote) {
        // Antes de guardar se confirma que el cliente aún no haya respondido (pudo aceptar mientras se editaba).
        const { data: resp, errors: rErr } = await client.models.QuoteResponse.list({
          filter: { quoteId: { eq: quote.id } },
        });
        if (rErr?.length) throw new Error(rErr[0].message);
        if (resp.length) {
          setError('El cliente ya respondió esta cotización, así que ya no se puede modificar.');
          return;
        }
        const { errors } = await client.models.Quote.update({
          id: quote.id,
          items: JSON.stringify(valid),
          itbmsApplies: itbms,
          subtotal,
          tax,
          total,
          validUntil,
          notes: notes.trim() || null,
          bankAccount: bank || null,
          comment: comment.trim() || null,
        });
        if (errors?.length) throw new Error(errors[0].message);
        if (!ticket.walkIn) try {
          await client.models.Notice.create({
            ticketId: ticket.id,
            ticketOwner: ticket.owner,
            kind: 'COTIZACION',
            title: `Cotización ${quote.number} actualizada`,
            message: `${ticket.title} · Nuevo total ${money(total)}. Revísala y acepta o rechaza.`,
            read: false,
          });
        } catch (e) {
          console.warn('No se pudo crear el aviso para el cliente', e);
        }
        onDone();
        return;
      }
      const number = `COT-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
      const { errors } = await client.models.Quote.create({
        ticketId: ticket.id,
        ticketOwner: ticket.owner,
        number,
        items: JSON.stringify(valid),
        itbmsApplies: itbms,
        subtotal,
        tax,
        total,
        validUntil,
        notes: notes || undefined,
        bankAccount: bank || undefined,
        comment: comment.trim() || undefined,
      });
      if (errors?.length) throw new Error(errors[0].message);
      await client.models.Ticket.update({ id: ticket.id, status: 'COTIZADO' });
      // Aviso al cliente. Si falla, la cotización ya quedó guardada y no se interrumpe el flujo.
      // Un cliente directo no tiene cuenta en la app: no hay a quién avisar.
      if (!ticket.walkIn) try {
        await client.models.Notice.create({
          ticketId: ticket.id,
          ticketOwner: ticket.owner,
          kind: 'COTIZACION',
          title: `Nueva cotización ${number}`,
          message: `${ticket.title} · Total ${money(total)}. Revísala y acepta o rechaza.`,
          read: false,
        });
      } catch (e) {
        console.warn('No se pudo crear el aviso para el cliente', e);
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la cotización.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>{editing ? `Editar cotización ${quote?.number}` : 'Nueva cotización'}</h3>
      <p className="muted">
        {editing
          ? ticket.walkIn
            ? 'Puedes modificarla mientras no esté aceptada o rechazada.'
            : 'Puedes modificarla mientras el cliente no la haya aceptado o rechazado. Al guardar, se le avisa del cambio.'
          : ticket.walkIn
          ? 'Cliente directo: al guardarla podrás imprimirla o guardarla en PDF desde "Ver / PDF".'
          : 'Al guardarla, el cliente la verá de inmediato en su solicitud.'}
      </p>

      <ServicePresets onPick={(description, price) => setItems((prev) => addPresetItem(prev, description, price))} />
      <ProductPicker onPick={(description, price) => setItems((prev) => addPresetItem(prev, description, price))} />

      {items.map((it, idx) => (
        <div className="row" key={idx} style={{ marginBottom: 8 }}>
          <div style={{ flex: '3 1 220px' }}>
            <input
              placeholder="Descripción (equipo, servicio, mano de obra…)"
              value={it.description}
              onChange={(e) => setItem(idx, { description: e.target.value })}
            />
          </div>
          <div style={{ flex: '0 0 80px' }}>
            <input
              type="number"
              min={0}
              step="any"
              value={it.qty}
              onChange={(e) => setItem(idx, { qty: Number(e.target.value) })}
            />
          </div>
          <div style={{ flex: '0 0 120px' }}>
            <input
              type="number"
              min={0}
              step="0.01"
              value={it.unitPrice}
              onChange={(e) => setItem(idx, { unitPrice: Number(e.target.value) })}
            />
          </div>
          <button
            className="ghost"
            disabled={items.length === 1}
            onClick={() => setItems((p) => p.filter((_, i) => i !== idx))}
          >
            ✕
          </button>
        </div>
      ))}
      <div className="row">
        <button className="ghost" onClick={() => setItems((p) => [...p, emptyItem()])}>
          + Agregar concepto
        </button>
        <ServicePicker
          onPick={(description) =>
            setItems((prev) =>
              // si la primera línea está vacía, se usa esa
              prev.length === 1 && !prev[0].description.trim()
                ? [{ ...prev[0], description }]
                : [...prev, { ...emptyItem(), description }],
            )
          }
        />
      </div>

      <div className="grid" style={{ marginTop: 14 }}>
        <div>
          <label>Válida hasta</label>
          <input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
        </div>
        <div>
          <label>ITBMS (7%)</label>
          <select value={itbms ? 'si' : 'no'} onChange={(e) => setItbms(e.target.value === 'si')}>
            <option value="si">Aplica</option>
            <option value="no">No aplica</option>
          </select>
        </div>
      </div>
      <div style={{ marginTop: 10 }}>
        <label>Notas para el cliente</label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      <div style={{ marginTop: 10 }}>
        <label>Comentario</label>
        <textarea
          placeholder="Escribe un comentario sobre esta cotización (el cliente lo verá)"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </div>

      <div style={{ marginTop: 10 }}>
        <label>🏦 Cuenta ACH que verá el cliente en la cotización</label>
        {bankAccounts.map((a) => (
          <div
            key={a.number}
            className={`bank-card${bank === a.number ? ' selected' : ''}`}
            style={{ background: '#fff', cursor: 'pointer' }}
            onClick={() => { setBankTouched(true); setBank(a.number); }}
          >
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
              <input type="radio" name="quote-bank" checked={bank === a.number} onChange={() => { setBankTouched(true); setBank(a.number); }} style={{ width: 'auto' }} />
              <strong>{a.bank}</strong>
              {a.type && <span className="pill">{a.type}</span>}
              {bank === a.number && <span className="pill ACEPTADA">Adjunta</span>}
            </label>
            <div>Nombre: {a.holder}</div>
            <div>
              Número: <strong>{a.number}</strong>
            </div>
          </div>
        ))}
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6, cursor: 'pointer' }}>
          <input type="radio" name="quote-bank" checked={!bank} onChange={() => { setBankTouched(true); setBank(''); }} style={{ width: 'auto' }} />
          Sin cuenta (no adjuntar)
        </label>
      </div>

      <div className="total-box" style={{ marginTop: 10 }}>
        <div>
          <span>Subtotal</span>
          <span>{money(subtotal)}</span>
        </div>
        <div>
          <span>ITBMS</span>
          <span>{money(tax)}</span>
        </div>
        <div className="grand">
          <span>Total</span>
          <span>{money(total)}</span>
        </div>
      </div>

      {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button disabled={saving} onClick={save}>
          {saving ? 'Guardando…' : editing ? 'Guardar cambios' : ticket.walkIn ? 'Guardar cotización' : 'Guardar y enviar al cliente'}
        </button>
        <button className="ghost" onClick={onDone}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
