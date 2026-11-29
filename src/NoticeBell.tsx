import { useEffect, useState } from 'react';
import { fmtDate } from './config';
import { client, type Notice } from './data';
import { notifyNative } from './nativeNotify';
import { currentUser } from './local/auth';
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

  // Avisos del sistema para el cliente (app de Android): aviso, mensaje del técnico o cotización nuevos. No avisa de lo que ya existía al abrir.
  useEffect(() => {
    const seen = new Set<string>();
    const ready = new Set<string>();
    const feed = (tag: string, items: { id: string }[], make: (x: any) => [string, string] | null) => {
      const first = !ready.has(tag);
      ready.add(tag);
      for (const it of items) {
        const k = tag + it.id;
        if (seen.has(k)) continue;
        seen.add(k);
        if (first || currentUser()?.groups.includes('Tecnicos')) continue; // el técnico ya recibe sus avisos en su módulo
        const m = make(it);
        if (m) void notifyNative(m[0], m[1], k);
      }
    };
    const subs = [
      client.models.Notice.observeQuery().subscribe({ next: ({ items }) => feed('n', items as any[], (n) => (n.read ? null : [n.title, n.message ?? ''])), error: () => undefined }),
      client.models.Comment.observeQuery().subscribe({ next: ({ items }) => feed('c', items as any[], (c) => (c.authorRole === 'CLIENTE' ? null : ['Mensaje del técnico', c.message ?? ''])), error: () => undefined }),
      client.models.Quote.observeQuery().subscribe({ next: ({ items }) => feed('q', items as any[], (q) => ['Nueva cotización', q.number ? `Tienes la cotización ${q.number} para revisar.` : 'Tienes una cotización para revisar.']), error: () => undefined }),
    ];
    return () => subs.forEach((x) => x.unsubscribe());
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
