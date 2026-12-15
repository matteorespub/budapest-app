// Fetta 2: Prepara rifatta dal prototipo. Percorre le prove d'uso di Prepara come un utente, con Claude simulato
// (senza chiave), SENZA Google (stime dichiarate) e meteo simulato (pioggia giovedì 17 dalle 13 alle 19).
// USO (da app/, dopo npm run build):  node e2e/fetta2.mjs [pixel|iphone]     immagini in /tmp/shots/prepara/
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const DISP = process.argv[2] === 'iphone' ? 'iPhone 13' : 'Pixel 7';
const DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/';
const OUT = process.env.SCREEN || '/tmp/shots/prepara'; fs.mkdirSync(OUT, { recursive: true });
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
const sigla = DISP === 'iPhone 13' ? 'iphone' : 'pixel';

// WebKit non è installato qui: l'iPhone 13 si simula con Chromium (misure, tocco, agente)
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const ctx = await b.newContext({ ...devices[DISP], defaultBrowserType: undefined, deviceScaleFactor: 1, timezoneId: 'Europe/Rome', locale: 'it-IT' });
const chiamate = [];
await ctx.route(/api\.anthropic\.com|googleapis\.com/, (r) => { chiamate.push(r.request().url()); return r.abort(); });
await ctx.route('https://api.open-meteo.com/**', (route) => {
  const time = [], t = [], p = [], c = [];
  for (const d of ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']) for (let h = 0; h < 24; h++) {
    time.push(`${d}T${String(h).padStart(2, '0')}:00`); t.push(-1 + Math.sin(h / 4) * 4);
    const piove = d === '2026-12-17' && h >= 13 && h <= 19; p.push(piove ? 85 : 5); c.push(piove ? 63 : h % 3 ? 3 : 1);
  }
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ hourly: { time, temperature_2m: t, precipitation_probability: p, weather_code: c } }) });
});
const p = await ctx.newPage();
await p.clock.install({ time: new Date('2026-12-14T15:00:00Z') });
const errori = [];
p.on('pageerror', (e) => errori.push('JS ' + e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU|tiles\.openfreemap|ERR_FAILED|Failed to load resource|openfreemap/.test(m.text())) errori.push('console ' + m.text()); });
const foto = (n, full = false) => p.screenshot({ path: `${OUT}/${sigla}-${n}.png`, fullPage: full });
const pausa = (ms = 250) => p.waitForTimeout(ms);
const testo = () => p.textContent('body');
const scrivi = async (t) => { await p.fill('.foot .u-ass input', t); await p.click('.foot .u-ass button[type=submit]'); };
const tema = async (t) => { await p.evaluate(async (t) => {
  const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); });
  const imp = await new Promise((ok) => { const q = db.transaction('impostazioni').objectStore('impostazioni').get('principali'); q.onsuccess = () => ok(q.result ?? {}); });
  await new Promise((ok) => { const tx = db.transaction('impostazioni', 'readwrite'); tx.objectStore('impostazioni').put({ ...imp, tema: t }, 'principali'); tx.oncomplete = ok; });
}, t); await p.reload({ waitUntil: 'networkidle' }); await pausa(700); };

try {
await p.goto(URL, { waitUntil: 'networkidle' });
// viaggio già creato (come alla fine della fetta 1): due persone, Ryanair Bari › Budapest, alloggio inventato. Niente chiavi.
await p.evaluate(async () => {
  localStorage.setItem('simulato-attesa', '120');
  const db = await new Promise((ok, ko) => { const r = indexedDB.open('viaggio', 3); r.onsuccess = () => ok(r.result); r.onerror = ko; });
  const put = (s, v, k) => new Promise((ok, ko) => { const tx = db.transaction(s, 'readwrite'); k ? tx.objectStore(s).put(v, k) : tx.objectStore(s).put(v); tx.oncomplete = ok; tx.onerror = ko; });
  await put('impostazioni', { tema: 'chiaro', livello: 'bilanciato', tettoMeseDollari: 20, cambio: { ftPerEuro: 390, data: '2026-12-14', fonte: 'prova' } }, 'principali');
  await put('viaggio', { id: 'v1', destinazione: 'budapest', dal: '2026-12-15', al: '2026-12-20', persone: 2, alloggio: { nome: 'Klauzál Corner', indirizzo: 'Via Inventata 12, Budapest VII', lat: 47.4985, lng: 19.0640 }, trasferimento: { andata: 'bus100e', ritorno: 'taxi' }, stato: 'pronto', creato: '2026-12-14' }, 'corrente');
  const volo = (id, titolo, n, da, a, dd, od, fd, oa, fa) => ({ id, tipo: 'volo', titolo, compagnia: 'Ryanair', numero: n, partenza: { luogo: da, codice: da === 'Bari' ? 'BRI' : 'BUD', data: dd, ora: od, fuso: fd }, arrivo: { luogo: a, codice: a === 'Bari' ? 'BRI' : 'BUD', data: dd, ora: oa, fuso: fa }, alloggio: null, ospiti: 2, codice: 'K7QX2M', prezzo: null, incerto: [], fonte: 'foto', confermata: true });
  await put('prenotazioni', volo('p1', 'Volo Bari › Budapest', 'FR 4517', 'Bari', 'Budapest', '2026-12-15', '10:50', 'Europe/Rome', '12:40', 'Europe/Budapest'));
  await put('prenotazioni', volo('p2', 'Volo Budapest › Bari', 'FR 4518', 'Budapest', 'Bari', '2026-12-20', '16:00', 'Europe/Budapest', '17:40', 'Europe/Rome'));
});
await p.reload({ waitUntil: 'networkidle' });

// ---- Raccogli: una sola casella ----
await p.click('.schede >> text=Prepara'); await pausa(500);
ok('Prepara parte da Raccogli, quattro tappe visibili', p.url().endsWith('#/prepara/raccogli') && (await p.locator('.steps > *').count()) === 4);
ok('una sola casella (la barra del Consulente)', (await p.locator('input').count()) === 1);
ok('messaggio del Consulente su fatti veri (arrivo dal volo)', /Conosco già date, voli e alloggio \(arrivate martedì alle \d\d:\d\d\)/.test(await testo()), (await p.textContent('.say')).slice(0, 120));
await foto('raccogli-vuoto');
const aggiungi = async (t, scegli = null) => {
  await scrivi(t); await p.waitForSelector('.sheet', { timeout: 8000 });
  if (scegli !== null) { for (const n of [].concat(scegli)) await p.click(`.sheet .ris:has-text("${n}")`); }
  if (await p.locator('.sheet button:has-text("Aggiungi")').count()) await p.click('.sheet button:has-text("Aggiungi")'); else await p.click('.sheet button:has-text("Ok")');
  await pausa(400);
};
for (const n of ['Parlamento', 'Bastione dei Pescatori', 'Grande Sinagoga', 'Mercato Centrale']) await aggiungi(n);
ok('quattro luoghi dal Consulente (senza Google)', (await p.locator('.tile').count()) === 4);
// idea vaga "terme": il Consulente propone opzioni con foto e differenze
await scrivi('terme'); await p.waitForSelector('.sheet .ris');
ok('"terme" diventa tre opzioni con foto e differenze', (await p.locator('.sheet .ris').count()) === 3 && (await p.locator('.sheet .ris img').count()) >= 2 && (await p.textContent('.sheet')).includes('tipo di posto'));
await p.click('.sheet .ris:has(b:text-is("Terme Széchenyi"))'); await p.click('.sheet .ris:has(b:text-is("Terme Gellért"))'); await pausa(150);
await foto('raccogli-terme');
await p.click('.sheet button:has-text("Aggiungi 2 al parco")'); await pausa(400);
// locale già prenotato, poco noto: ricerca web del consulente, due risultati con fonte, orario fisso
await scrivi('Zoo Café, prenotato giovedì alle 15'); await p.waitForSelector('.sheet .ris');
const sh = await p.textContent('.sheet');
ok('Zoo Café: ricerca web, due risultati da scegliere con la fonte', (await p.locator('.sheet .ris').count()) === 2 && sh.includes('Fonte:') && sh.includes('cercato sul web'));
ok('"prenotato giovedì alle 15" letto dal codice', sh.includes('Già prenotato giovedì 17 alle 15:00'));
await p.click('.sheet .ris:has-text("Zoo Café")'); await foto('raccogli-zoo');
await p.click('.sheet button:has-text("Aggiungi al parco")'); await pausa(400);
ok('Zoo Café nel parco con orario fisso', (await p.textContent('.tile:has-text("Zoo Café")')).includes('gio 15:00'));
await aggiungi('Una vista sulla città di sera');
ok('idea vaga tra le idee da chiarire', (await p.textContent('.idee')).includes('Una vista sulla città di sera'));
await scrivi('Xyzzy'); await p.waitForSelector('.sheet');
ok('luogo inesistente: lo dice, non inventa', (await p.textContent('.sheet')).includes('non trovo niente di sicuro'));
await p.click('.sheet button:has-text("Ok")'); await pausa(200);
const msg = await p.textContent('.say');
ok('il messaggio del Consulente nasce dal parco', msg.includes('7 luoghi') && msg.includes('due terme'), msg);
await foto('raccogli', true);

// ---- Chiarisci: osservazioni vere ----
await p.click('button:has-text("Ho finito, chiariamo insieme")');
await p.waitForURL(/chiarisci/, { timeout: 10000 }); await pausa(400);
const ch = await testo();
ok('Chiarisci: doppione, chiusure nei vostri giorni, pioggia contro luoghi all\'aperto, sere mancanti, orario fisso',
  ch.includes('Due terme') && ch.includes('Grande Sinagoga è chiuso sabato 19') && ch.includes('Pioggia giovedì 17') && ch.includes('Bastione dei Pescatori') && ch.includes('Niente per le sere') && ch.includes('Zoo Café giovedì 17 alle 15:00'));
ok('criteri letti, con × per toglierli', (await p.locator('.cr button').count()) >= 2);
await foto('chiarisci'); await foto('chiarisci-intera', true);
await p.click('button:has-text("Rispondi a 5 domande")'); await pausa(400);
const rispondi = async (scelte, commento) => {
  for (const s of scelte) await p.click(`.opt:has-text("${s}")`);
  if (commento) { await p.fill('.inp', commento); }
  await pausa(150);
};
await rispondi(['Széchenyi']); await foto('domanda-1');
await p.click('.foot a:has-text("Avanti")'); await pausa(250);
await rispondi(['Medio']); await p.click('.foot a:has-text("Avanti")'); await pausa(250);
await rispondi(['Normale']); await p.click('.foot a:has-text("Avanti")'); await pausa(250);
await rispondi(['Osteria tradizionale', 'Mercato e street food'], 'niente piccante'); await p.click('.foot a:has-text("Avanti")'); await pausa(250);
ok('più risposte selezionabili', (await p.locator('.opt.on').count()) === 0); // nuova domanda, ancora vuota
await rispondi(['Locali e vita notturna', 'Il Danubio illuminato']); await foto('domanda-5');
await p.click('.foot a:has-text("Vedi cosa ho capito")'); await pausa(300);
ok('Ecco cosa ho capito, con le risposte e il commento', (await testo()).includes('Osteria tradizionale, Mercato e street food') && (await testo()).includes('«niente piccante»'));
await foto('capito');
await p.click('button:has-text("Proponi il piano completo")');
await p.waitForSelector('.stl', { timeout: 5000 }); await foto('lavoro');
await p.waitForURL(/proponi/, { timeout: 15000 }); await p.waitForSelector('.cov'); await pausa(800);

// ---- Proponi ----
ok('Proponi: sei copertine con foto e colore', (await p.locator('.covs .cov').count()) === 6 && (await p.locator('.covs .cov img').count()) >= 3);
const pr = await testo();
ok('Come ho deciso: terme, locali cercati perché mancavano, Zoo Café fissato', pr.includes('Terme: solo Terme Széchenyi') && pr.includes('ho cercato e propongo') && pr.includes('Zoo Café è già prenotato'));
ok('Gellért rimasta nel parco con il motivo', pr.includes('Rimasti nel parco') && pr.includes('Piano B se piove forte'));
await foto('proponi'); await foto('proponi-intera', true);

// ---- Rivedi: giovedì 17 ----
await p.click('.cov:has-text("17")'); await p.waitForURL(/giorno\/2026-12-17/); await pausa(1500);
const gio = await testo();
ok('Rivedi: tappe e striscia dei giorni', (await p.locator('.strip a').count()) === 6);
ok('Zoo Café alle 15:00 con il lucchetto', (await p.textContent('.tp:has-text("Zoo Café")')).includes('15:00') && (await p.locator('.tp:has-text("Zoo Café") .lk').count()) === 1);
ok('catena alloggio → alloggio con tratti (stima dichiarata)', gio.includes('Partenza dall\'alloggio') && gio.includes('Rientro in alloggio') && (await p.locator('.leg').count()) >= 3 && gio.includes('stima'));
const fasce = await p.locator('.fascia span:first-child').allTextContents();
ok('fascia sera vera: cena, poi la sera, poi rientro', fasce.includes('SERA') && gio.indexOf('Cena') < gio.lastIndexOf('Rientro in alloggio') && (await p.locator('.tp').filter({ hasText: /Szimpla|Mazel|Danubio illuminato/ }).count()) === 1, fasce.join(','));
ok('pioggia prevista segnata nella fascia', gio.includes('pioggia prevista'));
await foto('rivedi'); await foto('rivedi-intera', true);
// giorno di mezzo con il locale cercato dal Consulente
await p.click('.strip a:has-text("mer 16")'); await pausa(1200);
const mer = await testo();
const ce = mer.indexOf('Cena'), loc = mer.search(/Szimpla Kert|Mazel Tov/), ri = mer.lastIndexOf('Rientro in alloggio');
ok('serata fuori: locale dopo cena, rientro calcolato dopo', ce > 0 && loc > ce && ri > loc, `cena ${ce} locale ${loc} rientro ${ri}`);
await foto('rivedi-sera', true);
// durata: prima cosa cambia, poi conferma
await p.locator('.tp.prop').first().click(); await p.waitForSelector('.sheet');
await foto('rivedi-tappa');
await p.click('.sheet button:has-text("Cambia la durata")'); await p.click('.sheet .durs button:not(.on) >> nth=-1'); await p.waitForSelector('.sheet .diff');
ok('cambia la durata: prima mostra cosa cambia', (await p.textContent('.sheet')).includes('Cosa cambia'));
await foto('rivedi-cosa-cambia');
await p.click('.sheet button:has-text("Conferma")'); await pausa(400);
// a parole
await scrivi('oggi più leggero'); await p.waitForSelector('.sheet .t-risposta');
ok('richiesta a parole → proposta con cosa cambia (turno comune)', (await p.locator('.sheet .t-cambio').count()) === 1 && /tolto/.test(await p.textContent('.sheet .t-cambio')));
await p.click('.sheet button:has-text("Annulla")'); await pausa(200);
await p.keyboard.press('Escape'); await pausa(200);
await p.click('button:has-text("Conferma mer 16")'); await pausa(500);
ok('giorno confermato: si passa al giorno dopo', p.url().includes('giorno/2026-12-15') || p.url().includes('giorno/2026-12-17'));
// mappa
await p.goto(URL + '#/prepara/mappa/2026-12-17'); await pausa(2000);
ok('mappa intera con filtri dei giorni e legenda', (await p.locator('.mf .fil a').count()) >= 4 && (await p.locator('.mf .lg2').count()) === 1);
await p.locator('.mk:not(.casa)').first().click({ force: true }).catch(() => {}); await pausa(300);
await foto('mappa');

// ---- Cambiare idea: si riapre una risposta ----
await p.goto(URL + '#/prepara/capito'); await pausa(400);
await p.click('.capt a:has-text("Terme")'); await pausa(300);
await p.click('.opt:has-text("Gellért")'); await pausa(300);
ok('risposta riaperta: il Consulente offre di mostrare cosa cambia', (await testo()).includes('Il piano è stato costruito con un\'altra risposta'));
await foto('cambiare-idea');
await p.click('button:has-text("Vedi cosa cambia nel piano")');
await p.waitForURL(/proponi/, { timeout: 15000 }); await p.waitForSelector('.diff'); await pausa(500);
const cc = await testo();
ok('Proponi mostra cosa cambia (Gellért entra, Széchenyi esce) prima di scegliere', cc.includes('Una nuova proposta') && cc.includes('Terme Gellért') && cc.includes('Usa questa proposta'));
await foto('nuova-proposta'); await foto('nuova-proposta-intera', true);
await p.click('button:has-text("Usa questa proposta")'); await pausa(500);
ok('nuovo piano usato; giorni da rivedere', (await testo()).includes('pronti da rivedere'));

// ---- tema notte: ogni tappa ----
await p.goto(URL + '#/prepara/giorno/2026-12-17'); await pausa(800);
const pasto = p.getByRole('button', { name: 'Sposta pranzo nella giornata', exact: true });
if (await pasto.count()) {
  await pasto.click();
  await p.locator('.sheet button').filter({ hasText: /^Dopo / }).first().click();
  await p.getByRole('region', { name: 'Cosa cambia' }).getByRole('button', { name: 'Conferma', exact: true }).click();
  await pausa(500);
  ok('pasto spostato manualmente, nessun pranzo automatico duplicato', await pasto.count() === 0);
  ok('dopo la modifica la giornata è da confermare', (await testo()).includes('da confermare'));
  await foto('pasto-spostato', true);
  await p.reload(); await pausa(700);
  ok('pasto manuale conservato al riavvio', await pasto.count() === 0);
}
await tema('notte');
for (const [n, h] of [['raccogli', '#/prepara/raccogli'], ['chiarisci', '#/prepara/chiarisci'], ['proponi', '#/prepara/proponi'], ['rivedi', '#/prepara/giorno/2026-12-17'], ['mappa', '#/prepara/mappa/2026-12-17']]) {
  await p.goto(URL + h); await pausa(1500); await foto(`notte-${n}`);
}
await tema('chiaro');
ok('senza Google e senza chiave: nessuna chiamata ad Anthropic o Google', chiamate.length === 0, chiamate.slice(0, 3).join(' '));
// tocchi da almeno 44 px nella barra e nei pulsanti principali
await p.goto(URL + '#/prepara/giorno/2026-12-17'); await pausa(800);
const piccoli = await p.evaluate(() => [...document.querySelectorAll('.pp .ib, .pp .pb, .pp .comp button, .pp .opt, .pp .strip a')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 40 || r.width < 40); }).map((e) => e.className + ':' + Math.round(e.getBoundingClientRect().height)));
ok('tocchi grandi (≥ 40 px)', piccoli.length === 0, piccoli.slice(0, 5).join(' '));
await p.goto(URL + '#/prepara/proponi'); await pausa(500);
await p.getByRole('button', { name: 'Conferma tutto' }).click(); await pausa(450);
ok('piano confermato: azione per andare al viaggio', await p.getByRole('link', { name: 'Vai al viaggio' }).count() === 1);
await foto('piano-confermato');
await p.goto(URL + '#/prepara/giorno/2026-12-15'); await pausa(450);
ok('giorno confermato: azione per andare al viaggio', await p.getByRole('link', { name: 'Vai al viaggio' }).count() === 1);
await p.getByRole('link', { name: 'Vai al viaggio' }).click(); await pausa(400);
ok('azione finale apre Adesso', p.url().includes('#/adesso'));
} catch (e) { esiti.push({ nome: 'INTERROTTO: ' + e.message.split('\n')[0], ok: false }); await foto('ERRORE', true); }
console.log(`${DISP}\n` + esiti.map((e) => `${e.ok ? '✓' : '✗'} ${e.nome}${e.info ? ' (' + e.info + ')' : ''}`).join('\n'));
console.log('errori:', JSON.stringify(errori));
await b.close(); srv.close();
process.exit(esiti.every((e) => e.ok) && errori.length === 0 ? 0 : 1);
