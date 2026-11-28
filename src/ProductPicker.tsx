import { useState } from 'react';
import { money } from './config';
import { useProducts } from './productsStore';

// Catálogo de productos dentro de cotizaciones y facturas: se abre, se busca y se toca el producto para agregarlo como renglón.
export default function ProductPicker({ onPick }: { onPick: (description: string, unitPrice: number) => void }) {
  const { products, loaded, failed } = useProducts();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  if (failed || (loaded && !products.length)) return null; // sin productos guardados no se muestra nada

  const needle = q.trim().toLowerCase();
  const shown = products.filter((p) => !needle || `${p.name} ${p.code}`.toLowerCase().includes(needle));
  return (
    <div className="pp">
      <button type="button" className="ghost btn-sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        📦 Productos{products.length ? ` (${products.length})` : ''} {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="pp-panel">
          <input type="search" aria-label="Buscar producto" placeholder="Buscar producto o código…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="qp-row" style={{ marginTop: 8 }}>
            {shown.slice(0, 40).map((p) => (
              <button type="button" key={p.id} className="qp-btn" onClick={() => onPick(p.name, p.price)}>
                {p.image && <img className="pp-img" src={p.image} alt="" loading="lazy" />}
                {p.name} <strong>{money(p.price)}</strong>
                {p.unit ? <small className="muted"> / {p.unit}</small> : null}
              </button>
            ))}
          </div>
          {!shown.length && <p className="muted" style={{ margin: '6px 0 0' }}>Ningún producto coincide.</p>}
          {shown.length > 40 && <p className="muted" style={{ margin: '6px 0 0' }}>Hay más: afina la búsqueda.</p>}
        </div>
      )}
    </div>
  );
}
