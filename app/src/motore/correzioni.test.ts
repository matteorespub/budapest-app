// Correzioni dopo la prova vera di Matteo (15 dic): stesso volo letto tre volte, volo "da Bari", idee generiche.
import { describe, it, expect } from 'vitest';
import { unisciStessoVolo, stimaArrivo, type Prenotazione } from './prenotazioni';
import { catenaVisiva, opzioniVere, chiavePosizione } from './catena';
import { DESTINAZIONI } from './destinazioni';
import type { Tratta } from './logistica';

const BUD = DESTINAZIONI.find((d) => d.id === 'budapest')!;
const carta = (id: string, nomi: string[], arrivo: string | null, ospiti = 1): Prenotazione => ({ id, tipo: 'volo', titolo: 'Volo Bari › Budapest', compagnia: 'Ryanair', numero: 'FR 5191',
  partenza: { luogo: 'Bari', codice: 'BRI', data: '2026-12-15', ora: '15:40', fuso: 'Europe/Rome' }, arrivo: { luogo: 'Budapest', codice: 'BUD', data: '2026-12-15', ora: arrivo, fuso: 'Europe/Budapest' },
  alloggio: null, ospiti, codice: null, passeggeri: nomi, prezzo: null, incerto: [], fonte: 'foto', confermata: false });

describe('stesso volo letto più volte', () => {
  it('due carte e poi uno screenshot con entrambi i nomi: restano 2 passeggeri', () => {
    const due = unisciStessoVolo([carta('a', ['Anna Verdi'], null), carta('b', ['Luca Verdi'], null)]).map(stimaArrivo);
    const tre = unisciStessoVolo([...due, carta('c', ['Anna Verdi', 'Luca Verdi'], '17:10', 2)]);
    expect(tre).toHaveLength(1);
    expect(tre[0].ospiti).toBe(2);
  });
  it("l'orario d'arrivo letto sostituisce quello stimato", () => {
    const due = unisciStessoVolo([carta('a', ['Anna Verdi'], null)]).map(stimaArrivo);
    expect(due[0].stimati).toContain('arrivo');
    const r = unisciStessoVolo([...due, carta('c', ['Anna Verdi'], '17:10')]);
    expect(r[0].arrivo?.ora).toBe('17:10');
    expect(r[0].stimati ?? []).not.toContain('arrivo');
  });
  it('senza nomi ogni carta è una persona', () => {
    expect(unisciStessoVolo([carta('a', [], null), carta('b', [], null)])[0].ospiti).toBe(2);
  });
});

describe('volo "da Bari" senza codice', () => {
  it("il bus fino all'aeroporto di Bari chiude la catena: nessun buco", () => {
    const volo = { ...carta('v', [], '17:10'), confermata: true, partenza: { luogo: 'Bari', codice: null, data: '2026-12-15', ora: '15:40', fuso: 'Europe/Rome' } };
    const bus: Tratta = { id: 'b', verso: 'andata', mezzo: 'bus', da: 'Bari Centrale', a: 'Aeroporto di Bari', partenza: '2026-12-15T11:20:00.000Z', arrivo: '2026-12-15T12:00:00.000Z', fisso: true, note: '' };
    const c = catenaVisiva({ persone: 2, dal: '2026-12-15', al: '2026-12-20' }, BUD, [volo], [bus]);
    expect(c.andata.filter((n) => n.k === 'buco' && n.testo.includes('manca questo pezzo'))).toHaveLength(0);
  });
});

describe('tempi di Google e posizione dell\'alloggio', () => {
  it("se l'alloggio è stato spostato, i tempi vecchi non valgono più", () => {
    const g = { 'andata-taxi': { minuti: 190, dettaglio: 'vecchio' } };
    const vecchio = { persone: 2, alloggio: { lat: 47.49, lng: 19.07 }, trasferimento: { google: g, googlePer: chiavePosizione({ lat: 47.6, lng: 19.3 }) } };
    expect(opzioniVere(vecchio, BUD, 'andata').find((o) => o.id === 'taxi')?.minuti).not.toBe(190);
    const giusto = { ...vecchio, trasferimento: { google: g, googlePer: chiavePosizione(vecchio.alloggio) } };
    expect(opzioniVere(giusto, BUD, 'andata').find((o) => o.id === 'taxi')?.minuti).toBe(190);
  });
});
