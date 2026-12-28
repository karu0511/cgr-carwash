self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
// Network only: bookings and admin data must always be live.
self.addEventListener('fetch', () => {});
