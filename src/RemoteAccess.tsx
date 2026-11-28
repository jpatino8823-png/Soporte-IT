import { useEffect, useState } from 'react';
import { ANYDESK, BUSINESS, fmtDate } from './config';
import { client, type Me, type RemoteAccess as RemoteRow, type Ticket } from './data';
import { REMOTE_PERMS, STATE_LABEL, anydeskUri, authorizedUntil, copyText, formatAnydeskId, normalizeAnydeskId, remoteState } from './remote';
import { authorize, authorizeAll, endSession, reject, requestPermission } from './remoteActions';

// Registros de acceso remoto de una solicitud (en vivo): el más reciente primero.
export function useRemoteAccess(ticketId: string): RemoteRow[] {
  const [rows, setRows] = useState<RemoteRow[]>([]);
  useEffect(() => {
    const sub = client.models.RemoteAccess.observeQuery({ filter: { ticketId: { eq: ticketId } } }).subscribe({
      next: ({ items }: { items: RemoteRow[] }) => setRows([...items].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))),
      error: () => undefined,
    });
    return () => sub.unsubscribe();
  }, [ticketId]);
  return rows;
}

const markConnected = (id: string) =>
  void client.models.RemoteAccess.update({ id, connectedAt: new Date().toISOString() }).catch(() => undefined);

// Ejecuta una acción mostrando "ocupado" y el error, si lo hay.
function useAction() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo completar la acción.');
    } finally {
      setBusy(false);
    }
  };
  return { busy, err, run };
}

export function StatePill({ row }: { row: RemoteRow }) {
  const st = remoteState(row);
  return <span className={`ra-pill ra-${st}`}>{STATE_LABEL[st]}</span>;
}

export function PermChips({ ids }: { ids: (string | null)[] | null | undefined }) {
  const list = (ids ?? []).filter(Boolean) as string[];
  return (
    <span className="ra-chips">
      {REMOTE_PERMS.filter((p) => list.includes(p.id)).map((p) => (
        <span key={p.id} className="ra-chip">
          {p.icon} {p.label}
        </span>
      ))}
    </span>
  );
}

// Técnico: pide permiso y, solo cuando el cliente lo autoriza, se conecta.
export function TechControls({ row, me }: { row: RemoteRow; me: Me }) {
  const st = remoteState(row);
  const { busy, err, run } = useAction();
  const [copied, setCopied] = useState(false);
  const ask = () => run(() => requestPermission(row, me.name));

  return (
    <div className="ra-ctl">
      {st === 'AUTORIZADA' ? (
        <>
          <PermChips ids={row.permissions} />
          <small className="muted" style={{ display: 'block', margin: '4px 0 8px' }}>
            Autorizado {fmtDate(row.authorizedAt ?? '')} · vence {fmtDate(authorizedUntil(row))}
          </small>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <a className="link-btn ra-go" href={anydeskUri(row.remoteId)} onClick={() => markConnected(row.id)}>
              🔗 Conectar con AnyDesk
            </a>
            <button
              type="button"
              className="ghost"
              onClick={async () => {
                setCopied(await copyText(row.remoteId));
                window.setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? '✓ Copiado' : '📋 Copiar ID'}
            </button>
            <button type="button" className="ghost" disabled={busy} onClick={() => void run(() => endSession(row, 'TECNICO', me.name))}>
              🔒 Finalizar sesión
            </button>
          </div>
        </>
      ) : st === 'SOLICITADA' ? (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span>⏳ Esperando que el cliente autorice{row.requestedAt ? ` (pedido ${fmtDate(row.requestedAt)})` : ''}.</span>
          <button type="button" className="ghost" disabled={busy} onClick={() => void ask()}>
            Reenviar aviso
          </button>
        </div>
      ) : (
        <>
          <p className="muted" style={{ margin: '0 0 8px' }}>
            {st === 'RECHAZADA'
              ? 'El cliente no autorizó el acceso.'
              : st === 'FINALIZADA'
                ? 'La sesión anterior terminó y el permiso se retiró.'
                : st === 'VENCIDA'
                  ? 'El permiso venció (dura unas horas). Pide uno nuevo.'
                  : 'Para conectarte, primero el cliente debe darte permiso.'}
          </p>
          <button type="button" disabled={busy} onClick={() => void ask()}>
            {busy ? 'Enviando…' : '📨 Solicitar permiso al cliente'}
          </button>
        </>
      )}
      {err && (
        <p role="alert" style={{ color: 'var(--bad)', margin: '8px 0 0' }}>
          {err}
        </p>
      )}
    </div>
  );
}

// Cliente: autoriza (todo o solo algunos permisos), rechaza o retira el permiso.
function ClientConsent({ row, me }: { row: RemoteRow; me: Me }) {
  const st = remoteState(row);
  const { busy, err, run } = useAction();
  const [pick, setPick] = useState(false);
  const [sel, setSel] = useState<string[]>(['VER', 'CONTROL']);
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  if (st === 'SOLICITADA') {
    return (
      <div className="ra-ask" role="alertdialog" aria-label="Solicitud de acceso remoto">
        <strong>🔔 El técnico pide conectarse a tu equipo</strong>
        <p style={{ margin: '4px 0 8px' }}>
          Autoriza solo si estás frente al equipo y reconoces la solicitud. Podrás retirar el permiso cuando quieras y vence solo a las pocas horas.
        </p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" disabled={busy} onClick={() => void run(() => authorizeAll(row, me.name))}>
            ✅ Autorizar permiso total
          </button>
          <button type="button" className="ghost" onClick={() => setPick((v) => !v)}>
            Elegir permisos…
          </button>
          <button type="button" className="ghost" style={{ color: 'var(--bad)' }} disabled={busy} onClick={() => void run(() => reject(row, me.name))}>
            No autorizar
          </button>
        </div>
        {pick && (
          <div className="ra-picks">
            {REMOTE_PERMS.map((p) => (
              <label key={p.id} className="ra-pick">
                <input type="checkbox" checked={sel.includes(p.id)} onChange={() => toggle(p.id)} /> {p.icon} {p.label}
              </label>
            ))}
            <button type="button" disabled={busy || !sel.length} onClick={() => void run(() => authorize(row, sel, me.name))}>
              Autorizar con estos permisos
            </button>
          </div>
        )}
        {err && (
          <p role="alert" style={{ color: 'var(--bad)', margin: '8px 0 0' }}>
            {err}
          </p>
        )}
      </div>
    );
  }
  if (st === 'AUTORIZADA') {
    return (
      <div className="ra-ask ra-ok">
        <strong>✅ Autorizaste el acceso remoto</strong> hasta {fmtDate(authorizedUntil(row))}
        <div style={{ margin: '6px 0' }}>
          <PermChips ids={row.permissions} />
        </div>
        <p className="muted" style={{ margin: '0 0 8px' }}>
          Deja AnyDesk abierto. Cuando el técnico se conecte te aparecerá una ventana: acepta y deja marcadas las opciones que autorizaste (teclado y mouse, archivos…).
        </p>
        <button type="button" className="ghost" style={{ color: 'var(--bad)' }} disabled={busy} onClick={() => void run(() => endSession(row, 'CLIENTE', me.name))}>
          🔒 Retirar el permiso ahora
        </button>
        {err && (
          <p role="alert" style={{ color: 'var(--bad)', margin: '8px 0 0' }}>
            {err}
          </p>
        )}
      </div>
    );
  }
  return null;
}

// Tarjeta de la solicitud: el cliente comparte su ID y da (o retira) el permiso; el técnico pide permiso y se conecta.
export default function RemoteAccess({ ticket, me }: { ticket: Ticket; me: Me }) {
  const rows = useRemoteAccess(ticket.id);
  const current = rows[0];
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (me.isTech) {
    if (!current) return null;
    return (
      <div className="card ra-card">
        <div className="ra-head">
          <h3 style={{ margin: 0 }}>🖥️ Acceso remoto</h3>
          <StatePill row={current} />
        </div>
        <div className="ra-id" aria-label="ID de AnyDesk">
          {formatAnydeskId(current.remoteId)}
        </div>
        <TechControls row={current} me={me} />
        <p className="muted" style={{ margin: '10px 0 0' }}>
          La conexión se hace con AnyDesk (debe estar instalado en tu equipo). El cliente además verá la ventana de AnyDesk y debe aceptar.
          {current.connectedAt ? ` Última vez que iniciaste la conexión desde aquí: ${fmtDate(current.connectedAt)}.` : ''}
        </p>
      </div>
    );
  }

  const closed = ticket.status === 'RESUELTO' || ticket.status === 'CERRADO';
  if (closed && !current) return null;
  const st = current ? remoteState(current) : null;
  const locked = st === 'SOLICITADA' || st === 'AUTORIZADA';

  const share = async () => {
    const id = normalizeAnydeskId(value);
    if (!id) {
      setError('Escribe tu ID de AnyDesk: 9 o 10 números (o usuario@ad).');
      return;
    }
    if (!ticket.owner) {
      setError('No se pudo identificar la solicitud. Intenta de nuevo en unos segundos.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      // Cambiar el ID = retirar el anterior (y su permiso) y compartir el nuevo.
      await Promise.all(rows.map((r) => client.models.RemoteAccess.delete({ id: r.id })));
      const { errors } = await client.models.RemoteAccess.create({
        ticketId: ticket.id,
        ticketOwner: ticket.owner,
        clientName: ticket.clientName,
        clientPhone: ticket.clientPhone || undefined,
        remoteId: id,
        state: 'COMPARTIDO',
      });
      if (errors?.length) throw new Error(errors[0].message);
      setValue('');
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo compartir el ID.');
    } finally {
      setBusy(false);
    }
  };
  const stop = async () => {
    if (!window.confirm('¿Dejar de compartir tu ID y retirar cualquier permiso de acceso remoto?')) return;
    setBusy(true);
    try {
      await Promise.all(rows.map((r) => client.models.RemoteAccess.delete({ id: r.id })));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo retirar el ID.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card ra-card">
      <div className="ra-head">
        <h3 style={{ margin: 0 }}>🖥️ Acceso remoto</h3>
        {current && <StatePill row={current} />}
      </div>
      {current && <ClientConsent row={current} me={me} />}
      {current ? (
        <p style={{ margin: '8px 0 4px' }}>
          Tu ID compartido: <strong className="ra-inline">{formatAnydeskId(current.remoteId)}</strong>
          {current.connectedAt && <span className="muted"> · el técnico inició la conexión el {fmtDate(current.connectedAt)}</span>}
        </p>
      ) : (
        <p className="muted" style={{ margin: '8px 0' }}>
          Si el técnico necesita entrar a tu equipo, comparte aquí tu ID de AnyDesk. Él te pedirá permiso y tú decides qué autorizar: no se guardan contraseñas y {BUSINESS.name} no puede conectarse sin tu aceptación.
        </p>
      )}
      {open ? (
        <>
          <ol className="rs-steps" style={{ margin: '4px 0 8px' }}>
            <li>
              Descarga y abre AnyDesk (
              <a href={ANYDESK.windows} target="_blank" rel="noopener noreferrer">Windows</a> · <a href={ANYDESK.mac} target="_blank" rel="noopener noreferrer">Mac</a> ·{' '}
              <a href={ANYDESK.site} target="_blank" rel="noopener noreferrer">otros</a>).
            </li>
            <li>Copia el número de 9 dígitos que aparece como "Este puesto" y pégalo aquí.</li>
          </ol>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <input style={{ flex: '1 1 180px' }} inputMode="numeric" placeholder="Ej. 123 456 789" value={value} onChange={(e) => setValue(e.target.value)} aria-label="ID de AnyDesk" />
            <button type="button" disabled={busy || !value.trim()} onClick={() => void share()}>
              {busy ? 'Enviando…' : current ? 'Cambiar ID' : 'Compartir ID'}
            </button>
            <button type="button" className="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </button>
          </div>
        </>
      ) : (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {(!current || !locked) && (
            <button type="button" className={current ? 'ghost' : ''} onClick={() => setOpen(true)}>
              {current ? 'Cambiar ID' : 'Compartir mi ID de AnyDesk'}
            </button>
          )}
          {current && (
            <button type="button" className="ghost" style={{ color: 'var(--bad)' }} disabled={busy} onClick={() => void stop()}>
              Dejar de compartir
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" style={{ color: 'var(--bad)', margin: '8px 0 0' }}>
          {error}
        </p>
      )}
    </div>
  );
}
