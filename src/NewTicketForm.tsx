import { useEffect, useMemo, useState } from 'react';
import { CATEGORY_ICON, CATEGORY_LABEL, PRIORITY_ICON, PRIORITY_LABEL, SUBCATEGORIES } from './config';
import { client, type Me, type Ticket } from './data';
import { MAX_PHOTOS, uploadPhotos } from './photos';
import { mapLink } from './config';

type Loc = { latitude: number; longitude: number; accuracy: number };

export default function NewTicketForm({ me, onDone }: { me: Me; onDone: () => void }) {
  const [form, setForm] = useState({
    clientName: me.name,
    clientPhone: '',
    address: '',
    category: 'OTRO' as NonNullable<Ticket['category']>,
    subcategory: SUBCATEGORIES.OTRO[0],
    priority: 'MEDIA' as NonNullable<Ticket['priority']>,
    title: '',
    description: '',
  });
  const [files, setFiles] = useState<File[]>([]);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  const [loc, setLoc] = useState<Loc | null>(null);
  const [locBusy, setLocBusy] = useState(false);
  const [locError, setLocError] = useState('');
  const [liveAcc, setLiveAcc] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  // Al cambiar el tipo de problema, la subcategoría se reinicia a la primera opción de ese tipo.
  const setCategory = (v: string) =>
    setForm((f) => ({
      ...f,
      category: v as NonNullable<Ticket['category']>,
      subcategory: (SUBCATEGORIES[v] ?? [])[0] ?? '',
    }));

  // Pide la ubicación del dispositivo. En celulares la primera lectura suele tardar, así que se "escucha" el GPS
  // hasta ~25 s y se queda con la mejor lectura; si no hay ninguna, se prueba con ubicación aproximada (Wi‑Fi / red).
  const getLocation = () => {
    if (!('geolocation' in navigator)) {
      setLocError('Este dispositivo o navegador no permite obtener la ubicación. Usa la opción manual de abajo.');
      return;
    }
    setLocBusy(true);
    setLocError('');
    setLiveAcc(null);
    let best: GeolocationPosition | null = null;
    let finished = false;
    let watchId: number | undefined;
    let timer: number | undefined;

    const finish = (pos: GeolocationPosition | null, err?: GeolocationPositionError) => {
      if (finished) return;
      finished = true;
      if (watchId !== undefined) navigator.geolocation.clearWatch(watchId);
      window.clearTimeout(timer);
      setLiveAcc(null);
      if (pos) {
        setLoc({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy });
        setLocBusy(false);
        return;
      }
      // Sin lectura precisa: último intento con ubicación aproximada
      navigator.geolocation.getCurrentPosition(
        (p) => {
          setLoc({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy });
          setLocBusy(false);
        },
        (e2) => {
          const e = err && err.code === err.PERMISSION_DENIED ? err : e2;
          setLocBusy(false);
          setLocError(
            e.code === e.PERMISSION_DENIED
              ? 'Sin permiso de ubicación. En el celular: Ajustes → Aplicaciones → (Chrome o esta app) → Permisos → Ubicación → Permitir, y enciende la ubicación del teléfono. También puedes usar la opción manual de abajo.'
              : `No se pudo obtener la ubicación (código ${e.code}${e.message ? `: ${e.message}` : ''}). Enciende la ubicación / GPS del teléfono o usa la opción manual de abajo.`,
          );
        },
        { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
      );
    };

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
        setLiveAcc(Math.round(best.coords.accuracy));
        if (pos.coords.accuracy <= 15) finish(pos); // lectura muy precisa: listo
      },
      (e) => {
        if (e.code === e.PERMISSION_DENIED) finish(null, e);
      },
      { enableHighAccuracy: true, timeout: 45000, maximumAge: 0 },
    );
    // Se espera hasta 40 s a que el GPS se afine y se queda con la mejor lectura.
    timer = window.setTimeout(() => finish(best), 40000);
  };

  // Alternativa manual: pegar coordenadas ("8.9824, -79.5199") o un enlace largo de Google Maps.
  const [manual, setManual] = useState('');
  const useManual = () => {
    const t = manual.trim();
    const m =
      /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/.exec(t) ||
      /[?&](?:q|ll|query|destination)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/.exec(t) ||
      /^\(?\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*\)?$/.exec(t);
    const lat = m ? Number(m[1]) : NaN;
    const lng = m ? Number(m[2]) : NaN;
    if (!m || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      setLocError(
        'No pude leer esa ubicación. Pega las coordenadas (ej. 8.9824, -79.5199) o el enlace completo de Google Maps (los enlaces cortos maps.app.goo.gl no sirven; ábrelo y copia el enlace largo).',
      );
      return;
    }
    setLoc({ latitude: lat, longitude: lng, accuracy: 0 });
    setLocError('');
    setManual('');
  };

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/'));
    setFiles((prev) => [...prev, ...picked].slice(0, MAX_PHOTOS));
    e.target.value = '';
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { data, errors } = await client.models.Ticket.create({
        ...form,
        clientEmail: me.email,
        ...(loc ? { latitude: loc.latitude, longitude: loc.longitude, locationAccuracy: Math.round(loc.accuracy) } : {}),
        status: 'NUEVO',
      });
      if (errors?.length) throw new Error(errors[0].message);
      if (files.length) {
        try {
          if (!data?.owner) throw new Error('sin dueño');
          await uploadPhotos(files, { id: data.id, owner: data.owner }, 'REPORTE');
        } catch (e) {
          console.error(e);
          window.alert(
            'La solicitud se envió, pero no se pudieron subir algunas fotos. Puedes agregarlas desde la solicitud.',
          );
        }
      }
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar la solicitud.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2 style={{ marginTop: 0 }}>Nueva solicitud de soporte</h2>
      <div className="grid">
        <div>
          <label>Nombre</label>
          <input required value={form.clientName} onChange={(e) => set('clientName', e.target.value)} />
        </div>
        <div>
          <label>Teléfono / WhatsApp</label>
          <input value={form.clientPhone} onChange={(e) => set('clientPhone', e.target.value)} />
        </div>
        <div>
          <label>Dirección del servicio</label>
          <input value={form.address} onChange={(e) => set('address', e.target.value)} />
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <label>Ubicación GPS (opcional)</label>
          {loc ? (
            <div className="row">
              <span>
                ✓ Ubicación guardada{loc.accuracy ? ` (precisión ~${Math.round(loc.accuracy)} m)` : ' (manual)'}{' '}
                <a href={mapLink(loc.latitude, loc.longitude)} target="_blank" rel="noopener noreferrer">
                  Ver en el mapa
                </a>
              </span>
              <button type="button" className="ghost" onClick={getLocation} disabled={locBusy}>
                {locBusy ? 'Obteniendo…' : 'Actualizar'}
              </button>
              <button type="button" className="ghost" onClick={() => setLoc(null)}>
                Quitar
              </button>
            </div>
          ) : (
            <button type="button" className="ghost" onClick={getLocation} disabled={locBusy}>
              {locBusy
                ? `Afinando GPS… ${liveAcc != null ? `precisión actual ~${liveAcc} m` : 'buscando señal'} (espera unos segundos)`
                : '📍 Agregar mi ubicación GPS'}
            </button>
          )}
          {loc && loc.accuracy > 100 && (
            <p style={{ color: 'var(--bad)', margin: '6px 0 0' }}>
              ⚠️ Ubicación aproximada (error de ~{Math.round(loc.accuracy)} m). Sal a un lugar abierto, enciende el GPS en
              "Alta precisión" y toca "Actualizar". Si el punto del mapa está mal, pega las coordenadas exactas abajo.
            </p>
          )}
          {loc && (
            <iframe
              title="Vista previa de la ubicación"
              style={{ width: '100%', height: 200, border: 0, borderRadius: 8, marginTop: 8 }}
              loading="lazy"
              src={`https://maps.google.com/maps?q=${loc.latitude},${loc.longitude}&z=18&output=embed`}
            />
          )}
          {locError && <p style={{ color: 'var(--bad)', margin: '6px 0 0' }}>{locError}</p>}
          {(!loc || loc.accuracy > 100 || loc.accuracy === 0) && (
            <div className="row" style={{ marginTop: 8 }}>
              <input
                style={{ flex: '1 1 220px' }}
                placeholder="O pega coordenadas / enlace de Google Maps"
                value={manual}
                onChange={(e) => setManual(e.target.value)}
              />
              <button type="button" className="ghost" onClick={useManual} disabled={!manual.trim()}>
                Usar
              </button>
            </div>
          )}
        </div>
        <div className="fx-span">
          <label>Tipo de problema</label>
          <div className="fx-chips" role="radiogroup" aria-label="Tipo de problema">
            {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
              <button
                type="button"
                key={k}
                role="radio"
                aria-checked={form.category === k}
                className={`fx-chip${form.category === k ? ' on' : ''}`}
                onClick={() => setCategory(k)}
              >
                <span className="fx-chip-icon" aria-hidden="true">
                  {CATEGORY_ICON[k]}
                </span>
                {v}
              </button>
            ))}
          </div>
        </div>
        <div key={form.category} className="fx-fade">
          <label>Subcategoría</label>
          <select value={form.subcategory} onChange={(e) => set('subcategory', e.target.value)}>
            {(SUBCATEGORIES[form.category] ?? []).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div className="fx-span">
          <label>Prioridad</label>
          <div className="fx-chips" role="radiogroup" aria-label="Prioridad">
            {Object.entries(PRIORITY_LABEL).map(([k, v]) => (
              <button
                type="button"
                key={k}
                role="radio"
                aria-checked={form.priority === k}
                className={`fx-chip pr-${k}${form.priority === k ? ' on' : ''}`}
                onClick={() => set('priority', k)}
              >
                <span className="fx-chip-icon" aria-hidden="true">
                  {PRIORITY_ICON[k]}
                </span>
                {v}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div style={{ marginTop: 10 }}>
        <label>Asunto</label>
        <input required value={form.title} onChange={(e) => set('title', e.target.value)} />
      </div>
      <div style={{ marginTop: 10 }}>
        <label>Descripción del problema</label>
        <textarea required value={form.description} onChange={(e) => set('description', e.target.value)} />
      </div>
      <div style={{ marginTop: 10 }}>
        <label>Fotos del problema (opcional, hasta {MAX_PHOTOS})</label>
        <input
          type="file"
          accept="image/*"
          multiple
          onChange={pick}
        />
        <label className="cam-btn">
          📷 Tomar foto
          <input type="file" accept="image/*" capture="environment" hidden onChange={pick} />
        </label>
        {!!previews.length && (
          <div className="photo-grid">
            {previews.map((u, i) => (
              <div className="photo-wrap" key={u}>
                <img className="photo-thumb" src={u} alt={`Foto ${i + 1}`} />
                <button
                  type="button"
                  className="bad photo-del"
                  onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                  aria-label="Quitar foto"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button disabled={saving}>{saving ? (files.length ? 'Enviando y subiendo fotos…' : 'Enviando…') : 'Enviar solicitud'}</button>
        <button type="button" className="ghost" onClick={onDone}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
