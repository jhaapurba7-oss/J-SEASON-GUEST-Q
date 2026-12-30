// Network first, so updates always arrive; the saved copy is used only when the network fails.
// Orders, menu and sign-in are never cached or queued.
const CACHE = 'qr-order-v22-service';
const FILES = ['index.html', 'staff.html', 'style.css', 'common.js', 'config.js', 'guest.js', 'guest-service.js', 'staff-service.js', 'fx.js', 'guest-extras.js', 'staff.js', 'settings.js', 'csv.js', 'cart-snapshot.js', 'kds-rules.js', 'menu-drafts.js', 'reconnect-policy.js', 'realtime-recovery.js', 'qrcode.js', 'supabase.js', 'manifest.webmanifest', 'icon-192.png'];
// hosts may redirect x.html to x, and a redirected response cannot be replayed for a page load
const clean = async r => r.redirected ? new Response(await r.blob(), { status: r.status, headers: r.headers }) : r;
const keyOf = url => new URL(url).origin + new URL(url).pathname;
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await Promise.all(FILES.map(async f => { const r = await fetch(f, { cache: 'no-cache' }); if (r.ok) await cache.put(new URL(f, self.location).href, await clean(r)); }));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('qr-order-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || /^\/(rest|auth)\//.test(url.pathname)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = async () => (await cache.match(keyOf(req.url))) || (req.mode === 'navigate' ? cache.match(new URL(url.pathname.includes('staff') ? 'staff.html' : 'index.html', self.location).href) : undefined);
    const network = fetch(req.url, { cache: 'no-cache' }).then(async r => { const c = await clean(r); if (c.ok) await cache.put(keyOf(req.url), c.clone()); return c; });
    const slow = new Promise(ok => setTimeout(ok, 5000));
    try { return (await Promise.race([network, slow])) || (await saved()) || await network; }
    catch (err) { const s = await saved(); if (s) return s; throw err; }
  })());
});
self.addEventListener('notificationclick', e => { e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(all => { const w = all.find(c => c.url.includes('staff')); return w ? w.focus() : self.clients.openWindow('staff.html'); })); });
