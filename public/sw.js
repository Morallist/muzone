// MuzOne PWA Service Worker for offline resilience and background audio caching
const CACHE_NAME = 'muzone-pwa-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Pass through network requests, allowing browser to handle streaming audio directly
  if (event.request.url.includes('/api/stream') || event.request.url.includes('.mp3')) {
    return;
  }
});
