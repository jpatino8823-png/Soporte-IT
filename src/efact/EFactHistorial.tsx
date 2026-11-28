import { useEffect, useState } from 'react';
import { client, type FeFactura } from '../data';
import { listAll } from '../approvedQuotes';
import { dinero } from './itbms';
import EFactDetalle from './EFactDetalle';

const ESTADO: Record<string, string> = {
  BORRADOR: 'Borrador',
  ENVIADA: 'Enviada',
  AUTORIZADA: 'Autorizada',
  RECHAZADA: 'Rechazada',
  ANULADA: 'Anulada',
};

export default function EFactHistorial() {
  const [lista, setLista] = useState<FeFactura[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [abierta, setAbierta] = useState<FeFactura | null>(null);

  useEffect(() => {
    listAll<FeFactura>((t) => client.models.FeFactura.list({ limit: 1000, nextToken: t }))
      .then((data) => setLista([...data].sort((a, b) => b.fecha.localeCompare(a.fecha))))
      .catch(() => setError('No se pudo cargar el historial.'))
      .finally(() => setCargando(false));
  }, []);

  return (
    <div className="card">
      <h2 className="th-h">
        Historial de comprobantes auxiliares {lista.length > 0 && <span className="mn-badge">{lista.length}</span>}
      </h2>
      {error && (
        <p role="alert" style={{ color: 'var(--bad)' }}>
          {error}
        </p>
      )}
      {cargando ? (
        <p className="muted">Cargando…</p>
      ) : lista.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          Todavía no has emitido comprobantes auxiliares.
        </p>
      ) : (
        <div className="ef-hist-wrap">
          <table className="mn-table ef-resp ef-hist">
            <thead>
              <tr>
                <th>Número</th>
                <th>Fecha</th>
                <th>Estado</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lista.map((f) => (
                <tr key={f.id}>
                  <td data-label="Número" className="ef-main">{f.numero}</td>
                  <td data-label="Fecha">{new Date(f.fecha).toLocaleDateString('es-PA')}</td>
                  <td data-label="Estado">
                    <span className={`ef-st ${f.estado ?? ''}`}>{ESTADO[f.estado ?? ''] ?? f.estado}</span>
                  </td>
                  <td data-label="Total" className="ef-num" style={{ textAlign: 'right' }}>{dinero(f.total)}</td>
                  <td className="ef-act">
                    <button className="ghost btn-sm" onClick={() => setAbierta(f)}>
                      Ver
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {abierta && (
        <EFactDetalle
          factura={abierta}
          onClose={() => setAbierta(null)}
          onEliminada={(id) => {
            setLista((l) => l.filter((x) => x.id !== id));
            setAbierta(null);
          }}
        />
      )}
    </div>
  );
}
