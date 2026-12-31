// Keeps the app on the phone, so it opens without internet.
// tools/release.mjs writes the next two lines from the files themselves: every file with the start of its SHA-256.
const VERSION = 'splot-cb7968395c';
const FILES = { './': '84e1d1bce79d', 'css/app.css': '9d6dc98a673c', 'css/fonts.css': '0bc0d1028422', 'css/splot.css': 'efd1ebd1c3f6', 'fonts/OFL-bricolage-grotesque.txt': '4b5a7d8f37f5', 'fonts/OFL-lato.txt': '74ba064d03f1', 'fonts/bricolage-grotesque-600-800-latin-ext.woff2': 'e9da3d62d225', 'fonts/bricolage-grotesque-600-800-latin.woff2': '7f7c2ed04436', 'fonts/lato-400-latin-ext.woff2': 'b85c84c655bc', 'fonts/lato-400-latin.woff2': 'd4ae5188a653', 'fonts/lato-700-latin-ext.woff2': '78e850d56983', 'fonts/lato-700-latin.woff2': '7a7ce1a34f3e', 'fonts/lato-900-latin-ext.woff2': '5aaafef33d89', 'fonts/lato-900-latin.woff2': 'bd9a6192274f', 'icon-180.png': 'fa1df22bc70b', 'icon-192.png': '343c92ae7ae0', 'icon-512.png': 'e9248e3a496a', 'img/bus.webp': '67624bf6c735', 'img/cafe.webp': '6e29f5b40277', 'img/home.webp': '5bee5f177403', 'img/parcel.webp': '68d170848efe', 'img/shop.webp': 'a6657ef82e45', 'img/tangle.webp': '4a9a0203f133', 'index.html': '84e1d1bce79d', 'js/answer.js': '811c10faf892', 'js/app.js': '75e325ca58d2', 'js/briefing.js': 'deb513556964', 'js/fit.js': 'b1d580db11c4', 'js/lessons.js': '4d902636658c', 'js/library.js': '01e618f318fb', 'js/memory.js': 'e03e12d63dbf', 'js/pack.js': '79c9f2c7a916', 'js/plan.js': '05f6eae6953d', 'js/screens.js': 'ddf8c1c8c958', 'js/sound.js': '3bfb11aa9b44', 'js/sounds.js': '1de73ee954f0', 'js/store.js': '78f37157b99e', 'manifest.webmanifest': '96daeabbd54f', 'sounds/CREDITS.txt': 'e5a3809129c5', 'sounds/sounds.json': '578fc8b9209c' };

async function fits(response, mark) {
  if (!response?.ok) return null;
  const body = await response.arrayBuffer(), hash = new Uint8Array(await crypto.subtle.digest('SHA-256', body));
  if (![...hash].map((b) => b.toString(16).padStart(2, '0')).join('').startsWith(mark)) return null;
  return new Response(body, { headers: { 'Content-Type': response.headers.get('Content-Type') } });
}
// All the files of one version, or none. For some minutes after an update, the address can still hand out a few old ones: then it waits for another time.
// What hasn't changed is taken from the version before, or from what the page has just loaded.
async function bring() {
  const files = await Promise.all(Object.entries(FILES).map(async ([file, mark]) => {
    const good = await fits(await caches.match(file), mark) ?? await fits(await fetch(file), mark) ?? await fits(await fetch(file, { cache: 'reload' }), mark);
    if (!good) throw new Error(`${file} is not the one of this version`);
    return [file, good];
  }));
  const cache = await caches.open(VERSION);
  await Promise.all(files.map(([file, good]) => cache.put(file, good)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(bring().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((n) => /^(splot|check)-/.test(n) && n !== VERSION);
    await Promise.all(old.map((n) => caches.delete(n)));
    await self.clients.claim();
    // The test page lived at this address before: show the app at once instead of at the next opening
    if (old.some((n) => n.startsWith('check-'))) for (const page of await self.clients.matchAll({ type: 'window' })) page.navigate(page.url).catch(() => {});
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event, { origin, pathname } = new URL(request.url), here = new URL(self.registration.scope);
  // The lessons are kept by the app itself, once opened
  if (request.method !== 'GET' || origin !== here.origin || pathname.startsWith(here.pathname + 'packs/')) return;
  event.respondWith((async () => (await caches.match(request, { cacheName: VERSION, ignoreSearch: true, ignoreVary: true })) ?? fetch(request))());
});
