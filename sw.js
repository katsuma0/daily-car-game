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
  'js/failsafe.js',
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
// After one slow or failed answer, don't keep the player waiting on every other file as well:
// for this long, saved copies go out straight away while the network catches up behind them.
const SLOW_FOR_MS = 30000;
let slowUntil = 0;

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

/** Keep a copy for later. A side job: if it fails (no room left), the answer itself is still good. */
function keep(cache, key, response, event) {
  event.waitUntil(cache.put(key, response.clone()).catch(() => {}));
}

/** Fonts and icons never change under the same name, so the saved copy wins. */
async function savedFirst(key, request, event) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(key);
  if (saved) return saved;
  const fresh = await fetch(request);
  if (fresh.ok) keep(cache, key, fresh, event);
  return fresh;
}

/** Everything else: the network's answer if it comes in time, otherwise the saved copy. */
async function networkFirst(key, request, event) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(key);

  const asked = Date.now();
  const fresh = fetch(request, { cache: 'no-cache' });
  // This runs before anything below reads the answer, so the copy is taken first.
  const settled = fresh.then(
    (response) => {
      if (response.ok) keep(cache, key, response, event);
      slowUntil = Date.now() - asked < PATIENCE_MS ? 0 : Date.now() + SLOW_FOR_MS;
    },
    () => {
      slowUntil = Date.now() + SLOW_FOR_MS;
    },
  );
  // Let a slow download finish and update the saved copy even after we've answered.
  event.waitUntil(settled);

  if (!saved) return fresh;
  if (Date.now() < slowUntil) return saved;
  const tooSlow = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS, null));
  try {
    const response = await Promise.race([fresh, tooSlow]);
    if (!response) slowUntil = Date.now() + SLOW_FOR_MS;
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
  event.respondWith(keeps ? savedFirst(key, request, event) : networkFirst(key, request, event));
});
