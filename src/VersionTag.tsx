import { APP_VERSION } from './changelog';

// Etiqueta con la versión instalada. Va dentro de la compilación: al actualizar la app se actualiza sola.
export default function VersionTag({ className = '' }: { className?: string }) {
  if (!APP_VERSION) return null;
  return <span className={`version-tag ${className}`.trim()}>v{APP_VERSION}</span>;
}
