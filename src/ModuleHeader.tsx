import { useState } from 'react';
import type { ModuleTab } from './ModuleNav';

export type { ModuleTab };

// Encabezado de cada módulo del técnico: la barra compacta para cambiar de módulo y, debajo, el título con una ayuda
// que se abre solo si se necesita (así el contenido del módulo queda más arriba en la pantalla).
export default function ModuleHeader({
  icon,
  title,
  hint,
}: {
  icon: string;
  title: string;
  hint: string;
  tabs?: ModuleTab[];
  active?: string;
  onGo?: (id: string) => void;
}) {
  const [help, setHelp] = useState(false);
  return (
    <div className="mh-card">
      <div className="card mh-bar">
        <span className="mh-icon" aria-hidden="true">
          {icon}
        </span>
        <h2 className="fx-title mh-title">{title}</h2>
        {hint && (
          <button type="button" className="ghost mh-help" aria-expanded={help} aria-controls="mh-hint" onClick={() => setHelp((v) => !v)}>
            ⓘ {help ? 'Ocultar ayuda' : 'Ayuda'}
          </button>
        )}
        {help && (
          <p id="mh-hint" className="muted mh-hint">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}
