/*
 * SmartSave — Service Worker
 * ---------------------------------------------------------------
 * - Cachea el "app shell" (HTML, manifest, iconos) para uso 100% offline.
 * - Estrategia "network falling back to cache" para el documento principal,
 *   así el usuario siempre recibe la versión más reciente cuando hay
 *   conexión, pero la app sigue funcionando sin internet.
 * - Estrategia "cache first" para recursos estáticos (iconos, manifest).
 * - Limpia automáticamente las cachés de versiones anteriores.
 * - No interfiere nunca con localStorage: el Service Worker sólo cachea
 *   peticiones de red (fetch), nunca almacenamiento del navegador.
 * ------------------------------------------------------------- */

const SW_VERSION = 'v1.0.0';
const CACHE_NAME = `smartsave-cache-${SW_VERSION}`;

/* Recursos esenciales que se cachean en la instalación para que la app
   arranque offline desde el primer uso. */
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-72.png',
  './icons/icon-96.png',
  './icons/icon-128.png',
  './icons/icon-144.png',
  './icons/icon-152.png',
  './icons/icon-192.png',
  './icons/icon-384.png',
  './icons/icon-512.png',
  './icons/maskable-icon.png',
  './icons/apple-touch-icon.png'
];

/* ---------- INSTALL ---------- */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => { /* si falla el precache, la app sigue funcionando */ })
  );
  // Activa el nuevo Service Worker inmediatamente, sin esperar a que se
  // cierren las pestañas antiguas.
  self.skipWaiting();
});

/* ---------- ACTIVATE ---------- */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('smartsave-cache-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

/* ---------- FETCH ---------- */
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Sólo se gestionan peticiones GET; el resto (POST, etc.) va directo a la red.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Ignorar peticiones a otros orígenes (por ejemplo APIs externas, CDN de
  // terceros) para no romper su comportamiento habitual.
  if (url.origin !== self.location.origin) return;

  // Navegación (carga de documento HTML): red primero, con reserva a caché
  // y, en último caso, al index.html cacheado (soporte offline completo).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match('./index.html'))
        )
    );
    return;
  }

  // Resto de recursos (CSS/JS embebidos, iconos, manifest, fuentes, etc.):
  // caché primero para máxima velocidad, con red de respaldo y actualización
  // silenciosa de la caché ("stale-while-revalidate").
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});

/* ---------- MENSAJES ----------
   Permite que la página fuerce la activación inmediata de una nueva
   versión del Service Worker (patrón habitual de "Nueva versión
   disponible, recarga para actualizar"). */
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
