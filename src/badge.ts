// Contador sobre el icono de la app instalada (Badging API).
// Funciona en Chrome/Edge (PC y Android) y en iPhone/iPad (iOS 16.4+) con la app instalada en la pantalla de inicio.
type BadgeNav = Navigator & {
  setAppBadge?: (n?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

export const badgeSupported = () => 'setAppBadge' in navigator;

export async function setAppBadge(count: number): Promise<void> {
  const nav = navigator as BadgeNav;
  try {
    if (count > 0 && nav.setAppBadge) await nav.setAppBadge(count);
    else if (nav.clearAppBadge) await nav.clearAppBadge();
  } catch {
    // sin soporte o sin permiso de notificaciones: se ignora
  }
}
