/* eslint-disable no-restricted-globals */
// Native Web Push event handlers imported into the Workbox-generated service worker.
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {
    title: 'CadenceGrid',
    body: 'Tienes un próximo evento programado.',
    url: '/',
    tag: 'cadencegrid-next-event',
  };

  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === 'object') {
      if (typeof parsed.title === 'string' && parsed.title.trim()) {
        payload.title = parsed.title.trim().slice(0, 100);
      }
      if (typeof parsed.body === 'string' && parsed.body.trim()) {
        payload.body = parsed.body.trim().slice(0, 240);
      }
      if (typeof parsed.url === 'string' && parsed.url.startsWith('/')) {
        payload.url = parsed.url;
      }
      if (typeof parsed.tag === 'string' && parsed.tag.trim()) {
        payload.tag = parsed.tag.trim().slice(0, 80);
      }
    }
  } catch {
    try {
      const text = event.data.text();
      if (text && text.trim()) {
        payload.body = text.trim().slice(0, 240);
      }
    } catch {
      // Keep default payload
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl =
    event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/';
  const targetUrl = rawUrl.startsWith('/') ? rawUrl : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          if ('navigate' in client && typeof client.navigate === 'function') {
            return client.navigate(targetUrl).then(() => client.focus()).catch(() => client.focus());
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
