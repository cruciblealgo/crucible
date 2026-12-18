// Crucible Service Worker for PWA Caching & Push Notifications

const CACHE_NAME = 'crucible-pwa-v1';
const STATIC_ASSETS = ['/', '/dashboard', '/live', '/deployments', '/status'];

const sw = self as any;

sw.addEventListener('install', (event: any) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  sw.skipWaiting();
});

sw.addEventListener('activate', (event: any) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    })
  );
  sw.clients.claim();
});

sw.addEventListener('fetch', (event: any) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cached = await caches.match(event.request);
      return cached || (await caches.match('/')) || new Response('Offline');
    })
  );
});

// Push Notifications Event Handler
sw.addEventListener('push', (event: any) => {
  const data = event.data ? event.data.json() : { title: 'Crucible Alert', body: 'Trading update received.' };
  event.waitUntil(
    sw.registration.showNotification(data.title, {
      body: data.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: data.url || '/'
    })
  );
});

export {};
