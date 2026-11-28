import { useEffect, useRef, type KeyboardEvent } from 'react';

export type ModuleTab = { id: string; icon: string; label: string; badge?: number };

// Barra compacta de módulos del técnico: una sola fila que se desliza de lado, con aviso numérico (chat, cotizaciones web)
// y navegación con teclado (flechas, Inicio y Fin). Solo la pestaña activa entra con Tab, para no recorrer 15 botones.
export default function ModuleNav({
  tabs,
  active,
  onGo,
  label = 'Módulos del técnico',
}: {
  tabs: ModuleTab[];
  active: string;
  onGo: (id: string) => void;
  label?: string;
}) {
  const ref = useRef<HTMLElement>(null);

  // Deja a la vista la pestaña activa (sin mover el resto de la página).
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-current="page"]');
    el?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [active]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const items: HTMLElement[] = Array.from(ref.current?.querySelectorAll<HTMLElement>('.mn-tab') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    const next =
      e.key === 'ArrowRight' ? (i + 1) % items.length : e.key === 'ArrowLeft' ? (i - 1 + items.length) % items.length : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    items[next].focus();
  };

  return (
    <nav className="mn" ref={ref} aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            className="mn-tab"
            aria-current={on ? 'page' : undefined}
            aria-label={t.badge ? `${t.label}, ${t.badge} nuevo${t.badge === 1 ? '' : 's'}` : undefined}
            tabIndex={on ? 0 : -1}
            onClick={() => onGo(t.id)}
          >
            <span aria-hidden="true">{t.icon}</span>
            <span className="mn-label">{t.label}</span>
            {!!t.badge && (
              <span className="mn-badge" aria-hidden="true">
                {t.badge > 99 ? '99+' : t.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
