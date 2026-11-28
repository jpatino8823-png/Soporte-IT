import { useState, type Dispatch, type SetStateAction } from 'react';
import { PAYMENT_METHODS, calcTotals, money } from './config';
import { PayLabel } from './PayIcon';
import ProductPicker from './ProductPicker';
import ServicePicker from './ServicePicker';
import ServicePresets, { addPresetItem } from './ServicePresets';
import type { QuoteItem } from './data';
import { addService, serviceExists, useServices } from './services';

export const emptyItem = (): QuoteItem => ({ description: '', qty: 1, unitPrice: 0 });

export { calcTotals };

// Conceptos de una factura: servicios con precio fijo, líneas editables, servicios existentes, forma de pago, ITBMS, notas y totales.
// Lo usan "Nueva factura" de una solicitud y "Facturar · cliente directo".
export default function InvoiceItemsEditor({
  items,
  setItems,
  itbms,
  setItbms,
  payment,
  setPayment,
  notes,
  setNotes,
  onAdded,
  compact = false,
}: {
  items: QuoteItem[];
  setItems: Dispatch<SetStateAction<QuoteItem[]>>;
  itbms: boolean;
  setItbms: (v: boolean) => void;
  payment: string;
  setPayment: (v: string) => void;
  notes: string;
  setNotes: (v: string) => void;
  /** Se llama al agregar un servicio de la lista (con precio fijo o existente). */
  onAdded?: (description: string) => void;
  /** Versión compacta y sin totales (los muestra la pantalla que la usa). */
  compact?: boolean;
}) {
  const { subtotal, tax, total } = calcTotals(items, itbms);
  const { services } = useServices();
  const [saveMsg, setSaveMsg] = useState('');
  const [showNotes, setShowNotes] = useState(false);
  const saveToList = async (it: QuoteItem) => {
    try {
      await addService(it.description, Number(it.unitPrice) || 0);
      setSaveMsg(`✓ "${it.description.trim()}" quedó en la lista de servicios.`);
    } catch (e) {
      setSaveMsg(e instanceof Error ? e.message : 'No se pudo guardar el servicio.');
    }
    window.setTimeout(() => setSaveMsg(''), 4000);
  };
  const setItem = (idx: number, patch: Partial<QuoteItem>) =>
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));

  if (compact) {
    return (
      <>
        <ServicePresets
          onPick={(description, price) => {
            setItems((prev) => addPresetItem(prev, description, price));
            onAdded?.(description);
          }}
        />
        <ProductPicker
          onPick={(description, price) => {
            setItems((prev) => addPresetItem(prev, description, price));
            onAdded?.(description);
          }}
        />
        <div className="ie-table">
          <div className="ie-head" aria-hidden="true">
            <span>Descripción</span>
            <span>Cant.</span>
            <span>Precio</span>
            <span>Importe</span>
            <span />
          </div>
          {items.map((it, idx) => (
            <div className="ie-line" key={idx}>
              <input
                className="ie-desc"
                aria-label="Descripción"
                placeholder="Servicio, equipo o mano de obra…"
                value={it.description}
                onChange={(e) => setItem(idx, { description: e.target.value })}
              />
              <input className="ie-num" aria-label="Cantidad" type="number" min={0} step="any" value={it.qty} onChange={(e) => setItem(idx, { qty: Number(e.target.value) })} />
              <input className="ie-num" aria-label="Precio unitario" type="number" min={0} step="0.01" value={it.unitPrice} onChange={(e) => setItem(idx, { unitPrice: Number(e.target.value) })} />
              <span className="ie-amt">{money((Number(it.qty) || 0) * (Number(it.unitPrice) || 0))}</span>
              <span className="ie-btns">
                {it.description.trim() && Number(it.unitPrice) > 0 && !serviceExists(it.description, services) && (
                  <button className="ghost ie-ib" title="Guardar este servicio en la lista de servicios" aria-label="Guardar en la lista de servicios" onClick={() => void saveToList(it)}>
                    💾
                  </button>
                )}
                <button className="ghost ie-ib" aria-label="Quitar línea" disabled={items.length === 1} onClick={() => setItems((p) => p.filter((_, i) => i !== idx))}>
                  ✕
                </button>
              </span>
            </div>
          ))}
        </div>
        {saveMsg && (
          <p className="muted" role="status" style={{ margin: '6px 0 0' }}>
            {saveMsg}
          </p>
        )}
        <div className="ie-actions">
          <button className="ghost" onClick={() => setItems((p) => [...p, emptyItem()])}>
            + Servicio fuera de la lista
          </button>
          <ServicePicker
            onPick={(description) => {
              setItems((prev) =>
                prev.length === 1 && !prev[0].description.trim() ? [{ ...prev[0], description }] : [...prev, { ...emptyItem(), description }],
              );
              onAdded?.(description);
            }}
          />
        </div>
        <div className="ie-opts">
          <div className="ie-pay" role="group" aria-label="Forma de pago">
            <span className="ie-lbl">Pago</span>
            {PAYMENT_METHODS.map((m) => (
              <button key={m} type="button" className={payment === m ? '' : 'ghost'} aria-pressed={payment === m} onClick={() => setPayment(m)}>
                <PayLabel method={m} />
              </button>
            ))}
          </div>
          <div className="ie-pay ie-tax" role="group" aria-label="ITBMS 7%">
            <span className="ie-lbl">ITBMS 7%</span>
            <button type="button" className={itbms ? '' : 'ghost'} aria-pressed={itbms} onClick={() => setItbms(true)}>
              Aplica
            </button>
            <button type="button" className={!itbms ? '' : 'ghost'} aria-pressed={!itbms} onClick={() => setItbms(false)}>
              No aplica
            </button>
          </div>
        </div>
        {showNotes || notes ? (
          <textarea className="ie-notes" rows={2} placeholder="Nota para la factura (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        ) : (
          <button type="button" className="ghost ie-addnote" onClick={() => setShowNotes(true)}>
            + Agregar nota
          </button>
        )}
      </>
    );
  }

  return (
    <>
      <ServicePresets
        onPick={(description, price) => {
          setItems((prev) => addPresetItem(prev, description, price));
          onAdded?.(description);
        }}
      />
      <ProductPicker
        onPick={(description, price) => {
          setItems((prev) => addPresetItem(prev, description, price));
          onAdded?.(description);
        }}
      />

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
            <input type="number" min={0} step="any" value={it.qty} onChange={(e) => setItem(idx, { qty: Number(e.target.value) })} />
          </div>
          <div style={{ flex: '0 0 120px' }}>
            <input type="number" min={0} step="0.01" value={it.unitPrice} onChange={(e) => setItem(idx, { unitPrice: Number(e.target.value) })} />
          </div>
          {it.description.trim() && Number(it.unitPrice) > 0 && !serviceExists(it.description, services) && (
            <button className="ghost" title="Guardar este servicio en la lista de servicios con precio" aria-label="Guardar en la lista de servicios" onClick={() => void saveToList(it)}>
              💾
            </button>
          )}
          <button className="ghost" disabled={items.length === 1} onClick={() => setItems((p) => p.filter((_, i) => i !== idx))}>
            ✕
          </button>
        </div>
      ))}
      {saveMsg && (
        <p className="muted" role="status" style={{ margin: '0 0 6px' }}>
          {saveMsg}
        </p>
      )}
      <div className="row">
        <button className="ghost" onClick={() => setItems((p) => [...p, emptyItem()])}>
          + Servicio fuera de la lista
        </button>
        <ServicePicker
          onPick={(description) => {
            setItems((prev) =>
              // si la primera línea está vacía, se usa esa
              prev.length === 1 && !prev[0].description.trim() ? [{ ...prev[0], description }] : [...prev, { ...emptyItem(), description }],
            );
            onAdded?.(description);
          }}
        />
      </div>

      <div className="grid" style={{ marginTop: 14 }}>
        <div>
          <label>Forma de pago</label>
          <div className="row" style={{ gap: 6 }}>
            {PAYMENT_METHODS.map((m) => (
              <button key={m} type="button" className={payment === m ? '' : 'ghost'} aria-pressed={payment === m} onClick={() => setPayment(m)}>
                <PayLabel method={m} />
              </button>
            ))}
          </div>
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
        <label>Notas</label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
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
    </>
  );
}
