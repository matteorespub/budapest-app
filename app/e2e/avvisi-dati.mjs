// Dati per gli avvisi (fetta 6): il viaggio e il piano della giornata (giornata-dati.mjs) più una passeggiata
// all'aperto giovedì 17 pomeriggio (Isola Margherita) e il Museo Nazionale nel parco (al chiuso). Tutto inventato.
// Con { collegato: true } aggiunge un collegamento finto al servizio (le prove ne simulano le risposte).
// USO: node e2e/confronto.mjs avvisi "#/adesso/avvisi" --prepara e2e/avvisi-dati.mjs
import giornata from './giornata-dati.mjs';
export const SERVIZIO_FINTO = 'http://127.0.0.1:8796';
export default async ({ page: p, URL }, o = {}) => {
  await giornata({ page: p, URL });
  await p.evaluate(async ([collegato, url]) => {
    const db = await new Promise((ok, ko) => { const r = indexedDB.open('viaggio', 3); r.onsuccess = () => ok(r.result); r.onerror = ko; });
    const get = (s, k) => new Promise((ok) => { const q = db.transaction(s).objectStore(s).get(k); q.onsuccess = () => ok(q.result); });
    const put = (s, v, k) => new Promise((ok, ko) => { const tx = db.transaction(s, 'readwrite'); k ? tx.objectStore(s).put(v, k) : tx.objectStore(s).put(v); tx.oncomplete = ok; tx.onerror = ko; });
    const base = { orari: null, prenotare: false, fonte: 'ai', verificato: false, stato: 'parco', aggiunto: '2026-12-14T10:00:00Z' };
    await put('luoghi', { ...base, id: 'isola', nome: 'Isola Margherita', lat: 47.5265, lng: 19.0475, tipo: 'passeggiata', zona: 'Isola Margherita', durata: 75, allAperto: true, nota: 'Passeggiata nel parco dell\'isola, fontana musicale e torre dell\'acqua.' });
    await put('luoghi', { ...base, id: 'mus', nome: 'Museo Nazionale Ungherese', lat: 47.4910, lng: 19.0621, tipo: 'museo', zona: 'Józsefváros', durata: 90, allAperto: false, orari: [2, 3, 4, 5, 6, 0].map((g) => ({ giorno: g, apre: 600, chiude: 1080 })) });
    const piano = await get('piano', 'corrente');
    const g = piano.giorni.find((x) => x.data === '2026-12-17');
    g.voci.splice(2, 0, { id: 'b4', luogoId: 'isola', durata: 75 });
    await put('piano', piano, 'corrente');
    const imp = await get('impostazioni', 'principali');
    if (collegato) {
      await put('impostazioni', { ...imp, servizioUrl: url }, 'principali');
      await put('impostazioni', { url, viaggio: 'viaggioDiProva01', segreto: 'segretoDiProva0001', chiave: 'A'.repeat(43) }, 'locale:collegamento');
    }
    db.close();
  }, [!!o.collegato, SERVIZIO_FINTO]);
  await p.reload({ waitUntil: 'networkidle' });
};
