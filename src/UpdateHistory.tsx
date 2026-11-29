import { useState } from 'react';
import { CHANGELOG } from './changelog';
import { checkForUpdateNow } from './UpdateBanner';
import { diagnoseUpdates, diagToText, type DiagRow } from './updateDiag';
import { copyText } from './remote';
import { enablePush, pushSupported } from './push';
import { registerPlugin } from '@capacitor/core';
import { isNativeApp } from './nativeNotify';

// Histórico de actualizaciones de la app (solo técnico).
export default function UpdateHistory({ onBack }: { onBack: () => void }) {
  const current = CHANGELOG[0];
  const [open, setOpen] = useState<Set<string>>(new Set([CHANGELOG[0]?.version ?? '']));
  const toggle = (v: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(v)) n.delete(v);
      else n.add(v);
      return n;
    });
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState('');
  const check = async () => {
    setChecking(true);
    setResult('');
    const r = await checkForUpdateNow();
    setChecking(false);
    setResult(
      r === 'available'
        ? '🆕 Hay una versión nueva: aparecerá el aviso para actualizar.'
        : r === 'current'
          ? '✅ Tienes la última versión.'
          : '⚠️ No se pudo comprobar. Revisa tu conexión e inténtalo de nuevo.',
    );
  };
  const [diag, setDiag] = useState<DiagRow[] | null>(null);
  const [diagBusy, setDiagBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const runDiag = async () => {
    setDiagBusy(true);
    try {
      setDiag(await diagnoseUpdates());
    } finally {
      setDiagBusy(false);
    }
  };
  const activate = async () => {
    setDiagBusy(true);
    try {
      if (isNativeApp()) {
        // App de Android: vuelve a programar la revisión en segundo plano y pide el permiso de notificaciones si falta.
        await registerPlugin<{ scheduleBackgroundCheck(o: { repo: string }): Promise<void> }>('AppUpdate').scheduleBackgroundCheck({ repo: __UPDATE_REPO__ });
      } else if (pushSupported()) await enablePush();
      else if ('Notification' in window) await Notification.requestPermission();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : 'No se pudieron activar los avisos.');
    }
    await runDiag();
  };
  const builtAt = Number(__APP_VERSION__);
  return (
    <div>
      <button className="ghost" onClick={onBack} style={{ marginBottom: 12 }}>
        ← Volver
      </button>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Histórico de actualizaciones</h2>
        <p className="muted" style={{ margin: 0 }}>
          Versión actual: <strong>{current?.version ?? '—'}</strong>
          {Number.isFinite(builtAt) && builtAt > 0
            ? ` · compilada el ${new Date(builtAt).toLocaleString('es-PA', { dateStyle: 'medium', timeStyle: 'short' })}`
            : ''}
        </p>
        <div className="row" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
          <button className="ghost" disabled={checking} onClick={() => void check()}>
            {checking ? 'Buscando…' : '🔄 Buscar actualización ahora'}
          </button>
          {result && (
            <span role="status" style={{ alignSelf: 'center' }}>
              {result}
            </span>
          )}
        </div>
        <div className="row" style={{ marginTop: 8, gap: 8, flexWrap: 'wrap' }}>
          <button className="ghost" disabled={diagBusy} onClick={() => void runDiag()}>
            {diagBusy ? 'Revisando…' : '🔎 ¿Por qué no me avisa de las versiones nuevas?'}
          </button>
        </div>
        {diag && (
          <div className="ud-list" role="status">
            {diag.map((r) => (
              <div key={r.title} className={`ud-row ${r.level}`}>
                <strong>
                  {r.level === 'ok' ? '✅' : r.level === 'warn' ? '⚠️' : '❌'} {r.title}
                </strong>
                <span>{r.detail}</span>
                {r.fix && <em>{r.fix}</em>}
              </div>
            ))}
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              <button disabled={diagBusy} onClick={() => void activate()}>
                🔔 Activar avisos en este dispositivo
              </button>
              <button
                className="ghost"
                onClick={async () => {
                  setCopied(await copyText(diagToText(diag)));
                  window.setTimeout(() => setCopied(false), 2000);
                }}
              >
                {copied ? '✓ Copiado' : '📋 Copiar informe'}
              </button>
            </div>
          </div>
        )}
      </div>
      {CHANGELOG.map((e, i) => (
        <div className="card fx-item" key={e.version} style={{ cursor: 'pointer', animationDelay: `${Math.min(i, 12) * 40}ms` }} onClick={() => toggle(e.version)} role="button" aria-expanded={open.has(e.version)}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong>
              {open.has(e.version) ? '▾' : '▸'} v{e.version} · {e.title}
            </strong>
            <span className={`pill ${i === 0 ? 'RESUELTO' : ''}`}>
              {i === 0 ? 'Actual · ' : ''}
              {new Date(`${e.date}T12:00:00`).toLocaleDateString('es-PA', { dateStyle: 'medium' })}
            </span>
          </div>
          {open.has(e.version) && (
            <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
              {e.changes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
