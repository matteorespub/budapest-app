// Fetta 1 rifatta: due carte d'imbarco, arrivo stimato, indirizzi nascosti, catena porta-alloggio, stime dei trasferimenti.
import { describe, it, expect } from 'vitest';
import { unisciStessoVolo, stimaArrivo, type Prenotazione } from './prenotazioni';
import { durataVolo } from './aeroporti';
import { nascondiIndirizzi, nascondiNomi, rimettiNomi } from './codici';
import { catenaVisiva, opzioniTrasferimento, stessoPosto, primoPasso, conAlloggioConfermato as confermato } from './catena';
import { DESTINAZIONI } from './destinazioni';
import { cercaVia } from '../servizi/posizione';

const BUD = DESTINAZIONI.find((d) => d.id === 'budapest')!;
const carta = (id: string, nome: string): Prenotazione => ({ id, tipo: 'volo', titolo: 'Volo Bari › Budapest', compagnia: 'Ryanair', numero: 'FR 4517',
  partenza: { luogo: 'Bari', codice: 'BRI', data: '2026-12-15', ora: '18:40', fuso: 'Europe/Rome' }, arrivo: { luogo: 'Budapest', codice: 'BUD', data: '2026-12-15', ora: null, fuso: 'Europe/Budapest' },
  alloggio: null, ospiti: 1, codice: 'K7QX2M', passeggeri: [nome], prezzo: null, incerto: ['orario di arrivo'], fonte: 'foto', confermata: true });

describe('due carte d\'imbarco', () => {
  it('stesso volo → un volo con due passeggeri, un solo codice', () => {
    const r = unisciStessoVolo([carta('a', 'Marta Rossini'), carta('b', 'Davide Rossini')]);
    expect(r).toHaveLength(1);
    expect(r[0].ospiti).toBe(2);
    expect(r[0].passeggeri).toEqual(['Marta Rossini', 'Davide Rossini']);
    expect(r[0].codice).toBe('K7QX2M');
  });
  it('voli diversi restano separati', () => {
    const b = { ...carta('b', 'Davide'), numero: 'FR 4518' };
    expect(unisciStessoVolo([carta('a', 'Marta'), b])).toHaveLength(2);
  });
  it('arrivo mancante: stimato dalla tratta e segnato', () => {
    expect(durataVolo('BRI', 'BUD')).toBe(95);
    const s = stimaArrivo(carta('a', 'Marta'));
    expect(s.arrivo?.ora).toBe('20:15');
    expect(s.stimati).toContain('arrivo');
    expect(s.incerto).toEqual([]);
  });
  it('scali sconosciuti: niente stima, il campo resta vuoto', () => {
    const c = carta('a', 'M'); c.arrivo!.codice = 'XXX';
    expect(stimaArrivo(c).arrivo?.ora).toBeNull();
  });
});

describe('indirizzi mai all\'AI', () => {
  it('nasconde vie ungheresi e italiane', () => {
    const r = nascondiIndirizzi('Indirizzo Dob utca 61, 1. emelet 4, 1074 Budapest\nCasa: Via Roma 12, Bari');
    expect(r.testo).not.toMatch(/Dob utca|Via Roma/);
    expect(Object.values(r.mappa)[0]).toMatch(/^Dob utca 61/);
  });
  it('senza rete: la via nota dà una posizione approssimata', () => {
    expect(cercaVia('Dob u. 61')?.zona).toMatch(/VII/);
    expect(cercaVia('Strada inventata 3')).toBeNull();
  });
});

describe('catena dalla porta di casa all\'alloggio', () => {
  const v = { persone: 2, dal: '2026-12-15', al: '2026-12-20', alloggio: { nome: 'Dob Apartman', lat: 47.5003, lng: 19.0689 }, trasferimento: { andata: 'bus100e' } };
  const treno: Prenotazione = { ...carta('t', ''), id: 't', tipo: 'treno', numero: '12671', compagnia: 'Trenitalia', passeggeri: [],
    partenza: { luogo: 'Gioia del Colle', codice: null, data: '2026-12-15', ora: '14:10', fuso: 'Europe/Rome' }, arrivo: { luogo: 'Bari Centrale', codice: null, data: '2026-12-15', ora: '14:52', fuso: 'Europe/Rome' } };
  const volo = stimaArrivo(carta('a', 'M'));
  it('in ordine, con il buco tra stazione e aeroporto e il ritorno mancante', () => {
    const c = catenaVisiva(v, BUD, [treno, volo], []);
    expect(c.andata.map((n) => n.k)).toEqual(['casa', 'tratta', 'buco', 'tratta', 'scelta', 'alloggio']);
    const buco = c.andata[2];
    expect(buco.k === 'buco' && buco.da).toBe('Bari Centrale');
    expect(c.ritorno.some((n) => n.k === 'buco' && n.azione === 'volo')).toBe(true);
    expect(primoPasso(c)?.k).toBe('tratta');
  });
  it('riempito il buco, il margine prima del volo è controllato', () => {
    const man = [{ id: 'm', verso: 'andata' as const, mezzo: 'treno' as const, da: 'Bari Centrale', a: 'Aeroporto di Bari', partenza: '2026-12-15T14:20:00.000Z', arrivo: '2026-12-15T14:42:00.000Z', fisso: false }];
    const c = catenaVisiva(v, BUD, [treno, volo], man);
    expect(c.andata.some((n) => n.k === 'buco')).toBe(false);
    const f = c.andata.find((n) => n.k === 'tratta' && n.t.mezzo === 'aereo');
    expect(f?.k === 'tratta' && f.nota?.ok).toBe(true);
  });
  it('stesso posto: codice e nome dell\'aeroporto', () => {
    expect(stessoPosto('BRI', 'Aeroporto di Bari')).toBe(true);
    expect(stessoPosto('Bari Centrale', 'BRI')).toBe(false);
  });
  it('senza Google: tempi e prezzo del taxi stimati dalla distanza, dichiarati', () => {
    const o = opzioniTrasferimento(BUD, v.alloggio);
    const bus = o.find((x) => x.id === 'bus100e')!, taxi = o.find((x) => x.id === 'taxi')!;
    expect(bus.nome).toMatch(/Deák, poi \d+ min a piedi/);
    expect(bus.stima).toMatch(/linea retta/);
    expect(taxi.prezzo.importo).toBeGreaterThan(8000);
    expect(taxi.prezzo.importo).toBeLessThan(14000);
    expect(taxi.stima).toMatch(/Ft\/km/);
  });
});

describe('alloggio dei viaggi creati con la versione di prima', () => {
  type VA = { alloggio?: { nome?: string; lat?: number; lng?: number; confermata?: boolean } };
  const conAlloggioConfermato = (v: VA) => confermato(v);
  it('con la posizione e senza "confermata": vale come confermato', () => {
    expect(conAlloggioConfermato({ alloggio: { nome: 'Dob Apartman', lat: 47.5, lng: 19.07 } }).alloggio?.confermata).toBe(true);
  });
  it('senza posizione resta da confermare', () => {
    expect(conAlloggioConfermato({ alloggio: { nome: 'Dob Apartman' } }).alloggio?.confermata).toBeUndefined();
  });
  it('una scelta già fatta non si tocca', () => {
    expect(conAlloggioConfermato({ alloggio: { lat: 47.5, lng: 19.07, confermata: false } }).alloggio?.confermata).toBe(false);
    expect(conAlloggioConfermato({}).alloggio).toBeUndefined();
  });
});

describe('nomi completi mai all\'AI (testi incollati)', () => {
  it('nasconde i nomi dopo Passeggero/Passenger/Nome/Name e li rimette sul telefono', () => {
    const t = 'Ryanair FR 4517\nPassenger: MR DAVIDE ROSSINI\nPasseggero: Marta Rossini\nNome\nGiulia Bianchi\nName: Ana Kovács\nBari - Budapest 18:40';
    const n = nascondiNomi(t);
    expect(n.testo).not.toMatch(/ROSSINI|Rossini|Giulia|Kovács/);
    expect(n.testo).toContain('Bari - Budapest 18:40');
    expect(n.testo).toContain('FR 4517');
    expect(rimettiNomi({ passeggeri: ['[NOME_1]', '[NOME_2]'] }, n.mappa).passeggeri).toEqual(['MR DAVIDE ROSSINI', 'Marta Rossini']);
  });
  it('nasconde i viaggiatori già noti anche scritti al contrario (ROSSINI/MARTA) e da soli', () => {
    const n = nascondiNomi('Prenotazione per ROSSINI/MARTA, check-in alle 15. Cara Marta, a presto!', ['Marta Rossini']);
    expect(n.testo).not.toMatch(/marta|rossini/i);
    expect(n.testo).toContain('check-in alle 15');
  });
  it('le parole minuscole dopo "nome" non sono nomi', () => {
    expect(nascondiNomi('Nome struttura: Dob Apartman').testo).toBe('Nome struttura: Dob Apartman');
    expect(nascondiNomi('in the name of the guest').testo).toBe('in the name of the guest');
  });
});
