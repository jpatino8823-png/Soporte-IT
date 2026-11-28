import type { ReactNode } from 'react';
// Iconos de las formas de pago. El de Kuara es el archivo public/kuara.svg:
// para usar el logo oficial, reemplaza ese archivo (mismo nombre) y se actualiza en toda la app.
export function KuaraIcon({ size = 18 }: { size?: number }) {
  return (
    <img
      src="/kuara.svg"
      alt=""
      width={size}
      height={size}
      style={{ verticalAlign: 'middle', borderRadius: 4, flex: '0 0 auto' }}
    />
  );
}

export function PayLabel({ method, children }: { method: string; children?: ReactNode }) {
  const m = method.toLowerCase();
  const icon: ReactNode =
    m === 'kuara' ? <KuaraIcon /> : m === 'efectivo' ? '💵' : m === 'transferencia' || m === 'ach' ? '🏦' : m === 'tarjeta' ? '💳' : null;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      {icon}
      {children ?? method}
    </span>
  );
}
