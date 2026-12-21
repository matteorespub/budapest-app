// Questa versione dell'app è stata ritirata (21 dicembre 2026): il service worker si toglie da solo.
// Cancella solo le proprie copie salvate (nome.includes(self.registration.scope)), non quelle della versione ufficiale né i dati del viaggio.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nome of await caches.keys()) if (nome.includes(self.registration.scope)) await caches.delete(nome);
    await self.registration.unregister();
    for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
  })());
});
