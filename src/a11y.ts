import type { KeyboardEvent } from 'react';

// Para tarjetas o filas que se tocan como un botón: además del clic, se pueden enfocar con Tab y abrir con Enter o espacio.
export const pressable = (onActivate: () => void) => ({
  role: 'button' as const,
  tabIndex: 0,
  onClick: onActivate,
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return; // si el foco está en un botón de adentro, no se activa la fila
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onActivate();
    }
  },
});
