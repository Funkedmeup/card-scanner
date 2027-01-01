// Keeps the app itself on the phone so it opens fast. Prices always come from the network.
const V = 'scanner-25';
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(['./', 'style.css', 'fonts/cabin.woff2', 'app.js', 'check.js', 'find.js', 'text.json', 'sell.js', 'match.js', 'grade.js', 'read.js', 'eye.js', 'number.js', 'number.wasm', 'number.bin', 'tray.js', 'value.js', 'table.js', 'shows.js', 'cards.json', 'manifest.webmanifest', 'icon-180.png', 'logo.svg', 'shards.svg', 'icon-192.png', 'icon-512.png', 'ocr/tesseract.min.js'])).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x.startsWith('scanner-')).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (u.origin !== location.origin || e.request.method !== 'GET') return;
  const net = () => fetch(e.request).then(r => { if (r.status === 200) { const c = r.clone(); e.waitUntil(caches.open(V).then(x => x.put(e.request, c))); } return r; });
  const hit = () => caches.match(e.request, { ignoreSearch: true });
  // The card reader is large and never changes; everything else prefers the newest copy.
  e.respondWith(u.pathname.includes('/ocr/') ? hit().then(r => r || net()) : net().catch(() => hit().then(r => r || Response.error())));
});
