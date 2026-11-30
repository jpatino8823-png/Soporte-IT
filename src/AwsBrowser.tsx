import { useEffect, useState } from 'react';
import type { AwsCfg } from './sync/awsApi';
import { countRows, discoverModels, listRows, type BrowseModel, type Row } from './sync/awsBrowse';

// Visor de solo lectura de todo lo que hay en AWS (no modifica nada, ni allá ni aquí).
const TITLE_KEYS = ['title', 'titulo', 'name', 'nombre', 'number', 'numero', 'email', 'subject', 'description'];
const HIDE = new Set(['id', 'owner', 'ticketOwner', 'createdAt', 'updatedAt', '__typename']);
const short = (v: unknown, n = 80) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > n ? s.slice(0, n) + '…' : s;
};
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('es-PA', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const titleOf = (r: Row) => {
  const k = TITLE_KEYS.find((x) => r[x] != null && r[x] !== '');
  return k ? short(r[k], 60) : r.id;
};
const PAGE = 50;

export default function AwsBrowser({ cfg }: { cfg: AwsCfg }) {
  const [models, setModels] = useState<BrowseModel[]>([]);
  const [counts, setCounts] = useState<Record<string, number | string>>({});
  const [sel, setSel] = useState<BrowseModel | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadModels = async () => {
    setLoading(true);
    setError('');
    setSel(null);
    try {
      const ms = await discoverModels(cfg);
      setModels(ms);
      setCounts({});
      for (const m of ms) {
        let c: number | string;
        try {
          c = await countRows(cfg, m);
        } catch {
          c = '?';
        }
        setCounts((p) => ({ ...p, [m.name]: c }));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadModels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const open = async (m: BrowseModel) => {
    setSel(m);
    setRows([]);
    setQ('');
    setShown(PAGE);
    setLoading(true);
    setError('');
    try {
      const r = await listRows(cfg, m);
      r.sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
      setRows(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  const needle = q.trim().toLowerCase();
  const found = needle ? rows.filter((r) => JSON.stringify(r).toLowerCase().includes(needle)) : rows;

  return (
    <div style={{ marginTop: 12 }}>
      <h3 style={{ margin: '8px 0' }}>Datos en AWS (solo lectura)</h3>
      {error && <p className="error">{error}</p>}

      {!sel ? (
        <>
          <button className="btn secondary" disabled={loading} onClick={loadModels}>{loading ? 'Cargando…' : 'Actualizar'}</button>
          <ul style={{ listStyle: 'none', padding: 0 }}>
            {models.map((m) => (
              <li key={m.name} style={{ margin: '6px 0' }}>
                <button className="btn secondary" style={{ width: '100%', display: 'flex', justifyContent: 'space-between' }} onClick={() => open(m)}>
                  <span>{m.name}</span>
                  <b>{counts[m.name] ?? '…'}</b>
                </button>
              </li>
            ))}
          </ul>
          {!loading && models.length === 0 && !error && <p className="muted">No se encontraron modelos en AWS.</p>}
        </>
      ) : (
        <>
          <button className="link" onClick={() => setSel(null)}>← Todos los modelos</button>
          <p>
            <b>{sel.name}</b> · {loading ? 'cargando…' : `${found.length}${needle ? ` de ${rows.length}` : ''} registro(s)`}
          </p>
          <input type="search" placeholder="Buscar…" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} />
          {found.slice(0, shown).map((r) => (
            <details key={r.id} style={{ margin: '6px 0', padding: 8, border: '1px solid #8884', borderRadius: 8 }}>
              <summary>
                <b>{titleOf(r)}</b>
                <span className="muted"> {when(r.updatedAt || r.createdAt)}</span>
                <br />
                <span className="muted">
                  {Object.entries(r)
                    .filter(([k, v]) => !HIDE.has(k) && v != null && v !== '' && short(v, 60) !== titleOf(r))
                    .slice(0, 4)
                    .map(([k, v]) => `${k}: ${short(v, 30)}`)
                    .join(' · ')}
                </span>
              </summary>
              <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 12 }}>
                {JSON.stringify(r, (_k, v) => (typeof v === 'string' && v.length > 500 ? v.slice(0, 500) + '…' : v), 2)}
              </pre>
            </details>
          ))}
          {found.length > shown && <button className="btn secondary" onClick={() => setShown(shown + PAGE)}>Mostrar más ({found.length - shown})</button>}
        </>
      )}
    </div>
  );
}
