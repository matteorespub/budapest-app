// Dopo npm run build: NODE_PATH=... CHROMIUM_PATH=... node e2e/cerca-google.mjs
// Le API esterne sono simulate: nessuna chiave vera, nessun addebito.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import dati from './giornata-dati.mjs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const dist = resolve(process.env.DIST_APP ?? 'dist');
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
const caffe = luogo('caffe', 'Caffetteria Esempio', 'cafe');
const bar = luogo('bar', 'Cocktail Bar Esempio', 'cocktail_bar');
const georgiano = luogo('geo', 'Ristorante Quercia', 'restaurant', 47.501, 19.054, { primaryTypeDisplayName: { text: 'Ristorante georgiano' } });
const forse = luogo('forse', 'Ristorante Olmo', 'restaurant');
const marca = luogo('marca', 'SPAR di prova', 'store');
const thai = luogo('thai', 'Thai di prova vicino', 'thai_restaurant');
const thaiLontano = luogo('thai-lontano', 'Thai di prova lontano', 'thai_restaurant', 47.555, 19.10);
const ungherese = luogo('ung', 'Ungherese da escludere', 'hungarian_restaurant');
const gom = ['--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: gom });
try {
  for (const [tema, device] of [['chiaro', 'Pixel 7'], ['notte', 'iPhone 13']]) {
    const ctx = await b.newContext({ ...devices[device], defaultBrowserType: undefined, locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block' });
    await ctx.grantPermissions(['geolocation']);
    await ctx.setGeolocation({ latitude: 47.4945, longitude: 19.0685, accuracy: 18 });
    const chiamate = [];
    const richiesteDettagli = [];
    await ctx.route('**/*', async (r) => {
      const u = new URL(r.request().url());
      if (u.origin === new URL(url).origin) return r.continue();
      const f = (body) => r.fulfill({ json: body, headers: { 'Access-Control-Allow-Origin': '*' } });
      if (u.hostname === 'tiles.openfreemap.org') return f({ version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#ddd' } }] });
      if (u.hostname !== 'places.googleapis.com') return r.abort();
      if (u.pathname.endsWith('/media')) return f({ photoUri: 'https://img.example.test/foto.jpg' });
      if (u.pathname === '/v1/places/bistrot' && !u.search) return f({ photos: [{ name: 'places/bistrot/photos/demo', authorAttributions: [{ displayName: 'Autore Esempio' }] }] });
      if (u.pathname === '/v1/places/bistrot' && u.search) {
        richiesteDettagli.push(u.pathname);
        return f({ websiteUri: 'https://example.com/menu', nationalPhoneNumber: '+36 1 555 5555',
          regularOpeningHours: { weekdayDescriptions: ['Mercoledì: 11:00–22:00'] } });
      }
      if (u.pathname === '/v1/places/bar' && u.search) {
        richiesteDettagli.push(u.pathname);
        return r.fulfill({ status: 403, json: { error: { message: 'Prova' } }, headers: { 'Access-Control-Allow-Origin': '*' } });
      }
      const c = r.request().postDataJSON() ?? {};
      chiamate.push(c);
      if (c.includedType === 'thai_restaurant' || c.includedTypes?.includes('thai_restaurant')) return f({ places: [thai, thaiLontano, ungherese] });
      if (u.pathname.endsWith(':searchText')) {
        if (/georgian|grúz/.test(c.textQuery ?? '')) return f({ places: [georgiano, forse] });
        return f({ places: /^spar$/i.test(c.textQuery) ? [marca] : [bistrot] });
      }
      if (c.includedTypes?.includes('grocery_store')) return f({ places: [...spesa, farmacia] });
      if (c.includedTypes?.includes('pharmacy')) return f({ places: [farmacia] });
      if (c.includedTypes?.includes('atm')) return f({ places: [luogo('atm', 'Bancomat di prova', 'atm')] });
      if (c.includedTypes?.includes('public_bathroom')) return f({ places: [luogo('wc', 'Bagno di prova', 'public_bathroom')] });
      if (c.includedTypes?.includes('coffee_shop')) return f({ places: [caffe, bistrot] });
      if (c.includedTypes?.includes('cocktail_bar')) return f({ places: [bar] });
      return f({ places: c.includedTypes?.includes('bar_and_grill') ? [bistrot, chiuso, chiude, caffe] : [] });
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
    if (process.env.DB_APP) await p.getByRole('link', {name:'Copia il viaggio dall’app installata'}).waitFor();
    await dati({ page: p, dbNome: process.env.DB_APP });
    await p.evaluate(async ({ tema, dbNome }) => {
      const db = await new Promise((ok) => { const r = indexedDB.open(dbNome); r.onsuccess = () => ok(r.result); });
      const imp = await new Promise((ok) => { const s = db.transaction('impostazioni').objectStore('impostazioni').get('principali'); s.onsuccess = () => ok(s.result); });
      await new Promise((ok) => { const tx = db.transaction('impostazioni', 'readwrite'); tx.objectStore('impostazioni').put({ ...imp, tema, chiaveGoogle: 'test-mock' }, 'principali'); tx.oncomplete = ok; });
      db.close();
    }, { tema, dbNome: process.env.DB_APP ?? 'viaggio' });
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
    const scansioniSpesa = () => chiamate.filter((c) => c.includedTypes?.includes('grocery_store'));
    assert.ok(scansioniSpesa().at(-1).excludedPrimaryTypes.includes('pharmacy'));
    const prima = scansioniSpesa().at(-1).locationRestriction.circle.radius;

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
    assert.ok(scansioniSpesa().at(-1).locationRestriction.circle.radius < prima);

    await home();
    await click(/^Mangiare/);
    await click(/Mostra.*post/);
    await righe.filter({ hasText: 'Bistrot Esempio' }).waitFor();
    const filtroOrari = p.getByRole('checkbox', { name: /Nascondi i chiusi/ });
    assert.equal(await filtroOrari.isChecked(), true);
    assert.equal(await righe.filter({ hasText: 'Ristorante Chiuso Esempio' }).count(), 0);
    assert.equal(await righe.filter({ hasText: 'Caffetteria Esempio' }).count(), 0);
    assert.match(await righe.filter({ hasText: 'Ristorante In Chiusura Esempio' }).textContent(), /chiude presto/);
    const primaOrari = chiamate.length;
    await filtroOrari.uncheck();
    await righe.filter({ hasText: 'Ristorante Chiuso Esempio' }).waitFor();
    assert.match(await righe.filter({ hasText: 'Ristorante Chiuso Esempio' }).textContent(), /chiuso all’arrivo/);
    assert.equal(chiamate.length, primaOrari);
    await filtroOrari.check();
    await righe.filter({ hasText: 'Ristorante Chiuso Esempio' }).waitFor({ state: 'detached' });
    await righe.filter({ hasText: 'Bistrot Esempio' }).click();
    await p.getByText('Via Esempio 1').waitFor();
    await p.getByRole('link', { name: 'Foto, recensioni e dettagli su Google Maps' }).waitFor();
    assert.equal(richiesteDettagli.length, 0);
    await click('Dettagli e menu');
    const menu = p.getByRole('link', { name: 'Apri il menu del locale' });
    await menu.waitFor();
    assert.equal(await menu.getAttribute('href'), 'https://example.com/menu');
    assert.equal(richiesteDettagli.length, 1);
    await click('Nascondi dettagli');
    await click('Dettagli e menu');
    await menu.waitFor();
    assert.equal(richiesteDettagli.length, 1);
    await click('Mostra foto');
    await p.getByText('Autore Esempio').waitFor();
    await p.waitForFunction(() => document.querySelector('img[alt="Foto di Bistrot Esempio"]')?.naturalWidth > 0);
    if (process.env.SCREEN) await p.screenshot({ path: `${process.env.SCREEN}/cerca-google-${tema}.png` });
    await home();
    const campo = p.locator('.big input[name=q]');
    await campo.fill('nome: Bistrot Esempio');
    await campo.press('Enter');
    await click(/Mostra.*post/);
    await righe.filter({ hasText: 'Bistrot Esempio' }).waitFor();
    assert.equal(chiamate.at(-1).textQuery, 'Bistrot Esempio');
    assert.ok(chiamate.at(-1).locationBias.circle);
    await home();
    await click(/^Mangiare/);
    await click('Dall’alloggio');
    await click('Cerca con questi criteri');
    await p.waitForFunction(() => !!document.querySelector('.res') && !document.body.textContent.includes('Aggiorno i posti…'));
    assert.equal(chiamate.at(-1).locationRestriction.circle.center.latitude, 47.5003);

    await home();
    await click(/^Caffè e dolci/);
    await click(/Mostra.*post/);
    await righe.filter({ hasText: 'Caffetteria Esempio' }).waitFor();
    assert.equal(await righe.filter({ hasText: 'Bistrot Esempio' }).count(), 0);
    await home();
    await click(/^Bere la sera/);
    await click(/Mostra.*post/);
    await righe.filter({ hasText: 'Cocktail Bar Esempio' }).click();
    await click('Dettagli e menu');
    await p.getByRole('button', { name: 'Riprova dettagli' }).waitFor();

    for (const [servizio, esito] of [['Bancomat', 'Bancomat di prova'], ['Bagno', 'Bagno di prova']]) {
      await home(); await click(/^Servizi/); await click(servizio); await click('Cerca con questi criteri');
      await righe.filter({ hasText: esito }).waitFor();
    }
    await home(); await click(/^Servizi/); await click('Supermercato');
    await p.getByRole('textbox', { name: 'Nome del supermercato' }).fill('SPAR');
    await click('Cerca con questi criteri');
    await righe.filter({ hasText: 'SPAR di prova' }).waitFor();
    assert.equal(chiamate.at(-1).textQuery, 'SPAR');

    await home();
    await campo.fill('ristorante georgiano');
    await campo.press('Enter');
    await click(/Mostra.*post/);
    await righe.filter({ hasText: 'Ristorante Quercia' }).waitFor();
    assert.match(await righe.filter({ hasText: 'Ristorante Olmo' }).textContent(), /cucina da verificare/);
    assert.ok(chiamate.some((c) => c.textQuery === 'Georgian restaurant') && chiamate.some((c) => c.textQuery === 'grúz étterem'));
    assert.equal(await righe.first().innerText().then((t) => t.includes('Ristorante Quercia')), true);
    await home();
    await campo.fill('ristorante senza glutine');
    await campo.press('Enter');
    await click(/Mostra.*post/);
    await righe.filter({ hasText: 'Bistrot Esempio' }).waitFor();
    assert.equal(chiamate.at(-1).textQuery, 'ristorante senza glutine');
    await home();
    await campo.fill('ristorante thailandese');
    await campo.press('Enter');
    await click(/Mostra.*post/);
    await righe.filter({ hasText: 'Thai di prova vicino' }).waitFor();
    assert.equal(await righe.filter({ hasText: 'Ungherese da escludere' }).count(), 0);
    assert.equal(await righe.filter({ hasText: 'Thai di prova lontano' }).count(), 0);
    await click('Indietro');
    await click('Tutta la città');
    assert.equal(await p.getByRole('button', { name: '30 min', exact: true }).count(), 0);
    await click('Cerca con questi criteri');
    await righe.filter({ hasText: 'Thai di prova lontano' }).waitFor();
    assert.equal(await righe.filter({ hasText: 'Ungherese da escludere' }).count(), 0);
    assert.ok(chiamate.at(-1).locationRestriction.rectangle);
    assert.doesNotMatch(await righe.first().textContent(), /\d+ min a piedi/);
    await click('Indietro');
    await click('Vicino a me');
    await p.getByRole('button', { name: /Vicino a me/ }).and(p.locator('[aria-pressed="true"]')).waitFor();
    await click('60 min');
    await click('Cerca con questi criteri');
    await p.waitForFunction(() => !!document.querySelector('.res') && !document.body.textContent.includes('Aggiorno i posti…'));
    assert.equal(chiamate.at(-1).locationRestriction.circle.center.latitude, 47.4945);
    assert.equal(chiamate.at(-1).locationRestriction.circle.radius, 6600);
    await click('Chiedi alla guida altri posti in città');
    await p.getByRole('heading', { name: 'Guida turistica' }).waitFor();
    await p.getByText('Guida in modalità prova', { exact: false }).waitFor();

    await home();
    await campo.fill('Perché la Basilica è dedicata a Santo Stefano?');
    await campo.press('Enter');
    await p.getByRole('heading', { name: 'Guida turistica' }).waitFor();
    await p.getByText(/Sacra Destra/).waitFor();
    await home();
    const scena = await ctx.newPage();
    await scena.setContent('<main style="background:#eee;color:#222;padding:24px">Soggetto di prova</main>');
    const foto = await scena.screenshot({ type: 'png' });
    await scena.close();
    await p.locator('input[aria-label="Foto da spiegare"]').setInputFiles({ name: 'prova.png', mimeType: 'image/png', buffer: foto });
    await p.getByRole('button', { name: 'Analizza la foto' }).waitFor();
    assert.equal(await p.getByText(/Foto non analizzata in modalità prova/).count(), 0);
    await p.getByLabel('Domanda o indizio (facoltativo)').fill('Che monumento è?');
    await click('Analizza la foto');
    await p.getByRole('heading', { name: 'Foto non analizzata in modalità prova' }).waitFor();
    assert.deepEqual(errori, []);
    console.log(`OK tema ${tema}: categorie, distanze e orari, parole chiave e nome, schede su richiesta e nessun errore JS`);
    await ctx.close();
  }
} finally { await b.close(); srv.close(); }
