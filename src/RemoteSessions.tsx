import { useEffect, useMemo, useState } from 'react';
import { fmtDate, waLink } from './config';
import { client, type Me, type RemoteAccess as RemoteRow, type Ticket } from './data';
import { StatePill, TechControls } from './RemoteAccess';
import { formatAnydeskId, remoteState } from './remote';

// Módulo del técnico: soporte remoto. Los clientes comparten su ID de AnyDesk; el técnico les pide permiso y,
// cuando lo autorizan, se conecta desde aquí.
const ORDER: Record<string, number> = { SOLICITADA: 0, AUTORIZADA: 1, COMPARTIDO: 2, VENCIDA: 3, RECHAZADA: 4, FINALIZADA: 5 };

export default function RemoteSessions({ me, tickets, onOpenTicket }: { me: Me; tickets: Ticket[]; onOpenTicket: (id: string) => void }) {
  const [rows, setRows] = useState<RemoteRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const sub = client.models.RemoteAccess.observeQuery().subscribe({
      next: ({ items }: { items: RemoteRow[] }) => {
        setRows([...items]);
        setLoaded(true);
      },
      error: () => setLoaded(true),
    });
    return () => sub.unsubscribe();
  }, []);
  const byId = useMemo(() => new Map(tickets.map((t) => [t.id, t])), [tickets]);
  const sorted = useMemo(
    () => [...rows].sort((a, b) => ORDER[remoteState(a)] - ORDER[remoteState(b)] || (b.createdAt ?? '').localeCompare(a.createdAt ?? '')),
    [rows],
  );

  const remove = async (r: RemoteRow) => {
    if (!window.confirm(`¿Quitar a ${r.clientName} de esta lista? También se retira cualquier permiso.`)) return;
    try {
      await client.models.RemoteAccess.delete({ id: r.id });
    } catch (e) {
      window.alert(e instanceof Error ? e.message : 'No se pudo quitar.');
    }
  };

  return (
    <div className="card">
      <h2 className="fx-title" style={{ marginTop: 0 }}>Soporte remoto</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        1) El cliente comparte su ID de AnyDesk desde su módulo. 2) Tú le pides permiso. 3) Cuando lo autoriza (con los permisos que elija) puedes conectarte; él además acepta en AnyDesk.
      </p>
      {!loaded && <p className="muted">Cargando…</p>}
      {loaded && !rows.length && <p className="muted">Todavía no hay IDs compartidos.</p>}
      <ul className="bl-list">
        {sorted.map((r) => {
          const t = byId.get(r.ticketId);
          return (
            <li key={r.id} className="bl-row ra-row">
              <div className="ra-main">
                <div>
                  <strong>{r.clientName}</strong> <StatePill row={r} />
                </div>
                <div className="ra-id ra-id-sm">{formatAnydeskId(r.remoteId)}</div>
                <small className="muted">
                  Compartido {fmtDate(r.createdAt)}
                  {t ? ` · ${t.title}` : ''}
                </small>
                <TechControls row={r} me={me} />
              </div>
              <div className="ra-actions">
                {t && (
                  <button type="button" className="ghost" onClick={() => onOpenTicket(r.ticketId)}>
                    Ver solicitud
                  </button>
                )}
                {r.clientPhone && (
                  <a className="link-btn" href={waLink(r.clientPhone, `Hola ${r.clientName}, soy el técnico de soporte. Te pedí permiso en la app para conectarme a tu equipo con AnyDesk.`)} target="_blank" rel="noopener noreferrer">
                    WhatsApp
                  </a>
                )}
                <button type="button" className="ghost" style={{ color: 'var(--bad)' }} aria-label={`Quitar ${r.clientName}`} onClick={() => void remove(r)}>
                  🗑️
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
