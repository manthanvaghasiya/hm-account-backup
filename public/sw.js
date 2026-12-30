// Hariram Motors Accounting ERP — Self-Owned Turbopack-Safe Service Worker
// Bump CACHE_VERSION on releases when shell assets change.
const CACHE_VERSION = 'hm-erp-v2';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const OFFLINE_URL = '/~offline';

// STRICT FINANCIAL SAFETY: NEVER cache any API, Server Action, private ledger,
// agreement, consent link, PDF, or signed R2 URL.
const NEVER_CACHE_PATH_RE = /^\/(?:api|agree|agreements|esign|bill-desk|tools|accounts|profit|history|inventory|expenses|staff-ledger|export|health|users|login)(?:\/|$)/i;

const PRECACHE_ASSETS = [
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('hm-erp-') && key !== STATIC_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  // Never intercept Server Actions or RSC data fetches
  if (request.headers.get('next-action') || request.headers.get('rsc')) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache private/financial endpoints, PDFs, or auth routes
  if (NEVER_CACHE_PATH_RE.test(url.pathname) || /\.pdf$/i.test(url.pathname)) {
    if (request.mode === 'navigate') {
      event.respondWith(
        fetch(request).catch(() => caches.match(OFFLINE_URL).then((r) => r || Response.error()))
      );
    }
    return;
  }

  // Immutable content-hashed Next.js chunks + app icons/manifest: Cache-First
  const isImmutableStatic =
    url.pathname.startsWith('/_next/static/') ||
    url.pathname === '/manifest.webmanifest' ||
    /^\/(?:icon|apple-icon|hariram-mark|without_background_logo|navbar-logo)[a-z0-9_-]*\.(?:svg|png|webp|ico)$/i.test(
      url.pathname
    );

  if (isImmutableStatic) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }

  // Navigations: Network-First with offline shell fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match(OFFLINE_URL).then((r) => r || Response.error()))
    );
  }
});
