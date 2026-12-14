// Fetta 1: primo avvio, creazione del viaggio, lettura delle prenotazioni (Claude simulato), logistica, Home.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/'; const PORTA = 8132;
const OUT = process.env.SCREEN || '/tmp/f1'; fs.mkdirSync(OUT, { recursive: true });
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

// Claude simulato: risponde come farebbe, e registra cosa gli arriva (per controllare i codici)
const inviati = [];
const voli = { prenotazioni: [
  { tipo: 'volo', titolo: 'Volo Bari › Budapest', compagnia: 'Esempio Air', numero: 'VG 1001', partenza: { luogo: 'Bari', codice: 'BRI', data: '2026-12-15', ora: '18:40', fuso: 'Europe/Rome' }, arrivo: { luogo: 'Budapest', codice: 'BUD', data: '2026-12-15', ora: '20:20', fuso: 'Europe/Budapest' }, alloggio: null, ospiti: 2, codice: '[CODICE_1]', prezzo: { importo: 240, valuta: 'EUR' }, incerto: [] },
  { tipo: 'volo', titolo: 'Volo Budapest › Bari', compagnia: 'Esempio Air', numero: 'VG 1002', partenza: { luogo: 'Budapest', codice: 'BUD', data: '2026-12-20', ora: '16:00', fuso: 'Europe/Budapest' }, arrivo: { luogo: 'Bari', codice: 'BRI', data: '2026-12-20', ora: '17:40', fuso: 'Europe/Rome' }, alloggio: null, ospiti: 2, codice: '[CODICE_1]', prezzo: null, incerto: ['prezzo del ritorno'] },
] };
const alloggio = { prenotazioni: [
  { tipo: 'alloggio', titolo: 'Appartamento Esempio', compagnia: null, numero: null, partenza: null, arrivo: null, alloggio: { nome: 'Appartamento Esempio', indirizzo: 'Via Inventata 12, Budapest VII', checkin_data: '2026-12-15', checkin_ora: '15:00', checkout_data: '2026-12-20', checkout_ora: '10:00' }, ospiti: 2, codice: '[CODICE_1]', prezzo: null, incerto: [] },
] };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };

const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['Pixel 7'], timezoneId: 'Europe/Rome', locale: 'it-IT' });
await ctx.route('https://api.anthropic.com/**', async (route) => {
  const q = route.request();
  if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (q.url().includes('/v1/models')) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'claude-haiku-5-5', type: 'model' }], has_more: false, first_id: 'a', last_id: 'a' }) });
  const corpo = q.postData() || ''; inviati.push(corpo);
  const risposta = corpo.includes('Via Inventata') ? alloggio : voli;
  return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({
    id: 'msg_prova', type: 'message', role: 'assistant', model: JSON.parse(corpo).model, stop_reason: 'end_turn', stop_sequence: null,
    content: [{ type: 'text', text: JSON.stringify(risposta) }], usage: { input_tokens: 1500, output_tokens: 400, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } }) });
});
const p = await ctx.newPage();
await p.clock.install({ time: new Date('2026-12-14T15:00:00Z') }); // lunedì 14, 16:00 in Italia
const errori = [];
p.on('pageerror', (e) => errori.push('JS ' + e.message));
p.on('console', (m) => { if (m.type() === 'error') errori.push('console ' + m.text()); });
p.on('response', (r) => { if (r.status() >= 400) errori.push(r.status() + ' ' + r.url()); });
const foto = (n) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
const pausa = (ms = 250) => p.waitForTimeout(ms);
const testo = () => p.textContent('body');

try {
await p.goto(URL, { waitUntil: 'networkidle' });
ok('primo avvio: benvenuto', await p.isVisible('text=Il vostro viaggio, in un posto solo.'));
await p.click('text=Unisciti a un viaggio'); await pausa();
ok('unisciti spiega la fetta 5', (await testo()).includes('Arriva con la fetta 5'));
await foto('A-benvenuto');

// chiave (finta) dalle impostazioni del benvenuto
await p.click('a[aria-label=Impostazioni]'); await pausa();
await p.click('text=Chiaro');
await p.fill('#chiave', 'sk-ant-api03-' + 'x'.repeat(30) + 'VALIDA'); await p.click('text=Salva e verifica');
await p.waitForSelector('text=Chiave verificata');
await p.click('button[aria-label=Indietro]'); await pausa();
ok('indietro torna al benvenuto', await p.isVisible('text=Crea un viaggio'));

// passo 1
await p.click('text=Crea un viaggio'); await pausa();
ok('passo 1', (await testo()).includes('Passo 1 di 6'));
await p.fill('#citta', 'Atlantide'); await pausa();
ok('città sconosciuta detta chiaramente', (await testo()).includes('Non conosco ancora questa città'));
await p.fill('#citta', 'budapest');
await p.fill('#dal', '2026-12-20'); await p.fill('#al', '2026-12-15'); await pausa();
ok('date invertite segnalate', (await testo()).includes('deve venire dopo'));
await p.fill('#dal', '2026-12-15'); await p.fill('#al', '2026-12-20'); await pausa();
ok('6 giorni, 5 notti', (await testo()).includes('6 giorni, 5 notti'));
await foto('A-passo1');
await p.click('button:has-text("Avanti")'); await pausa(400);

// passo 2: testo incollato con codice
ok('passo 2', (await testo()).includes('Passo 2 di 6'));
await p.fill('#incolla', 'Grazie per la prenotazione! Codice prenotazione: K7QX2M. Volo VG 1001 Bari-Budapest 15/12 18:40-20:20; ritorno VG 1002 20/12 16:00-17:40. Passeggeri: 2. Contatto: mario.rossi@example.com');
await p.click('button:has-text("Leggi")');
await p.waitForSelector('.t1:text-is("Da controllare")');
ok('il codice non parte verso Claude', inviati.length === 1 && !inviati[0].includes('K7QX2M') && inviati[0].includes('[CODICE_1]'));
ok("l'email non parte verso Claude", !inviati[0].includes('mario.rossi'));
ok('modello: Haiku per la lettura', JSON.parse(inviati[0]).model === 'claude-haiku-5-5');
ok('due prenotazioni da controllare', (await p.locator('.t1:text-is("Da controllare")').count()) === 2);
ok('codice rimesso sul telefono', (await p.inputValue('input[aria-label="Codice di prenotazione"] >> nth=0')) === 'K7QX2M');
ok('campo incerto segnalato', (await testo()).includes('Da controllare: prezzo del ritorno'));
await foto('A-passo2-controllo');
// modifica che rompe: arrivo prima della partenza -> conferma spenta
const ora = p.locator('input[aria-label="Arrivo: ora"]').first();
await ora.fill('17:00'); await pausa();
ok('orario impossibile blocca la conferma', (await testo()).includes("prima della partenza") && await p.locator('button:has-text("Conferma")').first().isDisabled());
await ora.fill('20:20'); await pausa();
await p.locator('button:has-text("Conferma")').first().click(); await pausa(300);
await p.locator('button:has-text("Conferma")').first().click(); await pausa(300);
ok('voli confermati', (await p.locator('.card.pren').count()) === 2);
// PDF dell'alloggio, letto sul telefono
await p.click('button:has-text("PDF")'); await pausa();
await p.setInputFiles('input[type=file][accept="application/pdf"]', 'e2e/file/conferma-alloggio.pdf');
await p.waitForSelector('.t1:text-is("Da controllare")', { timeout: 20000 });
ok('PDF letto sul telefono e codice nascosto', inviati.length === 2 && inviati[1].includes('Via Inventata') && !inviati[1].includes('ZX81QP'), inviati[1]?.slice(0, 80));
await p.locator('button:has-text("Conferma")').first().click(); await pausa(300);
ok('tre prenotazioni confermate', (await p.locator('.card.pren').count()) === 3);
ok('codice salvato solo qui', (await testo()).includes('codice salvato solo qui'));
await foto('A-passo2');
await p.click('button:has-text("Avanti")'); await pausa(400);

// passo 3: alloggio dalla prenotazione + link di Maps
ok("passo 3: nome dall'alloggio prenotato", (await p.inputValue('#anome')) === 'Appartamento Esempio');
await p.fill('#alink', 'https://www.google.com/maps/place/Appartamento+Esempio/@47.4980,19.0600,17z/data=!3d47.4975!4d19.0612'); await pausa();
ok('posizione dal link', (await testo()).includes('dal centro di Budapest'));
await p.fill('#alink', 'https://maps.app.goo.gl/abc'); await pausa();
ok('link breve spiegato', (await testo()).includes('link breve'));
await p.fill('#alink', 'https://www.google.com/maps/place/Appartamento+Esempio/@47.4980,19.0600,17z/data=!3d47.4975!4d19.0612'); await pausa();
await foto('A-passo3');
await p.click('button:has-text("Avanti")'); await pausa(400);

// passo 4: logistica
ok('passo 4', (await testo()).includes('Dalla porta di casa'));
await p.locator('button:has-text("+ Aggiungi un tratto")').first().click(); await pausa();
await p.fill('input[aria-label=A]', 'Bari Centrale');
await p.fill('input[aria-label="Ora di partenza"]', '17:00'); await p.fill('input[aria-label="Ora di arrivo"]', '17:30');
await p.click('button.pic:text-is("Aggiungi")'); await pausa(400);
ok('niente scorrimento orizzontale', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
ok('margine stretto prima del volo segnalato', (await testo()).includes('Solo 70 minuti in aeroporto'));
await p.click('button[aria-label="Togli Casa › Bari Centrale"]'); await pausa(300);
await p.locator('button:has-text("+ Aggiungi un tratto")').first().click(); await pausa();
await p.fill('input[aria-label=A]', 'Bari Centrale');
await p.fill('input[aria-label="Ora di partenza"]', '13:05'); await p.fill('input[aria-label="Ora di arrivo"]', '15:40');
await p.click('button.pic:text-is("Aggiungi")'); await pausa(400);
await p.locator('[aria-label="Trasferimento andata"] button:has-text("Bus 100E")').click(); await pausa(300);
await p.locator('[aria-label="Trasferimento ritorno"] button:has-text("Taxi ufficiale")').click(); await pausa(300);
const t4 = await testo();
ok('bus: arrivo calcolato (20:20 +30 +10 +40 = 21:40)', t4.includes('arrivate verso le 21:40'));
ok('taxi: partenza calcolata (16:00 −2h −30 −5 = 13:25)', t4.includes("partite dall'alloggio alle 13:25"));
ok('prezzo in due con euro', t4.includes('5.000 Ft (≈ 12,82 €) in 2'));
ok('nessun problema nella catena', !t4.includes('Solo ') && !t4.includes('parte prima'));
await foto('A-passo4');
await p.click('button:has-text("Avanti")'); await pausa(400);
ok('passo 5: chiave verificata', (await testo()).includes('Inserita e verificata'));
await foto('A-passo5');
await p.click('button:has-text("Avanti")'); await pausa(400);
await foto('A-passo6');
await p.click('button:has-text("Fatto")'); await pausa(500);

// Home
const h = await testo();
ok('cartolina con il conto alla rovescia', h.includes('si parte tra') && h.includes('21') && h.includes('ore'), h.match(/si parte tra\s*\d+\s*\w+/)?.[0]);
ok('primo passo: il treno', h.includes('Il primo passo') && h.includes('Casa › Bari Centrale'));
ok('catena completa in Home', ['Casa › Bari Centrale', 'BRI › BUD', 'BUD › Appartamento Esempio', 'Appartamento Esempio › BUD', 'BUD › BRI'].every((x) => h.includes(x)));
ok('foto della cartolina caricata', await p.evaluate(() => { const i = document.querySelector('.cart img'); return !!i && i.complete && i.naturalWidth > 0; }));
await foto('A-home');
const spesa = await p.evaluate(async () => new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => { const q = r.result.transaction('spese').objectStore('spese').getAll(); q.onsuccess = () => ok(q.result.length); }; }));
ok('spesa registrata per le due letture', spesa === 2);

// notte e ricarica
await p.goto(URL + '#/impostazioni'); await p.click('text=Notte'); await pausa();
ok('spesa del mese visibile anche se piccola', (await testo()).includes('meno di 0,01 $'));
await p.goto(URL + '#/adesso'); await p.reload({ waitUntil: 'networkidle' }); await pausa(400);
ok('dopo ricarica il viaggio resta', (await testo()).includes('Il primo passo'));
await foto('B-home');
for (const n of [1, 2, 3, 4]) { await p.goto(URL + '#/crea/' + n); await pausa(300); await foto('B-passo' + n); }

// il giorno della partenza, dopo il treno
await p.clock.setSystemTime(new Date('2026-12-15T14:00:00Z')); // 15:00 in Italia
await p.goto(URL + '#/adesso'); await p.reload(); await pausa(400);
ok('il prossimo passo diventa il volo', (await testo()).includes('Il prossimo passo') && (await testo()).includes('BRI › BUD'));

// eliminare il viaggio
await p.goto(URL + '#/impostazioni'); await pausa();
await p.click('text=Elimina il viaggio da questo telefono'); await p.click('text=Sì, elimina'); await pausa(400);
ok('dopo eliminazione torna il benvenuto', (await testo()).includes('Il vostro viaggio, in un posto solo.'));

} catch (e) { esiti.push({ nome: 'INTERROTTO: ' + e.message.split('\n')[0], ok: false }); await foto('ERRORE'); }
console.log(esiti.map((e) => `${e.ok ? '✓' : '✗'} ${e.nome}${e.info ? ' (' + e.info + ')' : ''}`).join('\n'));
console.log('errori:', JSON.stringify(errori));
await b.close(); srv.close();
process.exit(esiti.every((e) => e.ok) && errori.length === 0 ? 0 : 1);
