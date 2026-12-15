// Fetta 6: Sentinella e avvisi. Un telefono (Pixel 7 o iPhone 13) collegato a un servizio SIMULATO con page.route:
// il servizio manda un evento di pioggia per giovedì 17 sull'Isola Margherita (all'aperto); l'avviso compare in
// "Da sapere", si apre, la Sentinella (Claude simulato) propone, si sceglie, si vede cosa cambia, si conferma,
// resta nello storico con "Ripensaci". Poi le prove: chiusura anticipata e bus 100E deviato. Nei due temi.
// Controlla anche che al servizio vadano solo i dati "quando serve" (niente alloggio, codici, chiavi).
// USO (da app/, dopo npm run build):  node e2e/fetta6.mjs [pixel|iphone]     immagini in /tmp/shots/avvisi/
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const DISP = process.argv[2] === 'iphone' ? 'iPhone 13' : 'Pixel 7';
const sigla = DISP === 'iPhone 13' ? 'iphone' : 'pixel';
const OUT = process.env.SCREEN || '/tmp/shots/avvisi'; fs.mkdirSync(OUT, { recursive: true });
const DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/';
const tipi = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (!u.startsWith(BASE)) { r.writeHead(404); return r.end(); }
  let f = path.join(DIST, u.slice(BASE.length)); if (u.endsWith('/')) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': tipi[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(0);
await new Promise((ok) => srv.on('listening', ok));
const URL = `http://localhost:${srv.address().port}${BASE}`;
const esiti = []; const ok = (nome, cond, info = '') => { esiti.push({ nome, ok: !!cond, info }); console.log(`${cond ? '✓' : '✗'} ${nome}${cond ? '' : ' · ' + info}`); };
const dati = await import(path.resolve('e2e/avvisi-dati.mjs'));

const b = await chromium.launch();
const ctx = await b.newContext({ ...devices[DISP], deviceScaleFactor: 1, timezoneId: 'Europe/Rome', locale: 'it-IT', serviceWorkers: 'block' });
await ctx.route(/api\.anthropic\.com|googleapis\.com/, (r) => r.abort());
await ctx.route('https://api.open-meteo.com/**', (route) => {
  const time = [], t = [], p = [], c = [];
  for (const d of ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']) for (let h = 0; h < 24; h++) {
    time.push(`${d}T${String(h).padStart(2, '0')}:00`); t.push(2); const piove = d === '2026-12-17' && h >= 13 && h <= 18; p.push(piove ? 80 : 5); c.push(piove ? 63 : 1);
  }
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ hourly: { time, temperature_2m: t, precipitation_probability: p, weather_code: c } }) });
});
// il servizio, simulato: un evento di pioggia per giovedì sulla passeggiata all'aperto
const registrati = [];
const evento = { seq: 7, creato: '2026-12-16T20:10:00Z', chiave: 'pioggia:2026-12-17:b4', tipo: 'pioggia', titolo: 'Giovedì piove proprio durante la passeggiata', testo: 'Giovedì 17 la probabilità di pioggia è dell\'80% tra le 13 e le 19. Nel piano c\'è l\'Isola Margherita, che è all\'aperto.', data: '2026-12-17', tocca: ['b4'], fonte: 'Open-Meteo', previsione: '2026-12-16T20:00:00Z' };
await ctx.route(`${dati.SERVIZIO_FINTO}/**`, async (route) => {
  const q = route.request(); const u = q.url();
  const json = (o) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
  if (/\/eventi/.test(u)) return json(/dopo=0/.test(u) ? { eventi: [evento], ultimo: 7 } : { eventi: [], ultimo: 7 });
  if (/\/sentinella/.test(u)) { registrati.push(q.postData()); const d = JSON.parse(q.postData()); return json({ luoghi: d.luoghi.length, trasferimenti: d.trasferimenti.length, voli: d.voli.length }); }
  if (/\/cambi\?/.test(u)) return json({ cambi: [], ultimo: 0, altri: false });
  if (/\/cambi\//.test(u)) return json({ seq: 1 });
  return json({ servizio: 'viaggio', versione: 1, notifiche: 'attive' });
});
const p = await ctx.newPage();
const errori = [];
p.on('pageerror', (e) => errori.push('JS ' + e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU|openfreemap|ERR_FAILED|Failed to load resource|Failed to fetch|net::/.test(m.text())) errori.push('console ' + m.text()); });
const pausa = (ms = 300) => p.waitForTimeout(ms);
const foto = (n, full = false) => p.screenshot({ path: `${OUT}/${sigla}-${n}.png`, fullPage: full });
const testo = (sel = 'body') => p.textContent(sel);
const vai = async (h, ms = 900) => { await p.evaluate((h) => { location.hash = h; }, h); await pausa(ms); };
const tema = async (t) => { await p.evaluate(async (t) => {
  const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); });
  const imp = await new Promise((ok) => { const q = db.transaction('impostazioni').objectStore('impostazioni').get('principali'); q.onsuccess = () => ok(q.result ?? {}); });
  await new Promise((ok) => { const tx = db.transaction('impostazioni', 'readwrite'); tx.objectStore('impostazioni').put({ ...imp, tema: t }, 'principali'); tx.oncomplete = ok; });
  db.close();
}, t); await p.reload({ waitUntil: 'networkidle' }); await pausa(900); };

try {
  await p.goto(URL, { waitUntil: 'networkidle' });
  await dati.default({ page: p, URL }, { collegato: true });
  await pausa(3000); // controlli all'apertura: eventi dal servizio, dati della Sentinella
  // ---- registrazione "quando serve"
  ok('dati inviati alla Sentinella dopo l\'apertura', registrati.length >= 1, String(registrati.length));
  const reg = registrati[0] ?? '';
  ok('alla Sentinella: luoghi con coordinate e all\'aperto, voli, città', /Isola Margherita/.test(reg) && /"allAperto":true/.test(reg) && /FR4518/.test(reg) && /Budapest/.test(reg));
  ok('alla Sentinella NON vanno alloggio, codici, nomi, chiavi', !/Dob|K7QX2M|5521907|Rossini|sk-ant|AIza/.test(reg));

  for (const [t, nome] of [['chiaro', 'A'], ['notte', 'B']]) {
    await tema(t);
    // ---- Adesso: "Da sapere" con l'avviso della Sentinella (al massimo due)
    await vai('#/adesso', 1200);
    const da = await testo('.nv .pg');
    ok(`${t}: in Adesso "Da sapere" ci sono gli avvisi della Sentinella`, t === 'chiaro' ? /Giovedì piove proprio durante la passeggiata/.test(da) : /Tutti gli avvisi/.test(da) && /Decidi/.test(da), da.slice(0, 300));
    ok(`${t}: "Da sapere" ha al massimo due avvisi`, (await p.locator('.nv .pg .avv').count()) <= 2);
    await p.locator('.nv .pg .sec:has-text("Da sapere")').scrollIntoViewIfNeeded();
    await foto(`${nome}-1-adesso-da-sapere`);
    if (t === 'chiaro') {
      await p.click('a.avv.sv-da'); await pausa(1500);
      ok('avviso: cosa è successo, fonte e ora', /Open-Meteo · letto alle/.test(await testo()) && /80%/.test(await testo()));
      ok('avviso: tappe toccate con l\'Isola Margherita evidenziata', /Isola Margherita/.test(await testo('.tocca')) && (await p.locator('.tc.hit').count()) === 1);
      ok('aprire l\'avviso non chiama Claude: prima cosa è successo, poi "Proponete cosa fare"', (await p.locator('.op').count()) === 0 && (await p.locator('button:has-text("Proponete cosa fare")').count()) === 1);
      await foto(`${nome}-2a-prima-delle-proposte`);
      await p.click('button:has-text("Proponete cosa fare")');
      await p.waitForSelector('.op', { timeout: 8000 });
      const n = await p.locator('.op').count();
      ok(`avviso: ${n} proposte, una sola consigliata`, n >= 2 && n <= 3 && (await p.locator('.op .rec').count()) === 1);
      ok('proposta consigliata: scambio con un giorno sereno e un luogo al chiuso', /Scambia Isola Margherita con/.test(await testo('.op.on')) && /Museo Nazionale/.test(await testo('.op.on')));
      await foto(`${nome}-2-dettaglio`);
      await foto(`${nome}-2-dettaglio-intero`, true);
      // testo libero
      await p.fill('input[aria-label="Altro? Scrivete cosa preferite"]', 'Preferiamo restare nello stesso giorno');
      await p.press('input[aria-label="Altro? Scrivete cosa preferite"]', 'Enter');
      await p.waitForSelector('.op', { timeout: 8000 }); await pausa(300);
      ok('testo libero: la Sentinella risponde tenendone conto', /Avete scritto «Preferiamo restare nello stesso giorno»/.test(await testo('.ragion')));
      await p.locator('.op').first().click(); await pausa(200);
      await p.click('text=Vedi cosa cambia'); await pausa(500);
      const cc = await testo('.sheet');
      ok('cosa cambia: Isola Margherita esce da giovedì ed entra un altro giorno', /Isola Margherita/.test(cc) && (await p.locator('.sheet .dr s').count()) >= 1, cc.slice(0, 200));
      await foto(`${nome}-3-cosa-cambia`);
      await p.click('.sheet >> text=Conferma'); await pausa(1200);
      ok('dopo la conferma: lista con lo storico "Risolti"', /Risolti/.test(await testo()) && /Deciso: Scambia Isola Margherita/.test(await testo()));
      const piano = await p.evaluate(async () => { const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); }); const v = await new Promise((ok) => { const q = db.transaction('piano').objectStore('piano').get('corrente'); q.onsuccess = () => ok(q.result); }); db.close(); return v; });
      const g17 = piano.giorni.find((g) => g.data === '2026-12-17');
      ok('il piano è cambiato come mostrato (giovedì senza Isola, con il Museo)', !g17.voci.some((v) => v.luogoId === 'isola') && g17.voci.some((v) => v.luogoId === 'mus'));
      await foto(`${nome}-4-storico`);
      await p.click('a.av.ris'); await pausa(800);
      ok('storico: "Deciso da voi" con "Ripensaci"', /Deciso da voi/.test(await testo()) && (await p.locator('text=Ripensaci').count()) === 1);
      await foto(`${nome}-5-deciso`);
      await p.click('text=Ripensaci'); await pausa(1500);
      ok('Ripensaci: tornano le proposte', (await p.locator('.op').count()) >= 2);
      await p.click('text=Decido dopo'); await pausa(800);
      // ---- le prove: chiusura anticipata e bus 100E deviato
      await p.click('.u-prova summary'); await pausa(200); // la prova ora è una riga richiudibile (design1)
      await p.click('.dsim >> text=Chiusura anticipata'); await pausa(500);
      await p.click('.dsim >> text=Bus 100E deviato'); await pausa(500);
      ok('prove: arrivano chiusura anticipata e bus 100E deviato', /chiude alle/.test(await testo()) && /Bus 100E deviato/.test(await testo()));
      await p.locator('a.av', { hasText: 'Bus 100E' }).click(); await pausa(800);
      await p.click('button:has-text("Proponete cosa fare")');
      await p.waitForSelector('.op', { timeout: 8000 });
      ok('bus deviato: "Uscite 20 minuti prima" o taxi', /Uscite 20 minuti prima/.test(await testo()) && /Taxi/.test(await testo()));
      await foto(`${nome}-6-bus`);
      await vai('#/adesso/avvisi');
    }
    await vai('#/adesso/avvisi', 1000);
    await foto(`${nome}-7-lista`);
    await p.locator('a.av', { hasText: 'chiude alle' }).first().click(); await pausa(800);
    if (await p.locator('button:has-text("Proponete cosa fare")').count()) await p.click('button:has-text("Proponete cosa fare")');
    await p.waitForSelector('.op', { timeout: 8000 }).catch(() => {});
    ok(`${t}: chiusura anticipata con proposte`, /Anticipa/.test(await testo()) || /Sposta a/.test(await testo()));
    await foto(`${nome}-8-chiusura`);
    await vai('#/adesso/avvisi/impostazioni', 900);
    ok(`${t}: impostazioni degli avvisi con "Attiva le notifiche" spiegato`, /Attiva le notifiche/.test(await testo()) && /iOS 16\.4/.test(await testo()));
    await foto(`${nome}-9-impostazioni`, true);
    // tocchi >= 44 px
    const piccoli = await p.evaluate(() => [...document.querySelectorAll('.sv button, .sv a')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && (r.height < 40 || r.width < 40); }).map((e) => e.textContent.trim().slice(0, 20)));
    ok(`${t}: tocchi grandi abbastanza`, !piccoli.length, piccoli.join(', '));
  }
  ok('nessun errore JS', !errori.length, errori.join(' | '));
} catch (e) {
  ok('esecuzione senza eccezioni', false, e.stack);
  await foto('errore').catch(() => {});
} finally { await b.close(); srv.close(); }
const falliti = esiti.filter((e) => !e.ok);
console.log(`\n${esiti.length - falliti.length}/${esiti.length} controlli superati. Immagini in ${OUT}`);
process.exit(falliti.length ? 1 : 0);
