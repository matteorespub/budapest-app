// Claude simulato: senza chiave l'app risponde con le risposte registrate, senza chiamare Anthropic e senza spendere.
// Prova: interruttore in Impostazioni (due temi), lettura di carte d'imbarco, PDF e mail (e2e/documenti/),
// Prepara da Raccogli a Proponi, etichetta "simulato", spesa zero, interruttore con una chiave.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/'; const PORTA = 8134;
const OUT = process.env.SCREEN || '/tmp/shots/base'; fs.mkdirSync(OUT, { recursive: true });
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
await p.goto(URL + '#/impostazioni', { waitUntil: 'networkidle' });
await p.click('text=Chiaro'); await pausa();
const sw = p.locator('input[role=switch][aria-label="Claude simulato"]');
ok('senza chiave: Claude simulato acceso e bloccato', await sw.isChecked() && await sw.isDisabled());
ok('lo spiega', (await testo()).includes('Senza la chiave di Claude le risposte sono sempre simulate'));
ok('tetto del giorno 1 € predefinito', (await p.getAttribute('[aria-label="Tetto del giorno"] button:has-text("1 €")', 'aria-pressed')) === 'true');
await sw.scrollIntoViewIfNeeded(); await foto('impostazioni-A', false);
await p.click('text=Notte'); await pausa(); await sw.scrollIntoViewIfNeeded(); await foto('impostazioni-B', false);
await p.click('text=Chiaro'); await pausa();

// ---- creare il viaggio leggendo i documenti di prova ----
await p.goto(URL + '#/crea/1'); await pausa(300);
await p.fill('#citta', 'budapest'); await p.fill('#dal', '2026-12-15'); await p.fill('#al', '2026-12-20'); await pausa();
await p.click('.u-piede button:has-text("Continua")'); await pausa(400);
ok('passo 2 senza chiave: niente invito a inserirla', !(await testo()).includes('Serve la chiave di Claude'));
await p.click('button.fx:has-text("Voli")'); await pausa();
ok('nel foglio: niente invito alla chiave', !(await testo()).includes('Serve la chiave di Claude'));
const t0 = Date.now();
await p.setInputFiles('.sheet input[type=file][accept="image/*"]', 'e2e/documenti/carta-imbarco-1.png');
await p.waitForSelector('.letto-blocco', { timeout: 15000 });
const attesa = Date.now() - t0;
ok('carta d\'imbarco letta (simulato) con attesa realistica', attesa >= 600, `${attesa} ms`);
const tv = await p.evaluate(() => document.querySelector('.sheet').innerText);
ok('volo FR 4517 da Bari', tv.includes('FR 4517') && tv.includes('Bari'));
ok('arrivo stimato e da confermare', tv.includes('da confermare'));
await foto('crea-carta-imbarco');
await p.click('.sheet button:has-text("Confermo")'); await pausa(300);
await p.click('button.fx:has-text("Alloggio")'); await pausa();
await p.setInputFiles('.sheet input[type=file][accept="application/pdf"]', 'e2e/documenti/conferma-alloggio.pdf');
await p.waitForFunction(() => document.querySelector('.sheet')?.innerText.includes('Klauzál Corner Apartman'), null, { timeout: 20000 }).catch(() => {});
await p.waitForSelector('.sheet .nmini', { timeout: 15000 }).catch(() => {});
const ta = await p.evaluate(() => document.querySelector('.sheet')?.innerText ?? '');
ok('PDF alloggio: nome e orari giusti', ta.includes('Klauzál Corner Apartman') && ta.includes('15:00') && ta.includes('10:00'), ta.replace(/\s+/g, ' ').slice(0, 400));
await foto('crea-alloggio');
await p.click('.sheet button:has-text("l\'alloggio è qui")').catch(() => {}); await pausa(300);
await p.click('button.fx:has-text("Treni")'); await pausa();
await p.setInputFiles('.sheet input[type=file][accept="image/*"]', 'e2e/documenti/mail-treno.png');
await p.waitForSelector('.letto-blocco', { timeout: 15000 }).catch(() => {});
ok('mail del treno: Gioia del Colle › Bari Centrale', (await p.evaluate(() => document.querySelector('.sheet')?.innerText ?? '')).includes('Gioia del Colle'));
await foto('crea-treno');

// ---- Prepara con Claude simulato (viaggio inserito come alla fine della fetta 1) ----
await p.evaluate(async () => {
  localStorage.setItem('simulato-attesa', '150');
  const db = await new Promise((ok, ko) => { const r = indexedDB.open('viaggio', 3); r.onsuccess = () => ok(r.result); r.onerror = ko; });
  const put = (s, v, k) => new Promise((ok, ko) => { const tx = db.transaction(s, 'readwrite'); k ? tx.objectStore(s).put(v, k) : tx.objectStore(s).put(v); tx.oncomplete = ok; tx.onerror = ko; });
  await put('viaggio', { id: 'v1', destinazione: 'budapest', dal: '2026-12-15', al: '2026-12-20', persone: 2, alloggio: { nome: 'Klauzál Corner Apartman', indirizzo: 'Dob utca 61, Budapest', lat: 47.4985, lng: 19.0640 }, trasferimento: { andata: 'bus100e', ritorno: 'taxi' }, stato: 'pronto', creato: '2026-12-14' }, 'corrente');
  const volo = (id, titolo, n, da, a, dd, od, fd, oa, fa) => ({ id, tipo: 'volo', titolo, compagnia: 'Ryanair', numero: n, partenza: { luogo: da, codice: da === 'Bari' ? 'BRI' : 'BUD', data: dd, ora: od, fuso: fd }, arrivo: { luogo: a, codice: a === 'Bari' ? 'BRI' : 'BUD', data: dd, ora: oa, fuso: fa }, alloggio: null, ospiti: 2, codice: 'K7QX2M', prezzo: null, incerto: [], fonte: 'foto', confermata: true });
  await put('prenotazioni', volo('p1', 'Volo Bari › Budapest', 'FR 4517', 'Bari', 'Budapest', '2026-12-15', '18:40', 'Europe/Rome', '20:20', 'Europe/Budapest'));
  await put('prenotazioni', volo('p2', 'Volo Budapest › Bari', 'FR 4518', 'Budapest', 'Bari', '2026-12-20', '16:00', 'Europe/Budapest', '17:40', 'Europe/Rome'));
});
await p.goto(URL + '#/prepara/raccogli'); await p.reload({ waitUntil: 'networkidle' }); await pausa(500);
const scrivi = async (t) => { await p.fill('.foot .u-ass input', t); await p.click('.foot .u-ass button[type=submit]'); await p.waitForSelector('.sheet', { timeout: 8000 }); };
for (const n of ['Bastione dei Pescatori', 'Parlamento', 'Grande Sinagoga', 'Mercato Centrale', 'Szimpla']) { await scrivi(n); await p.click('.sheet button:has-text("Aggiungi"), .sheet button:has-text("Ok")'); await pausa(300); }
await scrivi('terme'); await p.click('.sheet .ris:has(b:text-is("Terme Széchenyi"))'); await p.click('.sheet .ris:has(b:text-is("Terme Gellért"))'); await p.click('.sheet button:has-text("Aggiungi")'); await pausa(300);
ok('sette luoghi dal catalogo simulato', (await p.locator('.tile').count()) === 7, String(await p.locator('.tile').count()));
await scrivi('Xyzzy');
ok('luogo inventato: non lo inventa', (await p.textContent('.sheet')).includes('non trovo niente di sicuro'));
await p.click('.sheet button:has-text("Ok")'); await pausa(200);
await p.click('button:has-text("Ho finito, chiariamo insieme")'); await p.waitForURL(/chiarisci/, { timeout: 8000 }); await pausa(300);
ok('Chiarisci: doppione delle terme, pioggia di giovedì, criteri letti', (await testo()).includes('Due terme') && (await testo()).includes('Pioggia giovedì 17') && (await p.locator('.cr').count()) > 0);
// sistema di design: niente etichetta "simulato" su ogni messaggio (audit D); resta la firma del Consulente
ok('firma del Consulente in Chiarisci', (await p.locator('.u-firma.consulente').count()) > 0);
await foto('chiarisci-simulato');
await p.click('button:has-text("Rispondi a 5 domande")'); await pausa(300);
for (let i = 0; i < 5; i++) { await p.locator('button.opt').first().click(); await pausa(150); await p.click('.foot a.pb'); await pausa(250); }
await p.click('button:has-text("Proponi il piano completo")');
await p.waitForSelector('.covs .cov', { timeout: 15000 }); await pausa(400);
ok('Proponi simulato: sei copertine', (await p.locator('.covs .cov').count()) === 6);
await foto('proponi-simulato');
const s = await spese();
ok('ogni risposta simulata registrata a costo zero', s.length >= 8 && s.every((x) => x.simulata && x.consumo.input === 0 && x.consumo.output === 0), `${s.length} voci`);
ok('nessuna chiamata ad Anthropic o Google', chiamate.length === 0, chiamate.join(' '));

// ---- con una chiave: l'interruttore si può usare ----
await p.evaluate(async () => {
  const db = await new Promise((ok) => { const r = indexedDB.open('viaggio', 3); r.onsuccess = () => ok(r.result); });
  const imp = await new Promise((ok) => { const q = db.transaction('impostazioni').objectStore('impostazioni').get('principali'); q.onsuccess = () => ok(q.result); });
  await new Promise((ok) => { const tx = db.transaction('impostazioni', 'readwrite'); tx.objectStore('impostazioni').put({ ...imp, chiave: 'sk-ant-api03-' + 'x'.repeat(30) + 'VALIDA', chiaveEsito: { esito: 'verificata', quando: '2026-12-14T10:00:00Z' } }, 'principali'); tx.oncomplete = ok; });
});
await p.goto(URL + '#/impostazioni'); await p.reload({ waitUntil: 'networkidle' }); await pausa(300);
ok('con la chiave salvata e interruttore mai toccato: resta ACCESO (aggiornamento dall\'anteprima)', await sw.isChecked() && !(await sw.isDisabled()));
ok('dice chiaramente che le prove non costano', (await testo()).includes('Claude simulato: acceso') && (await testo()).includes('non costano nulla'));
await sw.scrollIntoViewIfNeeded(); await foto('impostazioni-con-chiave', false);
await p.locator('label.interruttore:has([aria-label="Claude simulato"])').click(); await pausa(300);
ok('spegnerlo chiede conferma con i costi indicativi', (await testo()).includes('Passare a Claude vero?') && /Costruire l'itinerario \(Proponi\)circa 0,\d\d €/.test(await testo()));
await p.locator('.blk[role=alertdialog]').scrollIntoViewIfNeeded(); await foto('impostazioni-conferma-vero', false);
await p.getByRole('button', { name: 'Resta simulato' }).click(); await pausa(200);
ok('"Resta simulato": non cambia nulla', await sw.isChecked());
await p.locator('label.interruttore:has([aria-label="Claude simulato"])').click(); await pausa(200);
await p.getByRole('button', { name: 'Sì, usa Claude vero' }).click(); await pausa(300);
ok('confermato: Claude vero, dice che costa', !(await sw.isChecked()) && (await testo()).includes('Claude vero: ogni richiesta costa'));
await p.reload({ waitUntil: 'networkidle' }); await pausa(300);
ok('la scelta resta dopo la ricarica', !(await sw.isChecked()));
await p.goto(URL + '#/prepara/capito'); await pausa(600);
ok('con Claude vero il pulsante di Proponi mostra il costo', /circa 0,\d\d €/.test(await testo()), (await testo()).match(/(Proponi|Vedi cosa cambia)[^\n]{0,40}/)?.[0]);
await p.goto(URL + '#/prepara/chiarisci'); await pausa(600);
ok('spento: niente etichetta "simulato"', (await p.locator('.sim-tag').count()) === 0);
} catch (e) { esiti.push({ nome: 'INTERROTTO: ' + e.message.split('\n')[0], ok: false }); await foto('ERRORE'); }
console.log(esiti.map((e) => `${e.ok ? '✓' : '✗'} ${e.nome}${e.info ? ' (' + e.info + ')' : ''}`).join('\n'));
console.log('errori:', JSON.stringify(errori));
await b.close(); srv.close();
process.exit(esiti.every((e) => e.ok) && errori.length === 0 ? 0 : 1);
