const CACHE_VERSION = 'zhuyin-play-v4';
const CORE_CACHE = `${CACHE_VERSION}-core`;
const ASSET_CACHE = `${CACHE_VERSION}-assets`;
const NETWORK_TIMEOUT_MS = 2000;

const CORE_PRECACHE_URLS = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './data/zhuyin_db.json',
  './js/app.js',
  './js/audio.js',
  './js/game.js',
  './js/storage.js',
  './js/engine/storage.js',
  './js/engine/synth.js',
  './js/engine/particles.js',
];

const ZHUYIN_CORE_AUDIO = Array.from({ length: 37 }, (_, i) => {
  const num = String(i + 1).padStart(2, '0');
  return `./assets/audio/zy_${num}.mp3`;
});

const ASSET_PRECACHE_URLS = [
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/audio/encourage_retry.mp3',
  ...ZHUYIN_CORE_AUDIO,
];

const ASSET_EXT_RE = /\.(svg|png|webp|mp3|ico)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CORE_CACHE).then((cache) => cache.addAll(CORE_PRECACHE_URLS)),
      caches.open(ASSET_CACHE).then((cache) => cache.addAll(ASSET_PRECACHE_URLS)),
    ]).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CORE_CACHE && key !== ASSET_CACHE)
          .map((key) => caches.delete(key)),
      ),
    ).then(() => self.clients.claim()),
  );
});

function isAssetRequest(url) {
  return url.pathname.includes('/assets/') && ASSET_EXT_RE.test(url.pathname);
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response && response.ok) {
    cache.put(request, response.clone());
  }
  return response;
}

async function networkFirstWithTimeout(request, isNavigation) {
  const cache = await caches.open(CORE_CACHE);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NETWORK_TIMEOUT_MS);

  try {
    const response = await fetch(request, {
      cache: 'no-cache',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (response && response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    clearTimeout(timer);
    const cached = await cache.match(request);
    if (cached) return cached;
    if (isNavigation) {
      const fallback = await cache.match('./index.html');
      if (fallback) return fallback;
    }
    throw new Error('Offline and not cached');
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin !== self.location.origin) return;

  if (isAssetRequest(url)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  const isNavigation = request.mode === 'navigate';
  event.respondWith(networkFirstWithTimeout(request, isNavigation));
});
