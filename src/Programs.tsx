import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getUrl, list, remove, uploadData } from './local/storage';
import { useOfflineStatus } from './offline';

// Programas y herramientas del técnico: sube archivos (ZIP, RAR, 7Z, ISO, instaladores…) a la nube y descárgalos
// desde cualquier dispositivo. Solo los técnicos (grupo "Tecnicos") pueden ver, subir, descargar y borrar.

const PREFIX = 'programas/';
const MAX_BYTES = 4 * 1024 ** 3; // 4 GB por archivo

type Item = { path: string; name: string; size: number; modified?: Date };
type Up = { id: number; name: string; size: number; pct: number; status: 'espera' | 'subiendo' | 'listo' | 'error' | 'cancelado'; error?: string };

const fmtSize = (n: number) =>
  n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const safeName = (n: string) => n.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 150) || 'archivo';
const iconFor = (name: string) => {
  const e = name.toLowerCase().split('.').pop() ?? '';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz'].includes(e)) return '🗜️';
  if (e === 'iso') return '💿';
  if (['exe', 'msi'].includes(e)) return '⚙️';
  return '📦';
};
const fmtDate = (d?: Date) => (d ? d.toLocaleString('es-PA', { dateStyle: 'medium', timeStyle: 'short' }) : '');

export default function Programs({ onBack }: { onBack: () => void }) {
  const { online } = useOfflineStatus();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [query, setQuery] = useState('');
  const [ups, setUps] = useState<Up[]>([]);
  const [busyPath, setBusyPath] = useState('');
  const tasks = useRef(new Map<number, { cancel: () => void }>());
  const cancelled = useRef(new Set<number>());
  const seq = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  const flash = (t: string) => {
    setMsg(t);
    window.setTimeout(() => setMsg(''), 4000);
  };

  const refresh = useCallback(async () => {
    if (!navigator.onLine) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await list({ path: PREFIX, options: { listAll: true } });
      const rows = res.items
        .filter((i) => !i.path.endsWith('/'))
        .map((i) => ({ path: i.path, name: i.path.slice(PREFIX.length), size: i.size ?? 0, modified: i.lastModified }))
        .sort((a, b) => (b.modified?.getTime() ?? 0) - (a.modified?.getTime() ?? 0));
      setItems(rows);
    } catch (e) {
      console.error(e);
      setError('No se pudo cargar la lista de programas. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, online]);

  const patch = (id: number, p: Partial<Up>) => setUps((l) => l.map((u) => (u.id === id ? { ...u, ...p } : u)));

  const onPick = async (files: FileList | null) => {
    if (!files?.length) return;
    if (!navigator.onLine) return flash('Necesitas conexión a internet para subir archivos.');
    const picked = Array.from(files);
    if (fileInput.current) fileInput.current.value = '';

    const queue: { id: number; file: File; path: string }[] = [];
    for (const file of picked) {
      const name = safeName(file.name);
      const id = ++seq.current;
      if (file.size > MAX_BYTES) {
        setUps((l) => [...l, { id, name, size: file.size, pct: 0, status: 'error', error: `Pesa más de ${fmtSize(MAX_BYTES)}.` }]);
        continue;
      }
      if (items.some((i) => i.name === name) && !window.confirm(`Ya existe "${name}". ¿Reemplazarlo con el nuevo archivo?`)) continue;
      setUps((l) => [...l, { id, name, size: file.size, pct: 0, status: 'espera' }]);
      queue.push({ id, file, path: `${PREFIX}${name}` });
    }

    for (const q of queue) {
      if (cancelled.current.has(q.id)) continue;
      patch(q.id, { status: 'subiendo' });
      try {
        const task = uploadData({
          path: q.path,
          data: q.file,
          // octet-stream hace que el navegador lo descargue en vez de intentar abrirlo.
          options: {
            contentType: 'application/octet-stream',
            onProgress: ({ transferredBytes, totalBytes }) =>
              patch(q.id, { pct: totalBytes ? Math.min(99, Math.round((transferredBytes / totalBytes) * 100)) : 0 }),
          },
        });
        tasks.current.set(q.id, task);
        await task.result;
        patch(q.id, { status: 'listo', pct: 100 });
      } catch (e) {
        if (cancelled.current.has(q.id)) patch(q.id, { status: 'cancelado' });
        else {
          console.error(e);
          patch(q.id, { status: 'error', error: e instanceof Error ? e.message : 'No se pudo subir.' });
        }
      } finally {
        tasks.current.delete(q.id);
      }
    }
    await refresh();
  };

  const cancelUpload = (id: number) => {
    cancelled.current.add(id);
    tasks.current.get(id)?.cancel();
    patch(id, { status: 'cancelado' });
  };

  const download = async (it: Item) => {
    if (!navigator.onLine) return flash('Necesitas conexión a internet para descargar.');
    setBusyPath(it.path);
    try {
      const { url } = await getUrl({ path: it.path, options: { expiresIn: 900 } });
      const a = document.createElement('a');
      a.href = url.toString();
      a.download = it.name;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      console.error(e);
      flash('No se pudo iniciar la descarga.');
    } finally {
      setBusyPath('');
    }
  };

  const copyLink = async (it: Item) => {
    if (!navigator.onLine) return flash('Necesitas conexión a internet.');
    try {
      const { url } = await getUrl({ path: it.path, options: { expiresIn: 3600 } });
      await navigator.clipboard.writeText(url.toString());
      flash('Enlace copiado: funciona durante 1 hora y lo puede abrir cualquiera que lo tenga.');
    } catch {
      flash('No se pudo copiar el enlace.');
    }
  };

  const del = async (it: Item) => {
    if (!window.confirm(`¿Eliminar "${it.name}"?\n\nSe borra de la nube y no se puede deshacer.`)) return;
    if (!navigator.onLine) return flash('Necesitas conexión a internet para eliminar.');
    setBusyPath(it.path);
    try {
      await remove({ path: it.path });
      setItems((l) => l.filter((x) => x.path !== it.path));
    } catch (e) {
      console.error(e);
      flash('No se pudo eliminar el archivo.');
    } finally {
      setBusyPath('');
    }
  };

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => (q ? items.filter((i) => i.name.toLowerCase().includes(q)) : items), [items, q]);
  const total = items.reduce((s, i) => s + i.size, 0);
  const uploading = ups.some((u) => u.status === 'subiendo' || u.status === 'espera');

  return (
    <div className="pg-wrap">
      <div className="card">
        <h2 className="fx-title" style={{ marginTop: 0 }}>Subir programas</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Sube archivos comprimidos (ZIP, RAR, 7Z…) o instaladores para tenerlos a la mano y descargarlos desde cualquier dispositivo. Máximo {fmtSize(MAX_BYTES)} por archivo.
        </p>
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => void onPick(e.target.files)} />
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button disabled={!online || uploading} onClick={() => fileInput.current?.click()}>
            ⬆️ Elegir archivos y subir
          </button>
          <button className="ghost" onClick={onBack}>← Volver</button>
        </div>
        {!online && <p className="muted" style={{ margin: '8px 0 0' }}>📴 Sin conexión: para subir o descargar necesitas internet.</p>}

        {ups.length > 0 && (
          <ul className="pg-ups" aria-live="polite">
            {ups.map((u) => (
              <li key={u.id}>
                <div className="pg-up-head">
                  <span className="pg-name">{iconFor(u.name)} {u.name}</span>
                  <span className="muted">
                    {fmtSize(u.size)} ·{' '}
                    {u.status === 'espera' ? 'en espera' : u.status === 'subiendo' ? `${u.pct}%` : u.status === 'listo' ? '✅ subido' : u.status === 'cancelado' ? 'cancelado' : '⚠️ error'}
                  </span>
                  {(u.status === 'subiendo' || u.status === 'espera') && (
                    <button className="ghost pg-mini" onClick={() => cancelUpload(u.id)}>Cancelar</button>
                  )}
                </div>
                {(u.status === 'subiendo' || u.status === 'listo') && (
                  <div className="pg-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={u.pct} aria-label={`Progreso de ${u.name}`}>
                    <div className="pg-bar-fill" style={{ width: `${u.pct}%` }} />
                  </div>
                )}
                {u.status === 'error' && <div style={{ color: 'var(--bad)', fontSize: 13 }}>{u.error}</div>}
              </li>
            ))}
          </ul>
        )}
        {ups.length > 0 && !uploading && (
          <button className="ghost pg-mini" style={{ marginTop: 6 }} onClick={() => setUps([])}>Limpiar lista</button>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <h2 className="fx-title" style={{ margin: 0 }}>Mis programas</h2>
          <span className="muted">
            {items.length} archivo{items.length === 1 ? '' : 's'} · {fmtSize(total)}
          </span>
        </div>
        {items.length > 5 && (
          <input style={{ marginTop: 8 }} placeholder="Buscar por nombre…" value={query} onChange={(e) => setQuery(e.target.value)} />
        )}
        {msg && <p className="muted" role="status" style={{ margin: '8px 0 0' }}>{msg}</p>}
        {error && <p role="alert" style={{ color: 'var(--bad)' }}>{error}</p>}
        {loading && <p className="muted">Cargando…</p>}
        {!loading && !error && !items.length && (
          <p className="muted" style={{ margin: '10px 0 0' }}>
            {online ? 'Todavía no hay programas. Sube el primero con el botón de arriba.' : 'Conéctate a internet para ver tus programas.'}
          </p>
        )}
        <ul className="pg-list">
          {shown.map((it) => (
            <li key={it.path} className="pg-item">
              <span className="pg-ico" aria-hidden="true">{iconFor(it.name)}</span>
              <div className="pg-info">
                <div className="pg-name">{it.name}</div>
                <div className="muted pg-meta">{[fmtSize(it.size), fmtDate(it.modified)].filter(Boolean).join(' · ')}</div>
              </div>
              <div className="pg-actions">
                <button disabled={busyPath === it.path} onClick={() => void download(it)}>⬇️ Descargar</button>
                <button className="ghost" title="Copiar enlace temporal (1 hora)" aria-label={`Copiar enlace de ${it.name}`} onClick={() => void copyLink(it)}>🔗</button>
                <button className="ghost" style={{ color: 'var(--bad)' }} title="Eliminar" aria-label={`Eliminar ${it.name}`} disabled={busyPath === it.path} onClick={() => void del(it)}>🗑️</button>
              </div>
            </li>
          ))}
        </ul>
        {!!items.length && !shown.length && <p className="muted">Sin coincidencias.</p>}
      </div>
    </div>
  );
}
