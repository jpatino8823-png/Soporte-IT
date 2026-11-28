import { useState } from 'react';
import { client } from '../data';
import { ETIQUETA_TASA, dinero, type Tasa } from './itbms';
import { DEFAULT_TASA, type EProd, type FeData } from './sources';

// Lista los productos del módulo "Productos" (se administran allá) y los agregados solo para facturar.
// Aquí se fija la tasa de ITBMS de cada uno; el precio del catálogo siempre se toma de "Productos".
export default function EFactProductos({ data }: { data: FeData }) {
  const { products, productsLoaded } = data;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [find, setFind] = useState('');
  const [codigo, setCodigo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [precio, setPrecio] = useState('');
  const [tasa, setTasa] = useState<Tasa>(DEFAULT_TASA);

  async function crear() {
    setError('');
    const p = Number(precio);
    if (!codigo.trim() || !descripcion.trim()) return setError('Escribe el código y la descripción.');
    if (!Number.isFinite(p) || p < 0 || precio === '') return setError('Escribe un precio válido (sin ITBMS).');
    if (products.some((x) => x.name.trim().toLowerCase() === descripcion.trim().toLowerCase())) return setError('Ya hay un producto con esa descripción.');
    setBusy(true);
    try {
      const res = await client.models.FeProducto.create({ codigo: codigo.trim(), descripcion: descripcion.trim(), precio: p, tasaItbms: tasa, activo: true });
      if (res.errors?.length) throw new Error(res.errors[0].message);
      setCodigo('');
      setDescripcion('');
      setPrecio('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el producto.');
    } finally {
      setBusy(false);
    }
  }

  // Guarda la tasa de ITBMS del producto (crea el registro fiscal si todavía no existe).
  async function cambiarTasa(p: EProd, t: Tasa) {
    setError('');
    try {
      const res = p.fe
        ? await client.models.FeProducto.update({ id: p.fe.id, tasaItbms: t })
        : await client.models.FeProducto.create({ codigo: p.code || 'S/C', descripcion: p.name, precio: p.price, tasaItbms: t, activo: true });
      if (res.errors?.length) throw new Error(res.errors[0].message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el ITBMS.');
    }
  }

  async function borrar(p: EProd) {
    if (!p.fe || !window.confirm(`¿Quitar "${p.name}" del comprobante auxiliar?\n\nLas facturas ya emitidas no cambian.`)) return;
    const res = await client.models.FeProducto.delete({ id: p.fe.id });
    if (res.errors?.length) setError(res.errors[0].message);
  }

  const needle = find.trim().toLowerCase();
  const shown = products.filter((p) => !needle || `${p.name} ${p.code}`.toLowerCase().includes(needle));

  return (
    <>
      <div className="card">
        <h2 className="th-h">Agregar solo para facturar</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
          Los productos del módulo <strong>Productos</strong> ya aparecen aquí solos. Usa este formulario únicamente para algo que no esté allá.
        </p>
        <div className="grid">
          <div>
            <label htmlFor="efp-cod">Código</label>
            <input id="efp-cod" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
          </div>
          <div>
            <label htmlFor="efp-desc">Descripción</label>
            <input id="efp-desc" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
          </div>
          <div>
            <label htmlFor="efp-pre">Precio sin ITBMS</label>
            <input id="efp-pre" type="number" min="0" step="0.01" inputMode="decimal" value={precio} onChange={(e) => setPrecio(e.target.value)} />
          </div>
          <div>
            <label htmlFor="efp-tasa">ITBMS</label>
            <select id="efp-tasa" value={tasa} onChange={(e) => setTasa(e.target.value as Tasa)}>
              {(Object.keys(ETIQUETA_TASA) as Tasa[]).map((t) => (
                <option key={t} value={t}>
                  {ETIQUETA_TASA[t]}
                </option>
              ))}
            </select>
          </div>
        </div>
        {error && (
          <p role="alert" style={{ color: 'var(--bad)', margin: '10px 0 0' }}>
            {error}
          </p>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button onClick={crear} disabled={busy}>
            {busy ? 'Guardando…' : 'Agregar producto'}
          </button>
        </div>
      </div>

      <div className="card">
        <h2 className="th-h">
          Productos y servicios {products.length > 0 && <span className="mn-badge">{products.length}</span>}
        </h2>
        <input aria-label="Buscar producto" placeholder="🔍 Buscar producto…" value={find} onChange={(e) => setFind(e.target.value)} style={{ marginBottom: 10 }} />
        {!productsLoaded && products.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            Cargando…
          </p>
        ) : shown.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            {products.length ? 'Ningún producto coincide con la búsqueda.' : 'Aún no hay productos. Agrégalos en el módulo Productos y aparecerán aquí.'}
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="mn-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Descripción</th>
                  <th>Origen</th>
                  <th style={{ textAlign: 'right' }}>Precio</th>
                  <th>ITBMS</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.key}>
                    <td>{p.code || '—'}</td>
                    <td style={{ whiteSpace: 'normal' }}>{p.name}</td>
                    <td>
                      <span className={`ef-src ${p.src}`}>{p.src === 'CATALOGO' ? 'Productos' : 'Solo facturación'}</span>
                    </td>
                    <td style={{ textAlign: 'right' }}>{dinero(p.price)}</td>
                    <td>
                      <select aria-label={`ITBMS de ${p.name}`} value={p.tasa} onChange={(e) => cambiarTasa(p, e.target.value as Tasa)} className="ef-sel">
                        {(Object.keys(ETIQUETA_TASA) as Tasa[]).map((t) => (
                          <option key={t} value={t}>
                            {ETIQUETA_TASA[t]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      {p.src === 'FISCAL' && (
                        <button className="bad btn-sm" onClick={() => borrar(p)}>
                          Quitar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
