import type { DatiSentinella } from '../src/regole';

// Dati inventati: Budapest, 15-20 dicembre 2026.
export const DATI: DatiSentinella = {
  citta: { nome: 'Budapest', lat: 47.4979, lng: 19.0402, fuso: 'Europe/Budapest' },
  trasferimenti: [{ id: 'volo-ritorno', quando: '2026-12-20T17:05:00+01:00', descrizione: 'Alloggio → aeroporto' }],
  voli: [{ numero: 'FR 1234', data: '2026-12-15', partenza: '10:40' }],
  luoghi: [
    { id: 'bastione', nome: 'Bastione dei Pescatori', lat: 47.5022, lng: 19.0348, data: '2026-12-16', dalle: '10:00', alle: '11:30', allAperto: true },
    { id: 'parlamento', nome: 'Parlamento', lat: 47.507, lng: 19.0457, data: '2026-12-16', dalle: '14:00', alle: '15:30', allAperto: false },
    { id: 'mercatino', nome: 'Mercatino di Natale in Vörösmarty tér', lat: 47.4963, lng: 19.0505, data: '2026-12-16', apre: '16:00', chiude: '18:00', allAperto: true },
    { id: 'varosliget', nome: 'Városliget', lat: 47.5157, lng: 19.0794, data: '2026-12-17', allAperto: true },
  ],
};

