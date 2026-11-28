import { useEffect, useState } from 'react';
import { BUSINESS, fmtDate, waLink } from './config';
import { byCreated, client } from './data';
import type { Schema } from './local/schema';

type Guest = Schema['GuestRequest']['type'];

const isSoftware = (services: string[]) => services.every((s) => /office/i.test(s));

// Técnico: solicitudes de invitados. "Cotizar" crea un registro de cliente directo con los servicios ya cargados;
// ahí se pone el precio y se envía por WhatsApp o correo (con PDF desde Imprimir / Guardar PDF).
export default function GuestRequests({ onOpenTicket }: { onOpenTicket: (id: string) => void }) {
  const [rows, setRows] = useState<Guest[]>([]);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const sub = client.models.GuestRequest.observeQuery().subscribe({
      next: ({ items }) => setRows([...items].sort(byCreated).reverse()),
      error: (e) => setError(String(e?.message ?? e)),
    });
    return () => sub.unsubscribe();
  }, []);

  const quote = async (g: Guest) => {
    if (g.ticketId) return onOpenTicket(g.ticketId);
    setBusyId(g.id);
    setError('');
    try {
      const services = (g.services ?? []).filter((x): x is string => !!x);
      const title = services.join(', ').slice(0, 80) || 'Servicio';
      const { data, errors } = await client.models.Ticket.create({
        clientName: g.name,
        clientEmail: g.email ?? '',
        clientPhone: g.phone,
        category: isSoftware(services) ? 'SOFTWARE' : 'HARDWARE',
        subcategory: title,
        priority: 'MEDIA',
        status: 'EN_PROCESO',
        title,
        description: ['Servicios solicitados:', ...services.map((s) => `• ${s}`), g.details ? `\n${g.details}` : ''].join('\n'),
        walkIn: true,
      });
      if (errors?.length || !data) throw new Error(errors?.[0]?.message ?? 'No se pudo crear la cotización.');
      await client.models.GuestRequest.update({ id: g.id, ticketId: data.id });
      onOpenTicket(data.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear la cotización.');
    } finally {
      setBusyId('');
    }
  };

  const remove = async (g: Guest) => {
    if (!window.confirm(`¿Eliminar la solicitud de ${g.name}?`)) return;
    await client.models.GuestRequest.delete({ id: g.id }).catch((e) => setError(String(e?.message ?? e)));
  };

  return (
    <div>
      {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
      {!rows.length && <p className="muted">Aún no hay solicitudes de invitados.</p>}
      {rows.map((g) => (
        <div className="ticket-item fx-item" key={g.id} style={{ cursor: 'default' }}>
          <div>
            <strong>{g.name}</strong> <span className={`pill ${g.ticketId ? 'RESUELTO' : ''}`}>{g.ticketId ? 'Cotizada' : 'Nueva'}</span>
            <div>{(g.services ?? []).join(' · ')}</div>
            {g.details && <div className="muted">{g.details}</div>}
            <div className="muted">
              📞 {g.phone}
              {g.email ? ` · ✉️ ${g.email}` : ''} · {fmtDate(g.createdAt)}
            </div>
          </div>
          <div className="row">
            <button disabled={busyId === g.id} onClick={() => quote(g)}>
              {g.ticketId ? 'Abrir cotización' : busyId === g.id ? 'Creando…' : '💲 Cotizar / poner precio'}
            </button>
            <a
              className="ghost wa-btn"
              href={waLink(g.phone, `Hola ${g.name}, te escribe ${BUSINESS.name} sobre tu solicitud de cotización.`)}
              target="_blank"
              rel="noreferrer"
            >
              💬
            </a>
            <button className="ghost" onClick={() => remove(g)} style={{ color: 'var(--bad)' }}>
              🗑️
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
