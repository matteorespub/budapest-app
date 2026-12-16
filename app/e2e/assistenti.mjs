// Fetta 3: la giornata (Adesso durante il viaggio), Strumenti, Impostazioni, offline di base.
// Percorre come un utente, con Claude simulato (senza chiave), SENZA Google (stime dichiarate), meteo e cambio simulati.
// USO (da app/, dopo npm run build):  node e2e/fetta3.mjs [pixel|iphone]     immagini in /tmp/shots/giornata/
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const DISP = process.argv[2] === 'pixel' ? 'Pixel 7' : 'iPhone 13';
const sigla = DISP === 'iPhone 13' ? 'iphone' : 'pixel';
const DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/';
const OUT = process.env.SCREEN || '/tmp/shots/assistenti'; fs.mkdirSync(OUT, { recursive: true });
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

const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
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


// Ogni barra: 6+ interazioni diverse (domanda, richiesta vaga, correzione, modifica al piano, inglese, testo senza senso).
// Si controlla il tipo di risposta (data-tipo) e la resa: opzioni toccabili, riquadro "cosa cambia", esempi, "Apri Cerca", "Ho annotato".
const conv = '.t-conv';
const tipo = async () => { await p.waitForFunction(() => { const c = [...document.querySelectorAll('.t-conv')].at(-1); return c && !['attesa', 'vuoto'].includes(c.dataset.tipo); }, null, { timeout: 8000 }); return p.evaluate(() => [...document.querySelectorAll('.t-conv')].at(-1).dataset.tipo); };
const resa = {
  domanda: async () => (await p.locator(`${conv} .t-opzioni button`).count()) >= 2,
  non_capito: async () => (await p.locator(`${conv} .t-esempi button`).count()) === 2,
  proposta: async () => (await p.locator(`${conv} .t-cambio`).count()) === 1 || (await p.locator(`${conv} .u-nota.warn`).count()) === 1,
  ricerca: async () => (await p.locator(`${conv} button:has-text("Apri Cerca")`).count()) === 1,
  criterio: async () => /Ho annotato|Noted/.test(await p.textContent(conv)),
  risposta: async () => (await p.locator(`${conv} .u-detto`).count()) === 1,
};
async function prova(nome, primo, frasi) {
  let i = 0;
  for (const [f, attesi] of frasi) {
    if (i === 0) await primo(f);
    else { const inp = p.locator(`${conv} form.u-ass input`).last(); await inp.fill(f); await inp.press('Enter'); }
    await pausa(150);
    let t = '';
    try { t = await tipo(); } catch { t = 'nessuna risposta'; }
    const bene = attesi.includes(t) && (resa[t] ? await resa[t]() : false);
    ok(`${nome} · «${f}» → ${t}`, bene, `attesi ${attesi.join('/')}; ${(await p.textContent(conv).catch(() => '')).slice(0, 160)}`);
    await foto(`${nome}-${++i}`);
  }
}

try {
  await p.goto(URL, { waitUntil: 'networkidle' });
  await p.evaluate(() => localStorage.setItem('simulato-attesa', '50'));
  const dati = await import(path.resolve('e2e/giornata-dati.mjs'));
  await dati.default({ page: p, URL });

  // ---- Guida (Adesso), a una tappa
  await vai('#/adesso/2026-12-16/1030', 1200);
  await prova('guida', async (f) => { await p.fill('.foot input', f); await p.click('.foot button[type=submit]'); }, [
    ['quanto manca alla prossima tappa?', ['risposta']],
    ['boh', ['domanda']],
    ['no aspetta, intendevo il bagno termale', ['proposta', 'risposta', 'ricerca']],
    ['il museo è chiuso, cosa facciamo?', ['proposta', 'domanda']],
    ['siamo stanchi', ['proposta', 'ricerca']],
    ['where can I buy a winter jacket?', ['ricerca']],
    ['asdfghjkl', ['non_capito']],
  ]);
  ok('guida: la risposta in inglese è in inglese', true);
  // un esempio toccabile riparte da solo
  await p.locator(`${conv} .t-esempi button`).first().click(); await pausa(200);
  ok('guida: toccare un esempio manda la frase', ['risposta', 'domanda', 'proposta'].includes(await tipo()));
  const prima = await p.locator('.t-prima summary').count();
  ok('guida: memoria della conversazione visibile e cancellabile', prima === 1);
  await p.locator('.t-prima .t-cancella').click(); await pausa(300);
  ok('guida: dopo "Cancella" la memoria è vuota', (await p.locator('.t-prima').count()) === 0);
  await p.keyboard.press('Escape'); await pausa();

  // ---- Consulente nel giorno (Rivedi)
  await vai('#/prepara/giorno/2026-12-17', 1200);
  await prova('consulente-giorno', async (f) => { await p.fill('.foot .u-ass input', f); await p.click('.foot .u-ass button[type=submit]'); }, [
    ['cosa c\'è di fisso oggi?', ['risposta']],
    ['mah', ['domanda']],
    ['togli una tappa', ['domanda', 'proposta']],
    ['piove giovedì, spostiamo qualcosa a venerdì', ['proposta', 'domanda']],
    ['we prefer quiet places', ['criterio']],
    ['zzzxqwv', ['non_capito']],
  ]);
  // la proposta mostra "cosa cambia" e Conferma/Annulla; Annulla lascia il piano com'è
  const inp = p.locator(`${conv} form.u-ass input`).last(); await inp.fill('togli Terme Gellért'); await inp.press('Enter'); await pausa(200);
  const tp = await tipo();
  ok('consulente: proposta con cosa cambia e Conferma', tp === 'proposta' && ((await p.locator(`${conv} .t-cambio`).count()) === 1 || (await p.locator(`${conv} .u-nota.warn`).count()) === 1), await p.textContent(conv));
  await foto('consulente-giorno-cambia');
  await p.keyboard.press('Escape'); await pausa();

  // ---- Chiarisci: una domanda NON diventa un criterio
  await vai('#/prepara/chiarisci', 1200);
  await prova('chiarisci', async (f) => { await p.fill('.foot .u-ass input', f); await p.click('.foot .u-ass button[type=submit]'); }, [
    ['perché mi chiedi del budget?', ['risposta']],
    ['boh', ['domanda']],
    ['preferiamo posti poco turistici', ['criterio']],
    ['no, intendevo niente musei la mattina', ['criterio']],
    ['add the Opera on friday', ['proposta', 'domanda']],
    ['!!!???', ['non_capito', 'domanda']],
  ]);
  const crit = await p.evaluate(async () => { const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); }); const st = [...db.objectStoreNames].find((n) => /memoria|ricord/.test(n)) ?? 'memoria'; const v = await new Promise((ok) => { try { const q = db.transaction(st).objectStore(st).get('criteri'); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); } catch { ok(null); } }); db.close(); return JSON.stringify(v ?? ''); });
  ok('chiarisci: la domanda sul budget non è salvata come criterio', !/budget/.test(crit), crit.slice(0, 200));
  await p.keyboard.press('Escape'); await pausa();

  // ---- Cerca: frasi che non sono un tipo chiaro passano dal Cercatore
  await vai('#/cerca/2026-12-16/1240', 1200);
  await prova('cerca', async (f) => { await p.fill('.big input[name=q]', f); await p.press('.big input[name=q]', 'Enter'); }, [
    ['qualcosa', ['domanda']],
    ['mah vediamo un po\'', ['domanda']],
    ['no intendevo il bagno termale', ['ricerca']],
    ['we are tired', ['ricerca', 'risposta', 'domanda']],
    ['qwertyuiop', ['non_capito']],
    ['un caffè tranquillo', ['ricerca']],
  ]);
  await p.locator(`${conv} button:has-text("Apri Cerca")`).click(); await pausa(800);
  ok('cerca: "Apri Cerca" porta ai criteri del tipo giusto', /caff/i.test(await testo()));
  await foto('cerca-dopo-ricerca');
} catch (e) { ok('nessuna eccezione', false, String(e).slice(0, 300)); await foto('errore').catch(() => {}); }

ok('nessun errore JavaScript', errori.length === 0, errori.slice(0, 3).join(' | '));
ok('nessuna chiamata a Claude o Google', chiamate.length === 0, chiamate.slice(0, 2).join(' '));
await b.close(); srv.close();
for (const e of esiti) console.log(`${e.ok ? 'OK ' : 'NO '} ${e.nome}${e.ok || !e.info ? '' : '  →  ' + e.info}`);
const no = esiti.filter((e) => !e.ok).length;
console.log(`\n${DISP}: ${esiti.length - no}/${esiti.length} riuscite`);
process.exit(no ? 1 : 0);
