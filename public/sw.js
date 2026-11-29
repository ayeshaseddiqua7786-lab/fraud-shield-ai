const CACHE = 'fraud-shield-v1'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add('/')).catch(() => undefined))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    if (clients.length) return clients[0].focus()
    return self.clients.openWindow('/?notification=1')
  }))
})

self.addEventListener('push', (event) => {
  let payload = {}
  try { payload = event.data ? event.data.json() : {} } catch { payload = {} }
  const title = payload.title || 'Fraud Shield alert'
  const options = {
    body: payload.body || 'A potentially suspicious item was detected.',
    icon: '/favicon.ico',
    badge: '/favicon.ico',
    data: payload.data || { url: '/' },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})
