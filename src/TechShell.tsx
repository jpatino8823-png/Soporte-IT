import type { ModuleTab } from './ModuleNav';

// Agrupación de los módulos del técnico en el menú lateral.
const GROUPS: { title: string; ids: string[] }[] = [
  { title: 'Trabajo', ids: ['home', 'chat', 'clients', 'orders', 'remote', 'guest', 'pre'] },
  { title: 'Dinero', ids: ['billing', 'efact', 'products', 'income', 'banks', 'history'] },
  { title: 'Herramientas', ids: ['inv', 'specs', 'manuals', 'profile', 'card', 'net', 'scan', 'drive', 'sync', 'updates'] },
];

// Módulos agrupados (los que no estén en ningún grupo van al final, en "Otros").
export function groupTabs(tabs: ModuleTab[]): { title: string; tabs: ModuleTab[] }[] {
  const used = new Set(GROUPS.flatMap((g) => g.ids));
  const groups = GROUPS.map((g) => ({ title: g.title, tabs: g.ids.map((id) => tabs.find((t) => t.id === id)).filter((t): t is ModuleTab => !!t) }));
  const rest = tabs.filter((t) => !used.has(t.id));
  if (rest.length) groups.push({ title: 'Otros', tabs: rest });
  return groups.filter((g) => g.tabs.length);
}

// Menú lateral del técnico (computadora): módulos agrupados, con avisos numéricos.
export function TechSidebar({ tabs, active, onGo }: { tabs: ModuleTab[]; active: string; onGo: (id: string) => void }) {
  return (
    <nav className="ts-side no-print" aria-label="Módulos del técnico">
      {GROUPS.map((g) => (
        <div className="ts-group" key={g.title}>
          <p className="ts-group-title">{g.title}</p>
          {g.ids
            .map((id) => tabs.find((t) => t.id === id))
            .filter((t): t is ModuleTab => !!t)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                className="ts-link"
                aria-current={t.id === active ? 'page' : undefined}
                aria-label={t.badge ? `${t.label}, ${t.badge} nuevo${t.badge === 1 ? '' : 's'}` : undefined}
                onClick={() => onGo(t.id)}
              >
                <span className="ts-ico" aria-hidden="true">
                  {t.icon}
                </span>
                <span className="ts-txt">{t.label}</span>
                {!!t.badge && (
                  <span className="mn-badge" aria-hidden="true">
                    {t.badge > 99 ? '99+' : t.badge}
                  </span>
                )}
              </button>
            ))}
        </div>
      ))}
    </nav>
  );
}

// Barra inferior del técnico (celular): los cuatro accesos más usados y "Más" para el resto.
export function TechBottomBar({
  tabs,
  active,
  onGo,
  onMore,
  collapsed = false,
  onToggle,
}: {
  tabs: ModuleTab[];
  active: string;
  onGo: (id: string) => void;
  onMore: () => void;
  /** Barra recogida: queda solo una pestaña en el borde derecho para dejar libre la pantalla. */
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  const main = ['home', 'chat', 'guest', 'billing'].map((id) => tabs.find((t) => t.id === id)).filter((t): t is ModuleTab => !!t);
  const inMain = main.some((t) => t.id === active);
  const pending = main.reduce((n, t) => n + (t.badge ?? 0), 0);
  if (collapsed) {
    return (
      <button type="button" className="ts-rail-tab no-print" aria-label={pending ? `Mostrar accesos rápidos, ${pending} avisos` : 'Mostrar accesos rápidos'} onClick={onToggle}>
        <span aria-hidden="true">‹</span>
        {pending > 0 && <i className="ts-dot">{pending > 9 ? '9+' : pending}</i>}
      </button>
    );
  }
  return (
    <nav className="ts-bottom no-print" aria-label="Accesos rápidos">
      {onToggle && (
        <button type="button" className="ts-handle" aria-label="Ocultar accesos rápidos" onClick={onToggle}>
          <span aria-hidden="true">›</span>
        </button>
      )}
      {main.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-current={t.id === active ? 'page' : undefined}
          aria-label={t.badge ? `${t.label}, ${t.badge} nuevo${t.badge === 1 ? '' : 's'}` : undefined}
          onClick={() => onGo(t.id)}
        >
          <span className="ts-bico" aria-hidden="true">
            {t.icon}
            {!!t.badge && <i className="ts-dot">{t.badge > 9 ? '9+' : t.badge}</i>}
          </span>
          <span>{t.label.replace('Cotizaciones web', 'Web').replace('Facturación', 'Facturas')}</span>
        </button>
      ))}
      <button type="button" aria-current={!inMain ? 'page' : undefined} aria-haspopup="true" onClick={onMore}>
        <span className="ts-bico" aria-hidden="true">
          ☰
        </span>
        <span>Más</span>
      </button>
    </nav>
  );
}
