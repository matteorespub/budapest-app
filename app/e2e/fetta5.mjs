// Fetta 5: due telefoni, un viaggio. Accende il servizio in rete IN LOCALE (wrangler dev, nessun account) e due
// telefoni simulati: A = Pixel 7, B = iPhone 13 (Chromium con misure dell'iPhone). Claude simulato, senza Google.
// A crea il viaggio condiviso e il QR; B si unisce con il link; A cambia il piano e B lo vede; B scrive una nota e
// A la vede; conflitto sulla stessa tappa con "cosa cambia"; senza rete e ritorno. Le chiavi non escono mai.
// USO (da app/, dopo npm run build; in worker/ serve npm install):  node e2e/fetta5.mjs     immagini in /tmp/shots/insieme/
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path'; import { spawn, execFileSync } from 'child_process';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const jsQR = require('jsqr');

const OUT = process.env.SCREEN || '/tmp/shots/insieme'; fs.mkdirSync(OUT, { recursive: true });
const esiti = []; const ok = (nome, cond, info = '') => { esiti.push({ nome, ok: !!cond, info }); console.log(`${cond ? '✓' : '✗'} ${nome}${cond ? '' : ' · ' + info}`); };

// ---- 1. servizio in rete in locale
const WORKER = path.resolve('../worker');
const PORTA = 8797, SERVIZIO = `http://127.0.0.1:${PORTA}`;
const wrangler = path.join(WORKER, 'node_modules', '.bin', 'wrangler');
if (!fs.existsSync(wrangler)) { console.error('Manca wrangler: eseguite npm install nella cartella worker/'); process.exit(2); }
const amb = { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', CI: '1' };
const stato = path.join(WORKER, '.wrangler', 'e2e-fetta5');
fs.rmSync(stato, { recursive: true, force: true });
const vapid = JSON.parse(execFileSync('node', [path.join(WORKER, 'script/vapid.mjs')]).toString());
execFileSync(wrangler, ['d1', 'migrations', 'apply', 'viaggio-servizio', '--local', '--persist-to', stato], { cwd: WORKER, env: amb, stdio: 'ignore' });
const servizio = spawn(wrangler, ['dev', '--local', '--ip', '127.0.0.1', '--port', String(PORTA), '--persist-to', stato,
  '--var', `VAPID_PUBBLICA:${vapid.VAPID_PUBBLICA}`, '--var', `VAPID_PRIVATA:${vapid.VAPID_PRIVATA}`], { cwd: WORKER, env: amb, stdio: ['ignore', 'pipe', 'pipe'] });
let registro = ''; servizio.stdout.on('data', (d) => { registro += d; }); servizio.stderr.on('data', (d) => { registro += d; });
for (let i = 0; ; i++) {
  try { if ((await fetch(SERVIZIO)).ok) break; } catch { /* non ancora */ }
  if (i > 120) { console.error('Il servizio locale non parte:\n' + registro); servizio.kill(); process.exit(1); }
  await new Promise((r) => setTimeout(r, 500));
}
// tutto ciò che passa dal servizio, per controllare che le chiavi non escano mai
const passati = [];

// ---- 2. l'app costruita
const DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/';
const tipi = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (!u.startsWith(BASE)) { r.writeHead(404); return r.end(); }
  let f = path.join(DIST, u.slice(BASE.length)); if (u.endsWith('/')) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': tipi[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(0);
await new Promise((r) => srv.on('listening', r));
const URL = `http://localhost:${srv.address().port}${BASE}`;

const b = await chromium.launch();
async function telefono(disp, sigla) {
  const ctx = await b.newContext({ ...devices[disp], deviceScaleFactor: 1, timezoneId: 'Europe/Rome', locale: 'it-IT', serviceWorkers: 'block' });
  await ctx.route(/api\.anthropic\.com|googleapis\.com|nominatim/, (r) => r.abort());
  await ctx.route('https://api.open-meteo.com/**', (route) => {
    const time = [], t = [], p = [], c = [];
    for (const d of ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']) for (let h = 0; h < 24; h++) { time.push(`${d}T${String(h).padStart(2, '0')}:00`); t.push(2); p.push(5); c.push(1); }
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ hourly: { time, temperature_2m: t, precipitation_probability: p, weather_code: c } }) });
  });
  await ctx.route(`${SERVIZIO}/**`, async (route) => { const q = route.request(); passati.push(`${q.method()} ${q.url()} ${q.postData() ?? ''}`); return route.continue(); });
  const p = await ctx.newPage();
  // ora del telefono controllata: "Saltiamolo"/"Restiamo di più" si confermano solo con l'ora vera, non con il selettore di prova (fetta 7)
  await p.clock.install({ time: new Date('2026-12-14T15:00:00Z') });
  const errori = [];
  p.on('pageerror', (e) => errori.push('JS ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU|openfreemap|ERR_FAILED|ERR_INTERNET_DISCONNECTED|Failed to load resource|Failed to fetch|net::/.test(m.text())) errori.push('console ' + m.text()); });
  return { ctx, p, sigla, errori, foto: (n, full = false) => p.screenshot({ path: `${OUT}/${sigla}-${n}.png`, fullPage: full }), vai: async (h, ms = 900) => { await p.evaluate((h) => { location.hash = h; }, h); await p.waitForTimeout(ms); } };
}
const A = await telefono('Pixel 7', 'A-pixel');
const B = await telefono('iPhone 13', 'B-iphone');
// porta il telefono a mercoledì 16 alle hhmm (ora di Budapest) e apre Adesso con l'ora vera
const alle = async (T, hhmm, ms = 1200) => { await T.p.clock.setSystemTime(new Date(`2026-12-16T${String(Number(hhmm.slice(0, 2)) - 1).padStart(2, '0')}:${hhmm.slice(2)}:00Z`)); await T.vai('#/strumenti', 300); await T.vai('#/adesso', ms); };
const attendi = async (T, cond, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await cond()) return Date.now() - t0; await T.p.waitForTimeout(400); } return -1; };
const testoDi = (T, sel = 'body') => T.p.textContent(sel);
const CHIAVE = 'sk-ant-api03-PROVAPROVAPROVAPROVAPROVA-segreta';
const CHIAVEG = 'AIzaSyPROVAprovaPROVAprova12345678';

try {
  // ---- A: il viaggio della fetta 3 (piano confermato), chiavi finte in Impostazioni
  await A.p.goto(URL, { waitUntil: 'networkidle' });
  const dati = await import(path.resolve('e2e/giornata-dati.mjs'));
  await dati.default({ page: A.p, URL });
  await A.p.evaluate(async ([k, g]) => {
    const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); });
    const imp = await new Promise((ok) => { const q = db.transaction('impostazioni').objectStore('impostazioni').get('principali'); q.onsuccess = () => ok(q.result); });
    await new Promise((ok) => { const tx = db.transaction('impostazioni', 'readwrite'); tx.objectStore('impostazioni').put({ ...imp, chiave: k, chiaveGoogle: g, claudeSimulato: true }, 'principali'); tx.oncomplete = ok; });
    db.close();
  }, [CHIAVE, CHIAVEG]);
  await A.p.reload({ waitUntil: 'networkidle' });

  // senza servizio: tutto locale, e lo dice
  await A.vai('#/impostazioni');
  ok('A senza servizio: "solo su questo telefono"', /Solo su questo telefono/.test(await testoDi(A)) && /Il viaggio è solo su questo telefono/.test(await testoDi(A)));
  await A.p.fill('#servizio', SERVIZIO);
  await A.p.click('text=Salva l\'indirizzo');
  await A.p.waitForTimeout(400);
  await A.p.fill('#nometel', 'Telefono di Marta'); await A.p.press('#nometel', 'Tab');
  await A.p.click('text=Collega un altro telefono');
  await A.p.waitForSelector('.ins-qr svg', { timeout: 15000 });
  await A.p.locator('.ins-qr').scrollIntoViewIfNeeded();
  await A.foto('1-qr');
  // il QR si legge davvero (jsQR, come farebbe la fotocamera dell'iPhone)
  const px = await A.p.evaluate(async () => {
    const svg = document.querySelector('.ins-qr svg'); const s = new XMLSerializer().serializeToString(svg);
    const img = new Image(); img.src = 'data:image/svg+xml;base64,' + btoa(s); await img.decode();
    const c = document.createElement('canvas'); c.width = 360; c.height = 360; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 360, 360); x.drawImage(img, 0, 0, 360, 360);
    return Array.from(x.getImageData(0, 0, 360, 360).data);
  });
  const qr = jsQR(Uint8ClampedArray.from(px), 360, 360);
  ok('A: il QR si legge ed è un codice del viaggio', qr?.data?.startsWith('VIAGGIO1:'), qr?.data?.slice(0, 20));
  const link = `${URL}#unisciti=${qr?.data}`;

  // ---- B: si unisce col link
  await B.p.goto(URL, { waitUntil: 'networkidle' });
  await B.p.evaluate(() => localStorage.setItem('simulato-attesa', '60'));
  ok('B: benvenuto con "Unisciti a un viaggio"', /Unisciti a un viaggio/.test(await testoDi(B)));
  await B.p.click('text=Unisciti a un viaggio'); await B.p.waitForTimeout(500);
  await B.foto('2-unisciti');
  await B.p.goto(link, { waitUntil: 'networkidle' }); await B.p.waitForTimeout(600);
  ok('B: link letto, chiede conferma', /Codice letto/.test(await testoDi(B)));
  await B.p.click('text=Unisciti al viaggio');
  const tU = await attendi(B, async () => /Vi siete uniti al viaggio di Telefono di Marta/.test(await testoDi(B)));
  ok('B: "Vi siete uniti al viaggio di Telefono di Marta"', tU >= 0, (await testoDi(B)).slice(0, 200));
  await B.foto('3-unito');
  const impB = await B.p.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); });
    const get = (s, k) => new Promise((ok) => { const q = db.transaction(s).objectStore(s).get(k); q.onsuccess = () => ok(q.result); });
    const r = { imp: await get('impostazioni', 'principali'), piano: await get('piano', 'corrente'), viaggio: await get('viaggio', 'corrente') }; db.close(); return r;
  });
  ok('B: ha il viaggio e il piano di A', impB.viaggio?.dal === '2026-12-15' && impB.piano?.giorni?.length === 6);
  ok('B: le chiavi di A NON sono arrivate', !impB.imp?.chiave && !impB.imp?.chiaveGoogle && !JSON.stringify(impB).includes('sk-ant'));
  await B.p.click('text=Apri il viaggio'); await B.p.waitForTimeout(600);

  // ---- A cambia il piano, B lo vede in pochi secondi
  await alle(A, '1030', 1200);
  await alle(B, '1030', 1200);
  ok('B: la Basilica è nel piano del 16', /Basilica di Santo Stefano/.test(await testoDi(B, '.gd .pg')));
  await A.p.click('text=Saltiamolo'); await A.p.waitForTimeout(400);
  await A.p.click('.sheet >> text=Conferma'); await A.p.waitForTimeout(300);
  const tP = await attendi(B, async () => !/Basilica di Santo Stefano/.test(await testoDi(B, '.gd .pg')), 20000);
  ok(`B vede il cambio di A in pochi secondi (${(tP / 1000).toFixed(1)} s)`, tP >= 0 && tP < 15000);
  await B.foto('4-cambio-arrivato');

  // ---- B scrive una nota, A la vede
  await B.vai('#/strumenti/note');
  await B.p.fill('input[aria-label="Nuova nota"]', 'Comprare la paprika al Mercato Centrale');
  await B.p.press('input[aria-label="Nuova nota"]', 'Enter'); await B.p.waitForTimeout(300);
  await B.foto('5-nota');
  await A.vai('#/strumenti/note');
  const tN = await attendi(A, async () => /Comprare la paprika/.test(await testoDi(A)), 20000);
  ok(`A vede la nota di B (${(tN / 1000).toFixed(1)} s), con il nome del telefono`, tN >= 0 && /iPhone/.test(await testoDi(A)));

  // ---- senza rete e conflitto sulla stessa tappa
  await alle(A, '1030', 1000);
  await A.ctx.setOffline(true); await A.p.evaluate(() => dispatchEvent(new Event('offline')));
  await A.p.click('text=Saltiamolo'); await A.p.waitForTimeout(400); // salta l'Opera, ma non parte
  await A.p.click('.sheet >> text=Conferma'); await A.p.waitForTimeout(1500);
  const chip = await A.p.locator('.ins-chip').textContent().catch(() => '');
  ok('A senza rete: "Senza rete: un cambio parte quando torna"', /Senza rete/.test(chip || ''), chip);
  await A.foto('6-senza-rete');
  // B intanto resta di più all'Opera (stessa tappa)
  await alle(B, '1215', 1200);
  const siQui = await testoDi(B, '.gd .pg');
  ok('B è all\'Opera', /Opera di Stato/.test(siQui), siQui.slice(0, 120));
  await B.p.locator('.gd .pg button', { hasText: /Restiamo di più|Resta/ }).first().click(); await B.p.waitForTimeout(300);
  await B.p.click('text=+ 30 min'); await B.p.waitForTimeout(400);
  await B.p.click('.sheet >> text=Conferma'); await B.p.waitForTimeout(2500);
  // A torna in rete: prima riceve, vede il conflitto e decide
  await A.ctx.setOffline(false); await A.p.evaluate(() => dispatchEvent(new Event('online')));
  const tC = await attendi(A, async () => (await A.p.locator('[aria-label="Stessa tappa cambiata su due telefoni"]').count()) > 0, 20000);
  ok('A: "cosa cambia" prima di applicare il cambio sulla stessa tappa', tC >= 0);
  const tC2 = await testoDi(A, '[aria-label="Stessa tappa cambiata su due telefoni"]').catch(() => '');
  ok('A: dice chi ha cambiato cosa', /iPhone ha cambiato Opera di Stato ungherese/.test(tC2), tC2.slice(0, 160));
  await A.foto('7-conflitto');
  await A.p.click('text=Tieni la loro'); await A.p.waitForTimeout(1500);
  await alle(A, '1030', 1200);
  ok('A: dopo la scelta il piano è quello di B (Opera c\'è ancora)', /Opera di Stato/.test(await testoDi(A, '.gd .pg')));
  const chipA = await A.p.locator('.ins-chip').count();
  ok('A: niente più cambi in attesa', chipA === 0 || !/Senza rete/.test(await A.p.locator('.ins-chip').textContent()));

  // ---- Impostazioni nei due temi, diario d'uso
  await A.vai('#/impostazioni');
  await A.p.locator('text=Telefoni collegati').first().scrollIntoViewIfNeeded();
  ok('A: Telefoni collegati dice "Aggiornato … fa" e con chi', /Aggiornato \d+ (s|min) fa/.test(await testoDi(A)) && /Collegato con: iPhone/.test(await testoDi(A)));
  await A.foto('8-telefoni-chiaro');
  await A.p.locator('text=Diario d\'uso').first().scrollIntoViewIfNeeded();
  ok('A: diario d\'uso con eventi, esportabile', /\d+ eventi su questo telefono/.test(await testoDi(A)) && (await A.p.locator('text=Esporta').count()) > 0);
  await A.foto('9-diario');
  await A.p.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); });
    const imp = await new Promise((ok) => { const q = db.transaction('impostazioni').objectStore('impostazioni').get('principali'); q.onsuccess = () => ok(q.result); });
    await new Promise((ok) => { const tx = db.transaction('impostazioni', 'readwrite'); tx.objectStore('impostazioni').put({ ...imp, tema: 'notte' }, 'principali'); tx.oncomplete = ok; });
    db.close();
  });
  await A.p.reload({ waitUntil: 'networkidle' }); await A.p.waitForTimeout(800);
  await A.p.locator('text=Telefoni collegati').first().scrollIntoViewIfNeeded();
  await A.foto('10-telefoni-notte');
  // il tema di A (notte) non è andato su B
  await B.p.waitForTimeout(6000);
  ok('B: il tema resta il suo (chiaro)', await B.p.evaluate(() => document.documentElement.className === 'A'));

  // ---- le chiavi non sono mai passate dal servizio (neanche cifrate: si controlla il chiaro sui telefoni)
  ok('nessuna richiesta al servizio contiene le chiavi', !passati.some((x) => x.includes('sk-ant') || x.includes('AIza')), String(passati.length));
  ok('A: nessun errore JS', !A.errori.length, A.errori.join(' | '));
  ok('B: nessun errore JS', !B.errori.length, B.errori.join(' | '));
} catch (e) {
  ok('esecuzione senza eccezioni', false, e.stack);
  await A.foto('errore').catch(() => {}); await B.foto('errore').catch(() => {});
} finally {
  await b.close(); srv.close(); servizio.kill();
}
const falliti = esiti.filter((e) => !e.ok);
console.log(`\n${esiti.length - falliti.length}/${esiti.length} controlli superati. Immagini in ${OUT}`);
process.exit(falliti.length ? 1 : 0);
