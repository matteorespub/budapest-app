import { describe, it, expect } from 'vitest';
import { applicaAzioni, controlliLocali, perDaSapere, daNotificare, datiSentinella, daEvento, unisciAvvisi, IMPOSTAZIONI_AVVISI, type Avviso } from './sentinella';
import { CRITERI_BASE, type Luogo, type Piano, type ContestoGiorno } from './piano';
import { simulazione } from '../ai/simulato';
import '../ai/simulazioni/sentinella';

const L = (id: string, nome: string, x: Partial<Luogo> = {}): Luogo => ({ id, nome, lat: 47.5, lng: 19.05, tipo: 'monumento', durata: 60, orari: null, allAperto: false, prenotare: false, fonte: 'ai', verificato: false, stato: 'parco', aggiunto: '2026-12-14', ...x });
const luoghi: Record<string, Luogo> = {
  mer: L('mer', 'Mercato Centrale', { tipo: 'mercato', orari: [0, 1, 2, 3, 4, 5, 6].map((g) => ({ giorno: g, apre: 360, chiude: 1080 })) }),
  isola: L('isola', 'Isola Margherita', { tipo: 'passeggiata', allAperto: true, lat: 47.527, lng: 19.047 }),
  gel: L('gel', 'Terme Gellért', { tipo: 'terme', durata: 150 }),
  mus: L('mus', 'Museo Nazionale Ungherese', { tipo: 'museo', lat: 47.491, lng: 19.062 }),
  sin: L('sin', 'Grande Sinagoga', { tipo: 'chiesa', orari: [0, 1, 2, 3, 4, 5, 6].map((g) => ({ giorno: g, apre: 600, chiude: 840 })) }),
};
const piano = (): Piano => ({ criteri: CRITERI_BASE, confermati: [], note: [], aggiornato: 'x', giorni: [
  { data: '2026-12-17', titolo: 'Mercato e terme', voci: [{ id: 'b1', luogoId: 'mer', durata: 60 }, { id: 'b2', luogoId: 'isola', durata: 60 }, { id: 'b3', luogoId: 'gel', durata: 150 }] },
  { data: '2026-12-18', titolo: 'Ebraico', voci: [{ id: 'c1', luogoId: 'sin', durata: 90 }] },
] });
const contesto = (data: string): ContestoGiorno => ({ data, alloggio: { lat: 47.5003, lng: 19.0689, nome: 'Alloggio' }, luoghi, criteri: CRITERI_BASE });

describe('azioni delle proposte', () => {
  it('sposta, aggiungi e togli producono un piano nuovo senza toccare quello vecchio', () => {
    const p = piano();
    const q = applicaAzioni(p, [{ tipo: 'sposta', voce: 'b2', data: '2026-12-18', dopo: null }, { tipo: 'aggiungi', luogo: 'mus', data: '2026-12-17', dopo: 'b1', durata: 90 }], () => 'nuova');
    expect(q.giorni[0].voci.map((v) => v.luogoId)).toEqual(['mer', 'mus', 'gel']);
    expect(q.giorni[1].voci.map((v) => v.luogoId)).toEqual(['isola', 'sin']);
    expect(p.giorni[0].voci).toHaveLength(3);
    expect(applicaAzioni(p, [{ tipo: 'togli', voce: 'b3' }]).giorni[0].voci).toHaveLength(2);
  });
  it('un\'azione impossibile si ferma con un errore chiaro (niente da indovinare)', () => {
    expect(() => applicaAzioni(piano(), [{ tipo: 'togli', voce: 'zz' }])).toThrow(/non è più nel piano/);
    expect(() => applicaAzioni(piano(), [{ tipo: 'aggiungi', luogo: 'mer', data: '2026-12-17', dopo: null, durata: 60 }])).toThrow(/già nel piano/);
  });
  it('un orario fisso spostato su un altro giorno diventa libero', () => {
    const p = piano(); p.giorni[0].voci[1].bloccata = 900;
    expect(applicaAzioni(p, [{ tipo: 'sposta', voce: 'b2', data: '2026-12-18', dopo: null }]).giorni[1].voci[0].bloccata).toBeUndefined();
  });
});

describe('controlli locali', () => {
  const meteo = [{ data: '2026-12-17', min: 0, max: 4, pioggia: [11, 12, 13, 14, 15, 16], neve: false, sintesi: 'pioggia' as const, ore: [{ ora: 12, t: 3, p: 85, c: 63 }] }];
  it('pioggia sul luogo all\'aperto: avviso con la tappa toccata', () => {
    const l = controlliLocali({ piano: piano(), contesto, meteo, giorni: ['2026-12-17'], adesso: '2026-12-16T20:00:00Z' });
    const m = l.find((a) => a.tipo === 'meteo')!;
    expect(m.tocca).toEqual(['b2']);
    expect(m.testo).toMatch(/Isola Margherita, che è all'aperto/);
    expect(m.fonte).toBe('Open-Meteo');
  });
  it('chiusura dal motore: la sinagoga chiude prima della fine della visita', () => {
    const p = piano(); p.giorni[1].voci = [{ id: 'c0', luogoId: 'mus', durata: 240 }, { id: 'c1', luogoId: 'sin', durata: 90 }];
    const l = controlliLocali({ piano: p, contesto, meteo: null, giorni: ['2026-12-18'], adesso: 'x' });
    expect(l.some((a) => a.tipo === 'chiusura' && a.tocca[0] === 'c1')).toBe(true);
  });
  it('meteo spento nelle impostazioni: nessun avviso di pioggia', () => {
    expect(controlliLocali({ piano: piano(), contesto, meteo, giorni: ['2026-12-17'], adesso: 'x', impostazioni: { ...IMPOSTAZIONI_AVVISI, meteo: false } }).filter((a) => a.tipo === 'meteo')).toEqual([]);
  });
});

describe('regole degli avvisi', () => {
  const a = (id: string, x: Partial<Avviso> = {}): Avviso => ({ id, chiave: id, tipo: 'meteo', titolo: id, breve: id, testo: '', data: '2026-12-17', fonte: 'Open-Meteo', letto: 'x', creato: '2026-12-16T10:00:00Z', tocca: [], dec: true, stato: 'nuovo', origine: 'telefono', ...x });
  it('in "Da sapere" al massimo due, prima quelli da decidere e del giorno più vicino; niente decisi o passati', () => {
    const l = [a('info', { dec: false, data: '2026-12-16' }), a('dopo', { data: '2026-12-19' }), a('presto', { data: '2026-12-17' }), a('deciso', { stato: 'deciso' }), a('ieri', { data: '2026-12-15' }), a('rim', { stato: 'rimandato', data: '2026-12-18' })];
    expect(perDaSapere(l, '2026-12-16').map((x) => x.id)).toEqual(['presto', 'rim']);
  });
  it('silenzio di notte, salvo voli e trasferimenti', () => {
    expect(daNotificare(a('m'), 2, IMPOSTAZIONI_AVVISI)).toBe(false);
    expect(daNotificare(a('v', { tipo: 'volo' }), 2, IMPOSTAZIONI_AVVISI)).toBe(true);
    expect(daNotificare(a('m'), 10, IMPOSTAZIONI_AVVISI)).toBe(true);
  });
  it('lo stesso evento del servizio non si ripete', () => {
    const e = { seq: 3, creato: '2026-12-16T20:00:00Z', chiave: 'pioggia:2026-12-17:b2', tipo: 'pioggia' as const, titolo: 'Pioggia', testo: 't', data: '2026-12-17', tocca: ['b2'], fonte: 'Open-Meteo' as const, previsione: 'x' };
    const x = daEvento(e, piano());
    expect(x.dec).toBe(true);
    expect(unisciAvvisi([x], [daEvento(e, piano())])).toHaveLength(1);
  });
});

describe('dati per il servizio', () => {
  it('solo "quando serve": niente indirizzo né nome dell\'alloggio, niente codici', () => {
    const d = datiSentinella({ citta: { nome: 'Budapest', lat: 47.5, lng: 19.04, fuso: 'Europe/Budapest' }, piano: piano(), luoghi, contesto,
      tratte: [{ id: 't1', verso: 'ritorno', mezzo: 'bus', da: 'Dob Apartman', a: 'Aeroporto BUD', partenza: '2026-12-20T12:00:00Z', arrivo: '2026-12-20T12:45:00Z', fisso: false }],
      voli: [{ numero: 'FR 4518', data: '2026-12-20', ora: '16:00' }], alloggio: 'Dob Apartman' });
    const j = JSON.stringify(d);
    expect(j).not.toContain('Dob');
    expect(d.trasferimenti[0].descrizione).toBe('alloggio → Aeroporto BUD');
    expect(d.voli[0]).toEqual({ numero: 'FR4518', data: '2026-12-20', partenza: '16:00' });
    expect(d.luoghi.find((l) => l.id === 'b2')).toMatchObject({ nome: 'Isola Margherita', allAperto: true, data: '2026-12-17' });
  });
});

describe('Sentinella simulata', () => {
  it('pioggia: propone di spostare la passeggiata a un giorno sereno, con un luogo al chiuso al suo posto, e azioni valide', async () => {
    expect(simulazione('sentinella.proposte')).toBeTruthy();
    const quadro = {
      avviso: { tipo: 'meteo' as const, titolo: 'Pioggia', testo: '', data: '2026-12-17', tocca: ['b2'], fonte: 'Open-Meteo' },
      giorni: [
        { data: '2026-12-17', titolo: 'Mercato', pioggia: [11, 12, 13, 14], voci: [{ id: 'b1', ora: '09:45', fine: '10:45', nome: 'Mercato Centrale', allAperto: false, fisso: false }, { id: 'b2', ora: '11:00', fine: '12:00', nome: 'Isola Margherita', allAperto: true, fisso: false, lat: 47.527, lng: 19.047 }] },
        { data: '2026-12-18', titolo: 'Ebraico', pioggia: [], voci: [{ id: 'c1', ora: '10:00', fine: '11:30', nome: 'Grande Sinagoga', allAperto: false, fisso: false }] },
      ],
      parco: [{ id: 'mus', nome: 'Museo Nazionale Ungherese', tipo: 'museo', allAperto: false, durata: 90, lat: 47.491, lng: 19.062 }],
    };
    const r = simulazione('sentinella.proposte')!({ compito: 'sentinella', sistema: '', testo: '', contenuto: [], schema: {}, dati: quadro, conAllegato: false }) as { ragionamento: string; proposte: { titolo: string; consiglio: boolean; azioni: unknown[] }[] };
    expect(r.proposte.length).toBeGreaterThanOrEqual(2);
    expect(r.proposte.filter((p) => p.consiglio)).toHaveLength(1);
    expect(r.proposte[0].titolo).toMatch(/Isola Margherita.*venerdì 18/);
    const { azioniDa } = await import('../ai/sentinella');
    const q = applicaAzioni(piano(), azioniDa(r.proposte[0].azioni as never));
    expect(q.giorni[1].voci[0].luogoId).toBe('isola');
    expect(q.giorni[0].voci.some((v) => v.luogoId === 'mus')).toBe(true);
  }, 10000);
});
