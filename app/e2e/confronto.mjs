// Confronto prototipo / app: apre il prototipo approvato e la schermata dell'app su un Pixel 7 simulato
// (412×915, deviceScaleFactor 1) e salva un'immagine affiancata, prototipo a SINISTRA e app a DESTRA,
// per il tema chiaro e per quello notte, in /tmp/shots/confronto/.
//
// USO (dalla cartella app/, dopo `npm run build`):
//   node e2e/confronto.mjs <prototipo> <percorso dell'app> [opzioni]
//     <prototipo>   nuovo | prepara | giornata | cerca | avvisi   (percorsi/<nome>/index.html su origin/main)
//     <percorso>    la parte dopo il # dell'app, es. "#/prepara/chiarisci" o "#/impostazioni"
//   opzioni:
//     --nome <testo>        nome del file (predefinito: <prototipo>-<percorso>)
//     --prepara <file.mjs>  modulo che prepara i dati dell'app: export default async ({ page, URL }) => { ... }
//                           (gira dopo la prima apertura; per esempio scrive il viaggio in IndexedDB come e2e/fetta2.mjs)
//     --proto-js "<codice>" codice eseguito nel prototipo per portarlo nello stato giusto (es. cliccare una tappa)
//     --app-js "<codice>"   codice eseguito nell'app dopo l'apertura del percorso
//     --attesa <ms>         attesa prima dello scatto (predefinita 1200: foto e mappe)
//     --intera              schermata intera (scorrimento) invece della sola parte visibile
//   esempio:
//     node e2e/confronto.mjs prepara "#/prepara/raccogli" --proto-js "document.querySelector('[data-step=\"0\"]')?.click()"
//
// I prototipi si servono da un worktree in sola lettura di origin/main (/home/user/wt/main-proto, creato se manca).
// Claude, Google e Open-Meteo non vengono chiamati davvero: l'app usa Claude simulato (senza chiave).
// Guardate SEMPRE l'immagine (Read sul file .png) e correggete le differenze.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const argv = process.argv.slice(2);
const opz = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const CON_VALORE = ['--nome', '--prepara', '--proto-js', '--app-js', '--attesa'];
const [proto, percorso] = argv.filter((a, i) => !a.startsWith('--') && !CON_VALORE.includes(argv[i - 1]));
const PROTOTIPI = ['nuovo', 'prepara', 'giornata', 'cerca', 'avvisi'];
if (!PROTOTIPI.includes(proto) || !percorso?.startsWith('#/')) {
  console.error('Uso: node e2e/confronto.mjs <nuovo|prepara|giornata|cerca|avvisi> "#/percorso/app" [--nome x] [--prepara file.mjs] [--proto-js codice] [--app-js codice] [--attesa ms] [--intera]');
  process.exit(2);
}
const REPO = process.env.REPO || '/home/user/budapest-app';
const MAIN = process.env.MAIN_WT || '/home/user/wt/main-proto';
if (!fs.existsSync(path.join(MAIN, 'percorsi'))) execFileSync('git', ['-C', REPO, 'worktree', 'add', '--detach', MAIN, 'origin/main'], { stdio: 'inherit' });
const DIST = path.resolve('dist');
if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error('Manca dist/: eseguite prima npm run build'); process.exit(2); }
const OUT = '/tmp/shots/confronto'; fs.mkdirSync(OUT, { recursive: true });
const nome = opz('--nome') || `${proto}-${percorso.replace(/[#/]+/g, '-').replace(/^-|-$/g, '')}`;
const attesa = Number(opz('--attesa') ?? 1200);

// un solo server statico: /proto/ = worktree di main, /budapest-app/anteprima/ = app costruita
const tipi = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const BASE = '/budapest-app/anteprima/';
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  let f = u.startsWith('/proto/') ? path.join(MAIN, u.slice(7)) : u.startsWith(BASE) ? path.join(DIST, u.slice(BASE.length)) : null;
  if (f && u.endsWith('/')) f = path.join(f, 'index.html');
  if (!f || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': tipi[path.extname(f).toLowerCase()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(0);
await new Promise((ok) => srv.on('listening', ok));
const ORIGINE = `http://localhost:${srv.address().port}`;
const URL = ORIGINE + BASE;

const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, timezoneId: 'Europe/Rome', locale: 'it-IT' });
// niente chiamate a pagamento: Claude e Google bloccati (l'app senza chiave usa comunque Claude simulato)
await ctx.route(/api\.anthropic\.com|googleapis\.com/, (r) => r.abort());
const scatta = async (page, file) => page.screenshot({ path: file, fullPage: argv.includes('--intera') });

const prova = await ctx.newPage();
await prova.clock.install({ time: new Date('2026-12-14T15:00:00Z') });
await prova.goto(URL, { waitUntil: 'networkidle' });
if (opz('--prepara')) { const m = await import(path.resolve(opz('--prepara'))); await m.default({ page: prova, URL }); }

const coppie = [];
for (const tema of ['A', 'B']) {
  // prototipo: tema con la classe del body (A chiaro, B notte), come il suo pulsante
  const pp = await ctx.newPage();
  await pp.goto(`${ORIGINE}/proto/percorsi/${proto}/index.html`, { waitUntil: 'load' });
  await pp.waitForTimeout(500);
  if (opz('--proto-js')) { await pp.evaluate(opz('--proto-js')); await pp.waitForTimeout(400); }
  await pp.evaluate((t) => { if (document.body.className !== t) document.querySelector('[data-tema]')?.dispatchEvent(new MouseEvent('click', { bubbles: true })); if (document.body.className !== t) document.body.className = t; }, tema);
  await pp.waitForTimeout(attesa);
  const fp = `${OUT}/.${nome}-${tema}-proto.png`; await scatta(pp, fp); await pp.close();

  // app: il tema si sceglie nelle impostazioni salvate (chiaro / notte)
  await prova.evaluate(async (t) => {
    const db = await new Promise((ok, ko) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); r.onerror = ko; });
    const imp = await new Promise((ok) => { const q = db.transaction('impostazioni').objectStore('impostazioni').get('principali'); q.onsuccess = () => ok(q.result ?? {}); });
    await new Promise((ok) => { const tx = db.transaction('impostazioni', 'readwrite'); tx.objectStore('impostazioni').put({ ...imp, tema: t }, 'principali'); tx.oncomplete = ok; });
    db.close();
  }, tema === 'A' ? 'chiaro' : 'notte');
  await prova.goto(URL + percorso); await prova.reload({ waitUntil: 'networkidle' });
  if (opz('--app-js')) { await prova.evaluate(opz('--app-js')); await prova.waitForTimeout(400); }
  await prova.waitForTimeout(attesa);
  const fa = `${OUT}/.${nome}-${tema}-app.png`; await scatta(prova, fa);
  coppie.push({ tema, fp, fa });
}

// immagine affiancata: prototipo a sinistra, app a destra, con le etichette
const img = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
const tavola = await ctx.newPage();
for (const c of coppie) {
  await tavola.setViewportSize({ width: 880, height: 400 });
  await tavola.setContent(`<body style="margin:0;background:#888;font:600 14px system-ui;color:#fff"><div style="display:flex;gap:16px;padding:12px;align-items:flex-start">
    <figure style="margin:0"><figcaption style="padding:0 0 6px">PROTOTIPO · ${proto} · ${c.tema === 'A' ? 'chiaro' : 'notte'}</figcaption><img src="${img(c.fp)}" style="width:412px;display:block"></figure>
    <figure style="margin:0"><figcaption style="padding:0 0 6px">APP · ${percorso}</figcaption><img src="${img(c.fa)}" style="width:412px;display:block"></figure></div></body>`);
  const uscita = `${OUT}/${nome}-${c.tema === 'A' ? 'chiaro' : 'notte'}.png`;
  await tavola.screenshot({ path: uscita, fullPage: true });
  fs.rmSync(c.fp); fs.rmSync(c.fa);
  console.log('salvato', uscita);
}
await b.close(); srv.close();
