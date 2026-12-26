'use strict';

const CACHE_NAME = 'chgk-timer-v1.10.0';

// Обязательные файлы: без любого из них установка не проходит
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
];

// Необязательные: кэшируются, если есть
const MEDIA_FILES = [
  './media/time.mp3',
  './media/10_seconds.mp3',
  './media/time_end.mp3',
  './media/countdown.mp3',
  './media/beep.mp3',
  './media/long-beep.mp3',
];

const freshRequest = (url) => new Request(url, { cache: 'reload' });

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL.map(freshRequest));
    await Promise.allSettled(
      MEDIA_FILES.map(async (url) => {
        const res = await fetch(freshRequest(url));
        if (res.status === 200) await cache.put(url, res);
      })
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'GET_VERSION' && event.ports[0]) {
    event.ports[0].postMessage({ cacheName: CACHE_NAME });
  }
});

// Сначала кэш, затем сеть (с докэшированием)
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.status === 200) cache.put(request, response.clone());
      return response;
    } catch (err) {
      const fallback = request.mode === 'navigate' && (await cache.match('./index.html'));
      if (fallback) return fallback;
      throw err;
    }
  })());
});
