/* Buzzer's offline helper. Opens the app from this device at once. Scores always come from the network.
   Change VERSION on every release. If someone forgets, each launch still checks the page itself for changes. */
const VERSION = 'buzzer-e5fd820341';
const PAGE = './';
const SHELL = [PAGE, 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(VERSION);
  await c.add(new Request(PAGE, { cache: 'reload' })); // the page itself must be there
  await Promise.allSettled(SHELL.slice(1).map(u => c.add(new Request(u, { cache: 'reload' }))));
  await self.skipWaiting(); // a new version takes over right away
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('buzzer-') && k !== VERSION) await caches.delete(k);
  await self.clients.claim();
})()));

// Compare the saved page with the live one. If it changed, save it and tell the open app.
async function refresh() {
  try {
    const r = await fetch(new Request(PAGE, { cache: 'no-cache' }));
    if (!r.ok || r.redirected) return;
    const c = await caches.open(VERSION), old = await c.match(PAGE), now = await r.clone().text();
    if (old && (await old.text()) === now) return;
    await c.put(PAGE, r);
    for (const w of await self.clients.matchAll({ type: 'window' })) w.postMessage('buzzer-new');
  } catch { /* offline, so keep what we have */ }
}

self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET' || u.origin !== self.location.origin) return; // scores, stats, news, fonts: straight to the network
  const scope = new URL('./', self.location).pathname;
  if (q.mode === 'navigate') {
    if (u.pathname !== scope && u.pathname !== scope + 'index.html') return;
    // Newest version first. The saved copy opens only when the site is slow or there is no signal.
    e.respondWith((async () => { const c = await caches.open(VERSION), old = await c.match(PAGE); try { const r = await Promise.race([fetch(new Request(PAGE, { cache: 'no-cache' })), new Promise((_, no) => setTimeout(no, old ? 4000 : 60000))]); if (r.ok && !r.redirected) { await c.put(PAGE, r.clone()); return r; } return old || r; } catch { return old || fetch(q); } })());
    return;
  }
  const file = u.pathname.startsWith(scope) ? u.pathname.slice(scope.length) : '';
  if (SHELL.includes(file)) e.respondWith(caches.open(VERSION).then(c => c.match(file)).then(r => r || fetch(q)));
});

/* Alerts: the message is already written by the server, this only shows it. */
self.addEventListener('push', e => e.waitUntil((async () => {
  let m = {}; try { m = e.data.json(); } catch { /* show something anyway, phones require it */ }
  await self.registration.showNotification(String(m.title || 'Buzzer'), { body: String(m.body || 'Something changed on your picks.'), tag: String(m.tag || 'buzzer'), icon: 'icon-192.png', badge: 'icon-192.png', data: { url: String(m.url || './#live') } });
  try { await self.navigator.setAppBadge((await self.registration.getNotifications()).length || 1); } catch { /* no badge here */ }
})()));
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil((async () => {
  const u = new URL(e.notification.data?.url || './#live', self.registration.scope), go = u.origin === self.location.origin ? u : new URL('./#live', self.registration.scope), w = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))[0];
  if (w) { w.postMessage({ go: go.hash }); return w.focus(); } return self.clients.openWindow(go.href);
})()); });
