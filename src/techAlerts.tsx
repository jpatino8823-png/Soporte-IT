import { useCallback, useEffect, useState } from 'react';
import { STALE_DAYS, fmtDate, money } from './config';
import { client, type Quote, type QuoteResponse } from './data';
import { enablePush, pushSupported } from './push';
import { notifyNative } from './nativeNotify';

export type Alert = { id: string; ticketId: string; title: string; message: string; at: string; read: boolean };

// Aviso del sistema con la app abierta. En celulares (Android) el constructor "new Notification()" no existe:
// hay que usar registration.showNotification(). Si el dispositivo ya recibe push, lo muestra el service worker.
const popup = async (title: string, body: string) => {
  if (await notifyNative(title, body, title + body)) return; // app de Android: aviso nativo
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) {
      const sub = 'PushManager' in window ? await reg.pushManager.getSubscription() : null;
      if (sub) return; // el push ya lo avisa
      await reg.showNotification(title, { body, icon: '/icon-192.png', badge: '/icon-192.png' });
      return;
    }
    new Notification(title, { body, icon: '/icon-192.png' }); // escritorio sin service worker (desarrollo)
  } catch (e) {
    console.warn('No se pudo mostrar la notificación', e);
  }
};

// Avisos en tiempo real para el técnico: solicitud nueva y mensajes de clientes (mientras la app está abierta).
export function useTechAlerts(enabled: boolean) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [stale, setStale] = useState<Alert[]>([]);
  const [staleRead, setStaleRead] = useState<Set<string>>(new Set());

  // Cotizaciones con más de STALE_DAYS días sin respuesta del cliente (recordatorio dentro de la app).
  useEffect(() => {
    if (!enabled) return;
    let quotes: Quote[] = [];
    let responses: QuoteResponse[] = [];
    const recompute = () => {
      const answered = new Set(responses.map((r) => r.quoteId));
      const limit = Date.now() - STALE_DAYS * 86_400_000;
      setStale(
        quotes
          .filter((q) => !answered.has(q.id) && new Date(q.createdAt).getTime() < limit)
          .map((q) => ({
            id: `stale-${q.id}`,
            ticketId: q.ticketId,
            title: 'Cotización sin aprobar',
            message: `${q.number} · ${money(q.total)} · ${Math.floor((Date.now() - new Date(q.createdAt).getTime()) / 86_400_000)} días sin respuesta`,
            at: q.createdAt,
            read: false,
          })),
      );
    };
    const s1 = client.models.Quote.observeQuery().subscribe({
      next: ({ items }) => {
        quotes = items as Quote[];
        recompute();
      },
      error: (e: unknown) => console.error(e),
    });
    const s2 = client.models.QuoteResponse.observeQuery().subscribe({
      next: ({ items }) => {
        responses = items as QuoteResponse[];
        recompute();
      },
      error: (e: unknown) => console.error(e),
    });
    return () => {
      s1.unsubscribe();
      s2.unsubscribe();
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const add = (a: Alert) => {
      setAlerts((p) => [a, ...p].slice(0, 30));
      popup(a.title, a.message);
    };
    const s1 = client.models.Ticket.onCreate().subscribe({
      next: (t) =>
        add({ id: `t-${t.id}`, ticketId: t.id, title: 'Nueva solicitud', message: `${t.clientName}: ${t.title}`, at: t.createdAt, read: false }),
      error: (e: unknown) => console.error(e),
    });
    const s2 = client.models.Comment.onCreate().subscribe({
      next: (c) =>
        c.authorRole === 'CLIENTE' &&
        add({ id: `c-${c.id}`, ticketId: c.ticketId, title: `Mensaje de ${c.authorName}`, message: c.message, at: c.createdAt, read: false }),
      error: (e: unknown) => console.error(e),
    });
    // Cliente acepta o rechaza una cotización
    const s3 = client.models.QuoteResponse.onCreate().subscribe({
      next: (r) =>
        r.ticketId &&
        add({
          id: `q-${r.id}`,
          ticketId: r.ticketId,
          title: r.decision === 'ACEPTADA' ? 'Cotización aceptada' : 'Cotización rechazada',
          message: r.decision === 'ACEPTADA' ? `Pago ${r.paymentMethod === 'ACH' ? 'por ACH (con comprobante)' : r.paymentMethod === 'KUARA' ? 'por Kuara' : 'en efectivo'}` : 'El cliente la rechazó',
          at: r.createdAt,
          read: false,
        }),
      error: (e: unknown) => console.error(e),
    });
    return () => {
      s1.unsubscribe();
      s2.unsubscribe();
      s3.unsubscribe();
    };
  }, [enabled]);

  const markRead = useCallback((id: string) => {
    if (id.startsWith('stale-')) setStaleRead((p) => new Set(p).add(id));
    else setAlerts((p) => p.map((a) => (a.id === id ? { ...a, read: true } : a)));
  }, []);
  const all = [...stale.map((a) => ({ ...a, read: staleRead.has(a.id) })), ...alerts];
  return { alerts: all, markRead };
}

export function TechBell({ alerts, onOpen }: { alerts: Alert[]; onOpen: (a: Alert) => void }) {
  const [open, setOpen] = useState(false);
  const unread = alerts.filter((a) => !a.read).length;
  const canAsk = 'Notification' in window && Notification.permission === 'default';
  return (
    <div className="bell no-print">
      <button className={`ghost${unread > 0 ? ' bell-ring' : ''}`} onClick={() => setOpen((o) => !o)} aria-label="Notificaciones">
        🔔{unread > 0 && <span className="bell-badge">{unread}</span>}
      </button>
      {open && (
        <div className="bell-panel">
          {canAsk && (
            <button className="ghost" style={{ margin: 6 }} onClick={() => (pushSupported() ? enablePush() : Notification.requestPermission()).then(() => setOpen(false))}>
              Activar avisos del navegador
            </button>
          )}
          {!alerts.length && <p className="muted" style={{ margin: 8 }}>Sin notificaciones nuevas.</p>}
          {alerts.map((a) => (
            <div
              key={a.id}
              className={`bell-item ${a.read ? '' : 'unread'}`}
              onClick={() => {
                setOpen(false);
                onOpen(a);
              }}
            >
              <strong>{a.title}</strong>
              <div>{a.message}</div>
              <small className="muted">{fmtDate(a.at)}</small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
