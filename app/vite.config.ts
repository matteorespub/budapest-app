import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

// base './': l'app funziona in qualsiasi cartella di GitHub Pages (anteprime comprese).
export default defineConfig(({ mode }) => ({
  define: { __VERSIONE__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
  base: './',
  // MapLibre (~1,1 MB) è una libreria sola e si carica solo quando si apre una mappa (import dinamico, fetta 7):
  // l'avviso dei 500 kB riguardava solo lei. Il codice del primo avvio è in index-*.js (~374 kB, ~124 kB compressi).
  build: { chunkSizeWarningLimit: 1200 },
  plugins: [
    preact(),
    ...(['completa-prova', 'completa-ufficiale'].includes(mode) ? [{
      name: 'anteprima-completa-identificabile',
      transform: (code: string, id: string) => {
        if (!id.replaceAll('\\', '/').endsWith('/ai/simulazioni/prenotazioni.ts')) return;
        return code.replace(/const CARTE = [\s\S]*$/, `registraSimulazione('prenotazioni.leggi', (r) => {
          if (r.conAllegato) throw new Error('In simulazione la foto non viene letta. Incolla il testo o inserisci la prenotazione a mano.');
          const v = r.dati?.viaggio;
          return { prenotazioni: daTesto(r.testo.replace(/^[\\s\\S]*?<conferma>/, ''), v?.dal.slice(0, 4) ?? '2026', v?.dal, v?.al) };
        });`);
      },
      transformIndexHtml: (html: string) => html.replace('<title>Viaggio</title>', '<meta name="robots" content="noindex,nofollow"><title>' + (mode === 'completa-ufficiale' ? 'Viaggio' : 'Viaggio · prova completa') + '</title>'),
    }] : []),
    ...(mode === 'cerca-prova' ? [{
      name: 'anteprima-cerca-senza-worker',
      resolveId: (id: string) => id === 'virtual:pwa-register' ? '\0anteprima-cerca-senza-worker' : undefined,
      load: (id: string) => id === '\0anteprima-cerca-senza-worker' ? 'export const registerSW = () => () => {}' : undefined,
      transform: (_code: string, id: string) => id.endsWith('/ai/simulazioni/prenotazioni.ts') ? 'export {}' : undefined,
      transformIndexHtml: (html: string) => html.replace('<meta name="apple-mobile-web-app-capable" content="yes">', '')
        .replace('<title>Viaggio</title>', '<meta name="robots" content="noindex,nofollow"><title>Viaggio · prova Cerca</title>'),
    }] : [VitePWA({
      // fetta 7: la versione nuova si installa e prende il posto della vecchia subito (anche per chi arriva da
      // un'anteprima vecchia); la pagina aperta mostra "Nuova versione pronta · Aggiorna" (ui/aggiorna.tsx) e ricarica
      // quando lo decidete voi. Con 'prompt' la versione nuova restava in attesa finché l'app non veniva chiusa del tutto.
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: {
        name: mode === 'completa-prova' ? 'Viaggio · prova completa' : 'Viaggio',
        short_name: mode === 'completa-prova' ? 'Viaggio (prova)' : 'Viaggio',
        description: 'Il vostro viaggio in un posto solo, con assistenti AI.',
        lang: 'it',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#F2F3F5',
        theme_color: '#F2F3F5',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,png,svg,woff2,jpg}'], // jpg: le foto dei luoghi anche senza rete (fetta 3); mjs: il worker della mappa (fetta 7)
        globIgnores: ['**/pdf.worker*.mjs'], // il lettore di PDF serve solo con la rete (la lettura va a Claude): non si scarica in anticipo
        // Cache solo per la mappa (fetta 7): le zone già viste restano disponibili senza rete, con un limite di spazio.
        // Le chiamate a Claude, Google e agli altri servizi NON passano mai dalla cache (nessuna altra regola).
        runtimeCaching: [
          { urlPattern: ({ url }) => url.hostname === 'tiles.openfreemap.org' && url.pathname.startsWith('/styles/'),
            handler: 'StaleWhileRevalidate', options: { cacheName: 'mappa-stile', expiration: { maxEntries: 10 }, cacheableResponse: { statuses: [0, 200] } } },
          { urlPattern: ({ url }) => url.hostname === 'tiles.openfreemap.org',
            handler: 'CacheFirst', options: { cacheName: 'mappa-zone', expiration: { maxEntries: 2000, maxAgeSeconds: 30 * 24 * 3600, purgeOnQuotaError: true }, cacheableResponse: { statuses: [0, 200] } } },
        ],
        navigateFallback: 'index.html',
        // la versione nuova prende subito il posto della vecchia (la pagina aperta mostra "Aggiorna")
        skipWaiting: true,
        clientsClaim: true,
        // notifiche della Sentinella (fetta 6): gestori "push" e "notificationclick" in public/sw-avvisi.js
        importScripts: ['completa-prova', 'completa-ufficiale'].includes(mode) ? [] : ['sw-avvisi.js'],
      },
    })]),
  ],
}));
