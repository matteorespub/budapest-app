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

try {
  for (const dispositivo of ['Pixel 7', 'iPhone 13']) {
    const ctx = await b.newContext({ ...devices[dispositivo], locale: 'it-IT', timezoneId: 'Europe/Budapest', serviceWorkers: 'block' });
    const errori = [];
    let richieste = 0;
    await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } }));
    await ctx.route('https://api.anthropic.com/**', async (r) => {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      richieste++;
      const body = r.request().postDataJSON();
      const messaggio = body.messages.at(-1).content[0].text;
      assert.match(messaggio, /Giorno 2026-12-16/);
      assert.match(messaggio, /Museo domani/);
      assert.match(messaggio, /Tour prenotato/);
      const idea = messaggio.split('Frase dell' + String.fromCharCode(39) + 'utente:').at(-1).includes('battello');
      const operazioni = idea ? [] : [{ op: 'sposta', voce_id: 'passeggiata', luogo_id: null, testo: null, data: '2026-12-17', minuti: null, ora: null, dopo_id: null }];
      const testo = idea ? 'Il battello al tramonto è più comodo domani dopo il museo. Orari e biglietti da verificare.' : 'Sposta la passeggiata a domani; il tour prenotato non cambia.';
      await r.fulfill({ headers: cors, json: { id: 'msg_demo', type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 200, output_tokens: 100 }, content: [{ type: 'text', text: JSON.stringify({ tipo: idea ? 'risposta' : 'proposta', testo, operazioni, fonti: [], ricerca: null, criterio: null, esempi: [], opzioni: [], scelta: null }) }] } });
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errori.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T10:00:00Z'));
    await p.goto(url + '/prova-completa/');
    await p.getByRole("link", { name: "Copia il viaggio dall’app installata" }).waitFor();
    await p.evaluate(async () => {
      const db = await new Promise((ok, no) => { const r = indexedDB.open('viaggio-prova-completa'); r.onsuccess = () => ok(r.result); r.onerror = no; });
      const tx = db.transaction(['viaggio','impostazioni','piano','luoghi'], 'readwrite');
      tx.objectStore('viaggio').put({ id: 'demo', destinazione: 'budapest', dal: '2026-12-15', al: '2026-12-17', persone: 2, alloggio: { nome: 'Alloggio di prova', lat: 47.499, lng: 19.05 }, stato: 'pronto', creato: '2026-12-14' }, 'corrente');
      tx.objectStore('impostazioni').put({ chiave: 'test-Claude-solo-mock', livello: 'bilanciato', claudeSimulato: false }, 'principali');
      tx.objectStore('piano').put({ giorni: [
        { data: '2026-12-15', titolo: 'Arrivo', voci: [] },
        { data: '2026-12-16', titolo: 'Oggi a Buda', voci: [
          { id: 'visita', luogoId: 'visita', durata: 45 },
          { id: 'passeggiata', testo: 'Passeggiata sul fiume', durata: 30 },
          { id: 'tour', luogoId: 'tour', durata: 60, bloccata: 14 * 60 }
        ] },
        { data: '2026-12-17', titolo: 'Domani a Pest', voci: [{ id: 'museo', luogoId: 'museo', durata: 60 }] }
      ], criteri: { inizio: 570, limitePiedi: 20, pranzo: false, cena: false }, confermati: ['2026-12-15','2026-12-16','2026-12-17'], note: [], aggiornato: 'base' }, 'corrente');
      for (const [id,nome] of [['visita','Visita iniziale'],['parco','Alternativa coperta'],['museo','Museo domani'],['tour','Tour prenotato']]) {
        tx.objectStore('luoghi').put({ id, nome, tipo: 'museo', lat: 47.5, lng: 19.05, durata: 45, orari: null, allAperto: false, prenotare: false, fonte: 'maps', verificato: true, stato: 'parco', aggiunto: '2026-12-14', ...(id === 'tour' ? { fisso: { data: '2026-12-16', ora: 840 } } : {}) });
      }
      await new Promise((ok,no) => { tx.oncomplete = ok; tx.onerror = no; }); db.close();
    });
    const piano = () => p.evaluate(async () => {
      const d = await new Promise((ok) => { const r = indexedDB.open('viaggio-prova-completa'); r.onsuccess = () => ok(r.result); });
      const valore = await new Promise((ok) => { d.transaction('piano').objectStore('piano').get('corrente').onsuccess = (e) => ok(e.target.result); });
      d.close(); return valore;
    });
    const prima = await piano();
    await p.goto(url + '/prova-completa/#/prepara/rivedi');
    await p.reload();
    await p.waitForURL(/giorno\/2026-12-16$/);
    await p.getByRole('button', { name: /Visita iniziale, alle/ }).click();
    await p.getByRole('button', { name: /Sostituisci con un’alternativa/ }).click();
    await p.getByRole('button', { name: /Alternativa coperta/ }).click();
    await p.getByRole('dialog', { name: 'Cosa cambia' }).waitFor();
    assert.deepEqual(await piano(), prima);
    await p.getByRole('dialog', { name: 'Cosa cambia' }).getByRole('button', { name: /^Conferma/ }).click();
    await p.getByRole('button', { name: /Alternativa coperta, alle/ }).waitFor();
    const sostituito = await piano();
    await p.keyboard.press('Escape');
    assert.deepEqual(sostituito.giorni[2], prima.giorni[2]);
    assert.deepEqual(sostituito.confermati, ['2026-12-15', '2026-12-17']);
    await p.getByText('Altre azioni per il giorno', { exact: true }).click();
    await p.getByRole('button', { name: 'Valuta una nuova idea' }).click();
    await p.getByRole('textbox', { name: 'Nuova idea' }).fill('Un battello al tramonto');
    await p.getByRole('button', { name: 'Tieni da parte' }).click();
    await p.getByText('Salvata in Raccogli. L’itinerario non è cambiato.').waitFor();
    await p.getByRole('button', { name: 'Valuta con l’IA' }).click();
    await p.getByText('Il battello al tramonto è più comodo domani dopo il museo. Orari e biglietti da verificare.').waitFor();
    assert.deepEqual(await piano(), sostituito);
    await p.keyboard.press('Escape');
    await p.getByRole('button', { name: 'Modifica con l’IA' }).click();
    await p.getByRole('textbox', { name: 'Rispondete o chiedete altro' }).fill('Sposta la passeggiata a domani');
    await p.getByRole('dialog').getByRole('button', { name: 'Invia' }).click();
    const diff = p.getByRole('region', { name: 'Cosa cambia' });
    await diff.waitFor();
    assert.match(await diff.innerText(), /mer.*16/i);
    assert.match(await diff.innerText(), /gio.*17/i);
    assert.deepEqual(await piano(), sostituito);
    await p.getByRole('dialog').getByRole('button', { name: 'Conferma', exact: true }).click();
    await p.getByText('Fatto: il piano è aggiornato.').waitFor();
    const dopo = await piano();
    assert.deepEqual(dopo.giorni[0], prima.giorni[0]);
    assert.deepEqual(dopo.giorni[1].voci.find((v) => v.id === 'tour'), prima.giorni[1].voci.find((v) => v.id === 'tour'));
    assert.equal(dopo.giorni[2].voci.at(-1).id, 'passeggiata');
    assert.deepEqual(dopo.confermati, ['2026-12-15']);
    assert.equal(richieste, 2);
    assert.deepEqual(errori, []);
    console.log(`OK ${dispositivo}: oggi, sostituzione, piano immutato fino a conferma, idea salvata e valutata, spostamento tra giorni, prenotazione intatta`);
    await ctx.close();
  }
} finally { await b.close(); srv.close(); }
