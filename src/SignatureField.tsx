import { useRef, useState } from 'react';

// Campo de firma para formularios: dibuja con el dedo o el mouse y entrega la imagen (PNG base64) al soltar.
export default function SignatureField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (dataUrl: string) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [dirty, setDirty] = useState(false);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = ref.current!;
    const r = c.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
  };

  const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = ref.current!;
    const ctx = c.getContext('2d')!;
    const { x, y } = pos(e);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#111';
    ctx.beginPath();
    ctx.moveTo(x, y);
    drawing.current = true;
    c.setPointerCapture(e.pointerId);
  };

  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = ref.current!.getContext('2d')!;
    const { x, y } = pos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setDirty(true);
  };

  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (dirty) onChange(ref.current!.toDataURL('image/png'));
  };

  const clear = () => {
    const c = ref.current;
    if (c) c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
    setDirty(false);
    onChange('');
  };

  return (
    <div>
      <label>{label}</label>
      {value ? (
        <div>
          <img className="pre-sig-img" src={value} alt={label} />
          <div className="row" style={{ marginTop: 6 }}>
            <button type="button" className="ghost" onClick={clear}>
              Borrar y firmar de nuevo
            </button>
          </div>
        </div>
      ) : (
        <div>
          <canvas
            ref={ref}
            className="sig-canvas"
            width={600}
            height={200}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
          />
          <div className="row" style={{ marginTop: 6 }}>
            <button type="button" className="ghost" disabled={!dirty} onClick={clear}>
              Borrar
            </button>
            <span className="muted">Firma dentro del recuadro; se guarda al levantar el dedo.</span>
          </div>
        </div>
      )}
    </div>
  );
}
