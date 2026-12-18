// Offline support.
//
// The game asks the network first and only falls back to its saved copy when that fails,
// so new cars and fixes reach players the next time they open it online.
// Bump VERSION when you add, rename or remove a file. Editing data/cars.csv doesn't need it.

const VERSION = 'v1';
const PREFIX = 'daily-car-game-';
const CACHE = `${PREFIX}${VERSION}`;

// Everything the game needs to start with no connection.
// test/site.test.js fails if a file is missing from this list.
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/app.js',
  'js/art.js',
  'js/combobox.js',
  'js/config.js',
  'js/game.js',
  'js/rules.js',
  'js/storage.js',
  'js/theme.js',
  'data/cars.csv',
  'fonts/lexend-latin.woff2',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

// How long to wait for the network before using the saved copy.
const PATIENCE_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name))),
      )
      .then(() => self.clients.claim()),
  );
});

/** Fonts and icons never change under the same name, so the saved copy wins. */
async function savedFirst(key, request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(key);
  if (saved) return saved;
  const fresh = await fetch(request);
  if (fresh.ok) await cache.put(key, fresh.clone());
  return fresh;
}

/** Everything else: the network's answer if it comes in time, otherwise the saved copy. */
async function networkFirst(key, request, event) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(key);

  const fresh = fetch(request, { cache: 'no-cache' }).then(async (response) => {
    if (response.ok) await cache.put(key, response.clone());
    return response;
  });
  // Let a slow download finish and update the saved copy even after we've answered.
  event.waitUntil(fresh.catch(() => {}));

  if (!saved) return fresh;
  const tooSlow = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS, null));
  try {
    const response = await Promise.race([fresh, tooSlow]);
    return response && response.ok ? response : saved;
  } catch {
    return saved;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!url.href.startsWith(self.registration.scope)) return;

  // One saved copy per file, whatever is after the "?".
  const key = url.origin + url.pathname;
  const path = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  const keeps = path.startsWith('fonts/') || path.startsWith('icons/');
  event.respondWith(keeps ? savedFirst(key, request) : networkFirst(key, request, event));
});
