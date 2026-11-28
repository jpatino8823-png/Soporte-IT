import { useEffect, useState } from 'react';
import { fmtDate } from './config';
import { client, type Notice } from './data';
import { setAppBadge } from './badge';

export default function NoticeBell({
  ticketIds,
  onOpen,
}: {
  ticketIds: string[];
  onOpen: (ticketId: string) => void;
}) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const sub = client.models.Notice.observeQuery().subscribe({
      next: ({ items }) =>
        setNotices([...items].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))),
      error: (e: unknown) => console.error(e),
    });
    return () => sub.unsubscribe();
  }, []);

  // Solo los avisos de las solicitudes de este usuario (un técnico que entra como cliente ve todos por permisos).
  const mine = notices.filter((n) => ticketIds.includes(n.ticketId));
  const unread = mine.filter((n) => !n.read).length;

  // Contador en el icono de la app instalada
  useEffect(() => {
    setAppBadge(unread);
  }, [unread]);

  const openNotice = async (n: Notice) => {
    setOpen(false);
    onOpen(n.ticketId);
    if (!n.read) await client.models.Notice.update({ id: n.id, read: true });
  };

  return (
    <div className="bell no-print">
      <button className={`ghost${unread > 0 ? ' bell-ring' : ''}`} onClick={() => setOpen((o) => !o)} aria-label="Notificaciones">
        🔔{unread > 0 && <span className="bell-badge">{unread}</span>}
      </button>
      {open && (
        <div className="bell-panel">
          {!mine.length && <p className="muted" style={{ margin: 8 }}>Sin notificaciones.</p>}
          {mine.slice(0, 15).map((n) => (
            <div key={n.id} className={`bell-item ${n.read ? '' : 'unread'}`} onClick={() => openNotice(n)}>
              <strong>{n.title}</strong>
              {n.message && <div>{n.message}</div>}
              <small className="muted">{fmtDate(n.createdAt)}</small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
