// Dati per il confronto della fetta 1 (node e2e/confronto.mjs nuovo "#/crea/3" --prepara e2e/viaggio-dati.mjs):
// il viaggio come alla fine della prova d'uso: due passeggeri sullo stesso volo, treno per Bari, alloggio senza link, buco riempito.
export default async ({ page: p, URL }) => {
  await p.evaluate(async () => {
    const db = await new Promise((ok, ko) => { const r = indexedDB.open('viaggio', 3); r.onsuccess = () => ok(r.result); r.onerror = ko; });
    const put = (s, v, k) => new Promise((ok, ko) => { const tx = db.transaction(s, 'readwrite'); k ? tx.objectStore(s).put(v, k) : tx.objectStore(s).put(v); tx.oncomplete = ok; tx.onerror = ko; });
    await put('impostazioni', { tema: 'chiaro', livello: 'bilanciato', tettoMeseDollari: 20, tettoGiornoEuro: 1, cambio: { ftPerEuro: 390, data: '2026-12-14', fonte: 'valore di esempio' } }, 'principali');
    await put('viaggio', { id: 'v1', destinazione: 'budapest', dal: '2026-12-15', al: '2026-12-20', persone: 2, chi: 'due', alloggio: { nome: 'Dob Apartman', indirizzo: 'Dob utca 61, Budapest', lat: 47.5003, lng: 19.0689, zona: 'Quartiere VII, Erzsébetváros', posizione: 'via', confermata: true }, trasferimento: { andata: 'bus100e' }, stato: 'pronto', creato: '2026-12-14' }, 'corrente');
    await put('prenotazioni', { id: 'p1', tipo: 'volo', titolo: 'Volo Bari › Budapest', compagnia: 'Ryanair', numero: 'FR 4517', partenza: { luogo: 'Bari', codice: 'BRI', data: '2026-12-15', ora: '18:40', fuso: 'Europe/Rome' }, arrivo: { luogo: 'Budapest', codice: 'BUD', data: '2026-12-15', ora: '20:15', fuso: 'Europe/Budapest' }, stimati: ['arrivo'], alloggio: null, ospiti: 2, passeggeri: ['Marta Rossini', 'Davide Rossini'], codice: 'K7QX2M', prezzo: null, incerto: [], fonte: 'foto', confermata: true });
    await put('prenotazioni', { id: 'p2', tipo: 'treno', titolo: 'Treno Gioia del Colle › Bari Centrale', compagnia: 'Trenitalia', numero: '12671', partenza: { luogo: 'Gioia del Colle', codice: null, data: '2026-12-15', ora: '14:10', fuso: 'Europe/Rome' }, arrivo: { luogo: 'Bari Centrale', codice: null, data: '2026-12-15', ora: '14:52', fuso: 'Europe/Rome' }, alloggio: null, ospiti: 2, passeggeri: [], codice: null, prezzo: null, incerto: [], fonte: 'foto', confermata: true });
    await put('prenotazioni', { id: 'p3', tipo: 'alloggio', titolo: 'Dob Apartman', compagnia: null, numero: null, partenza: null, arrivo: null, alloggio: { nome: 'Dob Apartman', indirizzo: 'Dob utca 61, Budapest', checkin_data: '2026-12-15', checkin_ora: '15:00', checkout_data: '2026-12-20', checkout_ora: '10:00' }, ospiti: 2, codice: null, prezzo: null, incerto: [], fonte: 'mano', confermata: true });
    await put('tratte', { id: 't1', verso: 'andata', mezzo: 'treno', da: 'Bari Centrale', a: 'Aeroporto di Bari', partenza: '2026-12-15T14:20:00.000Z', arrivo: '2026-12-15T14:42:00.000Z', fisso: false, fusi: ['Europe/Rome', 'Europe/Rome'] });
  });
  await p.reload({ waitUntil: 'networkidle' });
};
