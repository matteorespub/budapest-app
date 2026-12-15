// Fetta 1 rifatta dal prototipo: benvenuto, creazione del viaggio, prenotazioni da foto (Claude simulato), alloggio senza link,
// logistica dalla porta di casa all'alloggio, chiave, cartolina e Home prima della partenza. Nessuna chiamata reale.
// Prove d'uso: "Due carte d'imbarco" (PNG veri di e2e/documenti), "Alloggio senza link", "Da casa all'alloggio", "Senza Google".
// Uso (dopo npm run build):  node e2e/fetta1.mjs pixel   (con chiave Google finta: Places e Routes simulati)
//                            node e2e/fetta1.mjs iphone  (SENZA Google e senza OpenStreetMap: stime dichiarate)
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const DISP = process.argv[2] === 'iphone' ? 'iphone' : 'pixel';
const CON_GOOGLE = DISP === 'pixel';
const DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/'; const PORTA = 8132 + (DISP === 'iphone' ? 1 : 0);
const OUT = process.env.SCREEN || '/tmp/shots/viaggio'; fs.mkdirSync(OUT, { recursive: true });
const DOC = path.resolve('e2e/documenti');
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
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };

const b = await chromium.launch();
const ctx = await b.newContext({ ...(DISP === 'iphone' ? devices['iPhone 13'] : devices['Pixel 7']), deviceScaleFactor: 1, timezoneId: 'Europe/Rome', locale: 'it-IT' });
const anthropic = [], google = [], osm = [];
await ctx.route('https://api.anthropic.com/**', (r) => { anthropic.push(r.request().url()); return r.abort(); });
await ctx.route('https://nominatim.openstreetmap.org/**', (r) => {
  osm.push(r.request().url());
  if (!CON_GOOGLE) return r.abort(); // "Senza Google": anche OpenStreetMap irraggiungibile, resta la via nota
  return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '[]' });
});
await ctx.route('https://places.googleapis.com/**', (r) => {
  google.push('places ' + (r.request().postData() || ''));
  return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ places: [{ id: 'g1', displayName: { text: 'Dob Apartman' }, formattedAddress: 'Budapest, Dob u. 61, 1074 Ungheria', location: { latitude: 47.50035, longitude: 19.06893 }, types: ['lodging'] }] }) });
});
await ctx.route('https://routes.googleapis.com/**', (r) => {
  const c = JSON.parse(r.request().postData() || '{}'); google.push('routes ' + c.travelMode);
  const route = c.travelMode === 'TRANSIT'
    ? { duration: '3120s', distanceMeters: 21000, legs: [{ steps: [{ travelMode: 'TRANSIT', transitDetails: { transitLine: { nameShort: '100E' } } }, { travelMode: 'TRANSIT', transitDetails: { transitLine: { nameShort: 'M2' } } }] }] }
    : { duration: '1860s', distanceMeters: 20500 };
  return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ routes: [route] }) });
});
await ctx.route('https://api.open-meteo.com/**', (r) => r.abort());
const p = await ctx.newPage();
await p.clock.install({ time: new Date('2026-12-14T15:00:00Z') }); // lunedì 14, 16:00 in Italia
const errori = [];
p.on('pageerror', (e) => errori.push('JS ' + e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errori.push('console ' + m.text()); });
const foto = async (n, intera = true) => { await p.evaluate(() => document.querySelectorAll('.nv-toast').forEach((e) => e.remove())); return p.screenshot({ path: `${OUT}/${DISP}-${n}.png`, fullPage: intera }); };
const pausa = (ms = 250) => p.waitForTimeout(ms);
const testo = () => p.evaluate(() => document.body.innerText);
const ordine = (t, parti) => { let i = -1; for (const x of parti) { const j = t.indexOf(x, i + 1); if (j < 0) return x; i = j; } return null; };

try {
await p.goto(URL, { waitUntil: 'networkidle' });
await p.evaluate(() => localStorage.setItem('simulato-attesa', '150'));
// tema chiaro fisso per la prima parte
await p.evaluate((cg) => new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => { const s = r.result.transaction('impostazioni', 'readwrite').objectStore('impostazioni'); const g = s.get('principali'); g.onsuccess = () => { s.put({ ...(g.result || { livello: 'bilanciato', tettoMeseDollari: 20, tettoGiornoEuro: 1, cambio: { ftPerEuro: 390, data: '2026-12-14', fonte: 'valore di esempio' } }), tema: 'chiaro', ...(cg ? { chiaveGoogle: 'AIza-chiave-finta-di-prova' } : {}) }, 'principali').onsuccess = ok; }; }; }), CON_GOOGLE);
await p.reload({ waitUntil: 'networkidle' }); await pausa(400);

// 1. benvenuto
ok('benvenuto: titolo del prototipo', (await testo()).includes('Il vostro viaggio, tutto in un posto.'));
ok('benvenuto: tre promesse', (await p.locator('.prom2 li').count()) === 3);
ok('benvenuto: foto generica caricata', await p.evaluate(() => { const i = document.querySelector('.ben img'); return !!i && i.complete && i.naturalWidth > 0 && i.src.includes('benvenuto'); }));
await foto('01-benvenuto', false);
await p.click('text=Unisciti a un viaggio'); await pausa();
ok('unisciti: inquadra il QR dell\'altro telefono o incolla il link (fetta 5)', (await testo()).includes('Inquadrate il codice') && (await testo()).includes('Telefoni'));
await foto('01b-unisciti', false);
await p.click('a[aria-label=Indietro]'); await pausa();

// 2. dove e quando
await p.click('text=Crea il viaggio'); await pausa();
ok('passo 1 di 5', (await testo()).includes('Nuovo viaggio · passo 1 di 5'));
await p.fill('#citta', 'Atlantide'); await pausa();
ok('città sconosciuta detta chiaramente', (await testo()).includes('Non conosco ancora questa città'));
await p.fill('#citta', 'budapest');
await p.fill('#dal', '2026-12-15'); await p.fill('#al', '2026-12-20'); await pausa();
const t1 = await testo();
ok('valuta e fuso', t1.includes('fiorino ungherese') && t1.includes("stesso fuso orario dell'Italia"));
ok('6 giorni, 5 notti · si parte domani', t1.includes('6 giorni, 5 notti · si parte domani'));
await foto('02-dove-quando', false);
await p.click('.u-piede button:has-text("Continua")'); await pausa(400);

// 3. prenotazioni: due carte d'imbarco dello stesso volo
ok('passo 2: cosa avete già prenotato', (await testo()).includes('Cosa avete già prenotato?'));
await foto('03-prenotazioni', false);
await p.click('button.fx:has-text("Voli")'); await pausa();
await p.setInputFiles('.sheet input[type=file][accept="image/*"]', path.join(DOC, 'carta-imbarco-1.png'));
await p.waitForSelector('.letto-blocco', { timeout: 15000 }); await pausa(200);
await p.setInputFiles('.sheet input[type=file][accept="image/*"]', path.join(DOC, 'carta-imbarco-2.png'));
await p.waitForFunction(() => document.querySelector('.sheet')?.innerText.includes('2 persone'), null, { timeout: 15000 });
const tv = await p.evaluate(() => document.querySelector('.sheet').innerText);
ok('due carte → un solo volo con due passeggeri', (await p.locator('.letto-blocco').count()) === 1 && tv.includes('2 persone'));
ok('codice e nomi coperti', !tv.includes('K7QX2M') && !tv.includes('ROSSINI') && (await p.locator('.lr.priv').count()) === 2);
ok('arrivo stimato dalla tratta, da confermare', tv.includes('20:15') && tv.includes('da confermare'));
await foto('04-conferma-campi', false);
await p.locator('.lr.priv .cop').last().click(); await pausa();
ok('il codice si vede toccando', (await p.evaluate(() => document.querySelector('.sheet').innerText)).includes('K7QX2M'));
await p.click('.sheet button:has-text("Confermo")'); await pausa(500);
ok('voli fatti: 2 passeggeri', (await testo()).includes('2 passeggeri'));
// treno dallo screenshot della mail
await p.click('button.fx:has-text("Treni")'); await pausa();
await p.setInputFiles('.sheet input[type=file][accept="image/*"]', path.join(DOC, 'mail-treno.png'));
await p.waitForSelector('.letto-blocco', { timeout: 15000 });
await p.click('.sheet button:has-text("Confermo")'); await pausa(500);

// 4. alloggio senza link
await p.click('button.fx:has-text("Alloggio")'); await pausa();
await p.fill('.sheet #incolla', 'Dob Apartman, Dob utca 61, Budapest');
await p.click('.sheet button:has-text("Cerca")');
await p.waitForSelector('.sheet .nmini .mappa', { timeout: 15000 }); await pausa(1500);
const ta = await p.evaluate(() => document.querySelector('.sheet').innerText);
ok('alloggio: posizione trovata e da confermare sulla mappa', ta.includes('È qui?') && (await p.isVisible('.sheet button:has-text("l\'alloggio è qui")')));
ok(CON_GOOGLE ? 'con Google: Places usato' : 'senza Google né OpenStreetMap: via nota, approssimata', CON_GOOGLE ? google.some((g) => g.startsWith('places')) : ta.includes('approssimata'));
ok("l'indirizzo è coperto", !ta.includes('Dob utca 61'));
await p.click('.sheet .lr:has-text("Check-in") .lr-b'); await p.fill('.sheet .lr-in', '15:00'); await p.keyboard.press('Enter');
await p.click('.sheet .lr:has-text("Check-out") .lr-b'); await p.fill('.sheet .lr-in', '10:00'); await p.keyboard.press('Enter'); await pausa();
await foto('05-alloggio', false);
await p.click('.sheet button:has-text("l\'alloggio è qui")'); await pausa(500);
ok('alloggio fatto', (await testo()).includes('check-in 15:00'));
await foto('03b-prenotazioni-fatte', false);
await p.click('.u-piede button:has-text("Continua")'); await pausa(600);

// 5. logistica: da casa all'alloggio
let tl = await testo();
const manca = ordine(tl, ['Uscite di casa', 'Treno Gioia del Colle → Bari Centrale', 'Da Bari Centrale a Aeroporto di Bari: manca', 'Volo Bari → Budapest', "Da scegliere: dall'aeroporto all'alloggio", 'Alloggio, ', '· ritorno', 'Manca il viaggio di ritorno']);
ok('catena in ordine con i buchi al loro posto', !manca, manca ?? '');
await p.click('.buco button:has-text("Aggiungi come ci arrivate")'); await pausa();
await p.click('.sheet button:has-text("Treno")');
await p.fill('.sheet input[aria-label="Ora di partenza"]', '15:20'); await p.fill('.sheet input[aria-label="Ora di arrivo"]', '15:42');
await p.click('.sheet button:has-text("Aggiungi")'); await pausa(500);
tl = await testo();
ok('buco riempito, margine prima del volo controllato', !tl.includes('Da Bari Centrale a Aeroporto di Bari: manca') && tl.includes('prima del volo: margine giusto'));
await p.click('[aria-label="Dall\'aeroporto all\'alloggio"] button:has-text("Bus 100E")'); await pausa(500);
tl = await testo();
if (CON_GOOGLE) ok('percorso vero aeroporto-alloggio da Google Routes', tl.includes('Google: 100E, poi M2') && google.some((g) => g === 'routes TRANSIT'));
else ok('senza Google: stima dichiarata', tl.includes('stima: circa') && tl.includes('stimati dalla distanza') && !google.length);
ok('arrivo in alloggio calcolato', /\n2[01]:\d\d\n/.test(tl) || tl.includes('Alloggio, '));
await foto('06-logistica');
await p.click('.u-piede button:has-text("Mettili nel piano")'); await pausa(400);

// 6. chiave e dati
const tk = await testo();
ok('chiave, livello, tre classi di dati', tk.includes('Chiave di Claude') && tk.includes("Livello dell'AI") && ['Sempre', 'Solo quando serve', 'Mai'].every((x) => tk.includes(x)));
await foto('07-chiave', false);
await p.click('.u-piede button:has-text("Continua senza chiave")'); await pausa(500);

// 7. cartolina
const tc = await testo();
ok('cartolina: si parte domani, primo passo il treno', /si parte domani/i.test(tc) && tc.includes('Il primo passo') && tc.includes('Treno Gioia del Colle → Bari Centrale'));
ok('foto della cartolina caricata', await p.evaluate(() => { const i = document.querySelector('.ncart img'); return !!i && i.complete && i.naturalWidth > 0; }));
await foto('08-cartolina', false);
await p.click('.u-piede button:has-text("Vai alla Home")'); await pausa(600);

// 8. Home prima della partenza
const th = await testo();
ok('Home: cartolina con conto alla rovescia', /si parte tra/i.test(th) && th.includes('Prima della partenza'));
ok('Home: il primo passo è il primo della catena', th.includes('Il primo passo') && th.includes('Treno Gioia del Colle → Bari Centrale'));
ok('Home: al massimo due avvisi', (await p.locator('.avv').count()) <= 2 && th.includes('Manca il viaggio di ritorno'));
ok('Home: accesso al viaggio completo', th.includes('Il viaggio completo') && th.includes("Da casa all'alloggio"));
ok('niente scorrimento orizzontale', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await foto('09-home');

// 9. tema notte: tutti i passi
// il tema si cambia da Impostazioni (sistema di design: niente tasto del tema nelle testate)
await p.goto(URL + '#/impostazioni'); await pausa(400); await p.click('[aria-label="Tema"] button:has-text("Notte")'); await pausa(300);
await p.goto(URL + '#/adesso'); await pausa(500);
await foto('09-home-notte');
for (const [n, nome] of [[1, '02-dove-quando'], [2, '03-prenotazioni'], [3, '06-logistica'], [4, '07-chiave'], [5, '08-cartolina']]) { await p.goto(URL + '#/crea/' + n); await pausa(500); await foto(nome + '-notte', n === 3); }
await p.goto(URL + '#/crea/2'); await pausa(300); await p.click('button.fx:has-text("Voli")'); await pausa(); await foto('04-conferma-campi-notte', false);

ok('nessuna chiamata a Claude vero', anthropic.length === 0, anthropic.join(' '));
if (!CON_GOOGLE) ok('nessuna chiamata a Google', google.length === 0, google.join(' '));
} catch (e) { esiti.push({ nome: 'INTERROTTO: ' + e.message.split('\n')[0], ok: false }); await foto('ERRORE'); }
console.log(`[${DISP}]\n` + esiti.map((e) => `${e.ok ? '✓' : '✗'} ${e.nome}${e.info ? ' (' + e.info + ')' : ''}`).join('\n'));
console.log('errori:', JSON.stringify(errori));
await b.close(); srv.close();
process.exit(esiti.every((e) => e.ok) && errori.length === 0 ? 0 : 1);
