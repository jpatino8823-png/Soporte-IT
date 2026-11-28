import { TechStatusBadge, type TechStatusData } from './techStatus';
import ChatThread from './ChatThread';
import { sendChat, type ChatState } from './chat';
import type { Me } from './data';

// Módulo del cliente: chat en línea con el técnico, en tiempo real.
export default function ClientChat({
  me,
  chat,
  techStatus,
  onBack,
}: {
  me: Me;
  chat: ChatState;
  techStatus: TechStatusData | null | undefined;
  onBack: () => void;
}) {
  return (
    <div className="card chat-card">
      <div className="chat-head">
        <button type="button" className="ghost" onClick={onBack}>
          ← Volver
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong>💬 Chat con el técnico</strong>
          <div className="muted chat-sub">
            <span className="chat-live" aria-hidden="true" /> En vivo · el técnico responde aquí mismo
          </div>
        </div>
        <TechStatusBadge status={techStatus} />
      </div>
      {chat.error ? (
        <div className="chat-error" style={{ margin: 12 }}>
          No se pudo cargar el chat: {chat.error}
        </div>
      ) : !chat.loaded ? (
        <p className="muted" style={{ padding: 12 }}>
          Cargando…
        </p>
      ) : (
        <ChatThread
          messages={chat.messages}
          mine="CLIENTE"
          onSend={(text) => sendChat('CLIENTE', text, me)}
          onSeen={(iso) => chat.markSeen('me', iso)}
          placeholder="Escribe tu mensaje al técnico…"
          empty={
            <>
              <div style={{ fontSize: 40 }} aria-hidden="true">
                💬
              </div>
              <strong>Hola {me.name.split(' ')[0]}, ¿en qué te ayudamos?</strong>
              <div className="muted">Escribe tu mensaje y el técnico te responderá en este chat.</div>
            </>
          }
        />
      )}
    </div>
  );
}
