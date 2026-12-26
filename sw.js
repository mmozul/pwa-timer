'use strict';

const CACHE_NAME = 'chgk-timer-v1.10.2';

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

const fetchFresh = (url) => fetch(new Request(url, { cache: 'reload' }));

// Скачивает всё заново. Старые копии при сбое сети остаются: заранее ничего не удаляется.
async function downloadAll() {
  // Сначала все обязательные файлы и только потом запись
  const shell = await Promise.all(APP_SHELL.map(async (url) => {
    const res = await fetchFresh(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return [url, res];
  }));
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(shell.map(([url, res]) => cache.put(url, res)));

  await Promise.allSettled(MEDIA_FILES.map(async (url) => {
    try {
      const res = await fetchFresh(url);
      if (res.status === 200) return await cache.put(url, res);
      if (res.status === 404) return await cache.delete(url); // файл убрали с сервера
    } catch {
      // нет связи — ниже берём прежнюю копию
    }
    const previous = await caches.match(url); // в том числе из кэша прошлой версии
    if (previous) await cache.put(url, previous);
  }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(downloadAll().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  const port = event.ports[0];
  if (!port) return;
  if (type === 'GET_VERSION') {
    port.postMessage({ cacheName: CACHE_NAME });
  } else if (type === 'REFRESH') {
    event.waitUntil(downloadAll().then(
      () => port.postMessage({ ok: true }),
      () => port.postMessage({ ok: false })
    ));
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
