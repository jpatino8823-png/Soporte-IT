import { useEffect, useState } from 'react';
import { backupNow, shareBackup, disconnect, driveAvailable, friendlyError, getToken, listBackups, loadCfg, restoreBackup, saveCfg, type BackupItem, type DriveCfg } from './driveBackup';
import { useOfflineStatus } from './offline';

// Respaldo de la base de datos y de las fotos en Google Drive (solo técnico).
const fmtSize = (n: number) => (n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const fmtWhen = (iso?: string) => (iso ? new Date(iso).toLocaleString('es-PA', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export default function DriveBackup({ onBack }: { onBack: () => void }) {
  const { online } = useOfflineStatus();
  const [cfg, setCfg] = useState<DriveCfg>(loadCfg);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [items, setItems] = useState<BackupItem[] | null>(null);
  const available = driveAvailable();

  useEffect(() => {
    const on = () => setCfg(loadCfg());
    window.addEventListener('drive-backup', on);
    return () => window.removeEventListener('drive-backup', on);
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await fn();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    run(async () => {
      await getToken(true);
      saveCfg({ connected: true });
      setStatus('✅ Google Drive conectado.');
    });

  const backup = () =>
    run(async () => {
      const r = await backupNow({ interactive: true, files: cfg.files, onProgress: setStatus });
      setStatus(`✅ Respaldo guardado en Drive (${r.name}): ${r.rows} registros${cfg.files ? `, ${r.files} archivos nuevos, ${r.filesSkipped} ya estaban` : ''}${r.filesFailed ? `, ${r.filesFailed} archivos con error` : ''}.`);
      setItems(null);
    });

  const share = () =>
    run(async () => {
      setStatus('Preparando el respaldo…');
      const r = await shareBackup();
      setStatus(`✅ Respaldo listo (${r.rows} registros). Elige «Drive» y toca «Guardar».`);
    });

  const showList = () =>
    run(async () => {
      setItems(await listBackups(true));
      saveCfg({ connected: true });
    });

  const restore = (it: BackupItem) => {
    if (!window.confirm(`¿Restaurar el respaldo del ${it.name.replace('datos-', '').replace('.json', '')}?\n\nSe mezclará con los datos actuales: los registros del respaldo reemplazan a los que tengan el mismo identificador y no se borra nada.`)) return;
    void run(async () => {
      const r = await restoreBackup(it.id, { files: cfg.files, onProgress: setStatus });
      setStatus(`✅ Restaurado: ${r.rows} registros${r.failed ? ` (${r.failed} no se pudieron escribir)` : ''}${cfg.files ? `, ${r.files} archivos` : ''}${r.filesFailed ? `, ${r.filesFailed} archivos con error` : ''}.`);
    });
  };

  const off = () => {
    if (!window.confirm('¿Desconectar Google Drive en este dispositivo? Los respaldos que ya están en Drive no se borran.')) return;
    void run(async () => {
      await disconnect();
      setItems(null);
      setStatus('Google Drive desconectado.');
    });
  };

  return (
    <div>
      <button className="ghost" onClick={onBack}>
        ← Volver
      </button>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Respaldo en Google Drive</h2>
        <p className="muted" style={{ margin: 0 }}>
          Guarda una copia de la base de datos (solicitudes, clientes, facturas, cotizaciones, órdenes…) y de las fotos en tu Drive, en la carpeta
          «Soporte IT - Respaldo». La app solo ve esa carpeta, no el resto de tu Drive.
        </p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <button disabled={busy} onClick={() => void share()}>
            📤 Guardar copia en Drive (sin configurar nada)
          </button>
        </div>
        <p className="muted" style={{ margin: '6px 0 0' }}>
          Abre el menú de compartir del teléfono: elige «Drive» y toca «Guardar». No pide permisos extra, pero es manual.
        </p>
        {!available && (
          <p role="alert" style={{ marginBottom: 0 }}>
            ⚠️ Esta versión no tiene Google Drive configurado. En el APK funciona de forma automática; en el navegador hace falta la variable VITE_GOOGLE_CLIENT_ID.
          </p>
        )}
        {available && (
          <>
            <p style={{ marginBottom: 6 }}>
              Estado: <strong>{cfg.connected ? '🟢 Conectado' : '⚪ Sin conectar'}</strong>
              {cfg.lastAt && (
                <span className="muted">
                  {' '}
                  · Último respaldo: {fmtWhen(cfg.lastAt)} {cfg.lastOk ? '✅' : '⚠️'} {cfg.lastMsg}
                </span>
              )}
            </p>
            {!online && <p className="muted">Sin internet: el respaldo se hará cuando vuelva la conexión.</p>}
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              {!cfg.connected && (
                <button disabled={busy || !online} onClick={() => void connect()}>
                  🔗 Conectar Google Drive
                </button>
              )}
              {cfg.connected && (
                <>
                  <button disabled={busy || !online} onClick={() => void backup()}>
                    {busy ? 'Trabajando…' : '☁️ Respaldar ahora'}
                  </button>
                  <button className="ghost" disabled={busy || !online} onClick={() => void showList()}>
                    📂 Ver respaldos / restaurar
                  </button>
                  <button className="ghost" disabled={busy} onClick={off}>
                    Desconectar
                  </button>
                </>
              )}
            </div>
            {cfg.connected && (
              <div style={{ marginTop: 10, display: 'grid', gap: 6 }}>
                <label className="row" style={{ gap: 8 }}>
                  <input type="checkbox" checked={cfg.auto} onChange={(e) => setCfg(saveCfg({ auto: e.target.checked }))} />
                  Respaldo automático (unos minutos después de los cambios y al menos una vez al día, con la app abierta)
                </label>
                <label className="row" style={{ gap: 8 }}>
                  <input type="checkbox" checked={cfg.files} onChange={(e) => setCfg(saveCfg({ files: e.target.checked }))} />
                  Incluir fotos y archivos (los programas grandes de la sección Programas no se respaldan)
                </label>
              </div>
            )}
          </>
        )}
        {status && (
          <p role="status" style={{ marginBottom: 0 }}>
            {status}
          </p>
        )}
        {error && (
          <p role="alert" style={{ marginBottom: 0, color: 'var(--danger, #c0392b)' }}>
            ❌ {error}
          </p>
        )}
      </div>

      {items && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Respaldos en Drive</h3>
          {!items.length && <p className="muted">Todavía no hay respaldos. Toca «Respaldar ahora».</p>}
          {items.map((it) => (
            <div className="row" key={it.id} style={{ justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid var(--border, #e5e7eb)' }}>
              <span>
                <strong>{it.name.replace('datos-', '').replace('.json', '')}</strong>
                <span className="muted">
                  {' '}
                  · {fmtSize(it.size)} · {fmtWhen(it.modifiedTime)}
                </span>
              </span>
              <button className="ghost" disabled={busy || !online} onClick={() => restore(it)}>
                ♻️ Restaurar
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
