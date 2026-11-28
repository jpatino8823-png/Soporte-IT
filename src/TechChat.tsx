import { useState } from 'react';
import ChatThread from './ChatThread';
import { deleteConversation, sendChat, setConversationArchived, type ChatState, type Conversation } from './chat';
import type { Me } from './data';

const when = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('es-PA', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('es-PA', { day: 'numeric', month: 'short' });
};

// Módulo del técnico: conversaciones del chat en línea con los clientes, en tiempo real.
export default function TechChat({ me, chat }: { me: Me; chat: ChatState }) {
  const [openOwner, setOpenOwner] = useState<string | null>(null);
  const conv = chat.conversations.find((c) => c.owner === openOwner);
  const [tab, setTab] = useState<'activos' | 'archivados'>('activos');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const archive = async (c: Conversation, archived: boolean) => {
    setBusy(true);
    setNote('');
    try {
      await setConversationArchived(c, chat.archives, archived);
      if (openOwner === c.owner) setOpenOwner(null);
      setNote(archived ? 'Chat archivado. Si el cliente escribe otra vez, vuelve a la lista principal.' : 'Chat devuelto a la lista principal.');
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'No se pudo completar la acción.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (c: Conversation) => {
    if (!window.confirm(`¿Eliminar el chat con ${c.clientName} de tu lista?\n\nDejarás de ver estos ${c.messages.length} mensajes. El cliente conserva su historial completo. Si él escribe de nuevo, aparecerá una conversación nueva.\n\nSi prefieres poder recuperarlo, usa Archivar.`)) return;
    setBusy(true);
    setNote('');
    try {
      await deleteConversation(c, chat.archives);
      if (openOwner === c.owner) setOpenOwner(null);
      setNote('Chat eliminado de tu lista. El cliente conserva su historial.');
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'No se pudo eliminar el chat.');
    } finally {
      setBusy(false);
    }
  };

  if (chat.error) {
    return (
      <div className="card" style={{ borderColor: 'var(--bad)' }}>
        <strong>No se pudo cargar el chat.</strong>
        <pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>{chat.error}</pre>
      </div>
    );
  }

  if (conv) {
    return (
      <div className="card chat-card">
        <div className="chat-head">
          <button type="button" className="ghost" onClick={() => setOpenOwner(null)}>
            ← Chats
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong>{conv.clientName}</strong>
            <div className="muted chat-sub">
              <span className="chat-live" aria-hidden="true" /> {conv.clientEmail || 'En vivo'}
            </div>
          </div>
          <button type="button" className="ghost chat-act" disabled={busy} onClick={() => archive(conv, !conv.archived)} aria-label={conv.archived ? 'Desarchivar chat' : 'Archivar chat'} title={conv.archived ? 'Desarchivar' : 'Archivar'}>
            {conv.archived ? '📤' : '📥'}
          </button>
          <button type="button" className="ghost chat-act" disabled={busy} onClick={() => remove(conv)} aria-label="Eliminar chat" title="Eliminar">
            🗑️
          </button>
        </div>
        {note && <p className="muted" role="status" style={{ margin: '6px 12px' }}>{note}</p>}
        <ChatThread
          messages={conv.messages}
          mine="TECNICO"
          onSend={(text) => sendChat('TECNICO', text, me, conv)}
          onSeen={(iso) => chat.markSeen(conv.owner, iso)}
          placeholder={`Responder a ${conv.clientName.split(' ')[0]}…`}
        />
      </div>
    );
  }

  if (!chat.loaded) return <p className="muted">Cargando…</p>;
  if (!chat.conversations.length) {
    return (
      <div className="card chat-empty">
        <div style={{ fontSize: 40 }} aria-hidden="true">
          💬
        </div>
        <strong>Aún no hay conversaciones</strong>
        <div className="muted">Cuando un cliente te escriba desde su chat, aparecerá aquí al instante.</div>
      </div>
    );
  }

  const active = chat.conversations.filter((c) => !c.archived);
  const archived = chat.conversations.filter((c) => c.archived);
  const list = tab === 'activos' ? active : archived;

  return (
    <div>
      <div className="row" style={{ marginBottom: 8 }}>
        <button type="button" className={tab === 'activos' ? '' : 'ghost'} onClick={() => setTab('activos')}>
          Chats ({active.length})
        </button>
        <button type="button" className={tab === 'archivados' ? '' : 'ghost'} onClick={() => setTab('archivados')}>
          📥 Archivados ({archived.length})
        </button>
      </div>
      {note && (
        <p className="muted" role="status" style={{ margin: '0 0 8px' }}>
          {note}
        </p>
      )}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {!list.length && (
          <p className="muted" style={{ padding: 14, margin: 0 }}>
            {tab === 'activos' ? 'No hay chats en la lista principal.' : 'No hay chats archivados.'}
          </p>
        )}
        {list.map((c) => {
          const mineLast = c.last.sender === 'TECNICO';
          return (
            <div className="chat-row" key={c.owner}>
              <button type="button" className="chat-conv" onClick={() => setOpenOwner(c.owner)}>
                <span className="chat-avatar" aria-hidden="true">
                  {(c.clientName || '?').charAt(0).toUpperCase()}
                </span>
                <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                  <strong className={c.unread ? 'chat-unread-name' : ''}>{c.clientName}</strong>
                  <span className="chat-preview">
                    {mineLast ? 'Tú: ' : ''}
                    {c.last.text}
                  </span>
                </span>
                <span className="chat-conv-side">
                  <small className="muted">{when(c.last.createdAt)}</small>
                  {c.unread > 0 && !c.archived && <span className="chat-badge">{c.unread}</span>}
                </span>
              </button>
              <div className="chat-row-acts">
                <button type="button" className="ghost chat-act" disabled={busy} onClick={() => archive(c, !c.archived)} aria-label={c.archived ? `Desarchivar chat con ${c.clientName}` : `Archivar chat con ${c.clientName}`} title={c.archived ? 'Desarchivar' : 'Archivar'}>
                  {c.archived ? '📤' : '📥'}
                </button>
                <button type="button" className="ghost chat-act" disabled={busy} onClick={() => remove(c)} aria-label={`Eliminar chat con ${c.clientName}`} title="Eliminar">
                  🗑️
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
