// App shell: cache-first, so the app opens instantly and works offline. Each release bumps CACHE;
// the browser installs the new version in the background and the page offers a one-tap reload.
const CACHE = 'tw-v9';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'phrases.js', 'phrases.css', 'editor.js', 'editor.css', 'summary.js',
  'config.js', 'cloud.js', 'trip.js', 'trip.css', 'vendor/qr.js', 'gas/Code.gs', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k !== CACHE);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    if (old.length) (await self.clients.matchAll({ type: 'window' })).forEach(c => c.postMessage({ type: 'updated' }));
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url), same = u.origin === location.origin;
  // pinned libraries (Firebase SDK, html2canvas) are cached; Firebase traffic, sheet & rate APIs stay live
  if (!same && u.hostname !== 'cdnjs.cloudflare.com' && !(u.hostname === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/'))) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req.mode === 'navigate' ? './' : req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const r = await fetch(req);
      if (r.ok) c.put(req, r.clone());
      return r;
    } catch (err) {
      const idx = req.mode === 'navigate' && await c.match('index.html');
      if (idx) return idx;
      throw err;
    }
  })());
});
