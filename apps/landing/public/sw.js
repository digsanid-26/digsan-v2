/*
 * PS-20 — mode offline halaman persemayaman (/m/*).
 *
 * Batas jujur yang tidak bisa dilanggar fisika jaringan: service worker hanya
 * bisa menyajikan halaman yang PERNAH dibuka selagi ada sinyal. Peziarah yang
 * pertama kali memindai QR tepat di area tanpa sinyal tetap tidak terbantu —
 * yang terbantu adalah keluarga/kerabat yang membuka halaman lebih dulu di
 * rumah, lalu berziarah ke lokasi tanpa sinyal. Tidak ada cara mengelabui ini,
 * dan tidak ada janji di UI yang mengatakannya selain itu.
 *
 * Strategi:
 *  - Navigasi /m/* : network-first (halaman selalu terkini bila ada sinyal),
 *    jatuh ke salinan cache bila mati. Ini inti mode ziarah offline.
 *  - Aset statis _next dan gambar (termasuk foto dari api.digsan.id):
 *    cache-first — foto makam ikut tersaji offline.
 *  - Tidak pernah menyimpan respons non-GET maupun kegagalan.
 */

const PAGES = 'm-pages-v1';
const ASSETS = 'm-assets-v1';

self.addEventListener('install', (e) => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== PAGES && k !== ASSETS).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

function isMemorialNav(req) {
  const url = new URL(req.url);
  return req.mode === 'navigate' && url.origin === self.location.origin && url.pathname.startsWith('/m/');
}

function isCacheableAsset(req) {
  if (req.method !== 'GET') return false;
  const url = new URL(req.url);
  if (url.origin === self.location.origin && url.pathname.startsWith('/_next/')) return true;
  // foto profil/makam disajikan dari API — respons opaque tetap bisa disajikan kembali ke <img>
  if (/^https:\/\/api\.digsan\.id$/.test(url.origin) && url.pathname.startsWith('/api/uploads/')) return true;
  if (url.origin === self.location.origin && /\.(png|jpe?g|svg|webp|ico|woff2?)$/.test(url.pathname)) return true;
  return false;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  if (isMemorialNav(req)) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(PAGES).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const hit = await caches.match(req, { ignoreSearch: false });
          // Tanpa salinan, browser menampilkan halaman offline bawaannya —
          // tidak ada yang bisa kami janjikan lebih dari itu.
          return hit || Response.error();
        }),
    );
    return;
  }

  if (isCacheableAsset(req)) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            // res.ok untuk same-origin; type 'opaque' (status 0) untuk cross-origin tanpa CORS
            if (res.ok || res.type === 'opaque') {
              const copy = res.clone();
              caches.open(ASSETS).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
