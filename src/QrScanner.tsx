import { useEffect, useRef, useState } from 'react';
import type { Equipment } from './data';
import type { ScannedEquipment } from './EquipmentQr';

// Lector de códigos QR con la cámara (iPad, iPhone, Android y PC). Usa el lector del propio navegador cuando existe
// (Chrome/Android) y, si no (Safari de iPad/iPhone), carga la librería jsQR una sola vez. También lee una foto del QR
// y acepta el texto pegado (por ejemplo, copiado desde la app Cámara del iPad), que funciona aun sin internet.

type JsQr = (data: Uint8ClampedArray, w: number, h: number, opts?: { inversionAttempts?: string }) => { data: string } | null;
type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (opts: { formats: string[] }) => Detector;

const JSQR_URL = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
let jsqrPromise: Promise<JsQr | null> | null = null;

function loadJsQr(): Promise<JsQr | null> {
  const w = window as unknown as { jsQR?: JsQr };
  if (w.jsQR) return Promise.resolve(w.jsQR);
  if (!jsqrPromise) {
    jsqrPromise = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = JSQR_URL;
      s.async = true;
      s.onload = () => resolve(w.jsQR ?? null);
      s.onerror = () => {
        jsqrPromise = null; // permite reintentar
        resolve(null);
      };
      document.head.appendChild(s);
    });
  }
  return jsqrPromise;
}

let detector: Detector | null | undefined;
function getDetector(): Detector | null {
  if (detector !== undefined) return detector;
  const C = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  try {
    detector = C ? new C({ formats: ['qr_code'] }) : null;
  } catch {
    detector = null;
  }
  return detector;
}

/** Busca un QR en un fotograma (video, imagen o canvas). Devuelve su texto o null. */
async function decodeSource(src: HTMLVideoElement | HTMLCanvasElement, canvas: HTMLCanvasElement): Promise<string | null> {
  const det = getDetector();
  if (det) {
    try {
      const r = await det.detect(src);
      if (r[0]?.rawValue) return r[0].rawValue;
      return null;
    } catch {
      /* si el lector nativo falla, se prueba con jsQR */
    }
  }
  const jsqr = await loadJsQr();
  if (!jsqr) throw new Error('lib');
  const w = src instanceof HTMLVideoElement ? src.videoWidth : src.width;
  const h = src instanceof HTMLVideoElement ? src.videoHeight : src.height;
  if (!w || !h) return null;
  const scale = Math.min(1, 900 / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return jsqr(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' })?.data ?? null;
}

export function QrScanner({ onResult, onClose }: { onResult: (text: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const workRef = useRef<HTMLCanvasElement>(null);
  const doneRef = useRef(false);
  const [status, setStatus] = useState('Abriendo la cámara…');
  const [camError, setCamError] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);

  const finish = (text: string) => {
    if (doneRef.current) return;
    doneRef.current = true;
    try {
      navigator.vibrate?.(60);
    } catch {
      /* no todos los equipos vibran */
    }
    onResult(text);
  };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamError('Este navegador no permite usar la cámara aquí. Usa "Foto del QR" o pega el texto.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
        const v = videoRef.current;
        if (!v || stopped) return;
        v.srcObject = stream;
        await v.play();
        setStatus('Apunta la cámara al código QR del equipo.');
        const tick = async () => {
          if (stopped || doneRef.current) return;
          try {
            const text = v.readyState >= 2 && workRef.current ? await decodeSource(v, workRef.current) : null;
            if (text && !stopped) return finish(text);
          } catch {
            setStatus('No se pudo cargar el lector. Usa "Foto del QR" o pega el texto.');
            return;
          }
          timer = window.setTimeout(tick, 180);
        };
        tick();
      } catch (e) {
        const name = e instanceof DOMException ? e.name : '';
        setCamError(
          name === 'NotAllowedError'
            ? 'No hay permiso para usar la cámara. Actívalo en Ajustes › Safari › Cámara (o en el candado de la barra de direcciones).'
            : 'No se pudo abrir la cámara. Usa "Foto del QR" o pega el texto.',
        );
      }
    };
    start();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fromPhoto = async (file?: File | null) => {
    if (!file || !workRef.current) return;
    setBusy(true);
    setStatus('Leyendo la foto…');
    try {
      const bmp = await createImageBitmap(file);
      const c = document.createElement('canvas');
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height);
      const text = await decodeSource(c, workRef.current);
      if (text) finish(text);
      else setStatus('No se encontró ningún código QR en la foto. Acércate y que quede nítido.');
    } catch {
      setStatus('No se pudo leer la foto. Pega el texto del QR o intenta otra vez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal scan-modal" role="dialog" aria-modal="true" aria-label="Escanear código QR" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>📷 Escanear QR</h2>
          <button className="ghost" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
        {camError ? (
          <p style={{ color: 'var(--bad)' }}>{camError}</p>
        ) : (
          <div className="scan-view">
            <video ref={videoRef} playsInline muted autoPlay />
            <div className="scan-frame" aria-hidden="true" />
          </div>
        )}
        <p className="muted" role="status" style={{ margin: '8px 0' }}>
          {camError ? status.replace('Abriendo la cámara…', '') : status}
        </p>
        <div className="row" style={{ gap: 8 }}>
          <label className="btn-like ghost-like">
            🖼️ Foto del QR
            <input type="file" accept="image/*" capture="environment" hidden disabled={busy} onChange={(e) => fromPhoto(e.target.files?.[0])} />
          </label>
          <button className="ghost" onClick={() => setShowPaste((s) => !s)}>
            📋 Pegar texto
          </button>
        </div>
        {showPaste && (
          <div style={{ marginTop: 10 }}>
            <textarea rows={5} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Pega aquí el texto que muestra la cámara del iPad al leer el QR" />
            <button style={{ marginTop: 8 }} disabled={!pasted.trim()} onClick={() => finish(pasted)}>
              Leer texto
            </button>
          </div>
        )}
        <canvas ref={workRef} hidden />
      </div>
    </div>
  );
}

const ROWS: [keyof ScannedEquipment, string][] = [
  ['id', 'ID'],
  ['type', 'Tipo de equipo'],
  ['wifiKind', 'Tipo de cámara WiFi'],
  ['brand', 'Marca'],
  ['model', 'Modelo'],
  ['serial', 'Número de serie'],
  ['client', 'Cliente'],
  ['location', 'Ubicación'],
  ['installDate', 'Fecha de instalación'],
  ['warrantyUntil', 'Garantía hasta'],
  ['phone', 'Teléfono'],
  ['status', 'Estado'],
];

/** Muestra lo que dice el QR y deja decidir si se agrega al inventario. */
export function ScanResult({
  scanned,
  existing,
  onAdd,
  onView,
  onRescan,
  onClose,
}: {
  scanned: ScannedEquipment;
  existing?: Equipment;
  onAdd: () => void;
  onView: () => void;
  onRescan: () => void;
  onClose: () => void;
}) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal eq-detail" role="dialog" aria-modal="true" aria-label="Resultado del QR" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <h2 style={{ margin: 0 }}>{scanned.isEquipment ? '🏷️ Equipo leído' : '🔎 Código leído'}</h2>
          <button className="ghost" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>

        {existing ? (
          <div className="card" style={{ borderColor: 'var(--ok, #1a7f37)', margin: '12px 0' }}>
            ✅ Este equipo <strong>ya está en el inventario</strong> (cliente: {existing.clientName}). No hace falta agregarlo otra vez.
          </div>
        ) : (
          <div className="card" style={{ borderColor: 'var(--warn, #b7791f)', margin: '12px 0' }}>
            {scanned.isEquipment ? 'Este equipo no está en el inventario.' : 'Este QR no es de una etiqueta de equipo; se puede guardar su texto como observación.'}
          </div>
        )}

        {scanned.isEquipment ? (
          <dl className="eq-dl">
            {ROWS.filter(([k]) => scanned[k]).map(([k, label]) => (
              <div key={k}>
                <dt>{label}</dt>
                <dd>{String(scanned[k])}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <pre className="scan-raw">{scanned.raw}</pre>
        )}

        <div className="row" style={{ marginTop: 16, gap: 8 }}>
          {existing ? (
            <button onClick={onView}>👁️ Ver ficha del equipo</button>
          ) : (
            <button onClick={onAdd}>➕ Agregar al inventario</button>
          )}
          <button className="ghost" onClick={onRescan}>
            📷 Escanear otro
          </button>
          <button className="ghost" onClick={onClose}>
            No agregar
          </button>
        </div>
        {!existing && <p className="muted" style={{ margin: '10px 0 0', fontSize: 13 }}>Al agregar se abre el formulario con estos datos para que revises y completes lo que falte antes de guardar.</p>}
      </div>
    </div>
  );
}
