// Giro completo in locale, senza account Cloudflare:
// accende il servizio con "wrangler dev", poi due telefoni simulati (A e B) usano il vero client
// dell'app (app/src/servizi/rete.ts) per collegarsi col QR e scambiarsi cambi cifrati.
// Uso: npm run giro   (dalla cartella worker)
import { spawn, execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import path from 'node:path';

const qui = path.dirname(fileURLToPath(import.meta.url));
const cartella = path.resolve(qui, '..');
const PORTA = 8799;
const URL_SERVIZIO = `http://127.0.0.1:${PORTA}`;
const ambiente = { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' };
const wrangler = path.join(cartella, 'node_modules', '.bin', 'wrangler');

const rete = await import(path.resolve(cartella, '../app/src/servizi/rete.ts'));
const vapid = JSON.parse(execFileSync('node', [path.join(cartella, 'script/vapid.mjs')]).toString());
const stato = path.join(cartella, '.wrangler', 'giro');

console.log('1. Archivio locale e servizio in ascolto…');
rmSync(stato, { recursive: true, force: true }); // ogni giro parte da zero
execFileSync(wrangler, ['d1', 'migrations', 'apply', 'viaggio-servizio', '--local', '--persist-to', stato], { cwd: cartella, env: { ...ambiente, CI: '1' }, stdio: 'ignore' });
const servizio = spawn(wrangler, ['dev', '--local', '--ip', '127.0.0.1', '--port', String(PORTA), '--persist-to', stato,
  '--var', `VAPID_PUBBLICA:${vapid.VAPID_PUBBLICA}`, '--var', `VAPID_PRIVATA:${vapid.VAPID_PRIVATA}`], { cwd: cartella, env: ambiente, stdio: ['ignore', 'pipe', 'pipe'] });
let registro = '';
servizio.stdout.on('data', (d) => { registro += d; });
servizio.stderr.on('data', (d) => { registro += d; });

let esito = 1;
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(URL_SERVIZIO)).ok) break; } catch { /* non ancora */ }
    if (i > 120) throw new Error('Il servizio locale non parte:\n' + registro);
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.equal(rete.statoRete('').attivo, false);
  assert.deepEqual(await rete.provaServizio(URL_SERVIZIO), { notifiche: true });

  console.log('2. Telefono A crea il viaggio condiviso e mostra il QR');
  const A = await rete.creaViaggioCondiviso(URL_SERVIZIO);
  const qr = rete.codificaQR(A);
  console.log(`   QR: ${qr.length} caratteri`);

  console.log('3. Telefono B inquadra il QR');
  const B = rete.leggiQR(qr);
  assert.deepEqual(B, A);

  console.log('4. A manda tre cambi; B li riceve decifrati');
  const telA = rete.nuovoId(), telB = rete.nuovoId();
  const ora = () => new Date().toISOString();
  const cambiA = [
    { id: rete.nuovoId(), telefono: telA, ora: ora(), dati: { tipo: 'prenotazione', testo: 'Volo FR 1234 Bari → Budapest, 2 passeggeri' } },
    { id: rete.nuovoId(), telefono: telA, ora: ora(), dati: { tipo: 'tappa', luogo: 'Zoo Café', giorno: '2026-12-17', ora: '15:00', fisso: true } },
    { id: rete.nuovoId(), telefono: telA, ora: ora(), dati: { tipo: 'idea', testo: 'terme' } },
  ];
  for (const c of cambiA) await rete.inviaCambio(A, c);
  const ritentato = await rete.inviaCambio(A, cambiA[0]); // stesso cambio due volte: nessun doppione
  assert.equal(ritentato.gia, true);
  const perB = await rete.riceviCambi(B, 0);
  assert.deepEqual(perB.cambi.map((c) => c.dati), cambiA.map((c) => c.dati));
  assert.equal(perB.illeggibili, 0);

  console.log('5. Sul servizio i cambi sono illeggibili');
  const grezzo = await (await fetch(`${URL_SERVIZIO}/v1/viaggi/${A.viaggio}/cambi`, { headers: { Authorization: `Bearer ${A.segreto}` } })).text();
  for (const parola of ['Zoo', 'FR 1234', 'terme', 'prenotazione', A.chiave]) assert.ok(!grezzo.includes(parola), `il servizio vede "${parola}"`);

  console.log('6. B cambia idea; A se ne accorge ascoltando ogni secondo');
  const arrivati = [];
  const ferma = rete.ascoltaCambi(A, { dopo: perB.ultimo, telefono: telA, ogniMs: 1000, quandoArrivano: (cc) => { arrivati.push(...cc); } });
  await rete.inviaCambio(B, { id: rete.nuovoId(), telefono: telB, ora: ora(), dati: { tipo: 'tappa', luogo: 'Zoo Café', giorno: '2026-12-18', ora: '16:00', fisso: true } });
  for (let i = 0; i < 50 && !arrivati.length; i++) await new Promise((r) => setTimeout(r, 200));
  ferma();
  assert.equal(arrivati.length, 1);
  assert.equal(arrivati[0].telefono, telB);
  assert.equal(arrivati[0].dati.giorno, '2026-12-18');

  console.log('7. Un estraneo senza segreto, o con la chiave sbagliata, non legge nulla');
  await assert.rejects(rete.riceviCambi({ ...A, segreto: 'x'.repeat(43) }, 0), (e) => e.tipo === 'non-autorizzato');
  const estraneo = await rete.riceviCambi({ ...A, chiave: await rete.generaChiave() }, 0);
  assert.equal(estraneo.cambi.length, 0);
  assert.equal(estraneo.illeggibili, 4);

  console.log('8. Sentinella: dati dei controlli registrati, eventi letti');
  const sent = await rete.registraSentinella(A, {
    citta: { nome: 'Budapest', lat: 47.4979, lng: 19.0402, fuso: 'Europe/Budapest' },
    trasferimenti: [{ id: 'ritorno', quando: '2026-12-20T17:05:00+01:00', descrizione: 'Alloggio → aeroporto' }],
    voli: [{ numero: 'FR1234', data: '2026-12-15', partenza: '10:40' }],
    luoghi: [{ id: 'bastione', nome: 'Bastione dei Pescatori', lat: 47.5022, lng: 19.0348, data: '2026-12-16', dalle: '10:00', alle: '11:30', allAperto: true }],
  });
  assert.deepEqual(sent, { registrato: true, luoghi: 1, trasferimenti: 1, voli: 1 });
  assert.deepEqual(await rete.leggiEventi(B, 0), { eventi: [], ultimo: 0 });
  const chiave = await (await fetch(`${URL_SERVIZIO}/v1/vapid`)).json();
  assert.equal(rete.chiaveVapidInByte(chiave.chiavePubblica).length, 65);

  console.log('9. A toglie il viaggio condiviso dal servizio');
  await rete.eliminaViaggioCondiviso(A);
  await assert.rejects(rete.riceviCambi(B, 0), (e) => e.tipo === 'non-trovato');

  console.log('\nGiro completo riuscito.');
  esito = 0;
} catch (e) {
  console.error('\nGiro completo FALLITO:', e);
} finally {
  servizio.kill('SIGTERM');
}
process.exit(esito);
