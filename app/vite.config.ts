import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

// base './': l'app funziona in qualsiasi cartella di GitHub Pages (anteprime comprese).
export default defineConfig({
  define: { __VERSIONE__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
  base: './',
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        name: 'Viaggio',
        short_name: 'Viaggio',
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
        globPatterns: ['**/*.{js,css,html,png,svg,woff2,jpg}'], // jpg: le foto dei luoghi anche senza rete (fetta 3)
        // nessuna regola runtimeCaching: le chiamate a Claude e ai servizi esterni non passano mai dalla cache.
        // Se un giorno se ne aggiunge una, deve escludere api.anthropic.com.
        navigateFallback: 'index.html',
        // notifiche della Sentinella (fetta 6): gestori "push" e "notificationclick" in public/sw-avvisi.js
        importScripts: ['sw-avvisi.js'],
      },
    }),
  ],
});
