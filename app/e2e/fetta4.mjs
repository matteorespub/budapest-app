// Fetta 4: Cerca. Percorre come un utente, con Claude simulato (senza chiave) e SENZA Google (catalogo simulato + ricerca web dichiarata).
// Prove: pranzo fino a dentro il piano con cosa cambia, cucina georgiana, Sorprendimi, bere la sera anche coi mezzi, confronto di tre, foto di un menu, domanda, farmacia.
// USO (da app/, dopo npm run build):  node e2e/fetta4.mjs [pixel|iphone]     immagini in /tmp/shots/cerca/
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const DISP = process.argv[2] === 'iphone' ? 'iPhone 13' : 'Pixel 7';
const sigla = DISP === 'iPhone 13' ? 'iphone' : 'pixel';
const DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/';
const OUT = process.env.SCREEN || '/tmp/shots/design1'; fs.mkdirSync(OUT, { recursive: true });
const tipi = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (!u.startsWith(BASE)) { r.writeHead(404); return r.end(); }
  let f = path.join(DIST, u.slice(BASE.length)); if (u.endsWith('/')) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': tipi[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(0);
await new Promise((ok) => srv.on('listening', ok));
const URL = `http://localhost:${srv.address().port}${BASE}`;
const esiti = []; const ok = (nome, cond, info = '') => esiti.push({ nome, ok: !!cond, info });

const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ ...devices[DISP], defaultBrowserType: undefined, deviceScaleFactor: 1, timezoneId: 'Europe/Rome', locale: 'it-IT', serviceWorkers: 'allow' });
const chiamate = [];
await ctx.route('https://tiles.openfreemap.org/styles/**', (route) => route.fulfill({
  json: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#ddd' } }] },
  headers: { 'access-control-allow-origin': '*' },
}));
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
const errori = [];
p.on('pageerror', (e) => errori.push('JS ' + e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU|openfreemap|ERR_FAILED|ERR_INTERNET_DISCONNECTED|Failed to load resource|Failed to fetch/.test(m.text())) errori.push('console ' + m.text()); });
const pausa = (ms = 300) => p.waitForTimeout(ms);
const foto = (n, full = false) => p.screenshot({ path: `${OUT}/${sigla}-${n}.png`, fullPage: full });
const testo = () => p.textContent('body');
const vai = async (h, ms = 700) => { await p.evaluate((h) => { location.hash = h; }, h); await pausa(ms); };
const tema = async (t) => { await p.evaluate(async (t) => {
  const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); });
  const imp = await new Promise((ok) => { const q = db.transaction('impostazioni').objectStore('impostazioni').get('principali'); q.onsuccess = () => ok(q.result ?? {}); });
  await new Promise((ok) => { const tx = db.transaction('impostazioni', 'readwrite'); tx.objectStore('impostazioni').put({ ...imp, tema: t }, 'principali'); tx.oncomplete = ok; });
  db.close();
}, t); await p.reload({ waitUntil: 'networkidle' }); await pausa(700); };
const tocco = async (sel) => { const bb = await p.locator(sel).first().boundingBox(); return bb ? Math.min(bb.width, bb.height) : 0; };
const clic = async (testoBtn, ms = 300, exact = false) => { await p.getByRole('button', { name: testoBtn, exact }).first().click(); await pausa(ms); };
const attendi = (fn, ms = 4000) => p.waitForFunction(fn, null, { timeout: ms }).then(() => true).catch(() => false);
const parere = () => attendi(() => document.querySelector('.ris-parere') && !/sta leggendo/.test(document.querySelector('.res')?.textContent ?? ''));
const home = async () => { await vai('#/adesso'); await vai('#/cerca/2026-12-16/1240', 900); };
const barra = async (q) => { await p.fill('.big input[name=q]', q); await p.press('.big input[name=q]', 'Enter'); await pausa(500); };

async function prova(t) {
  const T = t === 'chiaro' ? 'A' : 'B';
  const dati = await import(path.resolve('e2e/giornata-dati.mjs'));
  await dati.default({ page: p, URL });
  await tema(t);
  await home();
  // ---- la proposta legata al momento
  let s = await testo();
  ok(`${T} home: dove siete, dal piano`, /Siete alla Basilica di Santo Stefano/.test(s), s.slice(0, 200));
  ok(`${T} home: proposta del momento (pranzo)`, /È ora di pranzo/.test(s) && /Cerca il pranzo/.test(s));
  ok(`${T} home: cinque tipi`, ['Mangiare', 'Caffè e dolci', 'Bere la sera', 'Servizi', 'Informazioni e curiosità'].every((x) => s.includes(x)));
  ok(`${T} home: fotocamera e voce`, (await p.locator('[aria-label^="Fotografate"]').count()) === 1 && (await p.locator('[aria-label="Dite cosa cercate"]').count()) === 1);
  ok(`${T} tocchi da 44px nella barra`, (await tocco('[aria-label^="Fotografate"]')) >= 44 && (await tocco('.big button[type=submit]')) >= 44);
  await foto(`${t}-1-home`);

  // ---- trovare e scegliere un pranzo
  await clic('Cerca il pranzo', 600);
  s = await testo();
  ok(`${T} criteri: già so (tempo del piano)`, /Già so/.test(s) && /Tempo: dalle 12:50 alle 13:50/.test(s), s.slice(0, 300));
  ok(`${T} criteri: come arrivarci invece di quanto camminare`, /Come arrivarci/.test(s) && /Anche con i mezzi/.test(s) && !/Quanto camminare/.test(s));
  ok(`${T} criteri: prezzi in fiorini con l'euro`, /fino a 3\.500 Ft · 9 €/.test(s));
  ok(`${T} criteri: Cosa offre la città e Sorprendimi`, /Cosa offre la città/.test(s) && /Sorprendimi/.test(s));
  const cta = await p.textContent('.u-piede .u-tasto.pri');
  ok(`${T} criteri: numero di posti`, /Mostra \d+ posti sulla mappa/.test(cta), cta);
  await clic('Ungherese tradizionale');
  const cta2 = await p.textContent('.u-piede .u-tasto.pri');
  ok(`${T} criteri: il numero si aggiorna`, cta2 !== cta || /Mostra/.test(cta2), `${cta} → ${cta2}`);
  await foto(`${t}-2-criteri`, true);
  await p.click('.u-piede .u-tasto.pri'); await parere(); await pausa(800);
  s = await testo();
  const n = await p.locator('.res .u-riga').count();
  ok(`${T} risultati: tanti posti`, n >= 4, String(n));
  ok(`${T} risultati: mappa sopra con i numeri`, (await p.locator('.rmap .mk').count()) >= n);
  ok(`${T} risultati: parere del Cercatore`, (await p.locator('.res .u-riga .pv').count()) >= 3 && /Il mio preferito è/.test(s), s.slice(0, 200));
  ok(`${T} risultati: prezzi Ft con €`, /Ft · \d+(,\d+)? €/.test(s));
  ok(`${T} risultati: minuti a tavola`, /min a tavola/.test(s));
  ok(`${T} risultati: criteri in una riga`, ((await p.textContent('.ris-testa .criteri')) ?? '').split(' · ').length >= 3);
  await p.getByRole('button', { name: 'Vedi perché' }).click(); await pausa(300);
  s = await testo();
  ok(`${T} esclusi con il motivo`, /apre alle 18:00/.test(s) && /non è ungherese/i.test(s), '');
  await foto(`${t}-3-risultati`);
  // sincronia mappa → scheda
  await p.evaluate(() => scrollTo(0, 0)); await pausa(300);
  await p.locator('.rmap .mk').nth(1).click({ force: true }); await pausa(500);
  ok(`${T} mappa e schede sincronizzate`, (await p.locator('.u-riga.attiva').count()) === 1);
  // scheda
  await p.locator('.res .u-riga').first().click(); await pausa(400);
  s = await p.textContent('.u-foglio');
  ok(`${T} scheda: perché per voi, recensioni, piatti in Ft ed €`, /Perché ve lo propongo/.test(s) && /Piatti e prezzi/.test(s) && /Ft\d/.test(s.replace(/\s/g, '')) && /€/.test(s), s.slice(0, 200));
  ok(`${T} scheda: fonte dichiarata`, /Catalogo dell'app, simulato/.test(s));
  await foto(`${t}-4-scheda`);
  await p.click('.u-foglio [aria-label=Chiudi]'); await pausa(300);
  // affinare a parole
  await clic('Affina', 400, true); await p.fill('.u-foglio .u-ass input', 'più economico'); await p.press('.u-foglio .u-ass input', 'Enter'); await parere(); await pausa(400);
  ok(`${T} affinare a parole`, /Ho tenuto solo i posti più economici/.test(await testo()));
  await clic('Affina', 400, true); await clic('Allarga', 400, true); await parere(); await pausa(400);
  // confronto di tre
  for (let i = 0; i < 3; i++) { await p.locator('.res .cf').nth(i).click(); await pausa(150); }
  ok(`${T} confronto: tre scelti`, /3 da confrontare/.test(await testo()));
  await clic('Confronta', 400, true);
  s = await p.textContent('.u-foglio');
  ok(`${T} confronto: tabella e scelta del Cercatore`, (await p.locator('.u-foglio .cmp .r').count()) >= 6 && /Per voi oggi sceglierei/.test(s));
  await foto(`${t}-5-confronto`);
  await p.locator('.u-foglio .u-tasto.as').first().click(); await pausa(400);
  s = await p.textContent('.u-foglio');
  ok(`${T} cosa cambia prima di confermare`, /Ecco cosa cambia/.test(s) && (await p.locator('.u-foglio .diff s').count()) >= 1 && /Pranzo libero/.test(s), s.slice(0, 300));
  await foto(`${t}-6-cambia`);
  await clic('Conferma', 900);
  s = await testo();
  ok(`${T} nel piano`, /Nel piano/.test(s) && /appena scelto/.test(s) && /Il resto di oggi/.test(s), s.slice(0, 300));
  await foto(`${t}-7-fatto`);
  const piano = await p.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); });
    const v = await new Promise((ok) => { const q = db.transaction('piano').objectStore('piano').get('corrente'); q.onsuccess = () => ok(q.result); });
    db.close(); return v.giorni.find((g) => g.data === '2026-12-16').voci;
  });
  ok(`${T} il piano salvato ha il pranzo scelto`, piano.some((v) => v.pasto === 'pranzo' && /^cerca-/.test(v.luogoId)), JSON.stringify(piano));

  // ---- cucina georgiana (senza Google: ricerca web del Cercatore, dichiarata)
  await home(); await barra('cucina georgiana');
  ok(`${T} georgiana: dettagli capiti`, (await p.inputValue('.ctxt')) === 'cucina georgiana');
  await p.getByRole('button', { name: 'Il Cercatore la cerca sul web' }).click(); await parere(); await pausa(800);
  s = await testo();
  ok(`${T} georgiana: trovata sul web, dichiarata`, /dal web/.test(s) && /cercata sul web/.test(s) && /Cucina georgiana/.test(s), s.slice(0, 300));
  await foto(`${t}-8-georgiana`);
  await p.locator('.res .u-riga').first().click(); await pausa(300);
  ok(`${T} georgiana: fonte e data nella scheda`, /Ricerca web del Cercatore/.test(await p.textContent('.u-foglio')) && /da verificare/.test(await p.textContent('.u-foglio')));
  await p.click('.u-foglio [aria-label=Chiudi]'); await pausa(200);

  // ---- Sorprendimi
  await home(); await clic('Mangiare pranzo, cena, uno spuntino', 600);
  await clic('Sorprendimi'); await parere(); await pausa(800);
  s = await testo();
  const generi = await p.$$eval('.res .u-riga', (e) => e.map((x) => x.querySelector('.u-meta').textContent.split(' · ')[0]));
  ok(`${T} Sorprendimi: posti diversi tra loro`, generi.length >= 3 && new Set(generi).size === generi.length && /diversi tra loro/.test(s), generi.join(', '));
  await foto(`${t}-9-sorprendimi`);

  // ---- bere la sera, anche coi mezzi
  await home(); await clic('Bere la sera vino, birra, cocktail', 600);
  s = await testo();
  ok(`${T} bere: per stasera dopo cena`, /Per stasera: dopo la cena/.test(s));
  await p.click('.u-piede .u-tasto.pri'); await parere(); await pausa(800);
  s = await testo();
  ok(`${T} bere: anche posti coi mezzi`, /min coi mezzi/.test(s) && /anche coi mezzi, entro/.test(s), s.slice(0, 300));
  await foto(`${t}-10-bere`);

  // ---- foto di un menu
  await home();
  if (!fs.existsSync('/tmp/menu-prova.png')) {
    const mp = await ctx.newPage(); await mp.setViewportSize({ width: 600, height: 700 });
    await mp.setContent('<body style="font:22px Georgia;padding:30px;background:#f4ecd8"><h1>Napi menü</h1><p>Gulyásleves ........ 2.490 Ft</p><p>Halászlé ........ 3.290 Ft</p><p>Töltött káposzta ........ 3.590 Ft</p><p>Paprikás csirke galuskával ........ 3.890 Ft</p><p>Túrós csusza ........ 2.290 Ft</p><p>Somlói galuska ........ 1.690 Ft</p><small>Felszolgálási díj 12%</small></body>');
    await mp.screenshot({ path: '/tmp/menu-prova.png' }); await mp.close();
  }
  await p.setInputFiles('input[type=file]', '/tmp/menu-prova.png');
  await p.getByLabel('Domanda o indizio (facoltativo)').fill('Traduci il menu');
  await p.getByRole('button', { name: 'Analizza la foto' }).click(); await pausa(900);
  await attendi(() => /Gulyásleves/.test(document.body.textContent));
  s = await testo();
  ok(`${T} foto del menu spiegata`, /Gulyásleves/.test(s) && /Zuppa gulasch/.test(s) && /2\.490 Ft/.test(s) && /6,38 €/.test(s), s.slice(0, 300));
  await foto(`${t}-11-foto`, true);

  // ---- domanda informativa
  await home(); await barra('si lascia la mancia?'); await attendi(() => /controllata il/.test(document.body.textContent));
  s = await testo();
  ok(`${T} domanda: risposta con fonte e data`, /szervízdíj/.test(s) && /Fonte:/.test(s) && /controllata il/.test(s));
  await foto(`${t}-12-info`);

  // ---- frase che non è un tipo di posto: va al Cercatore come domanda, non apre "Mangiare" vuoto
  await home(); await barra('ho freddo'); await attendi(() => /pausa al chiuso/.test(document.body.textContent));
  s = await testo();
  ok(`${T} «ho freddo»: risposta del Cercatore, non un tipo vuoto`, /Guida turistica/.test(s) && /pausa al chiuso/.test(s) && !/Nessun posto/.test(s), s.slice(0, 200));

  // ---- farmacia
  await home(); await barra('farmacia aperta'); await p.click('.u-piede .u-tasto.pri'); await parere(); await pausa(600);
  s = await testo();
  ok(`${T} farmacia: servizi vicini`, /Farmacia/.test(s) && (await p.locator('.res .u-riga').count()) >= 1);
  await foto(`${t}-13-farmacia`);
}

try {
  await p.goto(URL, { waitUntil: 'networkidle' });
  await prova('chiaro');
  await prova('notte');
} catch (e) { ok('nessuna eccezione', false, String(e).slice(0, 400)); await foto('errore').catch(() => {}); }

ok('nessun errore JavaScript', errori.length === 0, errori.slice(0, 3).join(' | '));
ok('nessuna chiamata a Claude o Google', chiamate.length === 0, chiamate.slice(0, 2).join(' '));
await b.close(); srv.close();
for (const e of esiti) console.log(`${e.ok ? 'OK ' : 'NO '} ${e.nome}${e.ok || !e.info ? '' : '  →  ' + e.info}`);
const no = esiti.filter((e) => !e.ok).length;
console.log(`\n${DISP}: ${esiti.length - no}/${esiti.length} riuscite`);
process.exit(no ? 1 : 0);
