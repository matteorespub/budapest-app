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
  try { res.writeHead(200, { 'cache-control': 'no-store', 'content-type': mime[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file)); }
  catch { res.destroy(); }
}).listen(0);
await new Promise((ok) => srv.on('listening', ok));
const url = `http://localhost:${srv.address().port}`;
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pos = { latitude: 47.4994231, longitude: 19.0334217, accuracy: 18 };
try {
  for (const disp of ['Pixel 7', 'iPhone 13']) {
    const ctx = await b.newContext({ ...devices[disp], locale: 'it-IT', timezoneId: 'Europe/Budapest', serviceWorkers: 'block', permissions: ['geolocation'], geolocation: pos });
    const errori = [];
    let richieste = 0;
    await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } }));
    await ctx.route('https://api.anthropic.com/**', async (r) => {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      richieste++;
      const body = r.request().postDataJSON();
      const messaggio = JSON.parse(body.messages.at(-1).content[0].text);
      assert.match(messaggio.richiesta, /prima di pranzo/);
      assert.equal(messaggio.prossima.nome, 'Labirinto');
      assert.equal(messaggio.prossima.ora, '14:30');
      assert.equal(messaggio.minutiDaRiservareAlPranzo, 60);
      assert.deepEqual(messaggio.areaApprossimativa, { lat:47.5, lng:19.03 });
      assert.doesNotMatch(JSON.stringify(body), /47\.4994231|19\.0334217|Alloggio di prova/);
      const fonte = 'https://www.budapestinfo.hu/it/attrazioni';
      const posti = [
        { nome: 'Passeggiata al Bastione', lat: 47.501, lng: 19.035, minuti: 15, cosa: 'Guardate il Danubio dal belvedere.', nota: 'Solo esterni.', trepassi: 'Piazza Szentháromság → terrazza', esterno: true, fonte_url: fonte },
        { nome: 'Tappa con fonte inventata', lat: 47.5, lng: 19.03, minuti: 10, cosa: 'Non deve comparire', nota: '', trepassi: '', esterno: true, fonte_url: 'https://example.test/inventato' },
      ];
      await r.fulfill({ headers: cors, json: { id: 'msg_mock', type: 'message', role: 'assistant', model: body.model,
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 100, output_tokens: 150 }, content: [
          { type: 'web_search_tool_result', tool_use_id: 'tool_mock', content: [{ type: 'web_search_result', url: fonte, title: 'Guida di Budapest', encrypted_content: 'mock', page_age: null }] },
          { type: 'text', text: JSON.stringify({ posti, zona: [{ testo: 'Un dettaglio turistico della zona.', fonte_url: fonte }], fonti: [{ url: fonte }, { url: 'https://example.test/inventato' }] }) },
        ] } });
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errori.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T11:37:00Z'));
    await p.goto(url + '/prova-completa/');
    await p.getByRole('link', { name: 'Copia il viaggio dall’app installata' }).waitFor();
    await p.evaluate(async () => {
      const db = await new Promise((ok, no) => { const r = indexedDB.open('viaggio-prova-completa'); r.onsuccess = () => ok(r.result); r.onerror = no; });
      const tx = db.transaction(['viaggio','impostazioni','piano','luoghi'], 'readwrite');
      tx.objectStore('viaggio').put({ id: 'demo', destinazione: 'budapest', dal: '2026-12-15', al: '2026-12-18', persone: 2, alloggio: { nome: 'Alloggio di prova', lat: 47.499, lng: 19.02 }, stato: 'pronto', creato: '2026-12-14' }, 'corrente');
      tx.objectStore('impostazioni').put({ chiave: 'test-Claude-solo-mock', livello: 'bilanciato', claudeSimulato: false }, 'principali');
      tx.objectStore('piano').put({ giorni: [
        { data: '2026-12-15', titolo: 'Arrivo', voci: [] },
        { data: '2026-12-16', titolo: 'Oggi a Buda', voci: [{ id:'pranzo-previsto', testo:'Pranzo', durata:60 }, { id:'lab', luogoId:'lab', durata:40, bloccata:870 }],
          cambiSulPosto: [{ ora: 725, fatto: 'Passeggiata in centro', rinviata: { id: 'vecchio_castello', nome: 'Castello di Buda' } }] },
        { data: '2026-12-17', titolo: 'Domani a Pest', voci: [{ id:'museo', luogoId:'museo', durata:60, bloccata:960 }] },
        { data: '2026-12-18', titolo: 'Ultimo giorno', voci: [] },
      ], criteri: { inizio: 570, limitePiedi: 20, pranzo: true, cena: false }, confermati: [], note: [], aggiornato: 'base' }, 'corrente');
      for (const [id,nome,lng,durata] of [['c','Castello di Buda',19.04,90],['lab','Labirinto',19.036,40],['museo','Museo',19.056,60]]) {
        tx.objectStore('luoghi').put({ id, nome, tipo:'museo', lat:47.5, lng, durata, orari:null, allAperto:false, prenotare:false, fonte:'maps', verificato:true, stato:'parco', aggiunto:'2026-12-14', ...(id === 'lab' ? { fisso:{data:'2026-12-16',ora:870} } : {}) });
      }
      await new Promise((ok,no) => { tx.oncomplete = ok; tx.onerror = no; }); db.close();
    });
    const piano = () => p.evaluate(async () => {
      const d = await new Promise((ok) => { const r = indexedDB.open('viaggio-prova-completa'); r.onsuccess = () => ok(r.result); });
      const x = await new Promise((ok) => { d.transaction('piano').objectStore('piano').get('corrente').onsuccess = (e) => ok(e.target.result); });
      d.close(); return x;
    });
    const prima = await piano();
    await p.goto(url + '/prova-completa/#/prepara/rivedi'); await p.reload();
    await p.getByRole('button', { name: 'Quando recuperare le tappe saltate' }).waitFor();
    await p.getByRole('button', { name: 'Quando recuperare le tappe saltate' }).click();
    await p.getByRole('dialog', { name: 'Tappe da recuperare' }).getByRole('button', { name: 'Vedi cosa cambia' }).first().click();
    await p.getByRole('region', { name: 'Cosa cambia' }).getByText(/Castello di Buda/).waitFor();
    assert.deepEqual(await piano(), prima);
    await p.getByRole('dialog', { name: 'Cosa cambia' }).getByRole('button', { name: 'Conferma', exact: true }).click();
    await p.getByRole('button', { name: 'Quando recuperare le tappe saltate' }).waitFor({ state: 'detached' });
    const conCastello = await piano();
    assert.deepEqual(conCastello.giorni[1], prima.giorni[1]);
    assert.ok(conCastello.giorni.slice(2).some((g) => g.voci.some((v) => v.luogoId === 'c')));

    await p.getByRole('button', { name: 'Modifica con l’IA' }).click();
    const chat = p.getByRole('textbox', { name: 'Rispondete o chiedete altro' });
    await chat.fill('Cosa c’è qui vicino da visitare a piedi prima di pranzo?');
    await chat.press('Enter');
    const pausa = p.getByRole('dialog', { name: 'Cosa c’è qui vicino?' });
    await pausa.getByText('Labirinto alle 14:30', { exact:true }).waitFor();
    await pausa.getByText(/Fino a 30 min per la pausa/).waitFor();
    await pausa.getByText(/Il pranzo è flessibile: tengo 60 min/).waitFor();
    assert.equal(await pausa.getByRole('button', { name:'Trova idee e informazioni' }).isDisabled(), true);
    await pausa.getByRole('button', { name: 'Usa la mia posizione' }).click();
    await pausa.getByText('Posizione usata sul telefono per stimare le distanze.').waitFor();
    await pausa.getByRole('button', { name:'Approfondisci sul web' }).click();
    await pausa.getByText('Piazza Szentháromság → terrazza').waitFor();
    assert.equal(await pausa.getByText('Tappa con fonte inventata').count(), 0);
    await pausa.locator('article').filter({ hasText:'Guardate il Danubio dal belvedere.' }).getByRole('button', { name:'Vedi come entra nel piano' }).click();
    const diff = p.getByRole('dialog', { name:'Cosa cambia' });
    await diff.getByText(/Passeggiata al Bastione/).first().waitFor();
    assert.deepEqual(await piano(), conCastello);
    await diff.getByRole('button', { name:'Conferma', exact:true }).click();
    await p.getByRole('link', { name:'Indicazioni per Passeggiata al Bastione' }).waitFor();
    const dopo = await piano();
    assert.equal(dopo.giorni[1].voci.find((v) => v.id === 'lab').bloccata, 870);
    assert.deepEqual(dopo.giorni[1].voci.filter((v) => v.testo === 'Pranzo').map((v) => v.id), ['pranzo-previsto']);
    assert.deepEqual(dopo.giorni.slice(2), conCastello.giorni.slice(2));
    assert.doesNotMatch(JSON.stringify(dopo), /47\.4994231|19\.0334217/);
    assert.deepEqual(errori, []);
    assert.equal(richieste, 1);
    console.log(`OK ${disp}: recupero Castello, GPS senza coordinate esatte, passeggiata e pranzo prima del Labirinto`);
    await ctx.close();
  }
} finally { await b.close(); srv.close(); }
