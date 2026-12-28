// Keeps the whole page on the phone so it opens without internet.
// Change VERSION whenever a file in this folder changes.
const VERSION = 'check-5';
const FILES = ['./', 'index.html', 'check.js', 'test.m4a', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((n) => n.startsWith('check-') && n !== VERSION);
    await Promise.all(old.map((n) => caches.delete(n)));
    await self.clients.claim();
    // Shows a new version at once instead of at the next opening
    if (old.length) for (const page of await self.clients.matchAll({ type: 'window' })) page.navigate(page.url).catch(() => {});
  })());
});

// iPhones ask for audio in pieces (Range requests), which a saved copy has to answer itself.
async function partial(request, response) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  if (!match || response.status !== 200) return response;
  const body = await response.arrayBuffer();
  const size = body.byteLength;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end || start >= size) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  return new Response(body.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': response.headers.get('Content-Type') ?? 'application/octet-stream',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const saved = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
    if (saved) return request.headers.has('range') ? partial(request, saved) : saved;
    return fetch(request);
  })());
});
