import { useCallback, useEffect, useRef, useState } from 'react';
import { client } from './data';

// Barra de estado del despliegue en AWS Amplify Hosting (solo técnico). Consulta la función "deploy-status":
// cada 8 s mientras Amplify compila/publica y cada 60 s el resto del tiempo (solo con la app visible).
type Step = { name: string; status: string };
type Info = {
  ok: boolean;
  error?: string;
  status?: string;
  commit?: string;
  startTime?: string | null;
  endTime?: string | null;
  lastSuccessAt?: string | null;
  steps?: Step[];
};

const ACTIVE = ['PENDING', 'PROVISIONING', 'RUNNING', 'CANCELLING'];
const STEP_LABEL: Record<string, string> = { BUILD: 'Compilando', TEST: 'Pruebas', DEPLOY: 'Publicando', VERIFY: 'Verificando' };
const FAST_MS = 8_000;
const SLOW_MS = 60_000;

const dur = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const ago = (iso?: string | null) => {
  if (!iso) return '';
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return 'hace un momento';
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `hace ${h} h` : `hace ${Math.round(h / 24)} d`;
};

// Avance estimado: cola 5 %, preparando 10 %, y luego por pasos terminados (compilar, publicar y verificar pesan 90 %).
function progress(i: Info): number {
  if (i.status === 'PENDING') return 5;
  if (i.status === 'PROVISIONING') return 10;
  const steps = i.steps ?? [];
  const names = ['BUILD', 'DEPLOY', 'VERIFY'];
  const total = Math.max(names.length, steps.length);
  const done = steps.filter((s) => s.status === 'SUCCEED').length;
  const running = steps.some((s) => s.status === 'RUNNING') ? 0.5 : 0;
  return Math.min(95, Math.round(10 + ((done + running) / total) * 85));
}

// Ancho de cada paso en el avance (compilar, publicar y verificar reparten el 85 %).
const stepSpan = (i: Info) => 85 / Math.max(3, (i.steps ?? []).length);

export default function DeployBar() {
  const [info, setInfo] = useState<Info | null>(null);
  const [failedCall, setFailedCall] = useState(false);
  const [, tick] = useState(0);
  const [justDone, setJustDone] = useState(false);
  const wasActive = useRef(false);
  const shown = useRef(0); // porcentaje que se muestra: sube suave dentro del paso actual y nunca baja
  const timer = useRef<number | undefined>(undefined);

  const load = useCallback(async () => {
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    try {
      const res = await client.queries.deployStatus();
      const data: Info = res.data ? JSON.parse(res.data) : { ok: false, error: res.errors?.[0]?.message ?? 'Sin respuesta' };
      setInfo(data);
      setFailedCall(!data.ok);
      const active = !!data.status && ACTIVE.includes(data.status);
      if (wasActive.current && !active && data.status === 'SUCCEED') setJustDone(true);
      if (active) setJustDone(false);
      else shown.current = 0; // el próximo despliegue empieza de cero
      wasActive.current = active;
    } catch {
      setFailedCall(true);
    }
  }, []);

  // Sondeo: rápido mientras hay un despliegue en curso.
  const active = !!info?.status && ACTIVE.includes(info.status);
  useEffect(() => {
    void load();
    timer.current = window.setInterval(() => void load(), active ? FAST_MS : SLOW_MS);
    const onBack = () => void load();
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('online', onBack);
    return () => {
      window.clearInterval(timer.current);
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('online', onBack);
    };
  }, [load, active]);

  // Reloj del tiempo transcurrido.
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [active]);

  if (!info && !failedCall) return null;

  if (failedCall && !info?.ok) {
    return (
      <div className="dp-bar dp-off no-print" role="status">
        <span aria-hidden="true">☁️</span>
        <span>Estado de Amplify no disponible{info?.error ? `: ${info.error}` : ' (sin conexión o falta desplegar el backend de la v1.163)'}.</span>
        <button className="ghost btn-sm" onClick={() => void load()}>
          Reintentar
        </button>
      </div>
    );
  }
  if (!info || info.status === 'NONE') return null;

  const st = info.status ?? '';
  const steps = info.steps ?? [];
  const current = steps.find((s) => s.status === 'RUNNING') ?? steps.find((s) => s.status === 'PENDING');
  const elapsed = info.startTime ? Date.now() - new Date(info.startTime).getTime() : 0;

  if (active) {
    // Amplify solo informa cuándo termina cada paso; dentro del paso en curso el % avanza despacio (hasta antes del siguiente paso).
    const target = progress(info);
    const cap = Math.min(97, target + stepSpan(info) - 1);
    shown.current = Math.min(cap, Math.max(shown.current, target, shown.current + (st === 'RUNNING' ? 0.35 : 0)));
    const pct = Math.floor(shown.current);
    const label = st === 'PENDING' ? 'En cola' : st === 'PROVISIONING' ? 'Preparando' : st === 'CANCELLING' ? 'Cancelando' : STEP_LABEL[current?.name ?? ''] ?? 'Desplegando';
    return (
      <div className="dp-bar dp-run no-print" role="status" aria-live="polite">
        <span className="spin" style={{ display: 'inline-block' }} aria-hidden="true">
          ⚙️
        </span>
        <div className="dp-main">
          <div className="dp-line">
            <strong>Desplegando en Amplify · {label}…</strong>
            <span className="dp-time">
              <b className="dp-pct">{pct}%</b> · {dur(elapsed)}
            </span>
          </div>
          <div className="dp-track" aria-label={`Avance ${pct}%`}>
            <i style={{ width: `${pct}%` }} />
          </div>
          <div className="dp-steps">
            {(steps.length ? steps : [{ name: 'BUILD', status: '' }, { name: 'DEPLOY', status: '' }, { name: 'VERIFY', status: '' }]).map((s) => (
              <span key={s.name} className={`dp-step ${s.status}`}>
                {s.status === 'SUCCEED' ? '✓' : s.status === 'RUNNING' ? '…' : s.status === 'FAILED' ? '✗' : '·'} {STEP_LABEL[s.name] ?? s.name}
              </span>
            ))}
          </div>
          {info.commit && <div className="dp-commit">{info.commit}</div>}
        </div>
      </div>
    );
  }

  if (st === 'FAILED') {
    const bad = steps.find((s) => s.status === 'FAILED');
    return (
      <div className="dp-bar dp-bad no-print" role="alert">
        <span aria-hidden="true">❌</span>
        <div className="dp-main">
          <strong>Falló el despliegue en Amplify{bad ? ` (${STEP_LABEL[bad.name] ?? bad.name})` : ''}.</strong> {ago(info.endTime)}. La app sigue con la última versión que funcionó
          {info.lastSuccessAt ? ` (${ago(info.lastSuccessAt)})` : ''}. Revisa el registro en la consola de Amplify.
          {info.commit && <div className="dp-commit">{info.commit}</div>}
        </div>
      </div>
    );
  }

  if (st === 'SUCCEED') {
    const recent = info.endTime ? Date.now() - new Date(info.endTime).getTime() < 10 * 60_000 : false;
    return (
      <div className={`dp-bar ${justDone || recent ? 'dp-ok' : 'dp-idle'} no-print`} role="status" aria-live="polite">
        <span aria-hidden="true">{justDone || recent ? '✅' : '☁️'}</span>
        <div className="dp-main">
          {justDone || recent ? (
            <>
              <strong>Despliegue terminado.</strong> Amplify publicó la versión {ago(info.endTime)}; la app te avisará para actualizar.
            </>
          ) : (
            <>Amplify al día · última publicación {ago(info.endTime)}.</>
          )}
        </div>
        {justDone && (
          <button className="ghost btn-sm" onClick={() => setJustDone(false)}>
            Entendido
          </button>
        )}
      </div>
    );
  }

  // CANCELLED u otros
  return (
    <div className="dp-bar dp-idle no-print" role="status">
      <span aria-hidden="true">☁️</span>
      <div className="dp-main">Último despliegue: {st === 'CANCELLED' ? 'cancelado' : st.toLowerCase()} {ago(info.endTime)}.</div>
    </div>
  );
}
