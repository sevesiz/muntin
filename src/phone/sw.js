// Shows notifications on the phone, also while the page is closed. It keeps nothing and answers no requests for pages.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('push', (e) => {
  let n = {}
  try { n = e.data.json() } catch { /* Something has to be shown all the same. */ }
  // A newer one about a session takes the place of the one before.
  e.waitUntil(self.registration.showNotification(n.title || 'Muntin', { body: n.body || 'Open Muntin to see more.', tag: n.session || 'muntin', renotify: true, icon: '/icon.png', data: { session: n.session || '' } }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const { session } = e.notification.data || {}, hash = session ? '#' + new URLSearchParams({ session }) : ''
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (!open) return self.clients.openWindow('/' + hash)
    // The page goes there itself, because not every browser lets this script do it.
    open.postMessage({ go: hash })
    return open.focus()
  })())
})
