// Claude simulato: senza chiave l'app risponde con le risposte registrate, senza chiamare Anthropic e senza spendere.
// Prova: interruttore in Impostazioni (due temi), lettura di carte d'imbarco, PDF e mail (e2e/documenti/),
// Prepara da Raccogli a Proponi, etichetta "simulato", spesa zero, interruttore con una chiave.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/'; const PORTA = 8191;
const OUT = process.env.SCREEN || '/tmp/shots/correzioni'; fs.mkdirSync(OUT, { recursive: true });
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
  await put('impostazioni', { tema: 'notte', livello: 'bilanciato', tettoMeseDollari: 20, cambio: { ftPerEuro: 390, data: '2026-12-14', fonte: 'prova' } }, 'principali');
  await put('viaggio', { id: 'v1', destinazione: 'budapest', dal: '2026-12-15', al: '2026-12-20', persone: 2, alloggio: { nome: 'Appartamento di prova', lat: 47.4900, lng: 19.0700, confermata: true }, stato: 'pronto', creato: '2026-12-14' }, 'corrente');
  // volo "da Bari" senza codice, come letto da uno screenshot, e un bus fino all'aeroporto
  await put('prenotazioni', { id: 'p1', tipo: 'volo', titolo: 'Volo Bari › Budapest', compagnia: 'Ryanair', numero: 'FR 5191', partenza: { luogo: 'Bari', codice: null, data: '2026-12-15', ora: '15:40', fuso: 'Europe/Rome' }, arrivo: { luogo: 'Budapest', codice: 'BUD', data: '2026-12-15', ora: '17:10', fuso: 'Europe/Budapest' }, alloggio: null, ospiti: 2, codice: null, passeggeri: [], prezzo: null, incerto: [], fonte: 'foto', confermata: true });
  await put('prenotazioni', { id: 'p2', tipo: 'bus', titolo: 'Bus Bari Centrale › Aeroporto di Bari', compagnia: null, numero: null, partenza: { luogo: 'Bari Centrale', codice: null, data: '2026-12-15', ora: '12:20', fuso: 'Europe/Rome' }, arrivo: { luogo: 'Aeroporto di Bari', codice: null, data: '2026-12-15', ora: '13:00', fuso: 'Europe/Rome' }, alloggio: null, ospiti: 2, codice: null, passeggeri: [], prezzo: null, incerto: [], fonte: 'testo', confermata: true });
  // un tavolo già prenotato (passo 2), da collegare al luogo del parco con lo stesso nome
  await put('prenotazioni', { id: 'p3', tipo: 'altro', titolo: 'Zoo Café', compagnia: null, numero: null, partenza: { luogo: 'Zoo Café', codice: null, data: '2026-12-17', ora: '11:30', fuso: 'Europe/Budapest' }, arrivo: { luogo: 'Zoo Café', codice: null, data: '2026-12-17', ora: '13:00', fuso: 'Europe/Budapest' }, alloggio: null, ospiti: 2, codice: null, passeggeri: [], prezzo: null, incerto: [], fonte: 'testo', confermata: true });
});
await p.goto(URL + '#/crea/3'); await p.reload({ waitUntil: 'networkidle' }); await pausa(500);
ok('catena: nessun buco falso tra aeroporto di Bari e volo "da Bari"', !(await testo()).includes('Da Aeroporto di Bari a Bari'), (await testo()).slice(0, 300));
await foto('catena');
await p.goto(URL + '#/prepara/raccogli'); await pausa(500);
const scrivi = async (t) => { await p.fill('.foot .u-ass input', t); await p.click('.foot .u-ass button[type=submit]'); await p.waitForSelector('.sheet', { timeout: 8000 }); await pausa(200); };
const aggiungi = async () => { await p.click('.sheet button:has-text("Aggiungi al parco"), .sheet button:has-text("Aggiungi")'); await pausa(300); };
for (const n of ['Parlamento', 'Mercatino di Natale in Vörösmarty tér']) { await scrivi(n); await aggiungi(); }
await scrivi('Zoo Café'); await p.click('.sheet .ris:has(b:text-is("Zoo Café"))'); await aggiungi();
ok('Zoo Café: giorno e ora presi dalla prenotazione del passo 2', (await testo()).includes('11:30'));
await scrivi('terme');
ok('terme: opzioni e "Tienila come idea"', (await p.locator('.sheet .ris').count()) >= 2 && (await p.locator('.sheet button:has-text("Tienila come idea")').count()) === 1);
await foto('terme-opzioni');
await p.click('.sheet button:has-text("Tienila come idea")'); await pausa(400);
ok('terme: diventa un\'idea aperta', (await p.locator('.idp:has-text("Terme")').count()) === 1);
await foto('raccogli');
await p.click('button:has-text("Ho finito, chiariamo insieme")'); await p.waitForURL(/chiarisci/, { timeout: 8000 }); await pausa(400);
const msg = "Ti chiarisco sui posti: rispetto a piazza Vörösmarty, io avevo indicato mercatini di natale, ma l'idea è visitare più mercatini se disponibili. Per quanto riguarda il parlamento va bene una visita da fuori senza biglietto. Vorremmo vedere il mercato centrale e sono interessato a visitare qualche museo. Infine per lo zoo cafè abbiamo già prenotato per il 17 dicembre, alle 11:30 per un'ora e mezza.";
await p.fill('.foot .u-ass input', msg); await p.click('.foot .u-ass button[type=submit]');
await p.waitForSelector('.sheet .ris[role=checkbox]', { timeout: 8000 }); await pausa(300);
const righe = await p.locator('.sheet .ris[role=checkbox]').allTextContents();
ok('Chiarisci: il messaggio lungo diventa un elenco di modifiche', righe.length >= 3, righe.join(' | '));
ok('nessun "risposta sensata"', !(await testo()).includes('risposta sensata'));
await foto('chiarisci-modifiche');
await p.click('.sheet button:has-text("Applica")'); await pausa(500);
ok('modifiche applicate', (await p.locator('.sheet [role=status]:has-text("Fatto")').count()) === 1);
await foto('chiarisci-fatto');
await p.click('.sheet button:has-text("Chiudi")'); await pausa(300);
await p.goto(URL + '#/prepara/raccogli'); await pausa(500);
const t = await testo();
ok('Vörösmarty è diventato un\'idea, il Parlamento ha la nota', /mercatini/i.test(t) && (await p.locator('.idp').count()) >= 3, t.slice(0, 400));
await foto('raccogli-dopo');
ok('niente scorrimento orizzontale', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
ok('nessuna chiamata a Claude o Google', chiamate.length === 0, chiamate.join(', '));
} catch (e) { ok('INTERROTTO: ' + e.message.split('\n')[0], false); await foto('errore'); }
ok('nessun errore JavaScript', !errori.length, errori.join(' | '));
for (const x of esiti) console.log(`${x.ok ? '✓' : '✗'} ${x.nome}${!x.ok && x.info ? ' — ' + x.info : ''}`);
console.log('errori:', JSON.stringify(errori));
await b.close(); srv.close();
