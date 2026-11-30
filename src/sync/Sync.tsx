import { useEffect, useState } from 'react';
import { loadAwsCfg, parseOutputs } from './sync/awsApi';
import AwsBrowser from './AwsBrowser';
import { connectAws, disconnectAws, isRunning, loadState, resetState, runSync, setEnabled, type SyncState } from './sync/sync';

// Sincronización con la app web de AWS Amplify (solo técnico).
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('es-PA', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export default function Sync({ onBack }: { onBack: () => void }) {
  const [st, setSt] = useState<SyncState>(loadState);
  const [cfg, setCfg] = useState(loadAwsCfg);
  const [json, setJson] = useState('');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [browse, setBrowse] = useState(false);

  useEffect(() => {
    const on = () => {
      setSt(loadState());
      setCfg(loadAwsCfg());
    };
    window.addEventListener('aws-sync', on);
    return () => window.removeEventListener('aws-sync', on);
  }, []);

  const guard = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    guard(async () => {
      const base = parseOutputs(json);
      await connectAws(base, email.trim(), pass);
      setPass('');
      setEnabled(true);
      await runSync(); // la primera vez solo marca el punto de partida (sin migrar)
    });

  const totals = Object.values(st.last || {}).reduce((a, r) => ({ pushed: a.pushed + r.pushed, pulled: a.pulled + r.pulled, deleted: a.deleted + r.deleted, skipped: a.skipped + r.skipped }), { pushed: 0, pulled: 0, deleted: 0, skipped: 0 });
  const errors = Object.entries(st.last || {}).flatMap(([m, r]) => r.errors.map((e) => `${m}: ${e}`));

  return (
    <div className="card">
      <button className="link" onClick={onBack}>← Volver</button>
      <h2>🔄 Sincronizar con AWS</h2>
      <p className="muted">
        Mantiene esta app y la app web de AWS Amplify con los mismos datos. Las dos bases se conservan; los cambios se copian en ambos sentidos (gana el más reciente).
        Solo se sincronizan los cambios hechos <b>desde que conectas</b>: lo que ya existía no se copia. Las fotos no se sincronizan.
      </p>

      {!cfg ? (
        <>
          <label>Sube el archivo <code>amplify_outputs.json</code> de la app web</label>
          <input
            type="file"
            accept=".json,application/json,text/plain"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const txt = await f.text();
                JSON.parse(txt);
                setJson(txt);
                setError('');
              } catch {
                setError('El archivo no es un JSON válido.');
              }
              e.target.value = '';
            }}
          />
          {json && <p className="muted">✓ Archivo cargado ({json.length} caracteres)</p>}
          <label>…o pega su contenido</label>
          <textarea rows={5} value={json} onChange={(e) => setJson(e.target.value)} placeholder='{"auth":{...},"data":{...}}' />
          <label>Correo del técnico en AWS</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoCapitalize="none" />
          <label>Contraseña</label>
          <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} />
          <p className="muted">La contraseña solo se usa para iniciar sesión; no se guarda (queda un token de renovación en este dispositivo).</p>
          <button className="btn" disabled={busy || !json || !email || !pass} onClick={connect}>{busy ? 'Conectando…' : 'Conectar y empezar'}</button>
        </>
      ) : (
        <>
          <p>
            Conectado como <b>{cfg.email}</b> · Punto de partida: {when(st.baselineAt)}
          </p>
          <p>
            Última sincronización: {when(st.lastRun)} {st.lastRun ? (st.lastOk ? '✅' : '⚠️') : ''}
            <br />
            Enviados a AWS: <b>{totals.pushed}</b> · Recibidos: <b>{totals.pulled}</b> · Borrados: <b>{totals.deleted}</b> · Omitidos: <b>{totals.skipped}</b>
          </p>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={!!st.enabled} onChange={(e) => setEnabled(e.target.checked)} />
            Sincronizar automáticamente cada 2 minutos (con la app abierta)
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <button className="btn" disabled={busy || isRunning()} onClick={() => guard(async () => void (await runSync()))}>{busy || isRunning() ? 'Sincronizando…' : 'Sincronizar ahora'}</button>
            <button className="btn secondary" disabled={busy} onClick={() => { if (confirm('¿Reiniciar el punto de partida? Lo que exista en ese momento dejará de copiarse.')) resetState(); }}>Reiniciar punto de partida</button>
            <button className="btn secondary" disabled={busy} onClick={() => setBrowse((v) => !v)}>{browse ? 'Ocultar datos de AWS' : 'Ver todo lo que hay en AWS'}</button>
            <button className="btn secondary" disabled={busy} onClick={() => { if (confirm('¿Desconectar de AWS?')) disconnectAws(); }}>Desconectar</button>
          </div>
          {browse && <AwsBrowser cfg={cfg} />}
        </>
      )}

      {error && <p className="error">{error}</p>}
      {!error && st.lastError && <p className="error">{st.lastError}</p>}
      {errors.length > 0 && (
        <details>
          <summary>{errors.length} aviso(s)</summary>
          <ul>{errors.slice(0, 30).map((e, i) => <li key={i}>{e}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
