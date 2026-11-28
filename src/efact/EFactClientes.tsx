import { useState } from 'react';
import { client } from '../data';
import { KIND_LABEL, validEmail, type EClient, type FeData } from './sources';

type Tipo = 'CONTRIBUYENTE' | 'CONSUMIDOR_FINAL' | 'EXTRANJERO';
const ETIQ: Record<Tipo, string> = {
  CONTRIBUYENTE: 'Contribuyente (RUC)',
  CONSUMIDOR_FINAL: 'Consumidor final',
  EXTRANJERO: 'Extranjero',
};

// Lista todos los clientes que el técnico ya tiene en la app (solicitudes, inventario y cuentas) y los agregados solo para facturar.
// Aquí se completan los datos fiscales de cada uno (tipo de receptor, RUC y DV), que se usan al emitir la factura.
export default function EFactClientes({ data }: { data: FeData }) {
  const { clients } = data;
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [find, setFind] = useState('');
  const [editKey, setEditKey] = useState<string | null>(null);
  const [eTipo, setETipo] = useState<Tipo>('CONSUMIDOR_FINAL');
  const [eRuc, setERuc] = useState('');
  const [eDv, setEDv] = useState('');

  const [tipo, setTipo] = useState<Tipo>('CONTRIBUYENTE');
  const [ruc, setRuc] = useState('');
  const [dv, setDv] = useState('');
  const [nombre, setNombre] = useState('');
  const [correo, setCorreo] = useState('');
  const [telefono, setTelefono] = useState('');
  const [direccion, setDireccion] = useState('');

  async function crear() {
    setError('');
    setMsg('');
    if (!nombre.trim()) return setError('Escribe el nombre o la razón social.');
    if (tipo === 'CONTRIBUYENTE' && !ruc.trim()) return setError('Un contribuyente necesita RUC o cédula.');
    if (correo.trim() && !validEmail(correo)) return setError('El correo no es válido.');
    setBusy(true);
    try {
      const res = await client.models.FeCliente.create({
        tipoReceptor: tipo,
        ruc: ruc.trim() || undefined,
        dv: dv.trim() || undefined,
        nombre: nombre.trim(),
        correo: correo.trim() || undefined,
        telefono: telefono.trim() || undefined,
        direccion: direccion.trim() || undefined,
      });
      if (res.errors?.length) throw new Error(res.errors[0].message);
      setRuc('');
      setDv('');
      setNombre('');
      setCorreo('');
      setTelefono('');
      setDireccion('');
      setMsg('Cliente agregado.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el cliente.');
    } finally {
      setBusy(false);
    }
  }

  function editar(c: EClient) {
    setEditKey(c.key);
    setETipo((c.fe?.tipoReceptor ?? 'CONSUMIDOR_FINAL') as Tipo);
    setERuc(c.fe?.ruc ?? '');
    setEDv(c.fe?.dv ?? '');
    setError('');
    setMsg('');
  }

  async function guardarFiscal(c: EClient) {
    setError('');
    if (eTipo === 'CONTRIBUYENTE' && !eRuc.trim()) return setError('Un contribuyente necesita RUC o cédula.');
    setBusy(true);
    try {
      const res = c.fe
        ? await client.models.FeCliente.update({ id: c.fe.id, tipoReceptor: eTipo, ruc: eRuc.trim() || null, dv: eDv.trim() || null })
        : await client.models.FeCliente.create({
            tipoReceptor: eTipo,
            ruc: eRuc.trim() || undefined,
            dv: eDv.trim() || undefined,
            nombre: c.name,
            correo: validEmail(c.email) ? c.email.trim() : undefined,
            telefono: c.phone || undefined,
            direccion: c.address || undefined,
          });
      if (res.errors?.length) throw new Error(res.errors[0].message);
      setEditKey(null);
      setMsg(`Datos fiscales de ${c.name} guardados.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron guardar los datos fiscales.');
    } finally {
      setBusy(false);
    }
  }

  async function borrar(c: EClient) {
    if (!c.fe || !window.confirm(`¿Quitar a "${c.name}" del comprobante auxiliar?\n\nLas facturas ya emitidas no cambian.`)) return;
    const res = await client.models.FeCliente.delete({ id: c.fe.id });
    if (res.errors?.length) setError(res.errors[0].message);
  }

  const needle = find.trim().toLowerCase();
  const shown = clients.filter((c) => !needle || `${c.name} ${c.email} ${c.phone} ${c.fe?.ruc ?? ''}`.toLowerCase().includes(needle));

  return (
    <>
      <div className="card">
        <h2 className="th-h">Agregar solo para facturar</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
          Tus clientes de solicitudes, inventario y cuentas ya aparecen abajo solos. Usa este formulario únicamente para alguien que no esté registrado.
        </p>
        <div className="grid">
          <div>
            <label htmlFor="efc-tipo">Tipo</label>
            <select id="efc-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as Tipo)}>
              {(Object.keys(ETIQ) as Tipo[]).map((t) => (
                <option key={t} value={t}>
                  {ETIQ[t]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="efc-ruc">RUC / Cédula</label>
            <input id="efc-ruc" value={ruc} onChange={(e) => setRuc(e.target.value)} />
          </div>
          <div>
            <label htmlFor="efc-dv">DV</label>
            <input id="efc-dv" value={dv} onChange={(e) => setDv(e.target.value)} maxLength={2} />
          </div>
          <div>
            <label htmlFor="efc-nom">Nombre o razón social</label>
            <input id="efc-nom" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </div>
          <div>
            <label htmlFor="efc-mail">Correo</label>
            <input id="efc-mail" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} />
          </div>
          <div>
            <label htmlFor="efc-tel">Teléfono</label>
            <input id="efc-tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} inputMode="tel" />
          </div>
          <div>
            <label htmlFor="efc-dir">Dirección</label>
            <input id="efc-dir" value={direccion} onChange={(e) => setDireccion(e.target.value)} />
          </div>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button onClick={crear} disabled={busy}>
            {busy ? 'Guardando…' : 'Agregar cliente'}
          </button>
        </div>
      </div>

      <div className="card">
        <h2 className="th-h">
          Clientes {clients.length > 0 && <span className="mn-badge">{clients.length}</span>}
        </h2>
        {error && (
          <p role="alert" style={{ color: 'var(--bad)', margin: '0 0 10px' }}>
            {error}
          </p>
        )}
        {msg && (
          <p role="status" style={{ color: 'var(--ok)', margin: '0 0 10px' }}>
            ✓ {msg}
          </p>
        )}
        <input aria-label="Buscar cliente" placeholder="🔍 Buscar por nombre, correo, teléfono o RUC…" value={find} onChange={(e) => setFind(e.target.value)} style={{ marginBottom: 10 }} />
        {shown.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            {clients.length ? 'Ningún cliente coincide con la búsqueda.' : 'Aún no hay clientes. Los que registres en la app aparecerán aquí.'}
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="mn-table">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Origen</th>
                  <th>Contacto</th>
                  <th>Datos fiscales</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.key}>
                    <td style={{ whiteSpace: 'normal' }}>{c.name}</td>
                    <td>
                      <span className={`ef-src ${c.kind}`}>{KIND_LABEL[c.kind]}</span>
                    </td>
                    <td style={{ whiteSpace: 'normal' }}>{c.email || c.phone || '—'}</td>
                    <td style={{ whiteSpace: 'normal' }}>
                      {editKey === c.key ? (
                        <div className="ef-edit">
                          <select aria-label="Tipo de receptor" value={eTipo} onChange={(e) => setETipo(e.target.value as Tipo)}>
                            {(Object.keys(ETIQ) as Tipo[]).map((t) => (
                              <option key={t} value={t}>
                                {ETIQ[t]}
                              </option>
                            ))}
                          </select>
                          <input aria-label="RUC o cédula" placeholder="RUC / Cédula" value={eRuc} onChange={(e) => setERuc(e.target.value)} />
                          <input aria-label="DV" placeholder="DV" maxLength={2} value={eDv} onChange={(e) => setEDv(e.target.value)} style={{ maxWidth: 70 }} />
                        </div>
                      ) : c.fe ? (
                        `${ETIQ[(c.fe.tipoReceptor ?? 'CONSUMIDOR_FINAL') as Tipo]}${c.fe.ruc ? ` · ${c.fe.ruc}${c.fe.dv ? '-' + c.fe.dv : ''}` : ''}`
                      ) : (
                        <span className="muted">Sin completar</span>
                      )}
                    </td>
                    <td>
                      {editKey === c.key ? (
                        <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                          <button className="btn-sm" onClick={() => guardarFiscal(c)} disabled={busy}>
                            Guardar
                          </button>
                          <button className="ghost btn-sm" onClick={() => setEditKey(null)} disabled={busy}>
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                          <button className="ghost btn-sm" onClick={() => editar(c)}>
                            Datos fiscales
                          </button>
                          {c.kind === 'FISCAL' && (
                            <button className="bad btn-sm" onClick={() => borrar(c)}>
                              Quitar
                            </button>
                          )}
                        </div>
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
