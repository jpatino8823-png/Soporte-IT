import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { classify, DETAIL_PORTS, DISCOVERY_PORTS, ipToInt, parseRange, portLabel, suggestRange } from './netscan/net';
import { nativeScan, type HostResult, type NetInfo } from './netscan/native';
import { clearScans, diffScans, loadScans, saveScan, type SavedHost, type SavedScan } from './netscan/history';

// Módulo del técnico: escaneo de la red local (equipos encendidos, puertos abiertos y tipo probable de equipo).
// Solo funciona en la app de Android: un navegador no puede abrir conexiones a la red local. El escaneo prueba conexiones TCP a
// cada IP; no usa ping ICMP ni lee direcciones MAC (Android no lo permite a las apps).

type Found = HostResult & { open: number[] };

const sortIp = (a: { ip: string }, b: { ip: string }) => ipToInt(a.ip) - ipToInt(b.ip);

export default function NetScan() {
  const native = useMemo(nativeScan, []);
  const [info, setInfo] = useState<NetInfo | null>(null);
  const [range, setRange] = useState('');
  const [detail, setDetail] = useState(true);
  const [names, setNames] = useState(true);
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState('');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [found, setFound] = useState<Found[]>([]);
  const [error, setError] = useState('');
  const [scans, setScans] = useState<SavedScan[]>(loadScans);
  const [diff, setDiff] = useState<{ added: string[]; removed: SavedHost[]; hasPrev: boolean } | null>(null);
  const [openScan, setOpenScan] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const stop = useRef(false);
  const rangeTouched = useRef(false);

  const readInfo = useCallback(async () => {
    if (!native) return;
    try {
      const i = await native.getNetworkInfo();
      setInfo(i);
      if (i.ip && i.prefix != null && !rangeTouched.current) setRange(suggestRange(i.ip, i.prefix));
      setError(i.connected ? '' : 'El teléfono no está conectado a ninguna red.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer la red del teléfono.');
    }
  }, [native]);

  useEffect(() => {
    void readInfo();
  }, [readInfo]);

  const kindOf = (h: { ip: string; open: number[] }) => classify(h.open, { self: !!info?.ip && h.ip === info.ip, gateway: !!info?.gateway && h.ip === info.gateway });

  const start = async () => {
    if (!native || running) return;
    const parsed = parseRange(range);
    if ('error' in parsed) return setError(parsed.error);
    setError('');
    setDiff(null);
    setFound([]);
    stop.current = false;
    setRunning(true);
    const hosts = parsed.hosts;
    const alive = new Map<string, Found>();
    const publish = () => setFound([...alive.values()].sort(sortIp));
    try {
      // 1) Descubrir qué IP responden (rápido: pocos puertos por IP)
      setPhase('Buscando equipos…');
      const CH = 32;
      setProgress({ done: 0, total: hosts.length });
      for (let i = 0; i < hosts.length && !stop.current; i += CH) {
        const r = await native.scanHosts({ hosts: hosts.slice(i, i + CH), ports: DISCOVERY_PORTS, timeoutMs: 400, resolveNames: false });
        for (const h of r.results) if (h.alive) alive.set(h.ip, { ...h, open: h.open ?? [] });
        setProgress({ done: Math.min(i + CH, hosts.length), total: hosts.length });
        publish();
      }
      // 2) Revisar más puertos y nombres solo en los equipos encontrados
      const ips = [...alive.keys()];
      if (ips.length && !stop.current) {
        setPhase('Identificando equipos…');
        setProgress({ done: 0, total: ips.length });
        const DCH = 4;
        for (let i = 0; i < ips.length && !stop.current; i += DCH) {
          const r = await native.scanHosts({ hosts: ips.slice(i, i + DCH), ports: detail ? DETAIL_PORTS : DISCOVERY_PORTS, timeoutMs: 600, resolveNames: names });
          for (const h of r.results) {
            const cur = alive.get(h.ip);
            if (cur) alive.set(h.ip, { ...cur, open: [...new Set([...(cur.open ?? []), ...(h.open ?? [])])].sort((a, b) => a - b), hostname: h.hostname || cur.hostname, latencyMs: h.latencyMs ?? cur.latencyMs });
          }
          setProgress({ done: Math.min(i + DCH, ips.length), total: ips.length });
          publish();
        }
      }
      if (stop.current) {
        setPhase('Escaneo detenido.');
      } else {
        const saved: SavedHost[] = [...alive.values()].sort(sortIp).map((h) => ({ ip: h.ip, hostname: h.hostname, open: h.open, kind: kindOf(h).label }));
        const prev = loadScans().find((s) => s.range === range.trim());
        setDiff(diffScans(saved, prev));
        setScans(saveScan({ id: String(Date.now()), at: new Date().toISOString(), range: range.trim(), hosts: saved }));
        setPhase(`Listo: ${alive.size} equipo${alive.size === 1 ? '' : 's'} encontrado${alive.size === 1 ? '' : 's'}.`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'El escaneo falló.');
      setPhase('');
    } finally {
      setRunning(false);
    }
  };

  const asText = (list: { ip: string; hostname?: string; open: number[]; latencyMs?: number | null }[]) =>
    [`Escaneo de red ${range.trim()} · ${new Date().toLocaleString('es-PA')}`, ...list.map((h) => `${h.ip}${h.hostname ? ` (${h.hostname})` : ''} · ${kindOf(h).label}${h.open.length ? ' · puertos ' + h.open.join(', ') : ''}`)].join('\n');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(asText(found));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copia el resultado:', asText(found));
    }
  };

  if (!native) {
    return (
      <div className="card">
        <h2 style={{ marginTop: 0 }}>🛰️ Escaneo de red</h2>
        <p>
          Este módulo solo funciona en la <strong>app de Android</strong>. Un navegador no puede abrir conexiones a los equipos de la red local,
          por eso aquí no se puede escanear.
        </p>
        <p className="muted" style={{ marginBottom: 0 }}>
          Instala el APK en el teléfono (conectado al Wi‑Fi de la red que quieres revisar) y abre este módulo desde allí.
        </p>
      </div>
    );
  }

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>🛰️ Escaneo de red</h2>
        <div className="ns-info">
          <div>
            <span className="muted">Mi IP</span>
            <strong>{info?.ip ?? '—'}</strong>
          </div>
          <div>
            <span className="muted">Puerta de enlace</span>
            <strong>{info?.gateway ?? '—'}</strong>
          </div>
          <div>
            <span className="muted">Conexión</span>
            <strong>{info ? (info.connected ? (info.wifi ? 'Wi‑Fi' : 'Datos móviles') : 'Sin red') : '—'}</strong>
          </div>
          <div>
            <span className="muted">DNS</span>
            <strong>{info?.dns?.length ? info.dns.join(', ') : '—'}</strong>
          </div>
        </div>

        <label htmlFor="ns-range" style={{ display: 'block', marginTop: 12 }}>
          Rango a escanear
        </label>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input
            id="ns-range"
            value={range}
            onChange={(e) => {
              rangeTouched.current = true;
              setRange(e.target.value);
            }}
            placeholder="192.168.1.0/24  ·  192.168.1.10-50"
            inputMode="text"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            style={{ flex: '1 1 220px' }}
            disabled={running}
          />
          <button className="ghost" type="button" disabled={running} onClick={() => { rangeTouched.current = false; void readInfo(); }}>
            ↻ Usar mi red
          </button>
        </div>
        <div className="ns-opts">
          <label>
            <input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} disabled={running} /> Revisar puertos de cámaras y servicios (más lento)
          </label>
          <label>
            <input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} disabled={running} /> Buscar nombres de equipo
          </label>
        </div>
        <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          {!running ? (
            <button type="button" onClick={() => void start()} disabled={!range.trim()}>
              ▶ Escanear
            </button>
          ) : (
            <button type="button" className="danger" onClick={() => (stop.current = true)}>
              ■ Detener
            </button>
          )}
          {found.length > 0 && !running && (
            <button type="button" className="ghost" onClick={() => void copy()}>
              {copied ? '✓ Copiado' : '📋 Copiar resultado'}
            </button>
          )}
        </div>
        {(running || phase) && (
          <div style={{ marginTop: 10 }} role="status" aria-live="polite">
            <div className="ns-bar" aria-hidden="true">
              <div style={{ width: `${running ? pct : 100}%` }} />
            </div>
            <span className="muted">
              {phase}
              {running ? ` ${progress.done}/${progress.total}` : ''}
            </span>
          </div>
        )}
        {error && (
          <p role="alert" style={{ color: '#b3261e', marginBottom: 0 }}>
            {error}
          </p>
        )}
        <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>
          Escanea solo redes propias o con permiso del cliente. Android no permite leer la dirección MAC ni hacer ping, por eso un equipo se detecta cuando
          responde (o rechaza) una conexión a puertos comunes; un equipo con todos los puertos filtrados puede no aparecer.
        </p>
      </div>

      {diff?.hasPrev && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Cambios desde el escaneo anterior</h3>
          {!diff.added.length && !diff.removed.length ? (
            <p style={{ margin: 0 }}>Sin cambios: aparecen los mismos equipos.</p>
          ) : (
            <>
              {diff.added.length > 0 && <p style={{ margin: '0 0 6px' }}>🆕 Nuevos: <strong>{diff.added.join(', ')}</strong></p>}
              {diff.removed.length > 0 && <p style={{ margin: 0 }}>🚫 Ya no aparecen: <strong>{diff.removed.map((h) => h.ip).join(', ')}</strong></p>}
            </>
          )}
        </div>
      )}

      {found.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Equipos encontrados ({found.length})</h3>
          <ul className="ns-list">
            {found.map((h) => {
              const k = kindOf(h);
              const isNew = diff?.added.includes(h.ip);
              return (
                <li key={h.ip} className="ns-item">
                  <div className="ns-top">
                    <span aria-hidden="true" className="ns-ico">{k.icon}</span>
                    <div style={{ minWidth: 0 }}>
                      <strong>{h.ip}</strong> {isNew && <span className="ns-new">nuevo</span>}
                      <div className="muted" style={{ fontSize: 13 }}>
                        {k.label}
                        {h.hostname ? ` · ${h.hostname}` : ''}
                        {h.latencyMs != null ? ` · ${Math.round(h.latencyMs)} ms` : ''}
                      </div>
                    </div>
                  </div>
                  {h.open.length > 0 && (
                    <div className="ns-ports">
                      {h.open.map((p) => (
                        <span key={p} className="ns-port">{portLabel(p)}</span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {scans.length > 0 && (
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>Historial de escaneos</h3>
            <button type="button" className="ghost" onClick={() => { if (window.confirm('¿Borrar el historial de escaneos de este teléfono?')) { clearScans(); setScans([]); } }}>
              Borrar
            </button>
          </div>
          <ul className="ns-list">
            {scans.map((s) => (
              <li key={s.id} className="ns-item">
                <button type="button" className="ghost ns-hist" aria-expanded={openScan === s.id} onClick={() => setOpenScan(openScan === s.id ? null : s.id)}>
                  {new Date(s.at).toLocaleString('es-PA', { dateStyle: 'medium', timeStyle: 'short' })} · {s.range} · {s.hosts.length} equipos
                </button>
                {openScan === s.id && (
                  <ul className="ns-sub">
                    {s.hosts.map((h) => (
                      <li key={h.ip}>
                        <strong>{h.ip}</strong> · {h.kind}
                        {h.hostname ? ` · ${h.hostname}` : ''}
                        {h.open.length ? ` · ${h.open.join(', ')}` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
