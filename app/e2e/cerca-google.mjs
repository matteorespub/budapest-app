// Dopo npm run build: NODE_PATH=... CHROMIUM_PATH=... node e2e/cerca-google.mjs
// Le API esterne sono simulate: nessuna chiave vera, nessun addebito.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import dati from './giornata-dati.mjs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const dist = resolve('dist');
const base = '/budapest-app/anteprima/';
const mime = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json' };
const srv = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const path = resolve(dist, pathname.slice(base.length) || 'index.html');
  if (!pathname.startsWith(base) || !path.startsWith(dist + sep)) return res.writeHead(404).end();
  try { const file = await readFile(path); res.writeHead(200, { 'content-type': mime[extname(path)] ?? 'application/octet-stream' }).end(file); }
  catch { res.writeHead(404).end(); }
}).listen(0);
await new Promise((ok) => srv.on('listening', ok));
const url = `http://localhost:${srv.address().port}${base}`;
const luogo = (id, name, primaryType, lat = 47.5009, lng = 19.054, extra = {}) => ({
  id, displayName: { text: name }, location: { latitude: lat, longitude: lng }, primaryType, types: [primaryType], ...extra,
});
const bistrot = luogo('bistrot', 'Bistrot Esempio', 'bar_and_grill', 47.5009, 19.054, {
  priceLevel: 'PRICE_LEVEL_EXPENSIVE', formattedAddress: 'Via Esempio 1',
  googleMapsUri: 'https://maps.google.com/?q=test',
});
const periodi = (da, a) => ({ periods: [{
  open: { day: 3, hour: da[0], minute: da[1] }, close: { day: 3, hour: a[0], minute: a[1] },
}] });
const chiuso = luogo('chiuso', 'Ristorante Chiuso Esempio', 'restaurant', 47.5011, 19.054, { regularOpeningHours: periodi([14, 0], [22, 0]) });
const chiude = luogo('chiude', 'Ristorante In Chiusura Esempio', 'restaurant', 47.5011, 19.054, { regularOpeningHours: periodi([11, 0], [13, 0]) });
const spesa = [luogo('alimentari', 'Alimentari Uno', 'grocery_store'), luogo('mini', 'Minimarket Due', 'convenience_store')];
const farmacia = luogo('farmacia', 'Farmacia di Prova', 'pharmacy', 47.501, 19.054, { types: ['pharmacy', 'grocery_store'] });
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--disable-dev-shm-usage'] });
try {
  for (const [tema, device] of [['chiaro', 'Pixel 7'], ['notte', 'iPhone 13']]) {
    const ctx = await b.newContext({ ...devices[device], defaultBrowserType: undefined, locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block' });
    const chiamate = [];
    await ctx.route('**/*', async (r) => {
      const u = new URL(r.request().url());
      if (u.origin === new URL(url).origin) return r.continue();
      if (u.hostname !== 'places.googleapis.com') return r.abort();
      const f = (body) => r.fulfill({ json: body, headers: { 'Access-Control-Allow-Origin': '*' } });
      if (u.pathname.endsWith('/media')) return f({ photoUri: 'https://img.example.test/foto.jpg' });
      if (u.pathname === '/v1/places/bistrot') return f({ photos: [{ name: 'places/bistrot/photos/demo', authorAttributions: [{ displayName: 'Autore Esempio' }] }] });
      const c = r.request().postDataJSON() ?? {};
      chiamate.push(c);
      if (u.pathname.endsWith(':searchText')) return f({ places: [bistrot] });
      if (c.includedTypes?.includes('grocery_store')) return f({ places: [...spesa, farmacia] });
      if (c.includedTypes?.includes('pharmacy')) return f({ places: [farmacia] });
      return f({ places: c.includedTypes?.includes('bar_and_grill') ? [bistrot, chiuso, chiude] : [] });
    });
    await ctx.route('https://img.example.test/foto.jpg', (r) => r.fulfill({
      contentType: 'image/gif', body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
    }));
    const p = await ctx.newPage();
    p.setDefaultTimeout(10000);
    await p.clock.install({ time: new Date('2026-12-16T11:40:00Z') });
    const errori = [];
    p.on('pageerror', (e) => errori.push(e.message));
    await p.goto(url, { waitUntil: 'networkidle' });
    await dati({ page: p });
    await p.evaluate(async (tema) => {
      const db = await new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => ok(r.result); });
      const imp = await new Promise((ok) => { const s = db.transaction('impostazioni').objectStore('impostazioni').get('principali'); s.onsuccess = () => ok(s.result); });
      await new Promise((ok) => { const tx = db.transaction('impostazioni', 'readwrite'); tx.objectStore('impostazioni').put({ ...imp, tema, chiaveGoogle: 'test-mock' }, 'principali'); tx.oncomplete = ok; });
      db.close();
    }, tema);
    await p.goto(url + '#/cerca/2026-12-16/1240', { waitUntil: 'networkidle' });
    await p.reload({ waitUntil: 'networkidle' });
    const click = (name) => p.getByRole('button', { name }).first().click();
    const home = async () => { await p.goto(url + '#/adesso'); await p.locator('.cr').waitFor({ state: 'detached' }); await p.goto(url + '#/cerca/2026-12-16/1240'); await p.locator('.big').waitFor(); };
    const righe = p.locator('.res .u-riga');
    await p.locator('.big').waitFor().catch(async (err) => { console.error(p.url(), (await p.locator('body').textContent())?.slice(0, 1000), errori); throw err; });
    await click(/^Servizi/);
    await p.getByRole('button', { name: 'Scegli cosa cercare' }).waitFor();
    assert.equal(chiamate.length, 0);
    await click('Supermercato');
    await click('Cerca con questi criteri');
    await righe.filter({ hasText: 'Alimentari Uno' }).waitFor();
    assert.equal(await righe.count(), 2);
    assert.ok(chiamate.at(-1).excludedPrimaryTypes.includes('pharmacy'));
    const prima = chiamate.at(-1).locationRestriction.circle.radius;

    await home();
    await click(/^Servizi/);
    await click('Farmacia');
    await click('Cerca con questi criteri');
    await righe.filter({ hasText: 'Farmacia di Prova' }).waitFor();
    assert.equal(await righe.count(), 1);
    await home();
    await click(/^Servizi/);
    await click('Supermercato');
    await click('5 min');
    await click('Cerca con questi criteri');
    await righe.filter({ hasText: 'Alimentari Uno' }).waitFor();
    assert.ok(chiamate.at(-1).locationRestriction.circle.radius < prima);

    await home();
    await click(/^Mangiare/);
    await click(/Mostra .* sulla mappa/);
    await righe.filter({ hasText: 'Bistrot Esempio' }).waitFor();
    const filtroOrari = p.getByRole('checkbox', { name: /Nascondi i chiusi/ });
    assert.equal(await filtroOrari.isChecked(), true);
    assert.equal(await righe.filter({ hasText: 'Ristorante Chiuso Esempio' }).count(), 0);
    assert.match(await righe.filter({ hasText: 'Ristorante In Chiusura Esempio' }).textContent(), /chiude presto/);
    const primaOrari = chiamate.length;
    await filtroOrari.uncheck();
    await righe.filter({ hasText: 'Ristorante Chiuso Esempio' }).waitFor();
    assert.match(await righe.filter({ hasText: 'Ristorante Chiuso Esempio' }).textContent(), /chiuso all’arrivo/);
    assert.equal(chiamate.length, primaOrari);
    await filtroOrari.check();
    await righe.filter({ hasText: 'Ristorante Chiuso Esempio' }).waitFor({ state: 'detached' });
    await click('Bistrot Esempio');
    await p.getByText('Via Esempio 1').waitFor();
    await p.getByRole('link', { name: 'Foto, recensioni e dettagli su Google Maps' }).waitFor();
    await click('Mostra foto');
    await p.getByText('Autore Esempio').waitFor();
    await p.waitForFunction(() => document.querySelector('img[alt="Foto di Bistrot Esempio"]')?.naturalWidth > 0);
    if (process.env.SCREEN) await p.screenshot({ path: `${process.env.SCREEN}/cerca-google-${tema}.png` });
    await home();
    const campo = p.locator('.big input[name=q]');
    await campo.fill('nome: Bistrot Esempio');
    await campo.press('Enter');
    await click(/Mostra .* sulla mappa/);
    await righe.filter({ hasText: 'Bistrot Esempio' }).waitFor();
    assert.equal(chiamate.at(-1).textQuery, 'Bistrot Esempio');
    assert.ok(chiamate.at(-1).locationBias.circle);
    await home();
    await click(/^Mangiare/);
    await click('Dall’alloggio');
    await click('Cerca con questi criteri');
    await p.waitForFunction(() => !!document.querySelector('.res') && !document.body.textContent.includes('Aggiorno i posti…'));
    assert.equal(chiamate.at(-1).locationRestriction.circle.center.latitude, 47.5003);
    assert.deepEqual(errori, []);
    console.log(`OK tema ${tema}: filtri orari, punto di partenza, distanza, esclusione farmacia, foto e nessun errore JS`);
    await ctx.close();
  }
} finally { await b.close(); srv.close(); }
