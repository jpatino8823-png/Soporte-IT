import { money } from './config';
import type { QuoteItem } from './data';
import { useServices } from './services';

// Agrega un servicio con precio fijo a la lista de conceptos (cotización o factura).
// Si ya está, suma una unidad en vez de duplicar la línea; si la primera línea está vacía, usa esa.
export const addPresetItem = (prev: QuoteItem[], description: string, unitPrice: number): QuoteItem[] => {
  const same = prev.findIndex((it) => it.description === description);
  if (same >= 0) return prev.map((it, i) => (i === same ? { ...it, qty: (Number(it.qty) || 0) + 1 } : it));
  if (prev.length === 1 && !prev[0].description.trim() && !Number(prev[0].unitPrice)) {
    return [{ ...prev[0], description, qty: 1, unitPrice }];
  }
  return [...prev, { description, qty: 1, unitPrice }];
};

// Botones de servicios con precio fijo y de los que el técnico agregó (módulo técnico).
export default function ServicePresets({ onPick }: { onPick: (description: string, unitPrice: number) => void }) {
  const { services } = useServices();
  return (
    <>
      <label>Servicios con precio (toca para agregar)</label>
      <div className="qp-row">
        {services.map((p) => (
          <button type="button" key={p.id} className="qp-btn" onClick={() => onPick(p.label, p.price)}>
            <span aria-hidden="true">{p.icon}</span> {p.label} <strong>{money(p.price)}</strong>
          </button>
        ))}
      </div>
    </>
  );
}
