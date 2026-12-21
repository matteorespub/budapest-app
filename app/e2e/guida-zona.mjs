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
    let richieste = 0; let mappe = 0;
    await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } }));
    await ctx.route('https://places.googleapis.com/**', async (r) => {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status:204, headers:cors });
      const dati = r.request().postDataJSON();
      if (!r.request().url().endsWith(':searchNearby')) return r.fulfill({ headers:cors, json:{} });
      mappe++;
      assert.deepEqual(dati.locationRestriction.circle.center, {latitude:47.5,longitude:19.03});
      assert.doesNotMatch(JSON.stringify(dati), /47\.4994231|19\.0334217/);
      const luogo = (id,text,latitude,longitude) => ({ id, displayName:{text}, location:{latitude,longitude}, primaryTypeDisplayName:{text:'Monumento storico'} });
      return r.fulfill({ headers:cors, json:{ places:[
        luogo('vicino','Approdo storico di prova',47.5021,19.0344),
        luogo('lontano','Attrazione fuori zona',47.45,19.2)
      ] } });
    });
    await ctx.route('https://api.anthropic.com/**', async (r) => {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      richieste++;
      const body = r.request().postDataJSON();
      const messaggio = JSON.parse(body.messages.at(-1).content[0].text);
      assert.equal(messaggio.quartiereIndicato,'Quartiere del Castello di Buda');
      assert.deepEqual(messaggio.areaApprossimativa, {lat:47.5,lng:19.03});
      assert.doesNotMatch(JSON.stringify(body), /47\.4994231|19\.0334217/);
      await r.fulfill({ headers:cors, json:{ id:'msg_empty', type:'message', role:'assistant', model:body.model, stop_reason:'end_turn',
        stop_sequence:null, usage:{input_tokens:100,output_tokens:25}, content:[{ type:'text', text:'{"posti":[],"zona":[],"fonti":[]}' }] } });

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
      tx.objectStore('impostazioni').put({ chiave: 'test-Claude-solo-mock', chiaveGoogle: 'test-mock', livello: 'bilanciato', claudeSimulato: false }, 'principali');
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
    await p.getByRole('button', { name:'Cosa c’è qui vicino?' }).click();
    const pausa = p.getByRole('dialog',{ name:'Cosa c’è qui vicino?' });
    await pausa.getByRole('button',{name:'Usa la mia posizione'}).click();
    const guida = pausa.getByRole('region',{name:'Guida della zona'});
    await guida.getByRole('heading',{name:'Quartiere del Castello di Buda'}).waitFor();
    await guida.getByText('Cosa guardare:',{exact:true}).waitFor();
    assert.equal(richieste,0);
    assert.equal(mappe,0);
    await pausa.getByRole('button',{name:'Approfondisci sul web'}).click();
    await pausa.getByText(/La ricerca online non ha aggiunto nuove informazioni/).waitFor();
    assert.equal(await guida.getByRole('heading',{name:'Quartiere del Castello di Buda'}).isVisible(), true);
    await pausa.getByRole('button',{name:'Trova altri posti sulla mappa'}).click();
    await pausa.getByText('Approdo storico di prova',{exact:true}).waitFor();
    assert.equal(await pausa.getByText('Attrazione fuori zona',{exact:true}).count(),0);
    assert.equal(richieste,1);
    assert.equal(mappe,1);
    await ctx.setOffline(true);
    await pausa.getByRole('button',{name:'Rimuovi posizione'}).click();
    await pausa.getByLabel('Sfoglia la guida di Budapest').selectOption({label:'Quartiere ebraico di Pest'});
    await guida.getByRole('heading',{name:'Quartiere ebraico di Pest'}).waitFor();
    assert.deepEqual(await piano(), prima);
    assert.deepEqual(errori, []);
    console.log(`OK ${disp}: guida indipendente da Claude, ricerca Google con zona approssimata, quartiere manuale`);
    await ctx.close();
  }
} finally { await b.close(); srv.close(); }
