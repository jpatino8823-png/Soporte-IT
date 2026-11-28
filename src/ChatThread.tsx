import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { MAX_CHAT_LENGTH } from './chat';
import type { ChatMessage } from './data';

const timeOf = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('es-PA', { hour: '2-digit', minute: '2-digit' }) : '';

const dayOf = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const t = new Date();
  const y = new Date();
  y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return 'Hoy';
  if (d.toDateString() === y.toDateString()) return 'Ayer';
  return d.toLocaleDateString('es-PA', { weekday: 'long', day: 'numeric', month: 'long' });
};

// Hilo de mensajes + caja para escribir. Lo usan el cliente y el técnico (mine = quién escribe aquí).
export default function ChatThread({
  messages,
  mine,
  onSend,
  onSeen,
  empty,
  placeholder = 'Escribe un mensaje…',
}: {
  messages: ChatMessage[];
  mine: 'CLIENTE' | 'TECNICO';
  onSend: (text: string) => Promise<void>;
  /** Se llama con la hora del último mensaje del otro lado cuando está a la vista. */
  onSeen?: (iso: string) => void;
  empty?: ReactNode;
  placeholder?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // Al llegar un mensaje nuevo se baja al final (si ya estabas abajo o si lo escribiste tú).
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages.length]);

  // Marca como visto lo que llegó del otro lado mientras la conversación está abierta.
  const lastOther = [...messages].reverse().find((m) => m.sender !== mine)?.createdAt ?? '';
  useEffect(() => {
    if (!lastOther || !onSeen) return;
    const mark = () => document.visibilityState === 'visible' && onSeen(lastOther);
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [lastOther, onSeen]);

  const grow = () => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  };

  const send = async () => {
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    setError('');
    stick.current = true;
    try {
      await onSend(value);
      setText('');
      requestAnimationFrame(grow);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar el mensaje.');
    } finally {
      setSending(false);
      areaRef.current?.focus();
    }
  };

  let lastDay = '';
  let lastSender = '';

  return (
    <>
      <div
        className="chat-list"
        ref={listRef}
        role="log"
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {!messages.length && <div className="chat-empty">{empty}</div>}
        {messages.map((m) => {
          const day = dayOf(m.createdAt);
          const showDay = day !== lastDay;
          lastDay = day;
          const own = m.sender === mine;
          const showWho = !own && lastSender !== m.sender;
          lastSender = m.sender ?? '';
          const pending = (m as { __pending?: boolean }).__pending;
          return (
            <div className="chat-row" key={m.id}>
              {showDay && <div className="chat-day">{day}</div>}
              <div className={`chat-msg ${own ? 'me' : 'them'}`}>
                {showWho && <div className="chat-who">{m.authorName}</div>}
                {m.text}
                <div className="chat-meta">{pending ? '⏳ enviando…' : timeOf(m.createdAt)}</div>
              </div>
            </div>
          );
        })}
      </div>
      {error && <div className="chat-error">{error}</div>}
      <div className="chat-compose">
        <textarea
          ref={areaRef}
          rows={1}
          maxLength={MAX_CHAT_LENGTH}
          placeholder={placeholder}
          value={text}
          aria-label="Mensaje"
          onChange={(e) => {
            setText(e.target.value);
            grow();
          }}
          onKeyDown={(e) => {
            // Enter envía; Shift+Enter hace un salto de línea.
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button type="button" className="chat-send" onClick={send} disabled={sending || !text.trim()} aria-label="Enviar">
          {sending ? '…' : '➤'}
        </button>
      </div>
    </>
  );
}
