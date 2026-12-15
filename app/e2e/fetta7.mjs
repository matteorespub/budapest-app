// Fetta 7: rifiniture. Accessibilità di base (nomi dei pulsanti, focus visibile, contrasto del testo secondario,
// campi a 16px) nei due temi; offline completo dopo il primo caricamento (tutte le schermate, zone di mappa in cache);
// avviso "Nuova versione pronta · Aggiorna"; peso del primo avvio; Rivedi e Proponi su iPhone SE.
// USO (da app/, dopo npm run build):  node e2e/fetta7.mjs     immagini in /tmp/shots/rifiniture/fetta7/
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
let DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/';
const OUT = process.env.SCREEN || '/tmp/shots/rifiniture/fetta7'; fs.mkdirSync(OUT, { recursive: true });
const tipi = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
let byteServiti = 0;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (!u.startsWith(BASE)) { r.writeHead(404); return r.end(); }
  let f = path.join(DIST, u.slice(BASE.length)); if (u.endsWith('/')) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  byteServiti += fs.statSync(f).size;
  r.writeHead(200, { 'content-type': tipi[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }); fs.createReadStream(f).pipe(r);
}).listen(0);
await new Promise((ok) => srv.on('listening', ok));
const URL = `http://localhost:${srv.address().port}${BASE}`;
const esiti = []; const ok = (nome, cond, info = '') => esiti.push({ nome, ok: !!cond, info });

const b = await chromium.launch();
const chiamate = [];
async function nuovoContesto(disp, extra = {}) {
  const ctx = await b.newContext({ ...devices[disp], ...extra, deviceScaleFactor: 1, timezoneId: 'Europe/Rome', locale: 'it-IT', serviceWorkers: 'allow' });
  await ctx.route(/api\.anthropic\.com|googleapis\.com/, (r) => { chiamate.push(r.request().url()); return r.abort(); });
  await ctx.route('https://api.frankfurter.app/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ amount: 1, base: 'EUR', date: '2026-12-14', rates: { HUF: 391.37 } }) }));
  await ctx.route('https://api.open-meteo.com/**', (route) => {
    const time = [], t = [], p = [], c = [];
    for (const d of ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']) for (let h = 0; h < 24; h++) {
      time.push(`${d}T${String(h).padStart(2, '0')}:00`); t.push(Math.round(-1 + Math.sin((h - 8) / 5) * 4));
      const piove = d === '2026-12-17' && h >= 13 && h <= 19; p.push(piove ? 85 : 5); c.push(piove ? 63 : h % 4 ? 1 : 2);
    }
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ hourly: { time, temperature_2m: t, precipitation_probability: p, weather_code: c } }) });
  });
  const p = await ctx.newPage();
  await p.clock.install({ time: new Date('2026-12-14T15:00:00Z') });
  return { ctx, p };
}
const errori = [];
let senzaRete = false; // senza rete MapLibre scrive in console le zone che non riesce a scaricare: atteso
const segui = (p) => {
  p.on('pageerror', (e) => errori.push('JS ' + e.message));
  p.on('console', (m) => { if (senzaRete && /maplibre/.test(m.location()?.url ?? '')) return; if (m.type() === 'error' && !/WebGL|GPU|openfreemap|ERR_FAILED|ERR_INTERNET_DISCONNECTED|Failed to load resource|Failed to fetch|NetworkError/.test(m.text())) errori.push('console ' + m.text() + ' @' + (m.location()?.url ?? '').split('/').pop() + ' ' + p.url().split('#')[1]); });
};
const tema = async (p, t) => { await p.evaluate(async (t) => {
  const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); });
  const imp = await new Promise((ok) => { const q = db.transaction('impostazioni').objectStore('impostazioni').get('principali'); q.onsuccess = () => ok(q.result ?? {}); });
  await new Promise((ok) => { const tx = db.transaction('impostazioni', 'readwrite'); tx.objectStore('impostazioni').put({ ...imp, tema: t }, 'principali'); tx.oncomplete = ok; });
  db.close();
}, t); await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(700); };
const vai = async (p, h, ms = 900) => { await p.evaluate((h) => { location.hash = h; }, h); await p.waitForTimeout(ms); };

// controllo di una schermata: pulsanti e link con un nome, campi a 16px, contrasto del testo secondario
const controlla = (p) => p.evaluate(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('[hidden],[aria-hidden="true"]'); };
  const nome = (e) => (e.getAttribute('aria-label') || e.getAttribute('title') || (e.getAttribute('aria-labelledby') && document.getElementById(e.getAttribute('aria-labelledby'))?.textContent) || e.textContent || (e.labels?.[0]?.textContent) || e.getAttribute('placeholder') || e.querySelector('img[alt]')?.getAttribute('alt') || '').trim();
  const senzaNome = [...document.querySelectorAll('button, a[href], [role=button], input:not([type=hidden]):not([type=file]), textarea, select')].filter(vis).filter((e) => !nome(e)).map((e) => e.outerHTML.slice(0, 90));
  const piccoli = [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]), textarea, select')].filter(vis).filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => `${e.outerHTML.slice(0, 60)} ${getComputedStyle(e).fontSize}`);
  // contrasto: ogni testo col colore "secondario" (--mu) contro lo sfondo vero dietro
  const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const sfondo = (e) => { for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > 0.9)) return c; } return rgb(getComputedStyle(document.body).backgroundColor); };
  const tmp = document.createElement('span'); tmp.style.color = 'var(--mu)'; document.body.append(tmp); const mu = getComputedStyle(tmp).color; tmp.remove();
  let min = 99, dove = '';
  for (const e of document.querySelectorAll('body *')) {
    if (!vis(e) || getComputedStyle(e).color !== mu || !(e.childNodes && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))) continue;
    if (e.closest('.dsim')) continue; // barra di prova (solo anteprima)
    const a = lum(rgb(mu)), s = lum(sfondo(e)); const r = (Math.max(a, s) + 0.05) / (Math.min(a, s) + 0.05);
    if (r < min) { min = r; dove = e.textContent.trim().slice(0, 40); }
  }
  return { senzaNome, piccoli, contrasto: min === 99 ? null : Math.round(min * 100) / 100, dove };
});

try {
  // ======== 1. primo avvio: peso, service worker ========
  const { ctx, p } = await nuovoContesto('Pixel 7'); segui(p);
  const scaricati = [];
  p.on('response', (r) => { if (r.url().startsWith(URL) && r.request().resourceType() !== 'other') scaricati.push(r.url()); });
  await p.goto(URL, { waitUntil: 'load' }); await p.waitForTimeout(400);
  // ciò che la pagina scarica per mostrarsi (il service worker poi mette in cache il resto, in sottofondo)
  const iniziali = [...new Set(scaricati)].filter((u) => /\/assets\/.*\.(js|css)$/.test(u)).map((u) => ({ n: u.split('/').pop(), b: fs.statSync(path.join(DIST, u.slice(URL.length))).size }));
  const kb = Math.round(iniziali.reduce((s, x) => s + x.b, 0) / 1024);
  ok(`primo avvio leggero: ${kb} kB di JS e CSS (niente MapLibre, PDF, SDK, QR)`, !iniziali.some((x) => /maplibre|pdf|sdk|jsQR/.test(x.n)) && kb < 520, iniziali.map((x) => x.n).join(' '));
  fs.writeFileSync(`${OUT}/peso-iniziale.txt`, iniziali.map((x) => `${x.n} ${Math.round(x.b / 1024)} kB`).join('\n') + `\ntotale ${kb} kB\n`);
  const dati = await import(path.resolve('e2e/giornata-dati.mjs'));
  await dati.default({ page: p, URL });
  await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(600);
  ok('service worker in controllo', await p.evaluate(() => !!navigator.serviceWorker.controller));

  // ======== 2. accessibilità di base, nei due temi ========
  const SCHERMATE = [['adesso', '#/adesso'], ['giornata', '#/adesso/2026-12-16/1030'], ['prepara', '#/prepara/raccogli'], ['proponi', '#/prepara/proponi'], ['rivedi', '#/prepara/giorno/2026-12-16'],
    ['cerca', '#/cerca'], ['strumenti', '#/strumenti'], ['documenti', '#/strumenti/documenti'], ['sicurezza', '#/strumenti/sicurezza'], ['valuta', '#/strumenti/valuta'], ['avvisi', '#/adesso/avvisi'], ['impostazioni', '#/impostazioni']];
  for (const [t, sig] of [['chiaro', 'A'], ['notte', 'B']]) {
    await tema(p, t);
    const senza = [], piccoli = []; let min = 99, dove = '';
    for (const [n, h] of SCHERMATE) {
      await vai(p, h, 1000);
      const r = await controlla(p);
      senza.push(...r.senzaNome.map((x) => `${n}: ${x}`)); piccoli.push(...r.piccoli.map((x) => `${n}: ${x}`));
      if (r.contrasto !== null && r.contrasto < min) { min = r.contrasto; dove = `${n}: «${r.dove}»`; }
    }
    ok(`${t}: ogni pulsante e link ha un nome (anche quelli a sola icona)`, senza.length === 0, senza.slice(0, 4).join(' | '));
    ok(`${t}: tutti i campi di testo a 16px o più (Safari non ingrandisce)`, piccoli.length === 0, piccoli.slice(0, 3).join(' | '));
    ok(`${t}: testo secondario con contrasto ≥ 4,5:1 (minimo ${min}, ${dove})`, min >= 4.5);
    // focus visibile: con la tastiera, l'elemento attivo ha un contorno
    await vai(p, '#/strumenti', 800);
    let senzaFocus = [];
    for (let i = 0; i < 8; i++) {
      await p.keyboard.press('Tab');
      const f = await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const s = getComputedStyle(e); return { ok: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none', html: e.outerHTML.slice(0, 70) }; });
      if (f && !f.ok) senzaFocus.push(f.html);
    }
    ok(`${t}: focus visibile con la tastiera`, senzaFocus.length === 0, senzaFocus.slice(0, 2).join(' | '));
    await p.screenshot({ path: `${OUT}/${sig}-focus.png` });
  }
  await tema(p, 'chiaro');

  // ======== 3. offline completo ========
  // online si guarda una mappa (le zone viste vanno in cache), poi si stacca la rete
  await vai(p, '#/strumenti/mappa', 4000);
  const zone = await p.evaluate(async () => (await caches.keys()).includes('mappa-zone') ? (await (await caches.open('mappa-zone')).keys()).length : 0);
  ok(`mappa: ${zone} zone in cache dopo averla guardata (limite 2000)`, zone > 0);
  await ctx.setOffline(true); senzaRete = true;
  await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(1200);
  const tt = () => p.textContent('body');
  await vai(p, '#/adesso', 1000);
  ok('offline: Adesso si apre', /Budapest/.test(await tt()) && !/non si è caricata/.test(await tt()));
  for (const d of ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']) {
    await vai(p, `#/prepara/giorno/${d}`, 900);
    ok(`offline: piano del ${d.slice(8)} dicembre`, /Partenza dall'alloggio|Rientro|giornata|Volo|Arrivo|Ritorno/i.test(await tt()) && !/non si è caricata/.test(await tt()));
  }
  await vai(p, '#/strumenti/documenti', 900);
  ok('offline: documenti', /Bari › Budapest/.test(await tt()));
  await vai(p, '#/strumenti/sicurezza', 900);
  ok('offline: sicurezza con 112 e indirizzo', /112/.test(await tt()) && /Dob utca 61/.test(await tt()));
  await vai(p, '#/cerca', 1200);
  ok('offline: Cerca si apre e dice chiaramente che serve la rete', /Senza rete Cerca non funziona/.test(await tt()));
  await p.screenshot({ path: `${OUT}/A-offline-cerca.png` });
  await vai(p, '#/prepara/raccogli', 900);
  ok('offline: Prepara si apre', /Raccogli/.test(await tt()) && !/non si è caricata/.test(await tt()));
  await vai(p, '#/impostazioni', 900);
  ok('offline: Impostazioni (caricata a parte) si apre', /Assistente AI e spesa/.test(await tt()));
  await vai(p, '#/strumenti/mappa', 3000);
  const fotoOk = await p.evaluate(async () => { const r = await fetch('foto/parlamento.jpg'); return r.ok; });
  ok('offline: foto dei luoghi dalla cache', fotoOk);
  const tileOffline = await p.evaluate(async () => { const k = (await (await caches.open('mappa-zone')).keys())[0]; if (!k) return false; try { return (await fetch(k.url)).ok; } catch { return false; } });
  ok('offline: una zona di mappa già vista si riapre', tileOffline);
  await p.screenshot({ path: `${OUT}/A-offline-mappa.png` });
  await ctx.setOffline(false); senzaRete = false;

  // ======== 4. aggiornamento: "Nuova versione pronta · Aggiorna" ========
  const NUOVA = '/tmp/dist-nuova-f7';
  fs.rmSync(NUOVA, { recursive: true, force: true }); fs.cpSync(DIST, NUOVA, { recursive: true });
  fs.appendFileSync(path.join(NUOVA, 'sw.js'), '\n// versione nuova (prova e2e)\n');
  DIST = NUOVA;
  await vai(p, '#/adesso', 300);
  await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r?.update(); });
  await p.waitForSelector('.agg-chip', { timeout: 15000 }).catch(() => {});
  ok('versione nuova trovata: avviso discreto "Nuova versione pronta · Aggiorna"', /Nuova versione pronta/.test(await tt()) && (await p.locator('.agg-chip button').boundingBox())?.height >= 44);
  await p.screenshot({ path: `${OUT}/A-aggiorna.png` });
  await p.evaluate(() => { window.__primaDiAggiornare = true; });
  await Promise.all([p.waitForEvent('load', { timeout: 15000 }).catch(() => {}), p.click('.agg-chip button')]);
  await p.waitForTimeout(1200);
  const ricaricata = await p.evaluate(() => !window.__primaDiAggiornare);
  const swAttivo = await p.evaluate(async () => (await (await fetch('sw.js?x=' + Date.now(), { cache: 'no-store' })).text()).slice(-60));
  ok('"Aggiorna" attiva la versione nuova e ricarica', ricaricata && (await p.locator('.agg-chip').count()) === 0 && /versione nuova/.test(swAttivo), `ricaricata: ${ricaricata}, avviso: ${await p.locator('.agg-chip').count()}, sw: ${swAttivo.trim()}`);
  DIST = path.resolve('dist');
  await ctx.close();

  // ======== 5. Rivedi e Proponi su iPhone SE (375×667): senza la barra delle quattro schede nelle sottopagine ========
  const se = await nuovoContesto('iPhone SE', { viewport: { width: 375, height: 667 }, screen: { width: 375, height: 667 } }); segui(se.p);
  await se.p.goto(URL, { waitUntil: 'load' }); await se.p.waitForTimeout(800);
  await dati.default({ page: se.p, URL });
  for (const [t, sig] of [['chiaro', 'A'], ['notte', 'B']]) {
    await tema(se.p, t);
    await vai(se.p, '#/prepara/giorno/2026-12-16', 1500);
    const barre = await se.p.evaluate(() => { const f = document.querySelector('.foot')?.getBoundingClientRect(); const n = document.querySelector('nav[aria-label="Sezioni"]'); return { piede: f ? Math.round(innerHeight - f.top) : 0, schede: !!n }; });
    ok(`${t} SE Rivedi: niente barra delle quattro schede, barre in basso ${barre.piede}px`, !barre.schede && barre.piede <= 140);
    await se.p.screenshot({ path: `${OUT}/${sig}-se-rivedi.png` });
    await vai(se.p, '#/prepara/proponi', 1500);
    const copertina = await se.p.locator('.cov').first().textContent();
    const comp = await se.p.evaluate(() => { const f = document.querySelector('.foot .comp, .foot form'); const r = f?.getBoundingClientRect(); return r ? r.right <= innerWidth : true; });
    ok(`${t} SE Proponi: la barra del Consulente non esce dallo schermo`, comp);
    ok(`${t} SE Proponi: numero del giorno non ripetuto nella copertina`, (copertina.match(/\b1\b/g) ?? []).length <= 1, copertina);
    await se.p.screenshot({ path: `${OUT}/${sig}-se-proponi.png` });
  }
  await se.ctx.close();
} catch (e) { ok('nessuna eccezione', false, String(e).slice(0, 300)); }

ok('nessun errore JavaScript', errori.length === 0, errori.slice(0, 3).join(' | '));
ok('nessuna chiamata a Claude o Google', chiamate.length === 0, chiamate.slice(0, 2).join(' '));
await b.close(); srv.close();
for (const e of esiti) console.log(`${e.ok ? 'OK ' : 'NO '} ${e.nome}${e.ok || !e.info ? '' : '  →  ' + e.info}`);
const no = esiti.filter((e) => !e.ok).length;
console.log(`\nfetta 7: ${esiti.length - no}/${esiti.length} riuscite`);
process.exit(no ? 1 : 0);
