// Prepara i dati per il confronto con il prototipo (node e2e/confronto.mjs prepara "#/prepara/..." --prepara e2e/prepara-dati.mjs):
// viaggio inventato, poi Raccogli, Chiarisci e Proponi fatti dall'interfaccia con Claude simulato.
export default async ({ page: p, URL }) => {
  await p.evaluate(async () => {
    localStorage.setItem('simulato-attesa', '60');
    const db = await new Promise((ok, ko) => { const r = indexedDB.open('viaggio', 3); r.onsuccess = () => ok(r.result); r.onerror = ko; });
    const put = (s, v, k) => new Promise((ok, ko) => { const tx = db.transaction(s, 'readwrite'); k ? tx.objectStore(s).put(v, k) : tx.objectStore(s).put(v); tx.oncomplete = ok; tx.onerror = ko; });
    await put('impostazioni', { tema: 'chiaro', livello: 'bilanciato', tettoMeseDollari: 20, cambio: { ftPerEuro: 390, data: '2026-12-14', fonte: 'prova' } }, 'principali');
    await put('viaggio', { id: 'v1', destinazione: 'budapest', dal: '2026-12-15', al: '2026-12-20', persone: 2, alloggio: { nome: 'Klauzál Corner', lat: 47.4985, lng: 19.0640 }, trasferimento: { andata: 'bus100e', ritorno: 'taxi' }, stato: 'pronto', creato: '2026-12-14' }, 'corrente');
    const volo = (id, n, da, a, dd, od, fd, oa, fa) => ({ id, tipo: 'volo', titolo: `Volo ${da} › ${a}`, compagnia: 'Ryanair', numero: n, partenza: { luogo: da, codice: da === 'Bari' ? 'BRI' : 'BUD', data: dd, ora: od, fuso: fd }, arrivo: { luogo: a, codice: a === 'Bari' ? 'BRI' : 'BUD', data: dd, ora: oa, fuso: fa }, alloggio: null, ospiti: 2, codice: 'K7QX2M', prezzo: null, incerto: [], fonte: 'foto', confermata: true });
    await put('prenotazioni', volo('p1', 'FR 4517', 'Bari', 'Budapest', '2026-12-15', '10:50', 'Europe/Rome', '12:40', 'Europe/Budapest'));
    await put('prenotazioni', volo('p2', 'FR 4518', 'Budapest', 'Bari', '2026-12-20', '16:00', 'Europe/Budapest', '17:40', 'Europe/Rome'));
  });
  await p.goto(URL + '#/prepara/raccogli'); await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  const scrivi = async (t) => { await p.fill('.foot .u-ass input', t); await p.click('.foot .u-ass button[type=submit]'); await p.waitForSelector('.sheet', { timeout: 8000 }); };
  const conferma = async () => { await p.click('.sheet button:has-text("Aggiungi"), .sheet button:has-text("Ok")'); await p.waitForTimeout(300); };
  for (const n of ['Parlamento', 'Basilica di Santo Stefano', 'Bastione dei Pescatori', 'Castello di Buda', 'Grande Sinagoga', 'Mercato Centrale', 'Mercatino di Natale in Vörösmarty tér', 'Szimpla Kert']) { await scrivi(n); await conferma(); }
  await scrivi('terme'); await p.click('.sheet .ris:has(b:text-is("Terme Széchenyi"))'); await p.click('.sheet .ris:has(b:text-is("Terme Gellért"))'); await conferma();
  await scrivi('Zoo Café, prenotato giovedì alle 15'); await p.click('.sheet .ris:has(b:text-is("Zoo Café"))'); await conferma();
  for (const n of ['Mangiare ungherese vero', 'Una vista sulla città di sera']) { await scrivi(n); await conferma(); }
  await p.click('button:has-text("Ho finito, chiariamo insieme")'); await p.waitForURL(/chiarisci/);
  await p.click('button:has-text("Rispondi a 5 domande")'); await p.waitForTimeout(300);
  for (const s of ['Széchenyi', 'Medio', 'Normale', 'Osteria tradizionale', 'Il Danubio illuminato']) { await p.click(`.opt:has-text("${s}")`); await p.waitForTimeout(150); await p.click('.foot a.u-tasto, .foot a.pb'); await p.waitForTimeout(250); }
  await p.click('button:has-text("Proponi il piano completo")'); await p.waitForURL(/proponi/, { timeout: 15000 });
};
