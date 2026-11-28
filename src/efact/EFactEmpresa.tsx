import { useEffect, useState, type ChangeEvent } from 'react';
import { client } from '../data';

type Form = {
  ruc: string;
  dv: string;
  razonSocial: string;
  direccion: string;
  telefono: string;
  correo: string;
  ambiente: 'PRUEBAS' | 'PRODUCCION';
};

const VACIO: Form = { ruc: '', dv: '', razonSocial: '', direccion: '', telefono: '', correo: '', ambiente: 'PRUEBAS' };

export default function EFactEmpresa() {
  const [id, setId] = useState<string | null>(null);
  const [f, setF] = useState<Form>(VACIO);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    client.models.FeEmpresa.list().then(({ data }) => {
      const e = data[0];
      if (e) {
        setId(e.id);
        setF({
          ruc: e.ruc,
          dv: e.dv,
          razonSocial: e.razonSocial,
          direccion: e.direccion ?? '',
          telefono: e.telefono ?? '',
          correo: e.correo ?? '',
          ambiente: e.ambiente ?? 'PRUEBAS',
        });
      }
    });
  }, []);

  const set = (k: keyof Form) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function guardar() {
    setMsg('');
    setError('');
    if (!f.ruc.trim() || !f.dv.trim() || !f.razonSocial.trim()) return setError('RUC, DV y razón social son obligatorios.');
    setBusy(true);
    try {
      const datos = {
        ruc: f.ruc.trim(),
        dv: f.dv.trim(),
        razonSocial: f.razonSocial.trim(),
        direccion: f.direccion.trim() || undefined,
        telefono: f.telefono.trim() || undefined,
        correo: f.correo.trim() || undefined,
        ambiente: f.ambiente,
      };
      const res = id ? await client.models.FeEmpresa.update({ id, ...datos }) : await client.models.FeEmpresa.create(datos);
      if (res.errors?.length) throw new Error(res.errors[0].message);
      if (res.data) setId(res.data.id);
      setMsg('Datos guardados.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h2 className="th-h">Mi empresa (emisor)</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Estos datos salen como emisor en cada comprobante auxiliar y deben coincidir con tu RUC registrado en la DGI.
      </p>
      <div className="grid">
        <div>
          <label htmlFor="ef-ruc">RUC</label>
          <input id="ef-ruc" value={f.ruc} onChange={set('ruc')} />
        </div>
        <div>
          <label htmlFor="ef-dv">DV</label>
          <input id="ef-dv" value={f.dv} onChange={set('dv')} maxLength={2} />
        </div>
        <div>
          <label htmlFor="ef-rs">Razón social</label>
          <input id="ef-rs" value={f.razonSocial} onChange={set('razonSocial')} />
        </div>
        <div>
          <label htmlFor="ef-dir">Dirección</label>
          <input id="ef-dir" value={f.direccion} onChange={set('direccion')} />
        </div>
        <div>
          <label htmlFor="ef-tel">Teléfono</label>
          <input id="ef-tel" value={f.telefono} onChange={set('telefono')} inputMode="tel" />
        </div>
        <div>
          <label htmlFor="ef-mail">Correo</label>
          <input id="ef-mail" type="email" value={f.correo} onChange={set('correo')} />
        </div>
        <div>
          <label htmlFor="ef-amb">Ambiente</label>
          <select id="ef-amb" value={f.ambiente} onChange={set('ambiente')}>
            <option value="PRUEBAS">Pruebas</option>
            <option value="PRODUCCION">Producción</option>
          </select>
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
        <button onClick={guardar} disabled={busy}>
          {busy ? 'Guardando…' : 'Guardar datos'}
        </button>
      </div>
    </div>
  );
}
