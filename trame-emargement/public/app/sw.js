'use strict';
// Service worker : coquille de l'application en cache (SWR). Le roster et la file de signatures
// sont dans IndexedDB (gérés par app.js) ; l'API n'est jamais interceptée.
const VERSION = 'v3';
const CACHE = 'trame-emargement-' + VERSION;
const SHELL = ['/app/', '/app/app.js', '/app/app.css', '/shared.css', '/app/manifest.webmanifest', '/app/icon.svg', '/app/icon-192.png', '/app/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(async (u) => {
      const r = await fetch(new Request(u, { cache: 'reload' }));
      if (!r.ok) throw new Error('précache ' + u + ' : ' + r.status);
      await cache.put(u, r);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('trame-emargement-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !SHELL.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(url.pathname);
    const network = fetch(req).then((r) => { if (r && r.ok) cache.put(url.pathname, r.clone()); return r; }).catch(() => null);
    if (cached) { event.waitUntil(network); return cached; }
    return (await network) || new Response('Hors connexion', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  })());
});
