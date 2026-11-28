import { useEffect, useState } from 'react';
import { WEATHER_PLACE } from './config';

// Clima actual (Open-Meteo: gratis y sin clave). Si no hay conexión se muestra el último dato guardado o se oculta.

type Wx = { temp: number; feels: number; humidity: number; code: number; day: boolean; at: number };
const KEY = 'soporte_clima_v1';
const FRESH_MS = 15 * 60_000;
const STALE_MS = 3 * 60 * 60_000;

// Códigos WMO → emoji y texto en español.
function describe(code: number, day: boolean): { icon: string; text: string } {
  if (code === 0) return { icon: day ? '☀️' : '🌙', text: day ? 'Despejado' : 'Noche despejada' };
  if (code === 1) return { icon: day ? '🌤️' : '🌙', text: 'Mayormente despejado' };
  if (code === 2) return { icon: day ? '⛅' : '☁️', text: 'Parcialmente nublado' };
  if (code === 3) return { icon: '☁️', text: 'Nublado' };
  if (code === 45 || code === 48) return { icon: '🌫️', text: 'Niebla' };
  if (code >= 51 && code <= 57) return { icon: '🌦️', text: 'Llovizna' };
  if (code === 61 || code === 80) return { icon: '🌦️', text: 'Lluvia ligera' };
  if (code === 63 || code === 81 || code === 66) return { icon: '🌧️', text: 'Lluvia' };
  if (code === 65 || code === 82 || code === 67) return { icon: '🌧️', text: 'Lluvia fuerte' };
  if (code >= 71 && code <= 77) return { icon: '🌨️', text: 'Nieve' };
  if (code === 85 || code === 86) return { icon: '🌨️', text: 'Nevada' };
  if (code === 95) return { icon: '⛈️', text: 'Tormenta eléctrica' };
  if (code === 96 || code === 99) return { icon: '⛈️', text: 'Tormenta con granizo' };
  return { icon: '🌡️', text: 'Clima' };
}

const read = (): Wx | null => {
  try {
    const w = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Wx | null;
    return w && Date.now() - w.at < STALE_MS ? w : null;
  } catch {
    return null;
  }
};

async function fetchWx(): Promise<Wx | null> {
  try {
    const { lat, lon, tz } = WEATHER_PLACE;
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day&timezone=${encodeURIComponent(tz)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const c = (await res.json()).current;
    if (!c || typeof c.temperature_2m !== 'number') return null;
    const w: Wx = {
      temp: Math.round(c.temperature_2m),
      feels: Math.round(c.apparent_temperature),
      humidity: Math.round(c.relative_humidity_2m),
      code: Number(c.weather_code),
      day: c.is_day === 1,
      at: Date.now(),
    };
    try {
      localStorage.setItem(KEY, JSON.stringify(w));
    } catch {
      /* sin almacenamiento */
    }
    return w;
  } catch {
    return null;
  }
}

export default function Weather() {
  const [wx, setWx] = useState<Wx | null>(read);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const cached = read();
      if (cached && Date.now() - cached.at < FRESH_MS) return;
      const w = await fetchWx();
      if (alive && w) setWx(w);
    };
    load();
    const t = window.setInterval(load, 5 * 60_000);
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (!wx) return null;
  const d = describe(wx.code, wx.day);
  return (
    <span
      className="wx-chip no-print"
      title={`${WEATHER_PLACE.name} · Sensación ${wx.feels} °C · Humedad ${wx.humidity} %`}
      aria-label={`Clima en ${WEATHER_PLACE.name}: ${wx.temp} grados, ${d.text}`}
    >
      <span aria-hidden="true">{d.icon}</span> <strong>{wx.temp} °C</strong> <span className="wx-text">{d.text}</span>
    </span>
  );
}
