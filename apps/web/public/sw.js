/* global clients */
const SHELL_CACHE = 'apiwatch-shell-v1';
const DATA_CACHE = 'apiwatch-data-v1';

const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

function isReadOnlyOfflineApiRequest(url) {
  const path = url.pathname;
  return (
    path.includes('/incidents') || path.includes('/oncall-schedules') || path.includes('/oncall')
  );
}

function isStaticShellAsset(url) {
  const path = url.pathname;
  return (
    path.startsWith('/assets/') ||
    path.startsWith('/icons/') ||
    path === '/manifest.webmanifest' ||
    path === '/favicon.svg' ||
    path === '/index.html'
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== SHELL_CACHE && k !== DATA_CACHE).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  // Never cache mutations; return explicit read-only error when offline
  if (request.method !== 'GET') {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            JSON.stringify({
              success: false,
              offline: true,
              readOnly: true,
              error: 'You are offline. Changes cannot be saved in read-only mode.',
            }),
            { status: 503, headers: { 'Content-Type': 'application/json' } }
          )
      )
    );
    return;
  }

  // Offline read-only cache for active incidents & on-call schedule
  if (isReadOnlyOfflineApiRequest(url)) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches
              .open(DATA_CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) {
            const headers = new Headers(cached.headers);
            headers.set('X-APIWatch-Offline-Cache', '1');
            return new Response(cached.body, {
              status: cached.status,
              statusText: cached.statusText,
              headers,
            });
          }
          return new Response(
            JSON.stringify({
              success: false,
              offline: true,
              readOnly: true,
              error: 'Offline and no cached data available for this resource.',
            }),
            { status: 503, headers: { 'Content-Type': 'application/json' } }
          );
        })
    );
    return;
  }

  // App-shell navigation (SPA fallback to /index.html when offline)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches
              .open(SHELL_CACHE)
              .then((cache) => cache.put('/index.html', copy))
              .catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match('/index.html');
          return (
            cached ||
            new Response('Offline — APIWatch app shell not cached yet.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain' },
            })
          );
        })
    );
    return;
  }

  // Static app-shell assets (cache-first with background refresh)
  if (isStaticShellAsset(url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches
                .open(SHELL_CACHE)
                .then((cache) => cache.put(request, copy))
                .catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'APIWatch Incident Alert', body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'APIWatch Incident Alert';
  const options = {
    body: data.body || 'Tap Acknowledge or Open to view incident.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || 'apiwatch-alert',
    renotify: true,
    requireInteraction: data.severity === 'SEV1',
    actions: Array.isArray(data.actions)
      ? data.actions
      : [
          { action: 'acknowledge', title: 'Acknowledge' },
          { action: 'open', title: 'Open' },
        ],
    data: {
      incidentId: data.incidentId || null,
      openUrl:
        data.openUrl || (data.incidentId ? `/incidents/${data.incidentId}?mobile=1` : '/incidents'),
      ackUrl: data.ackUrl || '/api/v1/incidents/push-ack',
      ackToken: data.ackToken || null,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};

  if (event.action === 'acknowledge' && notifData.ackToken) {
    const ackUrl = notifData.ackUrl || '/api/v1/incidents/push-ack';
    event.waitUntil(
      fetch(ackUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: notifData.ackToken }),
      })
        .then((res) => {
          if (!res.ok) {
            return clients.openWindow(notifData.openUrl || '/incidents');
          }
          return self.registration.showNotification('Incident Acknowledged', {
            body: 'Escalation timer stopped.',
            icon: '/icons/icon-192.png',
            tag: `ack-${notifData.incidentId || 'ok'}`,
          });
        })
        .catch(() => clients.openWindow(notifData.openUrl || '/incidents'))
    );
    return;
  }

  const targetUrl = notifData.openUrl || '/incidents';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
