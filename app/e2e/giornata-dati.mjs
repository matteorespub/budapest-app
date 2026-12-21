// Dati per la giornata (fetta 3): il viaggio della fetta 1 (treno per Bari, volo Ryanair con due passeggeri, alloggio)
// più un parco e un piano confermato come dopo Prepara. Tutto inventato.
// USO: node e2e/confronto.mjs giornata "#/adesso/2026-12-16/0930" --prepara e2e/giornata-dati.mjs --proto-js "S.t=570;render()"
export default async ({ page: p, dbNome = 'viaggio' }) => {
  await p.evaluate(async (dbNome) => {
    localStorage.setItem('simulato-attesa', '60');
    const db = await new Promise((ok, ko) => { const r = indexedDB.open(dbNome); r.onsuccess = () => ok(r.result); r.onerror = ko; });
    const put = (s, v, k) => new Promise((ok, ko) => { const tx = db.transaction(s, 'readwrite'); k ? tx.objectStore(s).put(v, k) : tx.objectStore(s).put(v); tx.oncomplete = ok; tx.onerror = ko; });
    await put('impostazioni', { tema: 'chiaro', livello: 'bilanciato', tettoMeseDollari: 20, tettoGiornoEuro: 1, cambio: { ftPerEuro: 390, data: '2026-12-14', fonte: 'valore di esempio' } }, 'principali');
    await put('viaggio', { id: 'v1', destinazione: 'budapest', dal: '2026-12-15', al: '2026-12-20', persone: 2, chi: 'due', alloggio: { nome: 'Dob Apartman', indirizzo: 'Dob utca 61, Budapest', lat: 47.5003, lng: 19.0689, zona: 'Quartiere VII, Erzsébetváros', posizione: 'via', confermata: true }, trasferimento: { andata: 'bus100e', ritorno: 'taxi' }, stato: 'pronto', creato: '2026-12-14' }, 'corrente');
    await put('prenotazioni', { id: 'p1', tipo: 'volo', titolo: 'Volo Bari › Budapest', compagnia: 'Ryanair', numero: 'FR 4517', partenza: { luogo: 'Bari', codice: 'BRI', data: '2026-12-15', ora: '18:40', fuso: 'Europe/Rome' }, arrivo: { luogo: 'Budapest', codice: 'BUD', data: '2026-12-15', ora: '20:15', fuso: 'Europe/Budapest' }, stimati: ['arrivo'], alloggio: null, ospiti: 2, passeggeri: ['Marta Rossini', 'Davide Rossini'], codice: 'K7QX2M', prezzo: null, incerto: [], fonte: 'foto', confermata: true });
    await put('prenotazioni', { id: 'p2', tipo: 'treno', titolo: 'Treno Gioia del Colle › Bari Centrale', compagnia: 'Trenitalia', numero: '12671', partenza: { luogo: 'Gioia del Colle', codice: null, data: '2026-12-15', ora: '14:10', fuso: 'Europe/Rome' }, arrivo: { luogo: 'Bari Centrale', codice: null, data: '2026-12-15', ora: '14:52', fuso: 'Europe/Rome' }, alloggio: null, ospiti: 2, passeggeri: [], codice: 'PNR 8H2KQ', prezzo: null, incerto: [], fonte: 'foto', confermata: true });
    await put('prenotazioni', { id: 'p3', tipo: 'alloggio', titolo: 'Dob Apartman', compagnia: null, numero: null, partenza: null, arrivo: null, alloggio: { nome: 'Dob Apartman', indirizzo: 'Dob utca 61, Budapest', checkin_data: '2026-12-15', checkin_ora: '15:00', checkout_data: '2026-12-20', checkout_ora: '10:00' }, ospiti: 2, codice: '5521907', prezzo: null, incerto: [], fonte: 'mano', confermata: true });
    await put('prenotazioni', { id: 'p4', tipo: 'volo', titolo: 'Volo Budapest › Bari', compagnia: 'Ryanair', numero: 'FR 4518', partenza: { luogo: 'Budapest', codice: 'BUD', data: '2026-12-20', ora: '16:00', fuso: 'Europe/Budapest' }, arrivo: { luogo: 'Bari', codice: 'BRI', data: '2026-12-20', ora: '17:40', fuso: 'Europe/Rome' }, alloggio: null, ospiti: 2, passeggeri: ['Marta Rossini', 'Davide Rossini'], codice: 'K7QX2M', prezzo: null, incerto: [], fonte: 'foto', confermata: true });
    await put('tratte', { id: 't1', verso: 'andata', mezzo: 'treno', da: 'Bari Centrale', a: 'Aeroporto di Bari', partenza: '2026-12-15T14:20:00.000Z', arrivo: '2026-12-15T14:42:00.000Z', fisso: false, fusi: ['Europe/Rome', 'Europe/Rome'] });
    const T = [0, 1, 2, 3, 4, 5, 6];
    const ogni = (a, c, g = T) => g.map((giorno) => ({ giorno, apre: a, chiude: c }));
    const L = (id, nome, lat, lng, tipo, zona, durata, x = {}) => ({ id, nome, lat, lng, tipo, zona, durata, orari: null, allAperto: false, prenotare: false, fonte: 'ai', verificato: false, stato: 'parco', aggiunto: '2026-12-14T10:00:00Z', ...x });
    const luoghi = [
      L('par', 'Parlamento ungherese', 47.5071, 19.0457, 'monumento', 'Lipótváros', 90, { orari: ogni(480, 1080), prenotare: true, fisso: { data: '2026-12-16', ora: 600 }, nota: 'Visita guidata degli interni e della Sacra Corona.' }),
      L('bas', 'Basilica di Santo Stefano', 47.5008, 19.0539, 'chiesa', 'Lipótváros', 60, { orari: ogni(540, 1065), nota: 'La chiesa più grande della città; dalla cupola si vede tutta Pest.' }),
      L('ope', 'Opera di Stato ungherese', 47.5025, 19.0583, 'spettacolo', 'Terézváros', 60, { nota: 'Visita guidata del teatro di Ybl.' }),
      L('cro', 'Crociera sul Danubio', 47.4955, 19.0485, 'vista', 'Danubio', 60, { prenotare: true, fisso: { data: '2026-12-16', ora: 1080 }, nota: 'Imbarco al molo di Vigadó tér.' }),
      L('mer', 'Mercato Centrale', 47.4869, 19.0584, 'mercato', 'Belváros', 60, { orari: [...ogni(360, 1080, [2, 3, 4, 5]), ...ogni(360, 1020, [1]), ...ogni(360, 900, [6])] }),
      L('gel', 'Terme Gellért', 47.4837, 19.0523, 'terme', 'Gellérthegy', 150, { orari: ogni(540, 1140), nota: 'Terme liberty con mosaici, al chiuso.' }),
      L('zoo', 'Zoo Café', 47.4992, 19.0636, 'locale', 'Erzsébetváros', 60, { fisso: { data: '2026-12-17', ora: 900 }, fonte: 'ai' }),
      L('bast', 'Bastione dei Pescatori', 47.5022, 19.0348, 'vista', 'Castello di Buda', 45, { allAperto: true }),
      L('cas', 'Castello di Buda e Galleria Nazionale', 47.4962, 19.0396, 'museo', 'Castello di Buda', 120, { orari: ogni(600, 1080, [0, 2, 3, 4, 5, 6]) }),
      L('szi', 'Szimpla Kert', 47.497, 19.0633, 'locale', 'Erzsébetváros', 90, { orari: ogni(720, 1680) }),
      L('sin', 'Grande Sinagoga', 47.4958, 19.0604, 'chiesa', 'Erzsébetváros', 90, { orari: [...ogni(600, 960, [0, 1, 2, 3, 4]), ...ogni(600, 840, [5])] }),
      L('vor', 'Mercatino di Natale in Vörösmarty tér', 47.4965, 19.0508, 'mercato', 'Belváros', 60, { allAperto: true, orari: ogni(600, 1320) }),
      L('nyc', 'New York Café', 47.4985, 19.0705, 'locale', 'Erzsébetváros', 60, { prenotare: true }),
    ];
    for (const l of luoghi) await put('luoghi', l);
    const crit = { inizio: 570, limitePiedi: 20, pranzo: true, cena: true };
    await put('piano', { criteri: crit, confermati: ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'], note: [], aggiornato: '2026-12-14T12:00:00Z', giorni: [
      { data: '2026-12-15', titolo: 'Arrivo a Budapest', voci: [] },
      { data: '2026-12-16', titolo: 'Parlamento e Danubio', tema: 'Il cuore di Pest e la crociera al tramonto', voci: [
        { id: 'a1', luogoId: 'par', durata: 90, bloccata: 600 }, { id: 'a2', luogoId: 'bas', durata: 60 }, { id: 'a3', luogoId: 'ope', durata: 60 }, { id: 'a4', luogoId: 'cro', durata: 60, bloccata: 1080, sera: true }] },
      { data: '2026-12-17', titolo: 'Mercato e terme', tema: 'Al chiuso, il giorno della pioggia', voci: [
        { id: 'b1', luogoId: 'mer', durata: 60 }, { id: 'b2', luogoId: 'zoo', durata: 60, bloccata: 900 }, { id: 'b3', luogoId: 'gel', durata: 150 }] },
      { data: '2026-12-18', titolo: 'Buda e la sera fuori', voci: [
        { id: 'c1', luogoId: 'bast', durata: 45 }, { id: 'c2', luogoId: 'cas', durata: 120 }, { id: 'c3', luogoId: 'szi', durata: 90, sera: true }] },
      { data: '2026-12-19', titolo: 'Quartiere ebraico e mercatini', voci: [
        { id: 'd1', luogoId: 'sin', durata: 90 }, { id: 'd2', luogoId: 'vor', durata: 60, sera: true }] },
      { data: '2026-12-20', titolo: 'Ritorno', voci: [] },
    ] }, 'corrente');
    db.close();
  }, dbNome);
  await p.reload({ waitUntil: 'networkidle' });
};
