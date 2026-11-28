import { useEffect, useState } from 'react';
import { QUAKE_WATCH, WEATHER_PLACE } from './config';

// Avisos de sismos con datos del USGS (servicio público). Es informativo: la fuente oficial en Panamá es SINAPROC / IGC.

export type Quake = { id: string; mag: number; place: string; time: number; depth: number; km: number; url: string; tsunami: boolean };

const KEY = 'soporte_sismos_v1';
const SEEN = 'soporte_sismos_vistos';
const NOTIFIED = 'soporte_sismos_notificados';
const FRESH_MS = 4 * 60_000;

const DIR: Record<string, string> = {
  N: 'norte', NNE: 'nornoreste', NE: 'noreste', ENE: 'estenoreste', E: 'este', ESE: 'estesureste', SE: 'sureste', SSE: 'sursureste',
  S: 'sur', SSW: 'sursuroeste', SW: 'suroeste', WSW: 'oestesuroeste', W: 'oeste', WNW: 'oestenoroeste', NW: 'noroeste', NNW: 'nornoroeste',
};

// "45 km SW of Puerto Armuelles, Panama" → "A 45 km al suroeste de Puerto Armuelles, Panamá"
export function placeEs(raw: string): string {
  const m = /^(\d+) km ([NSEW]{1,3}) of (.+)$/.exec(raw);
  const fix = (t: string) =>
    [
      [/Panama-Costa Rica border region/i, 'Región fronteriza Panamá–Costa Rica'],
      [/Panama-Colombia border region/i, 'Región fronteriza Panamá–Colombia'],
      [/\bborder region\b/i, 'región fronteriza'],
      [/\boff the coast of\b/i, 'frente a la costa de'],
      [/\bPacific Ocean\b/i, 'océano Pacífico'],
      [/\bCaribbean Sea\b/i, 'mar Caribe'],
      [/\bPanama\b/g, 'Panamá'],
    ].reduce((acc, [re, to]) => acc.replace(re as RegExp, to as string), t);
  if (m && DIR[m[2]]) return `A ${m[1]} km al ${DIR[m[2]]} de ${fix(m[3])}`;
  return fix(raw);
}

export const ago = (t: number) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'hace un momento';
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
};

const level = (mag: number) =>
  mag >= 7 ? { name: 'Mayor', cls: 'q-high' } : mag >= 6 ? { name: 'Fuerte', cls: 'q-high' } : mag >= 5 ? { name: 'Moderado', cls: 'q-mid' } : { name: 'Ligero', cls: 'q-low' };

const km = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const r = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
};

type Cache = { at: number; list: Quake[] };
const readCache = (): Cache | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Cache | null;
  } catch {
    return null;
  }
};
const readSet = (k: string): string[] => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? '[]') as string[];
  } catch {
    return [];
  }
};
const addToSet = (k: string, id: string) => {
  try {
    localStorage.setItem(k, JSON.stringify([...new Set([...readSet(k), id])].slice(-60)));
  } catch {
    /* sin almacenamiento */
  }
};

async function fetchQuakes(): Promise<Quake[] | null> {
  try {
    const { lat, lon } = WEATHER_PLACE;
    const start = new Date(Date.now() - QUAKE_WATCH.listDays * 86_400_000).toISOString().slice(0, 19);
    const url =
      `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&orderby=time&limit=40` +
      `&latitude=${lat}&longitude=${lon}&maxradiuskm=${QUAKE_WATCH.radiusKm}&minmagnitude=${QUAKE_WATCH.listMinMag}&starttime=${start}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      features?: { id: string; properties: { mag: number | null; place: string | null; time: number; url: string; tsunami: number }; geometry: { coordinates: number[] } }[];
    };
    return (data.features ?? [])
      .filter((f) => typeof f.properties.mag === 'number')
      .map((f) => ({
        id: f.id,
        mag: Math.round((f.properties.mag as number) * 10) / 10,
        place: f.properties.place ?? 'Zona sin nombre',
        time: f.properties.time,
        depth: Math.round(f.geometry.coordinates[2] ?? 0),
        km: Math.round(km(lat, lon, f.geometry.coordinates[1], f.geometry.coordinates[0])),
        url: f.properties.url,
        tsunami: f.properties.tsunami === 1,
      }))
      .sort((a, b) => b.time - a.time);
  } catch {
    return null;
  }
}

// Si la app está abierta y hay permiso, avisa con una notificación de los sismos nuevos importantes.
async function notifyNew(list: Quake[]) {
  if (!('Notification' in window) || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return;
  const seen = readSet(NOTIFIED);
  const fresh = list.filter((q) => q.mag >= QUAKE_WATCH.notifyMag && Date.now() - q.time < 3 * 3_600_000 && !seen.includes(q.id));
  if (!fresh.length) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    for (const q of fresh) {
      addToSet(NOTIFIED, q.id);
      await reg.showNotification(`🌎 Sismo de magnitud ${q.mag}`, {
        body: `${placeEs(q.place)} · ${ago(q.time)} · profundidad ${q.depth} km`,
        tag: `sismo-${q.id}`,
        icon: `${import.meta.env.BASE_URL}icon-192.png`,
      });
    }
  } catch {
    /* sin permiso o sin service worker */
  }
}

export function useQuakes() {
  const [state, setState] = useState<{ list: Quake[]; stale: boolean }>(() => {
    const c = readCache();
    return { list: c?.list ?? [], stale: !!c };
  });

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const c = readCache();
      if (c && Date.now() - c.at < FRESH_MS) return;
      const list = await fetchQuakes();
      if (!alive) return;
      if (list) {
        try {
          localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), list } satisfies Cache));
        } catch {
          /* sin almacenamiento */
        }
        setState({ list, stale: false });
        void notifyNew(list);
      } else setState((s) => ({ ...s, stale: true }));
    };
    void load();
    const t = window.setInterval(load, 5 * 60_000);
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', load);
    return () => {
      alive = false;
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', load);
    };
  }, []);

  const recent = state.list.filter((q) => q.mag >= QUAKE_WATCH.alertMag && Date.now() - q.time <= QUAKE_WATCH.alertHours * 3_600_000);
  // El aviso principal es el más fuerte de las últimas horas.
  const top = recent.length ? [...recent].sort((a, b) => b.mag - a.mag || b.time - a.time)[0] : null;
  return { all: state.list, recent, top, stale: state.stale };
}

function QuakeRow({ q }: { q: Quake }) {
  const l = level(q.mag);
  return (
    <li className="q-row">
      <span className={`q-mag ${l.cls}`}>{q.mag.toFixed(1)}</span>
      <div>
        <div>{placeEs(q.place)}</div>
        <div className="muted q-meta">
          {ago(q.time)} · profundidad {q.depth} km · a {q.km} km de {WEATHER_PLACE.name}
        </div>
      </div>
    </li>
  );
}

// Aviso del sismo importante más reciente (se puede cerrar) con la lista de los de la semana.
export function QuakeBanner({ compact = false }: { compact?: boolean }) {
  const { all, recent, top, stale } = useQuakes();
  const [dismissed, setDismissed] = useState<string[]>(() => readSet(SEEN));
  const [open, setOpen] = useState(false);

  if (!top || dismissed.includes(top.id)) return null;
  const l = level(top.mag);
  const close = () => {
    addToSet(SEEN, top.id);
    setDismissed((d) => [...d, top.id]);
  };

  return (
    <div className={`q-banner ${l.cls} no-print`} role="alert">
      <div className="q-head">
        <span className="q-big" aria-hidden="true">🌎</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong>
            Sismo {l.name.toLowerCase()} de magnitud {top.mag.toFixed(1)}
          </strong>
          {recent.length > 1 && <span className="muted"> · +{recent.length - 1} más en {QUAKE_WATCH.alertHours} h</span>}
          <div className="q-sub">
            {placeEs(top.place)} · {ago(top.time)}
          </div>
          <div className="q-sub">
            Profundidad {top.depth} km · a {top.km} km de {WEATHER_PLACE.name}
            {stale ? ' · datos guardados (sin conexión)' : ''}
          </div>
        </div>
        <button className="ghost q-x" onClick={close} aria-label="Cerrar aviso">
          ✕
        </button>
      </div>
      {top.tsunami && (
        <div className="q-tsu">
          ⚠️ El USGS marca posible alerta de tsunami para este sismo. Sigue las indicaciones de SINAPROC y las autoridades.
        </div>
      )}
      {!compact && top.mag >= 5 && (
        <div className="q-sub" style={{ marginTop: 6 }}>
          Si lo sentiste: mantén la calma, aléjate de ventanas y objetos que caigan, revisa si hay daños o fugas antes de usar equipos y evita ascensores.
        </div>
      )}
      <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <button className="ghost q-btn" onClick={() => setOpen((o) => !o)}>
          {open ? 'Ocultar sismos recientes' : 'Ver sismos recientes'}
        </button>
        <a className="q-link" href={top.url} target="_blank" rel="noreferrer">
          Detalle (USGS)
        </a>
      </div>
      {open && <ul className="q-list">{all.slice(0, 8).map((q) => <QuakeRow key={q.id} q={q} />)}</ul>}
      <div className="q-src">Datos del USGS, solo informativos. Fuente oficial en Panamá: SINAPROC / IGC-UP.</div>
    </div>
  );
}

// Botón siempre disponible para consultar los sismos de la última semana (pantalla principal).
export function QuakeListButton() {
  const { all, stale } = useQuakes();
  const [open, setOpen] = useState(false);
  return (
    <div className="q-lb no-print">
      <button className="ghost q-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        🌎 Sismos recientes {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="q-panel">
          {all.length ? (
            <ul className="q-list">{all.slice(0, 8).map((q) => <QuakeRow key={q.id} q={q} />)}</ul>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              {stale ? 'No hay datos guardados todavía: conéctate a internet para consultarlos.' : `Sin sismos de magnitud ${QUAKE_WATCH.listMinMag} o más en los últimos ${QUAKE_WATCH.listDays} días cerca de ${WEATHER_PLACE.name}.`}
            </p>
          )}
          <div className="q-src">Datos del USGS, solo informativos. Fuente oficial en Panamá: SINAPROC / IGC-UP.</div>
        </div>
      )}
    </div>
  );
}
