import { useCallback, useEffect, useMemo, useState } from 'react';
import { byCreated, client, type ChatArchive, type ChatMessage, type Me } from './data';

// Chat en línea cliente ↔ técnico. Los mensajes llegan en tiempo real (suscripción de AppSync).
// "Sin leer" se calcula con la última hora vista en ESTE dispositivo (guardada en el navegador).

const SEEN_KEY = 'chat-seen-v1';
type Seen = Record<string, string>;

const loadSeen = (): Seen => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Seen;
  } catch {
    return {};
  }
};

export const MAX_CHAT_LENGTH = 1500;

export type Conversation = {
  owner: string;
  clientName: string;
  clientEmail: string;
  messages: ChatMessage[];
  last: ChatMessage;
  unread: number;
  archived: boolean; // el técnico la archivó y el cliente no ha escrito después
};

export type ChatState = ReturnType<typeof useChat>;

/**
 * Cliente: sus propios mensajes (la suscripción ya viene filtrada por dueño; un técnico que entra como cliente
 * se filtra por su correo). Técnico: todos los mensajes, agrupados por conversación (dueño).
 */
export function useChat(enabled: boolean, isTech: boolean, email: string, refreshKey = 0) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [seen, setSeen] = useState<Seen>(loadSeen);
  const [archives, setArchives] = useState<ChatArchive[]>([]);

  useEffect(() => {
    if (!enabled) return;
    const sub = client.models.ChatMessage.observeQuery().subscribe({
      next: ({ items }) => {
        setMessages([...items].filter((m) => isTech || m.clientEmail === email).sort(byCreated));
        setLoaded(true);
        setError('');
      },
      error: (e: unknown) => {
        console.error(e);
        const msg = (e as { errors?: { message?: string }[] })?.errors?.[0]?.message;
        setError(msg ?? (e instanceof Error ? e.message : 'No se pudo cargar el chat.'));
      },
    });
    return () => sub.unsubscribe();
  }, [enabled, isTech, email, refreshKey]);

  // Técnico: conversaciones archivadas (si el servidor aún no tiene este modelo, simplemente no hay archivadas).
  useEffect(() => {
    if (!enabled || !isTech) return;
    const model = client.models.ChatArchive;
    if (!model) return;
    const sub = model.observeQuery().subscribe({
      next: ({ items }) => setArchives([...items]),
      error: (e: unknown) => console.error(e),
    });
    return () => sub.unsubscribe();
  }, [enabled, isTech, refreshKey]);

  const markSeen = useCallback((key: string, iso: string) => {
    setSeen((cur) => {
      if (!iso || iso <= (cur[key] ?? '')) return cur;
      const next = { ...cur, [key]: iso };
      try {
        localStorage.setItem(SEEN_KEY, JSON.stringify(next));
      } catch {
        /* sin almacenamiento: solo se pierde el contador entre sesiones */
      }
      return next;
    });
  }, []);

  // Cliente: una sola conversación, con la clave "me".
  const unreadClient = useMemo(
    () => (isTech ? 0 : messages.filter((m) => m.sender === 'TECNICO' && (m.createdAt ?? '') > (seen.me ?? '')).length),
    [messages, seen, isTech],
  );

  // Técnico: conversaciones agrupadas por dueño, la más reciente primero.
  const conversations = useMemo<Conversation[]>(() => {
    if (!isTech) return [];
    const map = new Map<string, ChatMessage[]>();
    for (const m of messages) {
      const k = m.owner ?? m.clientEmail ?? '';
      if (k) map.set(k, [...(map.get(k) ?? []), m]);
    }
    const archivedAt = new Map(archives.filter((a) => a.archivedAt).map((a) => [a.conversationKey, a.archivedAt as string]));
    const clearedAt = new Map(archives.filter((a) => a.clearedAt).map((a) => [a.conversationKey, a.clearedAt as string]));
    return [...map.entries()]
      // "Eliminar" en el módulo del técnico solo oculta los mensajes anteriores en su vista; el cliente los conserva.
      .map(([owner, all]) => [owner, all.filter((m) => (m.createdAt ?? '') > (clearedAt.get(owner) ?? ''))] as [string, ChatMessage[]])
      .filter(([, list]) => list.length > 0)
      .map(([owner, list]) => {
        const fromClient = [...list].reverse().find((m) => m.sender === 'CLIENTE');
        return {
          owner,
          clientName: fromClient?.clientName ?? list[list.length - 1].clientName,
          clientEmail: fromClient?.clientEmail ?? list[list.length - 1].clientEmail ?? '',
          messages: list,
          last: list[list.length - 1],
          unread: list.filter((m) => m.sender === 'CLIENTE' && (m.createdAt ?? '') > (seen[owner] ?? '')).length,
          archived: archivedAt.has(owner) && (list[list.length - 1].createdAt ?? '') <= (archivedAt.get(owner) ?? ''),
        };
      })
      .sort((a, b) => (b.last.createdAt ?? '').localeCompare(a.last.createdAt ?? ''));
  }, [messages, seen, archives, isTech]);

  // Las archivadas no suman avisos.
  const unreadTotal = isTech ? conversations.reduce((n, c) => (c.archived ? n : n + c.unread), 0) : unreadClient;

  return { messages, loaded, error, conversations, unreadTotal, markSeen, archives };
}

// Envía un mensaje. El técnico responde en nombre de la conversación del cliente (owner).
export async function sendChat(
  role: 'CLIENTE' | 'TECNICO',
  rawText: string,
  me: Me,
  conv?: { owner: string; clientName: string; clientEmail: string },
) {
  const text = rawText.trim().slice(0, MAX_CHAT_LENGTH);
  if (!text) return;
  const input =
    role === 'TECNICO' && conv
      ? {
          owner: conv.owner,
          clientName: conv.clientName,
          clientEmail: conv.clientEmail || undefined,
          sender: 'TECNICO' as const,
          authorName: me.name,
          text,
        }
      : { clientName: me.name, clientEmail: me.email, sender: 'CLIENTE' as const, authorName: me.name, text };
  const { errors } = await client.models.ChatMessage.create(input);
  if (errors?.length) throw new Error(errors[0].message);
}

// Guarda el estado de una conversación en la vista del técnico (un registro por conversación).
async function saveState(conv: Conversation, archives: ChatArchive[], patch: { archivedAt?: string | null; clearedAt?: string | null }) {
  const existing = archives.find((a) => a.conversationKey === conv.owner);
  const next = { archivedAt: existing?.archivedAt ?? null, clearedAt: existing?.clearedAt ?? null, ...patch };
  if (!next.archivedAt && !next.clearedAt) {
    if (existing) {
      const { errors } = await client.models.ChatArchive.delete({ id: existing.id });
      if (errors?.length) throw new Error(errors[0].message);
    }
    return;
  }
  const res = existing
    ? await client.models.ChatArchive.update({ id: existing.id, ...next })
    : await client.models.ChatArchive.create({ conversationKey: conv.owner, ...next });
  if (res.errors?.length) throw new Error(res.errors[0].message);
}

// Archiva una conversación (queda guardada, fuera de la lista principal) o la devuelve a la lista.
export async function setConversationArchived(conv: Conversation, archives: ChatArchive[], archived: boolean) {
  await saveState(conv, archives, { archivedAt: archived ? conv.last.createdAt ?? new Date().toISOString() : null });
}

// "Eliminar" el chat para el técnico: deja de verlo, pero NO se borra ningún mensaje; el cliente conserva todo su historial.
export async function deleteConversation(conv: Conversation, archives: ChatArchive[]) {
  await saveState(conv, archives, { clearedAt: conv.last.createdAt ?? new Date().toISOString(), archivedAt: null });
}
