import { useEffect, useMemo, useState } from 'react';
import { client, type Ticket } from './data';

type ClientRow = { username: string; email: string; name: string; createdAt: string; status: string; enabled: boolean; isTech?: boolean };
type Reply = { ok: boolean; error?: string; clients?: ClientRow[]; name?: string };

const parse = (raw: unknown): Reply => {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return v && typeof v === 'object' ? (v as Reply) : { ok: false, error: 'Respuesta no válida.' };
  } catch {
    return { ok: false, error: 'Respuesta no válida.' };
  }
};

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
// El primer nombre va en "Nombre" y el resto en "Apellido".
const splitName = (full: string) => {
  const parts = clean(full).split(' ').filter(Boolean);
  return { first: parts[0] ?? '', last: parts.slice(1).join(' ') };
};
const fmtDate = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString('es-PA', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
const isNew = (iso: string) => !!iso && Date.now() - new Date(iso).getTime() < 7 * 86_400_000;

// Módulo del técnico: usuarios registrados en la app (clientes y técnicos). Permite ponerles o corregir el nombre y apellido
// para que lo vean en su módulo (quien se registra lo hace solo con el correo).
export default function Clients({ tickets }: { tickets: Ticket[] }) {
  const [rows, setRows] = useState<ClientRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [q, setQ] = useState('');
  const [view, setView] = useState<'all' | 'clients' | 'techs' | 'noname'>('all');
  const [editing, setEditing] = useState<string | null>(null);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setError('');
    try {
      const res = await client.queries.listClients();
      const body = parse(res.data);
      if (!body.ok) throw new Error(body.error || res.errors?.[0]?.message || 'No se pudo cargar la lista.');
      setRows(body.clients ?? []);
      setLoaded(true);
    } catch (e) {
      setLoaded(true);
      const offline = typeof navigator !== 'undefined' && !navigator.onLine;
      setError(offline ? 'Sin conexión: la lista de clientes necesita internet.' : e instanceof Error ? e.message : 'No se pudo cargar la lista.');
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const startEdit = (c: ClientRow) => {
    const n = splitName(c.name);
    setEditing(c.username);
    setFirst(n.first);
    setLast(n.last);
    setMsg('');
    setError('');
  };

  const save = async (c: ClientRow) => {
    const full = clean(`${first} ${last}`);
    if (!clean(first)) return setError('Escribe el nombre del cliente.');
    if (!clean(last)) return setError('Escribe también el apellido.');
    setBusy(true);
    setError('');
    try {
      const res = await client.mutations.renameClient({ username: c.username, name: full });
      const body = parse(res.data);
      if (!body.ok) throw new Error(body.error || res.errors?.[0]?.message || 'No se pudo guardar el nombre.');
      const saved = body.name ?? full;
      setRows((rs) => rs.map((r) => (r.username === c.username ? { ...r, name: saved } : r)));
      setEditing(null);
      // Las solicitudes que ya tenía el cliente también pasan a mostrar el nombre corregido.
      let updated = 0;
      const email = c.email.toLowerCase();
      for (const t of c.isTech ? [] : tickets) {
        if ((t.clientEmail ?? '').toLowerCase() === email && t.clientName !== saved) {
          try {
            await client.models.Ticket.update({ id: t.id, clientName: saved });
            updated++;
          } catch {
            /* se omite: el nombre de la cuenta ya quedó guardado */
          }
        }
      }
      setMsg(
        `Listo: ${saved} verá su nombre ${c.isTech ? 'en su cuenta' : 'en su módulo'} la próxima vez que abra la app o toque Actualizar.` +
          (updated ? ` También se actualizó en ${updated} solicitud${updated === 1 ? '' : 'es'}.` : ''),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el nombre.');
    } finally {
      setBusy(false);
    }
  };

  const noName = rows.filter((r) => !clean(r.name)).length;
  const techCount = rows.filter((r) => r.isTech).length;
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (view === 'noname' && clean(r.name)) return false;
      if (view === 'clients' && r.isTech) return false;
      if (view === 'techs' && !r.isTech) return false;
      return !t || r.email.toLowerCase().includes(t) || r.name.toLowerCase().includes(t);
    });
  }, [rows, q, view]);

  return (
    <div className="card cl-card">
      <div className="row cl-top">
        <input
          className="cl-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre o correo"
          aria-label="Buscar cliente"
        />
        <button type="button" className="ghost btn-sm" onClick={() => void load()}>
          ↻ Actualizar
        </button>
      </div>
      <div className="sq-chips" role="group" aria-label="Filtro de usuarios">
        {(
          [
            ['all', `Todos (${rows.length})`],
            ['clients', `Clientes (${rows.length - techCount})`],
            ['techs', `Técnicos (${techCount})`],
            ['noname', `Sin nombre (${noName})`],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" className={view === id ? '' : 'ghost'} onClick={() => setView(id)} aria-pressed={view === id}>
            {label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" style={{ color: 'var(--bad)', margin: '6px 0' }}>
          {error}
        </p>
      )}
      {msg && (
        <p role="status" style={{ color: 'var(--ok)', margin: '6px 0' }}>
          {msg}
        </p>
      )}
      {!loaded && <p className="muted">Cargando clientes…</p>}
      {loaded && !error && shown.length === 0 && (
        <p className="muted">{rows.length ? 'No hay usuarios con ese filtro.' : 'Todavía no hay usuarios registrados.'}</p>
      )}

      <ul className="cl-list">
        {shown.map((c) => {
          const has = !!clean(c.name);
          const label = has ? c.name : c.email.split('@')[0] || 'Sin nombre';
          return (
            <li key={c.username} className="cl-row">
              <span className="cl-avatar" aria-hidden="true">
                {label.charAt(0).toUpperCase()}
              </span>
              <div className="cl-info">
                <strong className="cl-name">
                  {label}
                  {!has && <span className="pill cl-pill">Sin nombre</span>}
                  {c.isTech && <span className="pill EN_REVISION cl-pill">Técnico</span>}
                  {isNew(c.createdAt) && <span className="pill NUEVO cl-pill">Nuevo</span>}
                  {!c.enabled && <span className="pill URGENTE cl-pill">Desactivado</span>}
                </strong>
                <span className="muted cl-mail">{c.email}</span>
                {c.createdAt && <span className="muted cl-date">Registrado el {fmtDate(c.createdAt)}</span>}
                {editing === c.username && (
                  <form
                    className="cl-edit"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void save(c);
                    }}
                  >
                    <div>
                      <label htmlFor={`cl-f-${c.username}`}>Nombre</label>
                      <input id={`cl-f-${c.username}`} value={first} onChange={(e) => setFirst(e.target.value)} autoFocus autoComplete="off" />
                    </div>
                    <div>
                      <label htmlFor={`cl-l-${c.username}`}>Apellido</label>
                      <input id={`cl-l-${c.username}`} value={last} onChange={(e) => setLast(e.target.value)} autoComplete="off" />
                    </div>
                    {c.isTech && (
                      <p className="muted cl-note">
                        Cuenta de técnico: este es el nombre de su cuenta. El nombre y el WhatsApp que ven los clientes se cambian en Mi perfil.
                      </p>
                    )}
                    <div className="row cl-actions">
                      <button type="submit" className="ok btn-sm" disabled={busy}>
                        {busy ? 'Guardando…' : 'Guardar'}
                      </button>
                      <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => setEditing(null)}>
                        Cancelar
                      </button>
                    </div>
                  </form>
                )}
              </div>
              {editing !== c.username && (
                <button type="button" className="ghost btn-sm" onClick={() => startEdit(c)} aria-label={`Editar el nombre de ${label}`}>
                  ✏️ Editar
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
