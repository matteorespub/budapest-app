// Costruire dist e completa-prova; passare il percorso completo come argomento.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const dist = resolve(process.argv[2] ?? 'dist-prova');
const mime = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const r = u.pathname.startsWith('/prova-completa/') ? dist : null;
  if (!r) return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Pagina di prova per l’archivio originale</title>');
  const file = resolve(r, u.pathname.slice('/prova-completa/'.length) || 'index.html');
  if (!file.startsWith(r + sep)) return res.writeHead(404).end();
  try { res.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file)); }
  catch { res.destroy(); }
}).listen(0);
await new Promise((ok) => srv.on('listening', ok));
const url = `http://localhost:${srv.address().port}`;
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const [dispositivo, tema] of [['Pixel 7', 'notte'], ['iPhone 13', 'chiaro']]) {
    const ctx = await b.newContext({ ...devices[dispositivo], locale: 'it-IT', timezoneId: 'Europe/Budapest' });
    let pagate = 0;
    await ctx.route('https://api.anthropic.com/**', (r) => { pagate++; return r.abort(); });
    await ctx.route('https://*.googleapis.com/**', (r) => { pagate++; return r.abort(); });
    await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } }));
    const p = await ctx.newPage();
    const errori = [];
    p.on('pageerror', (e) => errori.push(e.message));
    await p.goto(url + '/anteprima/');
    await p.evaluate(async () => {
      const d = await new Promise((ok, ko) => {
        const r = indexedDB.open('viaggio', 3);
        r.onupgradeneeded = () => {
          for (const s of ['viaggio','impostazioni','piano','memoria','foto']) r.result.createObjectStore(s);
          for (const s of ['luoghi','idee','prenotazioni','tratte']) r.result.createObjectStore(s, { keyPath: 'id' });
        };
        r.onsuccess = () => ok(r.result); r.onerror = ko;
      });
      const tx = d.transaction(['viaggio','impostazioni','idee','foto'], 'readwrite');
      tx.objectStore('viaggio').put({ id: 'demo', destinazione: 'budapest', dal: '2026-12-15', al: '2026-12-20', persone: 2, alloggio: { nome: 'Alloggio di prova', lat: 47.499, lng: 19.05 }, stato: 'pronto', creato: '2026-12-14' }, 'corrente');
      tx.objectStore('impostazioni').put({ chiave: 'test-Claude', chiaveGoogle: 'test-google', servizioUrl: 'https://work.example.test/', claudeSimulato: false }, 'principali');
      tx.objectStore('idee').put({ id: 'i', testo: 'Un museo al chiuso', aggiunta: '2026-12-14', stato: 'aperta' });
      tx.objectStore('foto').put('non deve essere copiata', 'immagine');
      await new Promise((ok, ko) => { tx.oncomplete = ok; tx.onerror = ko; });
      d.close();
    });
    await p.goto(url + '/prova-completa/');
    await p.getByRole('link', { name: 'Copia il viaggio dall’app installata' }).click();
    await p.getByRole('button', { name: 'Copia il viaggio', exact: true }).click();
    await p.waitForURL(/#\/adesso/);
    const effettivi = await p.evaluate(async () => {
      const db = (n) => new Promise((ok, ko) => { const r = indexedDB.open(n); r.onsuccess = () => ok(r.result); r.onerror = ko; });
      const x = await db('viaggio-prova-completa'), o = await db('viaggio');
      const get = (db, s, k) => new Promise((ok) => { db.transaction(s).objectStore(s).get(k).onsuccess = (e) => ok(e.target.result); });
      const out = await Promise.all([get(x,'viaggio','corrente'), get(x,'idee','i'), get(x,'impostazioni','principali'), get(x,'foto','immagine'), get(o,'impostazioni','principali')]);
      x.close(); o.close(); return out;
    });
    assert.equal(effettivi[0].id, 'demo'); assert.equal(effettivi[1].testo, 'Un museo al chiuso');
    assert.equal(effettivi[2], undefined); assert.equal(effettivi[3], undefined); assert.equal(effettivi[4].claudeSimulato, false);
    await p.goto(url + '/prova-completa/#/impostazioni');
    await p.getByRole('button', { name: tema === 'notte' ? 'Notte' : 'Chiaro', exact: true }).click();
    await p.getByRole('button', { name: 'Copia la chiave dall’app installata', exact: true }).click();
    assert.equal(await p.getByRole('switch', { name: 'Claude simulato' }).isChecked(), true);
    for (const [nome, hash] of [['Adesso','adesso'], ['Prepara','prepara'], ['Cerca','cerca'], ['Strumenti','strumenti']]) {
      await p.goto(url + '/prova-completa/#/' + hash);
      const n = p.getByRole('navigation', { name: 'Sezioni' }).getByRole('link', { name: nome });
      await n.waitFor();
      assert.equal(await n.getAttribute('aria-current'), 'page');
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, nome + ' senza overflow');
    }
    await p.goto(url + '/prova-completa/#/prepara/raccogli');
    await p.getByRole('button', { name: /Un museo al chiuso/ }).waitFor();
    await p.screenshot({ path: '/tmp/prova-completa-' + tema + '.png' });
    const scope = await p.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    assert.equal(scope, url + '/prova-completa/');
    await ctx.setOffline(true);
    await p.reload();
    await p.getByRole('button', { name: /Un museo al chiuso/ }).waitFor();
    assert.deepEqual(errori, []); assert.equal(pagate, 0);
    console.log(`OK ${dispositivo}: quattro sezioni, copia isolata, simulazione, tema ${tema} e riapertura offline`);
    await ctx.close();
  }
} finally { await b.close(); srv.close(); }
