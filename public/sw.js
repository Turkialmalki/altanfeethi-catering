// App shell cache (network-first, API never cached) + device notifications.
const CACHE = 'tanfeethi-v3';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['/', '/manifest.webmanifest', '/brand/icon.svg']))); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(cc => cc.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('/'))));
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title_ar: 'التنفيذي', body_ar: e.data && e.data.text() }; }
  const ar = (self.navigator.language || 'ar').startsWith('ar');
  const title = (ar ? d.title_ar : d.title_en) || d.title_ar || 'التنفيذي';
  const body = (ar ? d.body_ar : d.body_en) || d.body_ar || '';
  e.waitUntil((async () => {
    // waiter calls, Ready orders and escalations ring longer and stay on the lock screen until handled
    const tag = String(d.tag || '');
    const urgent = /^alert:|^ready$|^escalation$/.test(tag);
    await self.registration.showNotification(title, {
      body, dir: ar ? 'rtl' : 'ltr', lang: ar ? 'ar' : 'en',
      tag: urgent ? `${tag}:${Date.now()}` : (tag || undefined), renotify: !!tag,
      requireInteraction: urgent, silent: false,
      icon: '/brand/icon-192.png', badge: '/brand/icon-192.png',
      vibrate: urgent ? [400, 150, 400, 150, 400, 150, 800] : [80, 40, 80],
      data: { link: d.link || '/' },
    });
    // tell open pages so they can refresh at once
    for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'push', payload: d });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || '/';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) { if ('focus' in w) { await w.focus(); if (link !== '/' && 'navigate' in w) w.navigate(link).catch(() => {}); return; } }
    await self.clients.openWindow(link);
  })());
});
