import { useState } from 'react';
import { money } from './config';
import { fileToStoredImage, findProductImages, searchProductImages, toStoredImage } from './productImage';
import { addProduct, removeProduct, updateProduct, useProducts, type ProductRow } from './productsStore';

const empty = { name: '', price: '', code: '', unit: '', image: '' };

// Módulo del técnico: catálogo de productos con precio. Lo que se guarda aquí aparece al cotizar y al facturar.
export default function Products() {
  const { products, loaded, failed, unavailable } = useProducts();
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [cands, setCands] = useState<string[]>([]);
  const [imgBusy, setImgBusy] = useState(false);
  const [noAuto, setNoAuto] = useState(false); // el técnico quitó la imagen a propósito: no buscar sola al guardar

  const set = (k: keyof typeof empty, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const reset = () => {
    setForm(empty);
    setEditingId(null);
    setError('');
    setCands([]);
    setNoAuto(false);
  };

  // Elige una imagen (enlace o foto) y la guarda reducida en el formulario.
  const pick = async (url: string) => {
    setImgBusy(true);
    try {
      set('image', await toStoredImage(url));
      setNoAuto(false);
    } finally {
      setImgBusy(false);
    }
  };
  const findImages = async () => {
    if (!form.name.trim()) return setError('Primero escribe el nombre del producto.');
    setError('');
    setImgBusy(true);
    try {
      const { hits, confident } = await searchProductImages(form.name, { code: form.code, max: 12, deep: true });
      const list = hits.map((h) => h.url);
      setCands(list);
      if (!list.length) {
        setMsg('No encontré imágenes que se parezcan a ese producto. Prueba con un nombre más general (por ejemplo "cámara de seguridad") o sube una foto.');
      } else if (confident) {
        setMsg(`Encontré ${list.length} imagen${list.length === 1 ? '' : 'es'}: toca otra si la primera no es la correcta.`);
        await pick(list[0]);
      } else {
        setMsg('No estoy seguro de cuál es la correcta: elige una de las opciones de abajo o sube tu propia foto.');
      }
    } finally {
      setImgBusy(false);
    }
  };
  const upload = async (file?: File | null) => {
    if (!file) return;
    setImgBusy(true);
    try {
      set('image', await fileToStoredImage(file));
      setNoAuto(false);
    } catch {
      setError('No se pudo leer esa foto.');
    } finally {
      setImgBusy(false);
    }
  };

  const save = async () => {
    setError('');
    setMsg('');
    const price = Number(form.price.replace(',', '.'));
    if (form.price.trim() === '' || !Number.isFinite(price)) return setError('Escribe el precio.');
    setBusy(true);
    try {
      let image = form.image;
      if (!image && !noAuto) {
        // Sin imagen elegida: se busca sola una que corresponda al producto (si no hay, se guarda sin imagen).
        try {
          const first = (await findProductImages(form.name, { code: form.code, max: 3 }))[0];
          if (first) image = await toStoredImage(first);
        } catch {
          /* se guarda sin imagen */
        }
      }
      const draft = { name: form.name, price, code: form.code, unit: form.unit, image };
      if (editingId) await updateProduct(editingId, draft);
      else await addProduct(draft);
      setMsg(editingId ? 'Producto actualizado.' : 'Producto agregado: ya aparece al cotizar y facturar.');
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setBusy(false);
    }
  };

  const edit = (p: ProductRow) => {
    setForm({ name: p.name, price: String(p.price), code: p.code, unit: p.unit, image: p.image });
    setCands([]);
    setNoAuto(false);
    setEditingId(p.id);
    setError('');
    setMsg('');
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };

  const remove = async (p: ProductRow) => {
    if (!window.confirm(`¿Quitar "${p.name}" del catálogo?\n\nLas facturas y cotizaciones ya hechas no cambian.`)) return;
    try {
      await removeProduct(p.id);
      if (editingId === p.id) reset();
      setMsg('Producto quitado.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo quitar.');
    }
  };

  const needle = q.trim().toLowerCase();
  const shown = products.filter((p) => !needle || `${p.name} ${p.code}`.toLowerCase().includes(needle));

  return (
    <>
      <div className="card">
        <h2 className="th-h">{editingId ? 'Editar producto' : 'Agregar producto'}</h2>
        <div className="grid">
          <div>
            <label htmlFor="pr-name">Nombre *</label>
            <input id="pr-name" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Ej.: Cámara bala 2MP" />
          </div>
          <div>
            <label htmlFor="pr-price">Precio (USD) *</label>
            <input id="pr-price" inputMode="decimal" value={form.price} onChange={(e) => set('price', e.target.value)} placeholder="0.00" />
          </div>
          <div>
            <label htmlFor="pr-code">Código (opcional)</label>
            <input id="pr-code" value={form.code} onChange={(e) => set('code', e.target.value)} placeholder="SKU o modelo" />
          </div>
          <div>
            <label htmlFor="pr-unit">Unidad (opcional)</label>
            <input id="pr-unit" value={form.unit} onChange={(e) => set('unit', e.target.value)} placeholder="unidad, metro, rollo…" />
          </div>
        </div>
        <div className="pr-img">
          <div className="pr-thumb">{form.image ? <img src={form.image} alt="Imagen del producto" /> : <span aria-hidden="true">📦</span>}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="ghost btn-sm" onClick={findImages} disabled={imgBusy || busy}>
                🔍 {imgBusy ? 'Buscando…' : 'Buscar imagen'}
              </button>
              <label className="ghost btn-sm pr-file">
                📷 Subir foto
                <input type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              {form.image && (
                <button type="button" className="ghost btn-sm" onClick={() => { set('image', ''); setNoAuto(true); }}>
                  Quitar imagen
                </button>
              )}
            </div>
            {cands.length > 0 && (
              <div className="pr-cands" role="group" aria-label="Otras imágenes encontradas">
                {cands.map((u) => (
                  <button type="button" key={u} className="pr-cand" onClick={() => pick(u)} aria-label="Usar esta imagen">
                    <img src={u} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
            <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>
              Si no eliges una, al guardar la app solo pone una imagen sola si la coincidencia es clara; si no, se guarda sin imagen. Siempre puedes subir tu foto.
            </p>
          </div>
        </div>
        {error && (
          <p role="alert" style={{ color: 'var(--bad)', margin: '10px 0 0' }}>
            {error}
          </p>
        )}
        {msg && (
          <p role="status" style={{ color: 'var(--ok)', margin: '10px 0 0' }}>
            ✓ {msg}
          </p>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button onClick={save} disabled={busy || !form.name.trim()}>
            {busy ? (form.image ? 'Guardando…' : 'Buscando imagen y guardando…') : editingId ? 'Guardar cambios' : '+ Agregar producto'}
          </button>
          {(editingId || form.name || form.price) && (
            <button className="ghost" onClick={reset} disabled={busy}>
              Cancelar
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <h2 className="th-h">
          Mis productos <span className="muted">({products.length})</span>
        </h2>
        {products.length > 5 && (
          <input type="search" aria-label="Buscar producto" placeholder="Buscar por nombre o código…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 10 }} />
        )}
        {!loaded && <p className="muted">Cargando…</p>}
        {unavailable && (
          <p role="alert" style={{ color: 'var(--bad)' }}>
            El catálogo no está disponible en este momento. Actualiza la app e inténtalo de nuevo.
          </p>
        )}
        {failed && !unavailable && <p role="alert" style={{ color: 'var(--bad)' }}>No se pudo leer el catálogo. Revisa tu conexión.</p>}
        {loaded && !failed && !unavailable && !products.length && <p className="muted">Aún no tienes productos. Agrega el primero arriba.</p>}
        {loaded && !!products.length && !shown.length && <p className="muted">Ningún producto coincide.</p>}
        {shown.map((p) => (
          <div className="ticket-item" key={p.id} style={editingId === p.id ? { borderColor: 'var(--accent)' } : undefined}>
            {p.image ? (
              <img className="pr-img-sm" src={p.image} alt="" loading="lazy" />
            ) : (
              <span className="pr-img-sm pr-noimg" aria-hidden="true">
                📦
              </span>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <h3 style={{ margin: 0 }}>{p.name}</h3>
              <div className="muted">
                {[p.code, p.unit && `por ${p.unit}`].filter(Boolean).join(' · ') || 'Sin código'}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <strong>{money(p.price)}</strong>
              <div className="row" style={{ gap: 6, justifyContent: 'flex-end', marginTop: 6 }}>
                <button className="ghost btn-sm" aria-label={`Editar ${p.name}`} onClick={() => edit(p)}>
                  Editar
                </button>
                <button className="bad btn-sm" aria-label={`Quitar ${p.name}`} onClick={() => remove(p)}>
                  Quitar
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
