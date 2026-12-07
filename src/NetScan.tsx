import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { classify, DETAIL_PORTS, DISCOVERY_PORTS, ipToInt, parseRange, portLabel, suggestRange, vendorOf } from './netscan/net';
import { nativeScan, type HostResult, type NetInfo } from './netscan/native';
import NetScanCard from './NetScanCard';
import { clearScans, deviceKey, diffScans, loadNames, loadScans, saveName, saveScan, type SavedHost, type SavedScan } from './netscan/history';

// Módulo del técnico: escaneo de la red local (equipos encendidos, puertos abiertos y tipo probable de equipo).
// Solo funciona en la app de Android: un navegador no puede abrir conexiones a la red local. El escaneo prueba conexiones TCP a
// cada IP, hace ping, pregunta el nombre (NetBIOS/mDNS/DNS) y, cuando Android lo permite, muestra la MAC y el fabricante.

type Found = HostResult & { open: number[] };

const webUrl = (ip: string, http?: number, https?: number) =>
  http ? `http://${ip}${http === 80 ? '' : ':' + http}` : `https://${ip}${https === 443 ? '' : ':' + https}`;

const sortIp = (a: { ip: string }, b: { ip: string }) => ipToInt(a.ip) - ipToInt(b.ip);

export default function NetScan() {
  const native = useMemo(nativeScan, []);
  const [info, setInfo] = useState<NetInfo | null>(null);
  const [range, setRange] = useState('');
  const [detail, setDetail] = useState(true);
  const [resolveNm, setResolveNm] = useState(true);
  const [running, setRunning] = useState(false);
  const [phase, setPhase] = useState('');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [found, setFound] = useState<Found[]>([]);
  const [error, setError] = useState('');
  const [scans, setScans] = useState<SavedScan[]>(loadScans);
  const [diff, setDiff] = useState<{ added: string[]; removed: SavedHost[]; hasPrev: boolean } | null>(null);
  const [openScan, setOpenScan] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [names, setNamesMap] = useState<Record<string, string>>(loadNames);
  const [q, setQ] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [sortBy, setSortBy] = useState<'ip' | 'name' | 'ms'>('ip');
  const [openIp, setOpenIp] = useState<string | null>(null);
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

  const kindOf = (h: { ip: string; open: number[]; mac?: string; hostname?: string }) =>
    classify(h.open, { self: !!info?.ip && h.ip === info.ip, gateway: !!info?.gateway && h.ip === info.gateway, vendor: vendorOf(h.mac), mac: h.mac, hostname: h.hostname });
  const labelOf = (h: { ip: string; mac?: string }) => names[deviceKey(h)] ?? names[h.ip] ?? '';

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
          const r = await native.scanHosts({ hosts: ips.slice(i, i + DCH), ports: detail ? DETAIL_PORTS : DISCOVERY_PORTS, timeoutMs: 600, resolveNames: resolveNm });
          for (const h of r.results) {
            const cur = alive.get(h.ip);
            if (cur) alive.set(h.ip, { ...cur, open: [...new Set([...(cur.open ?? []), ...(h.open ?? [])])].sort((a, b) => a - b), hostname: h.hostname || cur.hostname, mac: h.mac || cur.mac, latencyMs: h.latencyMs ?? cur.latencyMs });
          }
          setProgress({ done: Math.min(i + DCH, ips.length), total: ips.length });
          publish();
        }
      }
      if (stop.current) {
        setPhase('Escaneo detenido.');
      } else {
        const saved: SavedHost[] = [...alive.values()].sort(sortIp).map((h) => ({ ip: h.ip, hostname: h.hostname, open: h.open, kind: kindOf(h).label, mac: h.mac, name: labelOf(h) || undefined }));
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

  const asText = (list: Found[]) =>
    [
      `Escaneo de red ${range.trim()} · ${new Date().toLocaleString('es-PA')} · ${list.length} equipos`,
      ...list.map((h) => `${h.ip}${labelOf(h) ? ` [${labelOf(h)}]` : ''}${h.hostname ? ` (${h.hostname})` : ''} · ${kindOf(h).label}${h.mac ? ' · MAC ' + h.mac : ''}${vendorOf(h.mac) ? ' · ' + vendorOf(h.mac) : ''}${h.open.length ? ' · puertos ' + h.open.join(', ') : ''}`),
    ].join('\n');

  const rename = (h: Found) => {
    const n = window.prompt(`Nombre para ${h.ip} (déjalo vacío para quitarlo):`, labelOf(h));
    if (n !== null) setNamesMap(saveName(deviceKey(h), n));
  };

  const kinds = useMemo(() => {
    const m = new Map<string, { icon: string; n: number }>();
    for (const h of found) {
      const k = classify(h.open, { self: !!info?.ip && h.ip === info.ip, gateway: !!info?.gateway && h.ip === info.gateway, vendor: vendorOf(h.mac), mac: h.mac, hostname: h.hostname });
      m.set(k.label, { icon: k.icon, n: (m.get(k.label)?.n ?? 0) + 1 });
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found, info]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = found.filter((h) => {
      if (kindFilter && kindOf(h).label !== kindFilter) return false;
      if (!t) return true;
      return [h.ip, h.hostname, h.mac, vendorOf(h.mac), kindOf(h).label, labelOf(h)].some((x) => (x ?? '').toLowerCase().includes(t));
    });
    const nm = (h: Found) => (labelOf(h) || h.hostname || '~').toLowerCase();
    return [...list].sort(sortBy === 'name' ? (a, b) => nm(a).localeCompare(nm(b)) : sortBy === 'ms' ? (a, b) => (a.latencyMs ?? 9e9) - (b.latencyMs ?? 9e9) : sortIp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found, q, kindFilter, sortBy, names, info]);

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
      <NetScanCard />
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
            <input type="checkbox" checked={resolveNm} onChange={(e) => setResolveNm(e.target.checked)} disabled={running} /> Buscar nombres y MAC de los equipos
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
          Escanea solo redes propias o con permiso del cliente. Un equipo se detecta si responde al ping o a una conexión en puertos comunes. Los que bloquean todo
          (algunos teléfonos con la pantalla apagada) pueden no aparecer; vuelve a escanear. La MAC solo se muestra si el equipo la entrega (PC Windows) o Android la permite.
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
          <h3 style={{ marginTop: 0 }}>
            Equipos conectados a la red ({found.length}
            {shown.length !== found.length ? `, mostrando ${shown.length}` : ''})
          </h3>
          <div className="ns-chips" role="group" aria-label="Filtrar por tipo">
            <button type="button" className={`ns-chip${kindFilter === '' ? ' on' : ''}`} aria-pressed={kindFilter === ''} onClick={() => setKindFilter('')}>
              Todos {found.length}
            </button>
            {kinds.map(([label, k]) => (
              <button key={label} type="button" className={`ns-chip${kindFilter === label ? ' on' : ''}`} aria-pressed={kindFilter === label} onClick={() => setKindFilter(kindFilter === label ? '' : label)}>
                {k.icon} {label} {k.n}
              </button>
            ))}
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por IP, nombre, MAC o marca" aria-label="Buscar equipo" style={{ flex: '1 1 200px' }} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'ip' | 'name' | 'ms')} aria-label="Ordenar">
              <option value="ip">Ordenar: IP</option>
              <option value="name">Ordenar: nombre</option>
              <option value="ms">Ordenar: más rápido</option>
            </select>
          </div>
          <ul className="ns-list">
            {shown.map((h) => {
              const k = kindOf(h);
              const isNew = diff?.added.includes(h.ip);
              const alias = labelOf(h);
              const vendor = vendorOf(h.mac);
              const web = h.open.find((p) => [80, 8080, 8081, 81, 9000].includes(p));
              const webs = h.open.find((p) => [443, 8443].includes(p));
              const isOpen = openIp === h.ip;
              return (
                <li key={h.ip} className="ns-item">
                  <button type="button" className="ns-row" aria-expanded={isOpen} onClick={() => setOpenIp(isOpen ? null : h.ip)}>
                    <span aria-hidden="true" className="ns-ico">{k.icon}</span>
                    <span style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                      <strong>{alias || h.hostname || h.ip}</strong> {isNew && <span className="ns-new">nuevo</span>}
                      <span className="muted" style={{ display: 'block', fontSize: 13 }}>
                        {(alias || h.hostname) ? `${h.ip} · ` : ''}
                        {k.label}
                        {vendor ? ` · ${vendor}` : ''}
                        {h.latencyMs != null ? ` · ${Math.round(h.latencyMs)} ms` : ''}
                      </span>
                    </span>
                    <span aria-hidden="true">{isOpen ? '▴' : '▾'}</span>
                  </button>
                  {isOpen && (
                    <div className="ns-more">
                      <dl className="ns-dl">
                        <dt>IP</dt><dd>{h.ip}</dd>
                        <dt>Nombre de red</dt><dd>{h.hostname || '—'}</dd>
                        <dt>Mi nombre</dt><dd>{alias || '—'}</dd>
                        <dt>MAC</dt><dd>{h.mac || 'No disponible'}</dd>
                        <dt>Fabricante</dt><dd>{vendor || '—'}</dd>
                      </dl>
                      {h.open.length > 0 && (
                        <div className="ns-ports">
                          {h.open.map((p) => (
                            <span key={p} className="ns-port">{portLabel(p)}</span>
                          ))}
                        </div>
                      )}
                      <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                        <button type="button" className="ghost" onClick={() => rename(h)}>✏️ Poner nombre</button>
                        <button type="button" className="ghost" onClick={() => void navigator.clipboard?.writeText(h.ip)}>📋 Copiar IP</button>
                        {(web || webs) && (
                          <a className="btn-link" href={webUrl(h.ip, web, webs)} target="_blank" rel="noopener noreferrer">
                            🌐 Abrir página
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
            {!shown.length && <li className="muted">Ningún equipo coincide con el filtro.</li>}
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
                        <strong>{h.ip}</strong> · {h.name || h.kind}
                        {h.hostname ? ` · ${h.hostname}` : ''}
                        {h.mac ? ` · ${h.mac}` : ''}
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
