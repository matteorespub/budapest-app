// Fetta 3: la giornata (Adesso durante il viaggio), Strumenti, Impostazioni, offline di base.
// Percorre come un utente, con Claude simulato (senza chiave), SENZA Google (stime dichiarate), meteo e cambio simulati.
// USO (da app/, dopo npm run build):  node e2e/fetta3.mjs [pixel|iphone]     immagini in /tmp/shots/giornata/
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const DISP = process.argv[2] === 'iphone' ? 'iPhone 13' : 'Pixel 7';
const sigla = DISP === 'iPhone 13' ? 'iphone' : 'pixel';
const DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/';
const OUT = process.env.SCREEN || '/tmp/shots/giornata'; fs.mkdirSync(OUT, { recursive: true });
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

const b = await chromium.launch();
const ctx = await b.newContext({ ...devices[DISP], defaultBrowserType: undefined, deviceScaleFactor: 1, timezoneId: 'Europe/Rome', locale: 'it-IT', serviceWorkers: 'allow' });
const chiamate = [];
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

try {
  await p.goto(URL, { waitUntil: 'networkidle' });
  const dati = await import(path.resolve('e2e/giornata-dati.mjs'));
  await dati.default({ page: p, URL });

  // ---- prima della partenza: la Home resta quella della fetta 1, con il selettore di prova (anteprima)
  await vai('#/adesso');
  ok('prima della partenza: Home con cartolina e selettore di prova', /Si parte tra/.test(await testo()) && (await p.locator('.dsim').count()) === 1);

  for (const [t, nome] of [['chiaro', 'A'], ['notte', 'B']]) {
    await tema(t);
    // ---- la giornata del 16 dicembre, stato per stato
    const casi = [
      ['0830', /Si parte tra \d+ minuti/, 'prima'], ['0940', /Verso Parlamento ungherese/, 'in-viaggio'], ['1030', /Siete qui/, 'a-tappa'],
      ['1300', /Pranzo libero/, 'pranzo'], ['1600', /Liberi fino alle/, 'libero'], ['2130', /Giornata finita/, 'sera'],
    ];
    for (const [ora, re, n] of casi) {
      await vai(`#/adesso/2026-12-16/${ora}`, n === 'in-viaggio' ? 2500 : 900);
      const s = await p.textContent('.gd .pg');
      ok(`${t} 16 dic ${ora}: ${n}`, re.test(s), s.slice(0, 90));
      ok(`${t} ${ora}: una sola azione principale piena`, (await p.locator('.gd .pg .u-tasto.pri').count()) <= 1);
      await foto(`${nome}-16-${ora}-${n}`);
    }
    // ---- il 15 dicembre: catena della logistica
    await vai('#/adesso/2026-12-15/1430');
    const tr = await p.textContent('.gd .pg');
    ok(`${t} 15 dic 14:30: in treno verso Bari Centrale`, /In treno verso Bari Centrale/.test(tr), tr.slice(0, 80));
    ok(`${t} 15 dic: catena in ordine (treno, treno, volo, bus)`, /La catena di oggi/.test(tr) && tr.indexOf('Gioia del Colle') < tr.indexOf('Volo') && tr.indexOf('Volo') < tr.indexOf('Dob Apartman'));
    await foto(`${nome}-15-1430-treno`, true);
    await vai('#/adesso/2026-12-15/1630');
    ok(`${t} 15 dic 16:30: in aeroporto, volo tra poco`, /All'aeroporto di Bari/.test(await p.textContent('.dstato')) && (await p.locator('a:has-text("Apri le carte d\'imbarco")').count()) === 1);
    await foto(`${nome}-15-1630-aeroporto`);
  }
  await tema('chiaro');

  // ---- a una tappa: racconto della Guida (simulato, una volta, poi dalla memoria)
  await vai('#/adesso/2026-12-16/1030');
  await p.click('button:has-text("Racconto della Guida")');
  await p.waitForSelector('.dfatto', { timeout: 8000 });
  ok('racconto della Guida: curiosità con fonte e data', /Lo stesso numero, due volte/.test(await p.textContent('.sheet')) && /Fonti:/.test(await p.textContent('.sheet')));
  await foto('A-racconto');
  await p.click('.sheet button[aria-label=Chiudi]'); await pausa();

  // ---- Restiamo di più: cosa cambia, poi conferma
  await p.click('button:has-text("Restiamo di più")'); await pausa();
  ok('Restiamo di più: tocchi grandi', (await tocco('.sheet .qk button')) >= 44);
  await p.click('.sheet button:has-text("+ 30 min")'); await pausa(400);
  const diff = await p.textContent('.sheet');
  ok('Restiamo di più mostra cosa cambia (Basilica spostata, barrato e nuovo)', /Restare 30 minuti in più\?/.test(diff) && (await p.locator('.sheet .dr s').count()) >= 1 && /Basilica di Santo Stefano/.test(diff), diff.slice(0, 200));
  await foto('A-resta-cosa-cambia');
  // nel giorno/ora di prova si vede cosa cambierebbe, ma il piano vero non si tocca (revisione fetta 7)
  ok('prova: al posto di "Conferma" c\'è "Solo prova: il piano non cambia"', (await p.locator('.sheet button:has-text("Conferma")').count()) === 0 && (await p.locator('.sheet button:has-text("Solo prova: il piano non cambia")').count()) === 1);
  await p.click('.sheet button:has-text("Solo prova")'); await pausa(500);
  const pianoProva = await p.evaluate(async () => { const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); }); return new Promise((ok) => { const q = db.transaction('piano').objectStore('piano').get('corrente'); q.onsuccess = () => ok(q.result); }); });
  ok('prova: il piano resta com\'era (Parlamento 90 min)', pianoProva.giorni[1].voci[0].durata === 90);
  // con l'ora vera (mercoledì 16 alle 10:30 a Budapest) "Restiamo di più" si conferma davvero
  await p.clock.setSystemTime(new Date('2026-12-16T09:30:00Z'));
  await vai('#/adesso', 1200);
  await p.click('button:has-text("Restiamo di più")'); await pausa();
  await p.click('.sheet button:has-text("+ 30 min")'); await pausa(400);
  await p.click('.sheet button:has-text("Conferma")'); await pausa(700);
  const pianoDopo = await p.evaluate(async () => { const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); }); return new Promise((ok) => { const q = db.transaction('piano').objectStore('piano').get('corrente'); q.onsuccess = () => ok(q.result); }); });
  ok('confermato: Parlamento 2 h nel piano, fino alle 12:00', pianoDopo.giorni[1].voci[0].durata === 120 && /fino alle 12:00/i.test(await p.textContent('.ad-frase')));
  await p.clock.setSystemTime(new Date('2026-12-14T15:00:00Z'));

  // ---- Chiedete alla Guida (simulata): saltare una tappa propone, non cambia
  await vai('#/adesso/2026-12-16/1330');
  await p.fill('.foot input', 'siamo stanchi'); await p.click('.foot button[type=submit]');
  await p.waitForSelector('.sheet .t-risposta', { timeout: 8000 });
  ok('la Guida propone di saltare e mostra cosa cambia (turno comune)', /saltare/.test(await p.textContent('.sheet')) && (await p.locator('.sheet .t-cambio').count()) === 1 && (await p.locator('.sheet button:has-text("Conferma")').count()) === 1);
  await foto('A-guida-chiedi');
  ok('saltare: la tappa risulta tolta', /tolto/.test(await p.textContent('.sheet .t-cambio')));
  await p.click('.sheet button:has-text("Annulla")'); await pausa();
  await p.keyboard.press('Escape'); await pausa();

  // ---- in viaggio: mappa a schermo intero con i passi
  await vai('#/adesso/2026-12-16/0940', 1500);
  await p.click('.mapbox'); await pausa(1800);
  ok('mappa a schermo intero con passi e stima dichiarata', (await p.locator('.mfull2 .passo').count()) >= 2 && /stimato/.test(await p.textContent('.mfull2 .pan')));
  await foto('A-mappa-intera');
  await p.click('.mfull2 button[aria-label=Chiudi]'); await pausa();

  // ---- Strumenti: indice e ogni foglio, nei due temi
  for (const [t, nome] of [['chiaro', 'A'], ['notte', 'B']]) {
    await tema(t);
    await vai('#/strumenti');
    ok(`${t} Strumenti: sette schede grandi (con le note, fetta 5)`, (await p.locator('.tcard').count()) === 7 && (await tocco('.tcard')) >= 44);
    await foto(`${nome}-strumenti`, true);
    await vai('#/strumenti/documenti');
    ok(`${t} documenti: codice coperto`, !/K7QX2M/.test(await testo()) && /••••••/.test(await testo()));
    await p.locator('.doc:has-text("Bari › Budapest") button:has-text("mostra")').first().click(); await pausa();
    ok(`${t} documenti: "mostra" scopre codice e passeggeri`, /K7QX2M/.test(await testo()) && /Marta Rossini/.test(await testo()));
    if (t === 'chiaro') {
      await p.locator('.doc:has-text("Bari › Budapest") input[type=file]').setInputFiles('e2e/documenti/carta-imbarco-1.png'); await pausa(700);
      ok('documenti: carta d\'imbarco salvata come immagine', (await p.locator('.doc:has-text("Bari › Budapest") .imm img').count()) === 1);
    }
    await foto(`${nome}-documenti`, true);
    await vai('#/strumenti/valuta');
    await p.fill('input[aria-label=Fiorini]', '10.000'); await pausa();
    ok(`${t} valuta: 10.000 Ft in euro col cambio salvato`, /^25,(64|55)$/.test(await p.inputValue('input[aria-label=Euro]')));
    if (t === 'chiaro') {
      await p.click('button:has-text("Aggiorna dalla BCE")'); await pausa(600);
      ok('valuta: cambio aggiornato dalla BCE con la data', /391,37 Ft/.test(await testo()) && /BCE/.test(await testo()));
    }
    await foto(`${nome}-valuta`, true);
    await vai('#/strumenti/sicurezza');
    ok(`${t} sicurezza: 112, indirizzo in ungherese, ambasciata da verificare`, /112/.test(await testo()) && /Budapest, Dob utca 61/.test(await p.textContent('.taxi')) && /da verificare/.test(await testo()));
    await foto(`${nome}-sicurezza`, true);
    await vai('#/strumenti/mappa', 2000);
    ok(`${t} mappa del giorno: tappe numerate`, (await p.locator('.oggi .og').count()) >= 1);
    await foto(`${nome}-mappa`);
    await vai('#/strumenti/meteo', 900);
    await p.locator('.gm button').nth(2).click(); await pausa();
    ok(`${t} meteo dei giorni, ora per ora`, (await p.locator('.gm button').count()) === 6 && (await p.locator('.gm .ore > div').count()) > 5);
    await foto(`${nome}-meteo`, true);
    await vai('#/strumenti/verifica');
    ok(`${t} verifica del piano: Sinagoga chiusa il sabato`, /Grande Sinagoga è chiuso di sabato/.test(await testo()) && /Terme Gellért|pioggia/.test(await testo()) !== null);
    await foto(`${nome}-verifica`, true);
    await vai('#/impostazioni');
    const tt = await testo();
    ok(`${t} impostazioni in ordine, versione in fondo`, tt.indexOf('Assistenti AI') < tt.indexOf('Spesa') && tt.indexOf('Spesa') < tt.indexOf('Servizi') && tt.indexOf('Servizi') < tt.indexOf('Aspetto') && tt.indexOf('Aspetto') < tt.indexOf('Cosa esce dal telefono') && tt.indexOf('versione') > tt.indexOf('App sul telefono'));
    await foto(`${nome}-impostazioni`, true);
  }
  await tema('chiaro');
  await vai('#/impostazioni');
  await p.fill('#servizio', 'https://viaggio.esempio.workers.dev/'); await p.click('button:has-text("Salva l\'indirizzo")'); await pausa(400);
  ok('impostazioni: indirizzo del servizio salvato (solo il campo)', (await p.inputValue('#servizio')) === 'https://viaggio.esempio.workers.dev');

  // ---- dopo mezzanotte, ancora fuori: resta la serata del giorno prima (revisione fetta 7)
  await p.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); });
    const pi = await new Promise((ok) => { const q = db.transaction('piano').objectStore('piano').get('corrente'); q.onsuccess = () => ok(q.result); });
    pi.giorni = pi.giorni.map((g) => g.data !== '2026-12-18' ? g : { ...g, voci: g.voci.map((v) => v.id === 'c3' ? { ...v, bloccata: 23 * 60 + 15 } : v) });
    await new Promise((ok) => { const tx = db.transaction('piano', 'readwrite'); tx.objectStore('piano').put(pi, 'corrente'); tx.oncomplete = ok; });
    db.close();
  });
  await p.reload({ waitUntil: 'networkidle' }); await pausa(500);
  await vai('#/adesso/2026-12-19/0020', 1200);
  const mezzanotte = await p.textContent('.pg');
  ok('00:20 ancora allo Szimpla: resta la serata di venerdì, non "prima di uscire" di sabato', /Siete qui/.test(mezzanotte) && /Szimpla Kert/.test(mezzanotte) && /ven(erdì)? 18/i.test(await p.textContent('.u-testata .u-sotto')), (await p.textContent('.u-testata .u-sotto')) + ' ' + mezzanotte.slice(0, 80));
  ok('00:20: l\'ora si legge 00:20, non 24:20', /00:20/.test(await testo()) && !/2[45]:\d\d/.test(await testo()));
  await foto('mezzanotte-0020');
  await vai('#/adesso/2026-12-19/0430', 900);
  ok('04:30: è sabato', /sab(ato)? 19/i.test(await p.textContent('.u-testata .u-sotto')));

  // ---- senza rete: dopo il primo caricamento l'app, il piano, i documenti e la sicurezza si aprono; l'AI lo dice
  await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.reload({ waitUntil: 'networkidle' }); await pausa(500);
  ok('service worker attivo e in controllo', await p.evaluate(() => !!navigator.serviceWorker.controller));
  await ctx.setOffline(true);
  await p.reload({ waitUntil: 'load' }); await pausa(1200);
  await vai('#/adesso/2026-12-16/1030', 1200);
  ok('offline: la giornata si apre dal piano', /Siete qui/.test(await testo()));
  await p.fill('.foot input', 'cosa vediamo qui?'); await p.click('.foot button[type=submit]'); await pausa(600);
  ok('offline: la Guida dice che serve la rete', /Senza rete la Guida non può rispondere/.test(await p.textContent('.sheet')));
  await foto('A-offline-guida');
  await p.keyboard.press('Escape'); await pausa();
  await p.click('button:has-text("Racconto della Guida")'); await pausa(500);
  ok('offline: il racconto già letto resta disponibile', /Lo stesso numero/.test(await p.textContent('.sheet')));
  await vai('#/strumenti/documenti');
  await p.locator('.doc:has-text("Bari › Budapest") button:has-text("mostra")').first().click(); await pausa();
  ok('offline: documenti e immagine della carta d\'imbarco', /K7QX2M/.test(await testo()) && (await p.locator('.imm img').count()) === 1);
  await foto('A-offline-documenti', true);
  await vai('#/strumenti/sicurezza');
  ok('offline: scheda sicurezza', /112/.test(await testo()) && /Dob utca 61/.test(await testo()));
  await ctx.setOffline(false);
} catch (e) { ok('nessuna eccezione', false, String(e).slice(0, 300)); await foto('errore').catch(() => {}); }

ok('nessun errore JavaScript', errori.length === 0, errori.slice(0, 3).join(' | '));
ok('nessuna chiamata a Claude o Google', chiamate.length === 0, chiamate.slice(0, 2).join(' '));
await b.close(); srv.close();
for (const e of esiti) console.log(`${e.ok ? 'OK ' : 'NO '} ${e.nome}${e.ok || !e.info ? '' : '  →  ' + e.info}`);
const no = esiti.filter((e) => !e.ok).length;
console.log(`\n${DISP}: ${esiti.length - no}/${esiti.length} riuscite`);
process.exit(no ? 1 : 0);
