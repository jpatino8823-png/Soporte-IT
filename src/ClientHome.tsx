import { FxTile as Tile } from './FxTile';
import type { Ticket } from './data';

// Accesos rápidos del cliente: iconos grandes e interactivos con contadores animados que además filtran la lista.
export default function ClientHome({
  tickets,
  active,
  onFilter,
  onNew,
  onRemote,
  onChat,
  chatUnread,
  whatsappHref,
  techName,
}: {
  tickets: Ticket[];
  active: string;
  onFilter: (status: string) => void;
  onNew: () => void;
  onRemote: () => void;
  onChat: () => void;
  chatUnread: number;
  whatsappHref: string;
  techName?: string;
}) {
  const by = (s: string) => tickets.filter((t) => t.status === s).length;
  const quoted = by('COTIZADO');
  const toggle = (s: string) => onFilter(active === s ? '' : s);

  return (
    <div className="fx-grid fx-compact" role="group" aria-label="Accesos rápidos">
      <Tile icon="➕" label="Nueva solicitud" hint="Pide soporte" onClick={onNew} />
      <Tile
        icon="🗨️"
        label="Chat en línea"
        hint={chatUnread ? 'Mensaje nuevo' : 'Habla con el técnico'}
        count={chatUnread || undefined}
        alert={chatUnread > 0}
        onClick={onChat}
      />
      <Tile icon="🖥️" label="Soporte remoto" hint="Te ayudamos a distancia" onClick={onRemote} />
      <Tile icon="📋" label="Todas" count={tickets.length} active={!active} onClick={() => onFilter('')} />
      <Tile icon="🛠️" label="En proceso" count={by('EN_PROCESO') + by('EN_REVISION')} active={active === 'EN_PROCESO'} onClick={() => toggle('EN_PROCESO')} />
      <Tile
        icon="💰"
        label="Cotizadas"
        hint={quoted ? 'Por responder' : undefined}
        count={quoted}
        alert={quoted > 0}
        active={active === 'COTIZADO'}
        onClick={() => toggle('COTIZADO')}
      />
      <Tile icon="✅" label="Resueltas" count={by('RESUELTO')} active={active === 'RESUELTO'} onClick={() => toggle('RESUELTO')} />
      <Tile icon="💬" label="WhatsApp" hint={techName ? `Habla con ${techName}` : 'Habla con el técnico'} href={whatsappHref} />
    </div>
  );
}
