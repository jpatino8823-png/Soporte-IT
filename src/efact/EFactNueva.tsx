import { useEffect, useMemo, useState } from 'react';
import { uploadData } from '../local/storage';
import { client, type FeEmpresa, type FeFactura } from '../data';
import { listAll } from '../approvedQuotes';
import { QUOTE_PAYMENT_LABEL } from '../config';
import { calcularLinea, dinero, r2, ETIQUETA_TASA, type Tasa } from './itbms';
import { KIND_LABEL, validEmail, type FeData } from './sources';

type Tipo = 'CONTRIBUYENTE' | 'CONSUMIDOR_FINAL' | 'EXTRANJERO';
const ETIQ_TIPO: Record<Tipo, string> = { CONTRIBUYENTE: 'Contribuyente (RUC)', CONSUMIDOR_FINAL: 'Consumidor final', EXTRANJERO: 'Extranjero' };

type Linea = {
  clave: number;
  codigo: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  descuento: number;
  tasa: Tasa;
};

let contador = 0;

export default function EFactNueva({ data, onEmitida }: { data: FeData; onEmitida: () => void }) {
  // Clientes y productos vienen en vivo de lo que ya está en la app (ver sources.ts).
  const { clients: clientes, products: productos, services: servicioList } = data;
  const [empresa, setEmpresa] = useState<FeEmpresa | null>(null);
  const [listo, setListo] = useState(false);
  const [clienteKey, setClienteKey] = useState('');
  const [buscaC, setBuscaC] = useState('');
  const [tipo, setTipo] = useState<Tipo>('CONSUMIDOR_FINAL');
  const [ruc, setRuc] = useState('');
  const [dv, setDv] = useState('');
  const [tipoItem, setTipoItem] = useState<'PRODUCTO' | 'SERVICIO'>('PRODUCTO'); // qué se va a facturar: producto o servicio
  const [productoKey, setProductoKey] = useState('');
  const [buscaP, setBuscaP] = useState('');
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [formaPago, setFormaPago] = useState<'' | 'EFECTIVO' | 'ACH' | 'KUARA'>('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let vivo = true;
    client.models.FeEmpresa.list()
      .then((e) => vivo && setEmpresa(e.data[0] ?? null))
      .catch(() => vivo && setError('No se pudieron cargar los datos de tu empresa. Revisa tu conexión.'))
      .finally(() => vivo && setListo(true));
    return () => {
      vivo = false;
    };
  }, []);

  const cliente = clientes.find((c) => c.key === clienteKey);
  // Al elegir un cliente se cargan sus datos fiscales guardados (si ya los tiene).
  useEffect(() => {
    setTipo((cliente?.fe?.tipoReceptor ?? 'CONSUMIDOR_FINAL') as Tipo);
    setRuc(cliente?.fe?.ruc ?? '');
    setDv(cliente?.fe?.dv ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteKey]);

  const needleC = buscaC.trim().toLowerCase();
  const clientesVista = clientes.filter((c) => c.key === clienteKey || !needleC || `${c.name} ${c.email} ${c.phone} ${c.fe?.ruc ?? ''}`.toLowerCase().includes(needleC)).slice(0, 300);
  const needleP = buscaP.trim().toLowerCase();
  const catalogo = tipoItem === 'SERVICIO' ? servicioList : productos;
  const productosVista = catalogo.filter((p) => !needleP || `${p.name} ${p.code}`.toLowerCase().includes(needleP)).slice(0, 300);

  const totales = useMemo(() => {
    let subtotal = 0,
      descuento = 0,
      itbms = 0,
      total = 0;
    for (const l of lineas) {
      const c = calcularLinea(l.cantidad, l.precioUnitario, l.descuento, l.tasa);
      subtotal += c.base;
      descuento += l.descuento;
      itbms += c.itbms;
      total += c.total;
    }
    return { subtotal: r2(subtotal), descuento: r2(descuento), itbms: r2(itbms), total: r2(total) };
  }, [lineas]);

  function agregar() {
    const p = catalogo.find((x) => x.key === productoKey);
    if (!p) return;
    setLineas([...lineas, { clave: ++contador, codigo: p.code, descripcion: p.name, cantidad: 1, precioUnitario: p.price, descuento: 0, tasa: p.tasa }]);
    setProductoKey('');
  }

  const cambiar = (clave: number, campo: 'cantidad' | 'descuento', valor: number) =>
    setLineas(lineas.map((l) => (l.clave === clave ? { ...l, [campo]: Number.isFinite(valor) ? valor : 0 } : l)));
  const cambiarTasa = (clave: number, t: Tasa) => setLineas(lineas.map((l) => (l.clave === clave ? { ...l, tasa: t } : l)));
  const quitar = (clave: number) => setLineas(lineas.filter((l) => l.clave !== clave));

  async function emitir() {
    setError('');
    if (!navigator.onLine) return setError('Sin conexión: el comprobante auxiliar solo se puede emitir con internet.');
    if (!empresa) return setError('Primero completa los datos de tu empresa en "Mi empresa".');
    if (!cliente) return setError('Elige un cliente.');
    if (tipo === 'CONTRIBUYENTE' && !ruc.trim()) return setError('Un contribuyente necesita RUC o cédula: escríbelo en los datos fiscales del cliente.');
    if (lineas.length === 0) return setError('Agrega al menos un producto o servicio.');
    if (lineas.some((l) => l.cantidad <= 0)) return setError('Las cantidades deben ser mayores que cero.');
    if (lineas.some((l) => l.descuento < 0 || l.descuento > l.cantidad * l.precioUnitario)) return setError('Revisa los descuentos: no pueden ser negativos ni mayores que el precio de la línea.');

    setEnviando(true);
    try {
      // Número consecutivo: el mayor existente + 1 (no depende de cuántas facturas haya ni de que se borre alguna).
      const existentes = await listAll<FeFactura>((t) => client.models.FeFactura.list({ limit: 1000, nextToken: t }));
      const ultimo = existentes.reduce((m, f) => Math.max(m, parseInt(f.numero ?? '0', 10) || 0), 0);
      const numero = String(ultimo + 1).padStart(10, '0');
      const fecha = new Date().toISOString();

      // El cliente se guarda (o se actualiza) con sus datos fiscales: la próxima factura ya los trae.
      let feId = cliente.fe?.id;
      if (!feId) {
        const nuevo = await client.models.FeCliente.create({
          tipoReceptor: tipo,
          ruc: ruc.trim() || undefined,
          dv: dv.trim() || undefined,
          nombre: cliente.name,
          correo: validEmail(cliente.email) ? cliente.email.trim() : undefined,
          telefono: cliente.phone || undefined,
          direccion: cliente.address || undefined,
        });
        if (!nuevo.data) throw new Error(nuevo.errors?.[0]?.message ?? 'No se pudo guardar el cliente.');
        feId = nuevo.data.id;
      } else if ((cliente.fe?.tipoReceptor ?? 'CONSUMIDOR_FINAL') !== tipo || (cliente.fe?.ruc ?? '') !== ruc.trim() || (cliente.fe?.dv ?? '') !== dv.trim()) {
        const upd = await client.models.FeCliente.update({ id: feId, tipoReceptor: tipo, ruc: ruc.trim() || null, dv: dv.trim() || null });
        if (upd.errors?.length) throw new Error(upd.errors[0].message);
      }

      const fac = await client.models.FeFactura.create({
        tipoDocumento: 'FACTURA',
        numero,
        fecha,
        clienteId: feId,
        estado: 'ENVIADA',
        subtotal: totales.subtotal,
        descuentoTotal: totales.descuento,
        itbmsTotal: totales.itbms,
        total: totales.total,
        formaPago: formaPago || undefined,
      });
      if (!fac.data) throw new Error(fac.errors?.[0]?.message ?? 'No se pudo guardar la factura.');
      const facturaId = fac.data.id;

      const items = lineas.map((l) => {
        const c = calcularLinea(l.cantidad, l.precioUnitario, l.descuento, l.tasa);
        return {
          codigo: l.codigo,
          descripcion: l.descripcion,
          cantidad: l.cantidad,
          precioUnitario: l.precioUnitario,
          descuento: l.descuento,
          tasaItbms: l.tasa,
          itbms: c.itbms,
          totalLinea: c.total,
        };
      });
      const guardados = await Promise.all(items.map((it) => client.models.FeFacturaItem.create({ facturaId, ...it })));
      const fallo = guardados.find((g) => g.errors?.length || !g.data);
      if (fallo) throw new Error(fallo.errors?.[0]?.message ?? 'No se pudieron guardar los productos de la factura.');

      const payload = {
        tipoDocumento: 'FACTURA',
        numero,
        fecha,
        emisor: { ruc: empresa.ruc, dv: empresa.dv, razonSocial: empresa.razonSocial, direccion: empresa.direccion ?? undefined },
        receptor: {
          tipo,
          ruc: ruc.trim() || undefined,
          dv: dv.trim() || undefined,
          nombre: cliente.name,
          correo: validEmail(cliente.email) ? cliente.email.trim() : undefined,
        },
        items,
        totales,
      };

      const { data } = await client.mutations.emitirFacturaElectronica({ payload: JSON.stringify(payload) });
      const r = data ? JSON.parse(data) : { ok: false, error: 'Sin respuesta del servidor' };

      let xmlKey: string | undefined;
      if (r.ok && r.xml) {
        try {
          const path = `comprobantes/${facturaId}.xml`;
          await uploadData({ path, data: r.xml, options: { contentType: 'application/xml' } }).result;
          xmlKey = path;
        } catch {
          // La factura ya fue autorizada; el XML puede reenviarse después.
        }
      }

      await client.models.FeFactura.update({
        id: facturaId,
        estado: r.ok ? 'AUTORIZADA' : 'RECHAZADA',
        cufe: r.cufe,
        errorPac: r.error,
        simulado: !!r.simulado,
        xmlKey,
      });

      if (!r.ok) setError(`El PAC rechazó la factura: ${r.error}`);
      else onEmitida();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ocurrió un error al emitir.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      {listo && !empresa && (
        <p className="ef-aviso" role="alert">
          Falta configurar tu empresa. Hazlo en "Mi empresa" antes de facturar.
        </p>
      )}
      <div className="ef-compose">
        <div className="ef-left">
          <div className="card">
            <label htmlFor="efn-cli">Cliente</label>
            <input aria-label="Buscar cliente" placeholder="🔍 Buscar por nombre, correo, teléfono o RUC…" value={buscaC} onChange={(e) => setBuscaC(e.target.value)} style={{ marginBottom: 6 }} />
            <select id="efn-cli" value={clienteKey} onChange={(e) => setClienteKey(e.target.value)}>
              <option value="">{clientesVista.length ? 'Elige un cliente' : 'Ningún cliente coincide'}</option>
              {clientesVista.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name}
                  {c.email || c.phone ? ` · ${c.email || c.phone}` : ''} ({KIND_LABEL[c.kind]})
                </option>
              ))}
            </select>
            {clientes.length === 0 && (
              <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>
                Aún no hay clientes. Los que se registren en la app aparecerán aquí solos, o agrégalos en la pestaña "Clientes".
              </p>
            )}
            {cliente && (
              <div className="ef-fiscal">
                <div>
                  <label htmlFor="efn-tipo">Tipo de receptor</label>
                  <select id="efn-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as Tipo)}>
                    {(Object.keys(ETIQ_TIPO) as Tipo[]).map((t) => (
                      <option key={t} value={t}>
                        {ETIQ_TIPO[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="efn-ruc">RUC / Cédula</label>
                  <input id="efn-ruc" value={ruc} onChange={(e) => setRuc(e.target.value)} placeholder={tipo === 'CONTRIBUYENTE' ? 'Obligatorio' : 'Opcional'} />
                </div>
                <div>
                  <label htmlFor="efn-dv">DV</label>
                  <input id="efn-dv" value={dv} onChange={(e) => setDv(e.target.value)} maxLength={2} />
                </div>
              </div>
            )}
            <div className="ef-tipo" role="tablist" aria-label="Qué vas a facturar" style={{ marginTop: 12 }}>
              {(['PRODUCTO', 'SERVICIO'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tipoItem === t}
                  className={`ef-tipo-btn${tipoItem === t ? ' on' : ''}`}
                  onClick={() => {
                    setTipoItem(t);
                    setProductoKey('');
                    setBuscaP('');
                  }}
                >
                  {t === 'PRODUCTO' ? '📦 Productos' : '🛠️ Servicios'}
                </button>
              ))}
            </div>
            <label htmlFor="efn-prod" style={{ marginTop: 10 }}>
              {tipoItem === 'SERVICIO' ? 'Servicio' : 'Producto'}
            </label>
            <input aria-label={tipoItem === 'SERVICIO' ? 'Buscar servicio' : 'Buscar producto'} placeholder={tipoItem === 'SERVICIO' ? '🔍 Buscar servicio…' : '🔍 Buscar producto…'} value={buscaP} onChange={(e) => setBuscaP(e.target.value)} style={{ marginBottom: 6 }} />
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <select id="efn-prod" value={productoKey} onChange={(e) => setProductoKey(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
                <option value="">{productosVista.length ? (tipoItem === 'SERVICIO' ? 'Elige un servicio' : 'Elige un producto') : tipoItem === 'SERVICIO' ? 'Ningún servicio coincide' : 'Ningún producto coincide'}</option>
                {productosVista.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.code ? `${p.code} · ` : ''}
                    {p.name} · {dinero(p.price)}
                  </option>
                ))}
              </select>
              <button className="ghost" onClick={agregar} disabled={!productoKey}>
                Agregar
              </button>
            </div>
            {catalogo.length === 0 && (
              <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>
                {tipoItem === 'SERVICIO' ? 'Aún no hay servicios. Los de la lista de servicios de la app aparecerán aquí solos.' : 'Aún no hay productos. Los del módulo Productos aparecerán aquí solos.'}
              </p>
            )}
          </div>

          <div className="card">
            <label style={{ marginTop: 0 }}>Forma de pago</label>
            <div className="ef-pagos" role="radiogroup" aria-label="Forma de pago">
              {([['EFECTIVO', '💵'], ['ACH', '🏦'], ['KUARA', '📱']] as const).map(([v, ico]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={formaPago === v}
                  className={`ef-tipo-btn${formaPago === v ? ' on' : ''}`}
                  onClick={() => setFormaPago(formaPago === v ? '' : v)}
                >
                  <span aria-hidden="true">{ico}</span> {QUOTE_PAYMENT_LABEL[v]}
                </button>
              ))}
            </div>
          </div>

          <div className="card">
            {lineas.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                La factura no tiene productos ni servicios todavía.
              </p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="mn-table ef-resp">
                  <thead>
                    <tr>
                      <th>Descripción</th>
                      <th style={{ textAlign: 'right' }}>Cant.</th>
                      <th style={{ textAlign: 'right' }}>Precio</th>
                      <th style={{ textAlign: 'right' }}>Desc.</th>
                      <th>ITBMS</th>
                      <th style={{ textAlign: 'right' }}>Total</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {lineas.map((l) => {
                      const c = calcularLinea(l.cantidad, l.precioUnitario, l.descuento, l.tasa);
                      return (
                        <tr key={l.clave}>
                          <td className="ef-main" style={{ whiteSpace: 'normal' }}>{l.descripcion}</td>
                          <td data-label="Cantidad">
                            <input className="ef-mini" type="number" min="0" step="1" inputMode="decimal" value={l.cantidad} onChange={(e) => cambiar(l.clave, 'cantidad', Number(e.target.value))} aria-label="Cantidad" />
                          </td>
                          <td data-label="Precio" style={{ textAlign: 'right' }}>{dinero(l.precioUnitario)}</td>
                          <td data-label="Descuento">
                            <input className="ef-mini" type="number" min="0" step="0.01" inputMode="decimal" value={l.descuento} onChange={(e) => cambiar(l.clave, 'descuento', Number(e.target.value))} aria-label="Descuento" />
                          </td>
                          <td data-label="ITBMS">
                            <select aria-label="ITBMS de la línea" className="ef-sel" value={l.tasa} onChange={(e) => cambiarTasa(l.clave, e.target.value as Tasa)}>
                              {(Object.keys(ETIQUETA_TASA) as Tasa[]).map((t) => (
                                <option key={t} value={t}>
                                  {ETIQUETA_TASA[t]}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td data-label="Total" className="ef-num" style={{ textAlign: 'right' }}>{dinero(c.total)}</td>
                          <td className="ef-act">
                            <button className="bad btn-sm" onClick={() => quitar(l.clave)}>
                              Quitar
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <aside className="card ef-sum" aria-label="Totales">
          <dl>
            <div>
              <dt>Subtotal</dt>
              <dd>{dinero(totales.subtotal)}</dd>
            </div>
            <div>
              <dt>Descuentos</dt>
              <dd>{dinero(totales.descuento)}</dd>
            </div>
            <div>
              <dt>ITBMS</dt>
              <dd>{dinero(totales.itbms)}</dd>
            </div>
            <div className="ef-gran">
              <dt>Total a cobrar</dt>
              <dd>{dinero(totales.total)}</dd>
            </div>
          </dl>
          {error && (
            <p role="alert" style={{ color: 'var(--bad)', margin: '0 0 10px' }}>
              {error}
            </p>
          )}
          <button className="ok" style={{ width: '100%' }} onClick={emitir} disabled={enviando}>
            {enviando ? 'Emitiendo…' : 'Emitir factura'}
          </button>
        </aside>
      </div>
    </>
  );
}
