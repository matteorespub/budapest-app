// Notifiche della Sentinella (fetta 6), caricato dal service worker di Workbox (importScripts).
// Il servizio manda un JSON { titolo, testo, tipo, viaggio }: lo mostriamo SEMPRE (su iPhone una push senza
// notifica visibile può far revocare l'iscrizione). Toccandola si apre l'app sugli avvisi.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { testo: e.data ? e.data.text() : '' }; }
  const titolo = d.titolo || 'Viaggio · Sentinella';
  const corpo = d.testo || 'C\'è un avviso sul vostro piano.';
  e.waitUntil(self.registration.showNotification(titolo, {
    body: corpo, tag: d.tipo ? `sentinella-${d.tipo}` : 'sentinella', icon: 'icon-192.png', badge: 'icon-192.png',
    data: { url: d.tipo === 'prova' ? '#/adesso/avvisi/impostazioni' : '#/adesso/avvisi', avviso: d.avviso || null },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const d = e.notification.data || {};
  const hash = d.avviso ? `#/adesso/avvisi/${d.avviso}` : (d.url || '#/adesso/avvisi');
  const base = new URL('./', self.registration.scope).href;
  e.waitUntil((async () => {
    const finestre = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of finestre) {
      if (c.url.startsWith(base)) { await c.focus(); try { await c.navigate(base + hash); } catch { c.postMessage({ apri: hash }); } return; }
    }
    await self.clients.openWindow(base + hash);
  })());
});
