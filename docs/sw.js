// Uygulama dosyaları sürümlü önbellekte, bakılan karolar ayrı ve sınırlı bir önbellekte tutulur.
const V = 'ce0b954e29', FILES = ["app.css","app.js","icon-180.png","icon-192.png","icon-512.png","index.html","manifest.webmanifest","parca-KHEUQDUK.js","parca-XF6VDEC6.js","sofia-latin-ext.woff2","sofia-latin.woff2"], APP = 'pafta-' + V, MAX = 2500;
// Karolar iki haftalık dönemlerle saklanır: internet varken görüntü tazelenir, yokken önceki dönem de kullanılır
const now = () => Math.floor(Date.now() / 12096e5), box = n => 'karo-' + n;
const HOSTS = /(^|\.)(arcgisonline\.com|tile\.openstreetmap\.org)$/;
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
// Yeni sürüm, kullanıcı Yenile deyince ya da uygulama tamamen kapanınca devreye girer
self.addEventListener('message', e => { if (e.data === 'gec') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => (n.startsWith('pafta-') && n !== APP) || (n.startsWith('karo-') && ![box(now()), box(now() - 1)].includes(n))).map(n => caches.delete(n)))).then(() => self.clients.claim())));
let n = 0;
async function tile(req) {
  const t = now(), c = await caches.open(box(t)), hit = await c.match(req);
  if (hit) return hit;
  let r;
  try { r = await fetch(req); } catch (e) { const old = await caches.match(req); if (old) return old; throw e; }
  if (r.ok) { c.put(req, r.clone()).catch(() => {}); if (++n % 200 === 0) c.keys().then(k => k.slice(0, Math.max(0, k.length - MAX)).forEach(x => c.delete(x))); }
  return r;
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (HOSTS.test(u.hostname)) return e.respondWith(tile(e.request));
  if (u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') return e.respondWith(caches.match('index.html', { cacheName: APP }).then(r => r || fetch(e.request)));
  e.respondWith(caches.match(e.request, { ignoreSearch: true, cacheName: APP }).then(r => r || fetch(e.request)));
});
