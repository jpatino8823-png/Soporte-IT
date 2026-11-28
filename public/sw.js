const C = 'soporte-v5';
const SHELL = ['/', '/manifest.webmanifest', '/logo.svg', '/kuara.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/badge-96.png'];
const STATIC = /\.(?:png|svg|ico|webmanifest|woff2?)$/;

// Al instalar se guarda la app completa (página, scripts y estilos) para que abra sin internet desde la primera vez.
async function precache() {
  const c = await caches.open(C);
  try {
    const res = await fetch('/', { cache: 'reload' });
    const html = await res.clone().text();
    await c.put('/', res);
    const assets = Array.from(new Set(html.match(/\/assets\/[^"'\s>]+\.(?:js|css)/g) || []));
    await Promise.all(assets.map((a) => c.add(a).catch(() => undefined)));
  } catch (_) { /* sin internet al instalar: se guardará en el primer uso */ }
  await Promise.all(SHELL.slice(1).map((u) => c.add(u).catch(() => undefined)));
}
self.addEventListener('install', (e) => { e.waitUntil(precache().then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches.keys()
      .then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x))))
      .then(() => self.clients.claim())
      // Las ventanas abiertas revisan de inmediato si hay una versión nueva.
      .then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .then((ws) => ws.forEach((w) => w.postMessage({ type: 'check-update' }))),
  ));
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(r).then((h) => h || fetch(r).then((res) => { const c = res.clone(); caches.open(C).then((x) => x.put(r, c)); return res; })));
  } else if (r.mode === 'navigate') {
    // Con internet siempre se usa la versión más nueva; sin internet, la última guardada.
    // cache: 'no-store' evita que el celular reutilice una copia guardada de la página y no vea la versión nueva.
    e.respondWith(fetch(r, { cache: 'no-store' }).then((res) => { const c = res.clone(); caches.open(C).then((x) => x.put('/', c)).catch(() => undefined); return res; }).catch(() => caches.match('/')));
  } else if (STATIC.test(u.pathname)) {
    e.respondWith(fetch(r).then((res) => { const c = res.clone(); caches.open(C).then((x) => x.put(r, c)); return res; }).catch(() => caches.match(r)));
  }
});

// ---- Contador en el icono de la app instalada ----
// Con la app cerrada, el contador es la cantidad de avisos pendientes en la bandeja. Al abrir la app, ella pone el número exacto.
async function refreshBadge() {
  try {
    if (!self.navigator.setAppBadge) return;
    const n = (await self.registration.getNotifications()).length;
    if (n > 0) await self.navigator.setAppBadge(n);
    else if (self.navigator.clearAppBadge) await self.navigator.clearAppBadge();
  } catch (_) { /* sin soporte */ }
}

// ---- Notificaciones push en segundo plano ----
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil((async () => {
    // Aviso de versión nueva: las ventanas abiertas revisan de inmediato y muestran la actualización obligatoria.
    if (d.type === 'update') {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      wins.forEach((w) => w.postMessage({ type: 'check-update' }));
    }
    await self.registration.showNotification(d.title || 'Soporte técnico', {
      body: d.body || '',
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      vibrate: [120, 60, 120],
      tag: d.tag,
      data: { url: d.url || '/', ticketId: d.ticketId || null, chat: !!d.chat },
    });
    await refreshBadge();
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  e.waitUntil((async () => {
    await refreshBadge();
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if ('focus' in w) {
        await w.focus();
        w.postMessage({ type: 'check-update' });
        if (data.ticketId) w.postMessage({ type: 'open-ticket', ticketId: data.ticketId });
        else if (data.chat) w.postMessage({ type: 'open-chat' });
        return;
      }
    }
    await self.clients.openWindow(data.url || '/');
  })());
});
self.addEventListener('notificationclose', (e) => e.waitUntil(refreshBadge()));
