const CACHE = 'kinmuhyou-static-v3';
const FILES = [
  './', './index.html', './css/style.css', './js/app.js', './js/auth.js', './js/supabase.js',
  './js/work-records.js', './js/calendar.js', './js/excel-export.js', './js/settings.js',
  './js/utils.js', './js/template-store.js', './manifest.json', './icons/icon.svg',
  './icons/icon-192.png', './icons/icon-512.png', './vendor/supabase.js', './vendor/jszip.min.js',
  './vendor/holidays.json',
];
const allowed = new Set(FILES.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(
    FILES.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' }))
  )).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('kinmuhyou-static-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !allowed.has(event.request.url)) return;
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
});
