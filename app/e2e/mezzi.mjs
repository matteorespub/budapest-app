// Claude simulato: senza chiave l'app risponde con le risposte registrate, senza chiamare Anthropic e senza spendere.
// Prova: interruttore in Impostazioni (due temi), lettura di carte d'imbarco, PDF e mail (e2e/documenti/),
// Prepara da Raccogli a Proponi, etichetta "simulato", spesa zero, interruttore con una chiave.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/'; const PORTA = 8192;
const OUT = process.env.SCREEN || '/tmp/shots/mezzi'; fs.mkdirSync(OUT, { recursive: true });
const tipi = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (!u.startsWith(BASE)) { r.writeHead(404); return r.end(); }
  let f = path.join(DIST, u.slice(BASE.length)); if (u.endsWith('/')) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': tipi[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(PORTA);
const URL = `http://localhost:${PORTA}${BASE}`;
const esiti = []; const ok = (nome, cond, info = '') => esiti.push({ nome, ok: !!cond, info });

const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, timezoneId: 'Europe/Rome', locale: 'it-IT' });
const chiamate = [];
await ctx.route('https://api.anthropic.com/**', (route) => { chiamate.push(route.request().url()); return route.abort(); });
await ctx.route('https://places.googleapis.com/**', (route) => { chiamate.push(route.request().url()); return route.abort(); });
await ctx.route('https://nominatim.openstreetmap.org/**', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '[]' })); // OpenStreetMap: nessun risultato, resta la via nota
await ctx.route('https://api.open-meteo.com/**', (route) => {
  const time = [], t = [], p = [], c = [];
  for (const d of ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']) for (let h = 0; h < 24; h++) {
    time.push(`${d}T${String(h).padStart(2, '0')}:00`); t.push(-1 + Math.sin(h / 4) * 4);
    const piove = d === '2026-12-17' && h >= 13 && h <= 19; p.push(piove ? 85 : 5); c.push(piove ? 63 : 3);
  }
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ hourly: { time, temperature_2m: t, precipitation_probability: p, weather_code: c } }) });
});
const LL = { 'Terminal 2': [47.4334, 19.2616], 'Deák Ferenc tér': [47.4975, 19.0544], 'Blaha Lujza tér': [47.4966, 19.0703], 'Kőbánya-Kispest': [47.4627, 19.1492], 'Corvin-negyed': [47.4857, 19.0732] };
const loc = (n) => ({ latLng: { latitude: LL[n][0], longitude: LL[n][1] } });
const passoMezzo = (linea, tipo, da, a, parte, arriva, fermate = 5) => ({ travelMode: 'TRANSIT', staticDuration: '600s', transitDetails: { stopDetails: { departureStop: { name: da, location: loc(da) }, arrivalStop: { name: a, location: loc(a) }, departureTime: parte, arrivalTime: arriva }, headsign: 'Deák Ferenc tér', stopCount: fermate, headway: '600s', transitLine: { nameShort: linea, vehicle: { type: tipo } } } });
const piedi = (s, m) => ({ travelMode: 'WALK', staticDuration: `${s}s`, distanceMeters: m, navigationInstruction: { instructions: `Cammina per ${m} metri` } });
const rotte = [
  { duration: '3000s', legs: [{ steps: [piedi(180, 200), passoMezzo('100E', 'BUS', 'Terminal 2', 'Deák Ferenc tér', '2026-12-15T16:43:00Z', '2026-12-15T17:20:00Z', 3), piedi(180, 200), passoMezzo('M2', 'SUBWAY', 'Deák Ferenc tér', 'Blaha Lujza tér', '2026-12-15T17:27:00Z', '2026-12-15T17:31:00Z', 2), piedi(300, 400)] }] },
  { duration: '3600s', legs: [{ steps: [piedi(120, 150), passoMezzo('200E', 'BUS', 'Terminal 2', 'Kőbánya-Kispest', '2026-12-15T16:50:00Z', '2026-12-15T17:12:00Z', 12), passoMezzo('M3', 'SUBWAY', 'Kőbánya-Kispest', 'Corvin-negyed', '2026-12-15T17:18:00Z', '2026-12-15T17:33:00Z', 8), passoMezzo('4', 'TRAM', 'Corvin-negyed', 'Blaha Lujza tér', '2026-12-15T17:38:00Z', '2026-12-15T17:43:00Z', 2), piedi(240, 300)] }] },
];
await ctx.route('https://routes.googleapis.com/**', (route) => { const b = JSON.parse(route.request().postData() || '{}'); return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(b.travelMode === 'TRANSIT' && b.computeAlternativeRoutes ? { routes: rotte } : { routes: [{ duration: '2400s', distanceMeters: 24000 }] }) }); });
const p = await ctx.newPage();
await p.clock.install({ time: new Date('2026-12-14T15:00:00Z') });
const errori = [];
p.on('pageerror', (e) => errori.push('JS ' + e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU|tiles\.openfreemap|ERR_FAILED/.test(m.text())) errori.push('console ' + m.text()); });
const foto = (n, full = true) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: full });
const pausa = (ms = 250) => p.waitForTimeout(ms);
const testo = () => p.textContent('body');
const spese = () => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => { const q = r.result.transaction('spese').objectStore('spese').getAll(); q.onsuccess = () => ok(q.result); }; }));

try {
await p.goto(URL, { waitUntil: 'networkidle' });
await p.evaluate(async () => {
  localStorage.setItem('simulato-attesa', '60');
  const db = await new Promise((ok, ko) => { const r = indexedDB.open('viaggio', 3); r.onsuccess = () => ok(r.result); r.onerror = ko; });
  const put = (s, v, k) => new Promise((ok, ko) => { const tx = db.transaction(s, 'readwrite'); k ? tx.objectStore(s).put(v, k) : tx.objectStore(s).put(v); tx.oncomplete = ok; tx.onerror = ko; });
  await put('impostazioni', { tema: 'chiaro', livello: 'bilanciato', tettoMeseDollari: 20, chiaveGoogle: 'AIza-prova', cambio: { ftPerEuro: 390, data: '2026-12-14', fonte: 'prova' } }, 'principali');
  await put('viaggio', { id: 'v1', destinazione: 'budapest', dal: '2026-12-15', al: '2026-12-20', persone: 2, alloggio: { nome: 'Appartamento di prova', lat: 47.4960, lng: 19.0700, confermata: true }, stato: 'pronto', creato: '2026-12-14' }, 'corrente');
  await put('prenotazioni', { id: 'p1', tipo: 'volo', titolo: 'Volo Bari › Budapest', compagnia: 'Ryanair', numero: 'FR 5191', partenza: { luogo: 'Bari', codice: 'BRI', data: '2026-12-15', ora: '15:40', fuso: 'Europe/Rome' }, arrivo: { luogo: 'Budapest', codice: 'BUD', data: '2026-12-15', ora: '17:10', fuso: 'Europe/Budapest' }, alloggio: null, ospiti: 2, codice: null, passeggeri: [], prezzo: null, incerto: [], fonte: 'foto', confermata: true });
});
await p.goto(URL + '#/crea/3'); await p.reload({ waitUntil: 'networkidle' }); await pausa(600);
await p.click('button:has-text("Corse dei mezzi")'); await p.waitForSelector('.mz-sol', { timeout: 8000 }); await pausa(300);
ok('due corse con linee e orari', (await p.locator('.mz-sol').count()) === 2 && (await testo()).includes('17:40 → 18:36'), (await p.locator('.mz').textContent()).slice(0, 300));
ok('la prima è aperta con i passi', (await p.locator('.mz-passi li').count()) >= 4 && (await testo()).includes('scendete a Deák Ferenc tér'));
ok('mappa della corsa con le fermate', (await p.locator('.mz-sol.on .mz-mappa .mappa').count()) === 1);
await p.click('.mz-sol.on .mz-ind-t >> nth=0'); await pausa(150);
ok('indicazioni a piedi apribili', (await p.locator('.mz-sol.on .mz-ind li').count()) >= 1 && (await p.locator('.mz-sol.on .mz-ind').first().textContent()).includes('Cammina per 200 metri'));
await pausa(1500);
ok('biglietto del 100E con prezzo in fiorini ed euro', await p.locator('.mz-sol.on .mz-big').textContent().then((x) => x.includes('Biglietto del bus 100E') && x.includes('2.500 Ft') && x.includes('€') && x.includes('BKK')));
await foto('corse');
await p.click('.mz-sol >> nth=1 >> .mz-testa'); await pausa(200);
ok('si apre la seconda', (await p.locator('.mz-sol.on').count()) === 1 && (await p.locator('.mz-sol.on').textContent()).includes('200E'));
ok('200E + M3 + tram: biglietto 90 minuti', (await p.locator('.mz-sol.on .mz-big').textContent()).includes('Biglietto 90 minuti'));
await p.click('button:has-text("Controlla online")'); await p.waitForSelector('.mz-ver [role=status]', { timeout: 8000 });
ok('verifica online con fonte', (await p.locator('.mz-ver').textContent()).includes('Controllo online') && (await p.locator('.mz-ver a').count()) >= 1);
await foto('verifica');
await p.click('.mz-sol >> nth=0 >> .mz-testa'); await pausa(200);
await p.click('button:has-text("Scegli questa corsa")'); await pausa(600);
const t = await testo();
ok('corsa scelta entra nel viaggio, con arrivo all\'alloggio alle 18:36', t.includes('Con i mezzi, corsa scelta') && t.includes('18:36'), t.slice(0, 900));
await foto('dopo');
ok('niente scorrimento orizzontale', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
} catch (e) { ok('INTERROTTO: ' + e.message.split('\n')[0], false); await foto('errore'); }
ok('nessun errore JavaScript', !errori.length, errori.join(' | '));
for (const x of esiti) console.log(`${x.ok ? '✓' : '✗'} ${x.nome}${!x.ok && x.info ? ' — ' + x.info : ''}`);
console.log('errori:', JSON.stringify(errori));
await b.close(); srv.close();
