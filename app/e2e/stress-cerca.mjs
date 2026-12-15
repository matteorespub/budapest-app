// USO (da app/, dopo npm run build): node e2e/stress-cerca.mjs dist /tmp/shots/design1/stress
// Stress di Cerca (design1): iPhone 13, iPhone SE, orizzontale, tastiera simulata (viewport ridotta).
// Misura: spazio visibile della lista (tra la parte fissa in alto e quella in basso) e elementi fuori schermo.
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url); const { chromium, devices } = require('playwright');
const DIST = path.resolve(process.argv[2] ?? 'dist'); const BASE = '/budapest-app/anteprima/'; const OUT = process.argv[3] ?? '/tmp/shots/design1/stress'; fs.mkdirSync(OUT, { recursive: true });
const tipi = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); let f = path.join(DIST, u.slice(BASE.length)); if (u.endsWith('/')) f = path.join(f, 'index.html'); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': tipi[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
await new Promise((ok) => srv.on('listening', ok)); const URL = `http://localhost:${srv.address().port}${BASE}`;
const b = await chromium.launch(); const esiti = [];
const misura = (p) => p.evaluate(() => {
  const R = (s) => { const e = document.querySelector(s); if (!e) return null; const st = getComputedStyle(e); if (st.display === 'none') return null; return e.getBoundingClientRect(); };
  const H = innerHeight, W = innerWidth;
  const t = R('.res .u-testata'), m = R('.rmap'), sc = R('nav[aria-label="Sezioni"]'), pi = R('.res .u-piede');
  let top = Math.max(0, t ? t.bottom : 0, m ? m.bottom : 0); let bot = Math.min(H, sc ? sc.top : H, pi ? pi.top : H);
  const fuori = [...document.querySelectorAll('.res button, .res a, .res input, .u-foglio button, .u-foglio input, .u-testata h1')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > W + 1); }).map((e) => e.textContent.trim().slice(0, 30) || e.getAttribute('aria-label'));
  return { H, lista: Math.round(bot - top), quota: (bot - top) / H, fuori };
});
for (const [sig, dev] of [['i13', devices['iPhone 13']], ['se', devices['iPhone SE']]]) {
  const ctx = await b.newContext({ ...dev, deviceScaleFactor: 1, timezoneId: 'Europe/Rome', locale: 'it-IT' });
  await ctx.route(/anthropic|googleapis|open-meteo|frankfurter/, (r) => r.abort());
  const p = await ctx.newPage(); await p.clock.install({ time: new Date('2026-12-14T15:00:00Z') });
  const pausa = (ms = 400) => p.waitForTimeout(ms); const foto = (n) => p.screenshot({ path: `${OUT}/stress-${sig}-${n}.png` });
  const ok = (n, c, i = '') => esiti.push(`${c ? 'OK ' : 'NO '} ${sig} ${n} ${i}`);
  await p.goto(URL, { waitUntil: 'networkidle' });
  const dati = await import(path.resolve('e2e/giornata-dati.mjs')); await dati.default({ page: p, URL }); await p.reload({ waitUntil: 'networkidle' }); await pausa(600);
  await p.evaluate(() => { location.hash = '#/cerca/2026-12-16/1240'; }); await pausa(1200); await foto('01-home');
  await p.getByRole('button', { name: 'Cerca il pranzo' }).click(); await pausa(900); await foto('02-criteri');
  await p.click('.u-piede .u-tasto.pri'); await pausa(2500); await foto('03-ris');
  let g = await misura(p); ok('risultati a riposo: lista ≥ 50%', g.quota >= 0.5 || g.H < 0, JSON.stringify(g));
  await p.evaluate(() => scrollTo(0, 300)); await pausa(300); await foto('04-ris-scorre');
  g = await misura(p); ok('risultati scorrendo: lista ≥ 50% e niente fuori schermo', g.quota >= 0.5 && !g.fuori.length, JSON.stringify(g));
  for (let i = 0; i < 3; i++) { await p.locator('.res .cf').nth(i).click(); await pausa(150); }
  await foto('05-confronto-barra'); g = await misura(p); ok('con la barra del confronto: lista ≥ 50%', g.quota >= 0.5, JSON.stringify(g));
  await p.getByRole('button', { name: 'Affina', exact: true }).click(); await pausa(500);
  await p.focus('.u-foglio .u-ass input');
  await p.setViewportSize({ width: dev.viewport.width, height: Math.round(dev.viewport.height * 0.55) }); await pausa(500); await foto('06-tastiera-affina');
  const campo = await p.evaluate(() => { const r = document.querySelector('.u-foglio .u-ass input').getBoundingClientRect(); const f = document.querySelector('.u-foglio').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), H: innerHeight, foglioTop: Math.round(f.top) }; });
  ok('tastiera: campo Affina visibile e foglio dentro lo schermo', campo.top >= 0 && campo.bottom <= campo.H && campo.foglioTop >= 0, JSON.stringify(campo));
  await p.keyboard.press('Escape'); await pausa(300);
  g = await misura(p); await foto('07-tastiera-lista'); ok('schermo basso (tastiera): lista ≥ 50%', g.quota >= 0.5 && !g.fuori.length, JSON.stringify(g));
  await p.setViewportSize({ width: dev.viewport.height, height: dev.viewport.width }); await pausa(800); await p.evaluate(() => scrollTo(0, 0)); await pausa(200); await foto('08-orizzontale');
  g = await misura(p); ok('orizzontale: lista ≥ 50% e niente fuori schermo', g.quota >= 0.5 && !g.fuori.length, JSON.stringify(g));
  await p.setViewportSize(dev.viewport); await pausa(500);
  const scroll = await p.evaluate(() => document.documentElement.classList.contains('u-bloccato')); ok('pagina sbloccata dopo il foglio', !scroll);
  await ctx.close();
}
await b.close(); srv.close(); console.log(esiti.join('\n')); process.exit(esiti.some((e) => e.startsWith('NO')) ? 1 : 0);
