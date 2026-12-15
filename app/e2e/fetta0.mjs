// Prove dei percorsi della fetta 0 su telefono simulato (Pixel 7), come sarà pubblicata:
// l'app servita in una sottocartella, come su GitHub Pages.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/'; const PORTA = 8131;
const OUT = process.env.SCREEN || '/tmp/f0';
fs.mkdirSync(OUT, { recursive: true });
const tipi = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (!u.startsWith(BASE)) { r.writeHead(404); return r.end(); }
  let f = path.join(DIST, u.slice(BASE.length)); if (f.endsWith('/') || u === BASE) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': tipi[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(PORTA);
const URL = `http://localhost:${PORTA}${BASE}`;
const esiti = []; const ok = (nome, cond, info = '') => esiti.push({ nome, ok: !!cond, info });

const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['Pixel 7'], timezoneId: 'Europe/Rome' });
const errori = [];
let modo = 'ok';
await ctx.route('https://api.anthropic.com/**', (route) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  const h = route.request().headers(); const chiave = h['x-api-key'] || (h['authorization'] || '').replace('Bearer ', ''); // l'SDK attuale manda la chiave come Bearer
  if (modo === 'ok' && chiave?.endsWith('VALIDA')) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'claude-haiku-5-5', type: 'model' }], has_more: false, first_id: 'a', last_id: 'a' }) });
  return route.fulfill({ status: 401, headers: cors, contentType: 'application/json', body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }) });
});
const p = await ctx.newPage();
p.on('pageerror', (e) => errori.push('JS ' + e.message));
p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) errori.push('console ' + m.text()); });
p.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('anthropic')) errori.push(r.status() + ' ' + r.url()); });
const foto = (n) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });

await p.goto(URL, { waitUntil: 'networkidle' });
ok('primo avvio: benvenuto', await p.isVisible('text=Il vostro viaggio, tutto in un posto.'));
await p.goto(URL + '#/strumenti', { waitUntil: 'networkidle' });
ok('carattere Geist caricato', await p.evaluate(() => document.fonts.check('700 20px "Geist Variable"')));
await p.evaluate(() => { document.documentElement.className = 'A'; });
// forza il tema chiaro per le foto di giorno
await p.click('a[aria-label=Impostazioni]'); await p.click('text=Chiaro'); await p.click('button[aria-label=Indietro]');
for (const a of ['prepara', 'cerca', 'strumenti']) {
  await p.click(`nav a[href="#/${a}"]`); await p.waitForTimeout(200);
  ok(`scheda ${a}`, (await p.getAttribute(`nav a[href="#/${a}"]`, 'aria-current')) === 'page');
  await foto(`A-${a}`);
}
// valuta (fetta 3: ogni strumento nella sua pagina; il cambio a mano si apre con "Inserisci a mano")
await p.click('a[href="#/strumenti/valuta"]'); await p.waitForTimeout(200);
await p.fill('#ft', '5000');
ok('5.000 Ft in euro', (await p.inputValue('#eu')) === '12,82', await p.inputValue('#eu'));
await p.fill('#eu', '10');
ok('10 € in fiorini', (await p.inputValue('#ft')) === '3.900', await p.inputValue('#ft'));
await p.fill('#eu', '2.5');
ok('2.5 € letto come 2,5', (await p.inputValue('#ft')) === '975', await p.inputValue('#ft'));
await p.fill('#eu', 'boh');
ok('numero incomprensibile segnalato', (await p.textContent('main')).includes('Non capisco il numero') && (await p.inputValue('#ft')) === '');
await p.click('button:has-text("Inserisci a mano")'); await p.fill('#cambio', '390.5'); await p.press('#cambio', 'Tab'); await p.waitForTimeout(200);
ok('cambio 390.5 accettato', (await p.textContent('main')).includes('1 € = 390,5 Ft'));
await p.click('button:has-text("Inserisci a mano")'); await p.fill('#cambio', '39x'); await p.press('#cambio', 'Tab'); await p.waitForTimeout(200);
ok('cambio sbagliato rifiutato', (await p.textContent('main')).includes('Cambio non valido'));
await p.fill('#cambio', '390'); await p.press('#cambio', 'Tab'); await p.waitForTimeout(200);

// impostazioni: chiave sbagliata, poi giusta
await p.evaluate(() => { location.hash = '#/impostazioni'; }); // le pagine degli strumenti hanno solo "indietro" (sistema di design) await p.waitForTimeout(200);
ok('impostazioni', (await p.textContent('h1')) === 'Impostazioni');
await p.click('button[aria-label=Indietro]'); await p.waitForTimeout(200);
ok('indietro torna a Strumenti (alla pagina della valuta)', ['Strumenti', 'Valuta'].includes(await p.textContent('h1')));
await p.evaluate(() => { location.hash = '#/impostazioni'; }); await p.waitForTimeout(200);
await p.fill('#chiave', 'abc');
ok('chiave di forma strana: lo dice, ma si può provare', (await p.textContent('main')).includes('Di solito una chiave di Claude inizia con sk-ant-'));
await p.fill('#chiave', 'sk-ant-api03-' + 'x'.repeat(30) + 'SBAGLIATA');
await p.click('text=Salva e verifica');
await p.waitForSelector('text=Claude non accetta questa chiave');
ok('chiave rifiutata spiegata e non salvata', (await p.textContent('main')).includes("Non l'ho salvata") && await p.isVisible('#chiave'));
await p.fill('#chiave', 'sk-ant-api03-' + 'x'.repeat(30) + 'VALIDA');
await p.click('text=Salva e verifica');
await p.waitForSelector('text=Chiave verificata');
ok('chiave verificata', true);
// livello e tetto
await p.click('button[role=radio]:has-text("Massimo")');
ok('livello massimo: itinerario su Opus, Guida su Sonnet', (await p.textContent('.blk:has-text("Livello")')).includes("Costruire l'itinerarioOpus") && (await p.textContent('.blk:has-text("Livello")')).includes('GuidaSonnet'));
await p.click('text=50 $');
await foto('A-impostazioni'); await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: `${OUT}/A-imp-vista.png` });
// notte
await p.click('text=Notte'); await p.waitForTimeout(200);
ok('tema notte', (await p.getAttribute('html', 'class')) === 'B');
await foto('B-impostazioni');
// tutto resta dopo il ricaricamento
await p.reload({ waitUntil: 'networkidle' });
ok('dopo ricarica: tema notte', (await p.getAttribute('html', 'class')) === 'B');
ok('dopo ricarica: chiave mascherata', (await p.textContent('main')).includes('sk-ant-…LIDA'));
ok('dopo ricarica: livello massimo', (await p.getAttribute('button[role=radio]:has-text("Massimo")', 'aria-checked')) === 'true');
ok('dopo ricarica: tetto 50', (await p.textContent('main')).includes('su un tetto di 50,00 $'));
ok('la chiave non compare in chiaro nella pagina', !(await p.content()).includes('x'.repeat(30)));
for (const a of ['prepara', 'cerca', 'strumenti']) { await p.goto(URL + '#/' + a); await p.waitForTimeout(150); await foto(`B-${a}`); }
// automatico
await p.goto(URL + '#/impostazioni'); await p.click('text=Automatico');
const atteso = await p.evaluate(() => { const h = Number(new Intl.DateTimeFormat('it-IT', { hour: 'numeric', hour12: false, timeZone: 'Europe/Budapest' }).format(new Date())); return h; });
ok('automatico applicato', ['A', 'B'].includes(await p.getAttribute('html', 'class')), 'ora Budapest ' + atteso);

// app installabile e senza rete
const sw = await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
ok('service worker attivo', sw);
const man = await p.evaluate(async () => { const l = document.querySelector('link[rel=manifest]'); if (!l) return null; const r = await fetch(l.href); return r.json(); });
ok('manifest con icone 192 e 512', man && man.icons.some((i) => i.sizes === '192x192') && man.icons.some((i) => i.sizes === '512x512'));
await ctx.setOffline(true);
await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(800);
ok('si apre senza rete', (await p.textContent('h1').catch(() => '')) === 'Impostazioni');
await ctx.setOffline(false);

console.log(esiti.map((e) => `${e.ok ? '✓' : '✗'} ${e.nome}${e.info ? ' (' + e.info + ')' : ''}`).join('\n'));
console.log('errori:', JSON.stringify(errori));
await b.close(); srv.close();
process.exit(esiti.every((e) => e.ok) && errori.length === 0 ? 0 : 1);
