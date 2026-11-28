import { useCallback, useEffect, useState } from 'react';
import { client } from './data';

// Estado del técnico: lo cambia el técnico y lo ve el cliente (también en la pantalla de inicio, sin cuenta).

export type TechState = 'DISPONIBLE' | 'OCUPADO' | 'NO_DISPONIBLE';
export type TechStatusData = { state: TechState; note: string; updatedAt: string };

export const TECH_STATES: Record<TechState, { icon: string; label: string; short: string; hint: string }> = {
  DISPONIBLE: { icon: '🟢', label: 'Técnico disponible', short: 'Disponible', hint: 'Responde y atiende ahora' },
  OCUPADO: { icon: '🟠', label: 'Técnico ocupado', short: 'Ocupado', hint: 'En un servicio: responde en cuanto pueda' },
  NO_DISPONIBLE: { icon: '🔴', label: 'Técnico no disponible', short: 'No disponible', hint: 'Fuera de horario o descansando' },
};

const ID = 'main';
type Mode = 'userPool' | 'identityPool' | 'apiKey';
let workingMode: Mode | undefined;

// Lee el estado probando primero el acceso que ya funcionó: sesión iniciada → invitado → clave de API.
// Devuelve undefined si no se pudo leer por ningún medio, y null si aún no hay estado guardado.
async function readStatus(): Promise<TechStatusData | null | undefined> {
  const order = Array.from(new Set<Mode>([...(workingMode ? [workingMode] : []), 'userPool', 'identityPool', 'apiKey']));
  for (const authMode of order) {
    try {
      const { data, errors } = await client.models.TechStatus.get({ id: ID }, { authMode });
      if (errors?.length) continue;
      workingMode = authMode;
      if (!data) return null;
      const state = (data.state in TECH_STATES ? data.state : 'DISPONIBLE') as TechState;
      return { state, note: data.note ?? '', updatedAt: data.updatedAt ?? '' };
    } catch {
      /* se prueba el siguiente medio de acceso */
    }
  }
  return undefined;
}

export async function saveTechStatus(state: TechState, note: string): Promise<void> {
  const input = { id: ID, state, note: note.trim() || null };
  const { data: cur } = await client.models.TechStatus.get({ id: ID });
  const res = cur ? await client.models.TechStatus.update(input) : await client.models.TechStatus.create(input);
  if (res.errors?.length) throw new Error(res.errors[0].message);
}

// status: undefined = cargando o sin conexión · null = el técnico aún no ha publicado su estado.
export function useTechStatus(pollMs = 30_000) {
  const [status, setStatus] = useState<TechStatusData | null | undefined>(undefined);
  const refresh = useCallback(async () => {
    const r = await readStatus();
    if (r !== undefined) setStatus(r);
  }, []);
  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, pollMs);
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh, pollMs]);
  return { status, refresh };
}

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!iso || Number.isNaN(m) || m < 0) return '';
  if (m < 1) return 'actualizado ahora';
  if (m < 60) return `actualizado hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `actualizado hace ${h} h`;
  return `actualizado hace ${Math.round(h / 24)} d`;
};

// Icono + texto del estado. "banner" es la versión grande (con aviso y hora de actualización).
export function TechStatusBadge({
  status,
  variant = 'chip',
}: {
  status: TechStatusData | null | undefined;
  variant?: 'chip' | 'banner';
}) {
  if (!status) return null;
  const st = TECH_STATES[status.state];
  if (variant === 'chip') {
    return (
      <span className={`ts-chip ts-${status.state}`} title={status.note ? `${st.label} · ${status.note}` : st.hint}>
        <span aria-hidden="true">{st.icon}</span> {st.short === 'Disponible' ? 'Técnico disponible' : st.label}
      </span>
    );
  }
  return (
    <div className={`ts-banner ts-${status.state} no-print`} role="status" aria-live="polite">
      <span className="ts-big" aria-hidden="true">
        {st.icon}
      </span>
      <div>
        <strong>{st.label}</strong>
        <div className="ts-sub">{status.note || st.hint}</div>
        {status.updatedAt && <div className="ts-ago">{ago(status.updatedAt)}</div>}
      </div>
    </div>
  );
}

const QUICK_NOTES = ['En un servicio', 'Regreso en 1 hora', 'Fuera de horario'];

// Control del técnico: elige su estado y, si quiere, deja un aviso corto para los clientes.
export function TechStatusControl({
  status,
  onChanged,
}: {
  status: TechStatusData | null | undefined;
  onChanged: () => void;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [loadedNote, setLoadedNote] = useState(false);

  // Carga el aviso vigente una sola vez para poder editarlo.
  useEffect(() => {
    if (status && !loadedNote) {
      setNote(status.note);
      setLoadedNote(true);
    }
  }, [status, loadedNote]);

  const apply = async (state: TechState) => {
    setBusy(true);
    setErr('');
    try {
      await saveTechStatus(state, note);
      onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo guardar el estado.');
    } finally {
      setBusy(false);
    }
  };

  const current = status?.state;
  return (
    <div className="card ts-control no-print">
      <h2 className="fx-title" style={{ marginTop: 0 }}>
        Mi estado <span className="muted" style={{ fontSize: 13, fontWeight: 400 }}>· lo ven tus clientes</span>
      </h2>
      <div className="ts-options" role="group" aria-label="Estado del técnico">
        {(Object.keys(TECH_STATES) as TechState[]).map((k) => (
          <button
            key={k}
            type="button"
            className={`ts-opt ts-${k}${current === k ? ' on' : ''}`}
            aria-pressed={current === k}
            disabled={busy}
            title={TECH_STATES[k].hint}
            onClick={() => apply(k)}
          >
            <span className="ts-dot" aria-hidden="true" />
            <strong>{TECH_STATES[k].short}</strong>
          </button>
        ))}
      </div>
      {current && <p className="ts-hint">{TECH_STATES[current].hint}</p>}
      <label>Aviso para el cliente (opcional)</label>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input
          style={{ flex: '1 1 220px' }}
          value={note}
          maxLength={80}
          placeholder="Ej.: Regreso a las 2:00 p. m."
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && current && apply(current)}
        />
        <button className="ghost" disabled={busy || !current} onClick={() => current && apply(current)}>
          Guardar aviso
        </button>
      </div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
        {QUICK_NOTES.map((q) => (
          <button key={q} type="button" className="ghost ts-quick" onClick={() => setNote(q)}>
            {q}
          </button>
        ))}
        {note && (
          <button type="button" className="ghost ts-quick" onClick={() => setNote('')}>
            Quitar aviso
          </button>
        )}
      </div>
      {!status && <p className="muted" style={{ margin: '8px 0 0', fontSize: 12 }}>Elige un estado para publicarlo a tus clientes.</p>}
      {err && (
        <p role="alert" style={{ color: 'var(--bad)', margin: '8px 0 0' }}>
          {err}
        </p>
      )}
    </div>
  );
}
