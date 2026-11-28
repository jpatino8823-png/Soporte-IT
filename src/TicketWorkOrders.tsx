import { useEffect, useState } from 'react';
import WorkOrderView from './WorkOrderView';
import { fmtDate } from './config';
import { client, type Me, type WorkOrder } from './data';
import { fmtDay, orderState, STATE_LABEL, typeById } from './workOrderTypes';

// Órdenes de trabajo de una solicitud. El cliente solo ve las que el técnico ya le envió (constancia del trabajo realizado);
// el técnico ve todas las de esa solicitud.
export default function TicketWorkOrders({ ticketId, me }: { ticketId: string; me: Me }) {
  const [orders, setOrders] = useState<WorkOrder[]>([]);
  const [viewingId, setViewingId] = useState<string | null>(null);

  useEffect(() => {
    const sub = client.models.WorkOrder.observeQuery({ filter: { ticketId: { eq: ticketId } } }).subscribe({
      next: ({ items }: { items: WorkOrder[] }) =>
        setOrders([...items].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))),
      error: (e: unknown) => console.warn('No se pudieron leer las órdenes de trabajo', e),
    });
    return () => sub.unsubscribe();
  }, [ticketId]);

  const shown = me.isTech ? orders : orders.filter((o) => o.sentAt);
  const viewing = orders.find((o) => o.id === viewingId) ?? null;
  if (!shown.length) return null;

  return (
    <div className="card">
      <h3 style={{ margin: 0 }}>Órdenes de trabajo</h3>
      <p className="muted" style={{ margin: '4px 0 0' }}>
        Constancia del trabajo realizado.
      </p>
      {shown.map((o) => (
        <div className="ticket-item" key={o.id} style={{ cursor: 'default', marginTop: 10 }}>
          <div>
            <strong>{o.number}</strong> · {typeById(o.serviceType)?.icon ?? '🧩'} {o.serviceLabel}
            <div className="muted">
              {o.serviceDate ? fmtDay(o.serviceDate) : fmtDate(o.createdAt)}
              {me.isTech && ` · ${STATE_LABEL[orderState(o)]}`}
            </div>
          </div>
          <button className="ghost" onClick={() => setViewingId(o.id)}>
            Ver constancia
          </button>
        </div>
      ))}
      {viewing && <WorkOrderView order={viewing} canSend={me.isTech} onClose={() => setViewingId(null)} />}
    </div>
  );
}
