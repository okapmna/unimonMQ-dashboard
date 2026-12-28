const CACHE_NAME = 'unimon-v5';
const STATIC_CACHE = 'unimon-static-v5';
const DYNAMIC_CACHE = 'unimon-dynamic-v2';
const ASSETS_TO_CACHE = [
    '/assets/images/unimon-logo.png',
    '/assets/icons/icon-192x192.png',
    '/assets/icons/icon-512x512.png',
    '/manifest.json'
];

self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(STATIC_CACHE).then((cache) => {
            return cache.addAll(ASSETS_TO_CACHE);
        })
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames
                    .filter((name) => name !== STATIC_CACHE && name !== DYNAMIC_CACHE)
                    .map((name) => caches.delete(name))
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);

    // Skip non-GET and non-HTTP(S) requests or cross-origin
    if (request.method !== 'GET' || !url.protocol.startsWith('http') || url.origin !== self.location.origin) return;

    // Never cache API, Socket.IO, or PJAX / fetch-json requests
    if (
        url.pathname.startsWith('/api/') ||
        url.pathname.startsWith('/socket.io/') ||
        request.headers.get('X-Requested-With')
    ) {
        return;
    }

    // Dynamic app HTML routes — Network First (always fresh from server)
    const isDynamicPage =
        request.mode === 'navigate' ||
        url.pathname === '/' ||
        url.pathname === '/dashboard' ||
        url.pathname === '/devices' ||
        url.pathname === '/notifications' ||
        url.pathname === '/profile' ||
        url.pathname.startsWith('/device/');

    if (isDynamicPage) {
        event.respondWith(
            fetch(request, { cache: 'no-store' })
                .then((response) => {
                    if (response && response.status === 200 && request.mode === 'navigate') {
                        const clone = response.clone();
                        caches.open(DYNAMIC_CACHE).then((cache) => cache.put(request, clone));
                    }
                    return response;
                })
                .catch(() => caches.match(request).then((cached) => cached || caches.match('/')))
        );
        return;
    }

    // CSS / JS assets — Network First so updates appear immediately
    if (url.pathname.endsWith('.css') || url.pathname.endsWith('.js')) {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    if (response && response.status === 200) {
                        const clone = response.clone();
                        caches.open(STATIC_CACHE).then((cache) => cache.put(request, clone));
                    }
                    return response;
                })
                .catch(() => caches.match(request))
        );
        return;
    }

    // Images / icons / manifest — Cache First, update in background
    event.respondWith(
        caches.match(request).then((cached) => {
            const fetchPromise = fetch(request).then((response) => {
                if (response && response.status === 200) {
                    const clone = response.clone();
                    caches.open(STATIC_CACHE).then((cache) => cache.put(request, clone));
                }
                return response;
            }).catch(() => cached);

            return cached || fetchPromise;
        })
    );
});

// Web Push & PWA Notification Handlers
self.addEventListener('push', (event) => {
    let data = { title: 'UNIMQ', message: 'Ada notifikasi baru dari inkubator.', link: '/notifications' };
    try {
        if (event.data) {
            const parsed = event.data.json();
            data = { ...data, ...parsed };
        }
    } catch (e) {
        if (event.data) data.message = event.data.text();
    }

    event.waitUntil(
        self.registration.showNotification(data.title || 'UNIMQ', {
            body: data.message || '',
            icon: '/assets/icons/icon-192x192.png',
            badge: '/assets/icons/icon-192x192.png',
            tag: data.tag || 'unimon-notif',
            renotify: true,
            vibrate: [150, 80, 150],
            data: { url: data.link || '/notifications' }
        })
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const targetPath = (event.notification.data && event.notification.data.url) || '/notifications';
    const targetUrl = new URL(targetPath, self.location.origin).href;

    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
            for (const client of clientList) {
                if (client.url.startsWith(self.location.origin) && 'focus' in client) {
                    return client.focus().then(() => {
                        if ('navigate' in client && client.url !== targetUrl) {
                            return client.navigate(targetUrl).catch(() => {});
                        }
                    });
                }
            }
            if (self.clients.openWindow) {
                return self.clients.openWindow(targetUrl);
            }
        })
    );
});
