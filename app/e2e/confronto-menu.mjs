// Costruire dist e completa-prova; passare il percorso completo come argomento.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const dist = resolve(process.argv[2] ?? '/tmp/budapest-menu-release');
const mime = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const r = u.pathname.startsWith('/prova-completa/') ? dist : null;
  if (!r) return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Pagina di prova per l’archivio originale</title>');
  const file = resolve(r, u.pathname.slice('/prova-completa/'.length) || 'index.html');
  if (!file.startsWith(r + sep)) return res.writeHead(404).end();
  try { res.writeHead(200, { 'cache-control': 'no-store', 'content-type': mime[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file)); }
  catch { res.destroy(); }
}).listen(0);
await new Promise((ok) => srv.on('listening', ok));
const url = `http://localhost:${srv.address().port}`;
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const dati = [
  ['mama', 'Mama Goulash', 'Budapest, Dob u. 31, 1074 Ungheria', 'https://www.mamagoulash.com/menus', 'Gulyásleves', 'Zuppa di manzo alla paprika', 2900, 'Nel pane: +1.000 Ft'],
  ['schnitzel', 'Mama Goulash - Schnitzel House', 'Budapest, Dob u. 16, 1072 Ungheria', 'https://www.mamaschnitzel.com/menus', 'Rántott csirkemell', 'Petto di pollo impanato', 3300, 'Patatine non incluse'],
];
try {
  for (const disp of ['Pixel 7', 'iPhone 13']) {
    const ctx = await b.newContext({ ...devices[disp], locale: 'it-IT', timezoneId: 'Europe/Budapest', serviceWorkers: 'block' });
    let verifiche = 0;
    const err = [];
    await ctx.route('**/*', async (r) => {
      const u = new URL(r.request().url());
      if (u.origin === new URL(url).origin) return r.continue();
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
      const f = (body) => r.fulfill({ json: body, headers });
      if (u.hostname === 'tiles.openfreemap.org') return f({ version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#ddd' } }] });
      if (u.hostname === 'places.googleapis.com') return f({ places: dati.map(([id,nome,formattedAddress],i) =>
        ({ id, displayName: { text: nome }, formattedAddress, location: { latitude: 47.499, longitude: 19.052 + .001*i }, primaryType: 'restaurant', types: ['restaurant'] })) });
      if (u.hostname !== 'api.anthropic.com') return f({});
      const body = r.request().postDataJSON();
      const manda = (out, content = []) => f({ id: 'msg_mock', type: 'message', role: 'assistant', model: body.model,
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 100, output_tokens: 100 }, content: [...content, { type: 'text', text: JSON.stringify(out) }] });
      if (!body.output_config.format.schema.properties.locali) return manda({ testo: '', preferito_id: null, per_posto: [], risultati: [] });
      const n = ++verifiche;
      const domanda = JSON.parse(body.messages.at(-1).content[0].text);
      if (n === 1) {
        assert.equal(domanda.locali.length, 2);
        for (const l of domanda.locali) assert.match(l.indirizzo, /Dob u\. (?:16|31)/);
      } else {
        assert.match(domanda.domanda, /Cosa cambia tra mamma goulash e mamma goulash schnitzel house/);
      }
      assert.equal(body.tools[0].type, 'web_search_20250305');
      assert.deepEqual(body.tools[0].allowed_callers, ['direct']);
      assert.doesNotMatch(JSON.stringify(domanda), /Alloggio di prova|47\.499/);
      const locali = dati.map(([id,nome,indirizzo,fonte_url,nomePiatto,spiega,ft,extra]) => ({
        indice: n === 1 ? domanda.locali.findIndex((l) => l.nome === nome) : null,
        nome, indirizzo, fonte_url, adatto: nomePiatto, nota: null, piatti: [{ nome: nomePiatto, spiega, ft, extra }]
      }));
      // La terza richiesta riproduce una fonte citata nel JSON ma mai ricevuta dallo strumento.
      const fonti = locali.map((l) => ({ url: l.fonte_url }));
      const ricevute = n === 3 ? [] : n === 2 ? fonti.slice(0, 1) : fonti;
      return manda({ locali, fonti }, ricevute.length ? [{ type: 'web_search_tool_result', tool_use_id: 'tool_mock',
        content: ricevute.map(({url}) => ({ type: 'web_search_result', url, title: 'Menù ufficiale', encrypted_content: 'mock', page_age: null }))
      }] : []);
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T11:40:00Z'));
    await p.goto(url + '/prova-completa/');
    await p.getByRole('link', { name: 'Copia il viaggio dall’app installata' }).waitFor();
    await p.evaluate(async () => {
      const db = await new Promise((ok, no) => { const r = indexedDB.open('viaggio-prova-completa'); r.onsuccess = () => ok(r.result); r.onerror = no; });
      const tx = db.transaction(['viaggio','impostazioni'], 'readwrite');
      tx.objectStore('viaggio').put({ id: 'demo', destinazione: 'budapest', dal: '2026-12-15', al: '2026-12-17', persone: 2, alloggio: { nome: 'Alloggio di prova', lat: 47.499, lng: 19.05 }, stato: 'pronto', creato: '2026-12-14' }, 'corrente');
      tx.objectStore('impostazioni').put({ chiave: 'test-Claude-solo-mock', chiaveGoogle: 'test-mock', livello: 'bilanciato', claudeSimulato: false }, 'principali');
      await new Promise((ok,no) => { tx.oncomplete = ok; tx.onerror = no; }); db.close();
    });
    await p.goto(url + '/prova-completa/#/cerca');
    await p.reload();
    await p.locator('.big').waitFor();
    await p.getByRole('button', { name: /^Mangiare/ }).first().click();
    await p.getByRole('button', { name: /Mostra.*post/ }).click();
    for (const [,nome] of dati) await p.getByRole('button', { name: 'Confronta ' + nome, exact: true }).click();
    await p.getByRole('button', { name: 'Confronta', exact: true }).click();
    const dialog = p.getByRole('dialog', { name: 'Confronto' });
    assert.equal(verifiche, 0);
    const menu = dialog.getByRole('region', {name:'Menù e prezzi'});
    await menu.getByRole('button', { name: 'Confronta menù e prezzi' }).click();
    await menu.getByText('Zuppa di manzo alla paprika', { exact: true }).waitFor();
    await menu.getByText('Patatine non incluse', { exact: true }).waitFor();
    assert.match(await menu.innerText(), /2\.900 Ft[\s\S]*3\.300 Ft|3\.300 Ft[\s\S]*2\.900 Ft/);
    assert.deepEqual((await menu.getByRole('link', { name: /Apri il menù consultato/ }).evaluateAll((els) => els.map((e) => e.href))).sort(), dati.map((d) => d[3]).sort());
    assert.equal(await menu.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), true);
    await dialog.getByRole('button', { name: 'Chiudi' }).click();
    await p.goto(url + '/prova-completa/#/adesso');
    await p.goto(url + '/prova-completa/#/cerca');
    await p.getByRole('textbox', { name: 'Cosa cercate' }).fill('Cosa cambia tra mamma goulash e mamma goulash schnitzel house?');
    await p.getByRole('textbox', { name: 'Cosa cercate' }).press('Enter');
    await p.getByRole('heading', { name: 'Guida turistica' }).waitFor();
    await p.getByText(/Ho verificato un solo menù/).waitFor();
    assert.equal(await p.getByText('Patatine non incluse').count(), 0);
    await p.getByRole('button', { name: 'Riprova la verifica' }).click();
    await p.getByText(/Non ho trovato menù verificabili/).waitFor();
    assert.equal(await p.getByRole('link', { name: /Apri il menù consultato/ }).count(), 0);
    assert.deepEqual(err, []);
    assert.equal(verifiche, 3);
    await ctx.close();
    console.log(`OK ${disp}: confronto nativo, domanda libera, prezzi in Ft, fonti parziali o mancanti`);
  }
} finally { await b.close(); srv.close(); }
