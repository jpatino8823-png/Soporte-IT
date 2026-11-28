import { useEffect, useRef, useState } from 'react';
import { fileUrl, removeFile } from './offline';
import { MAX_PHOTOS, uploadPhotos, type PhotoKind } from './photos';
import { client, type Photo, type Ticket } from './data';

function Thumb({ photo, canDelete }: { photo: Photo; canDelete: boolean }) {
  const [url, setUrl] = useState('');

  useEffect(() => {
    let alive = true;
    fileUrl(photo.path)
      .then((u) => alive && setUrl(u))
      .catch((e) => console.error(e));
    return () => {
      alive = false;
    };
  }, [photo.path]);

  const del = async () => {
    if (!window.confirm('¿Eliminar esta foto?')) return;
    try {
      await removeFile(photo.path);
    } catch (e) {
      console.warn(e);
    }
    await client.models.Photo.delete({ id: photo.id });
  };

  return (
    <div className="photo-wrap">
      {url ? (
        <a href={url} target="_blank" rel="noreferrer">
          <img className="photo-thumb" src={url} alt="Foto de la solicitud" />
        </a>
      ) : (
        <div className="photo-thumb photo-loading" />
      )}
      {canDelete && (
        <button className="bad photo-del" onClick={del} aria-label="Eliminar foto">
          ✕
        </button>
      )}
    </div>
  );
}

export default function PhotoBlock({
  title,
  kind,
  photos,
  ticket,
  canAdd,
  canDelete,
}: {
  title: string;
  kind: PhotoKind;
  photos: Photo[];
  ticket: Ticket;
  canAdd: boolean;
  canDelete: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const mine = photos.filter((p) => p.kind === kind);

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/'));
    e.target.value = '';
    if (!files.length || !ticket.owner) return;
    setBusy(true);
    try {
      await uploadPhotos(files.slice(0, MAX_PHOTOS), { id: ticket.id, owner: ticket.owner }, kind);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'No se pudieron subir las fotos.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ marginTop: 10 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>{title}</strong>
        {canAdd && (
          <>
            <button className="ghost" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? 'Subiendo…' : '+ Agregar fotos'}
            </button>
            <input ref={input} type="file" accept="image/*" multiple hidden onChange={onPick} />
            <label className="cam-btn" style={{ margin: 0 }}>
              📷 Cámara
              <input type="file" accept="image/*" capture="environment" hidden disabled={busy} onChange={onPick} />
            </label>
          </>
        )}
      </div>
      {!mine.length && <p className="muted" style={{ margin: '6px 0 0' }}>Sin fotos.</p>}
      <div className="photo-grid">
        {mine.map((p) => (
          <Thumb key={p.id} photo={p} canDelete={canDelete} />
        ))}
      </div>
    </div>
  );
}
