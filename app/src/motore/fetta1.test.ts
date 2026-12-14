import { describe, it, expect } from 'vitest';
import { nascondiCodici, rimettiCodici } from './codici';
import { cercaDestinazione } from './destinazioni';
import { istante, notti, contoAllaRovescia, oraIn } from './date';
import { controllaCatena, trattaArrivo, trattaPartenza, TRASFERIMENTI_BUD, type Tratta } from './logistica';
import { leggiLinkMappe, distanzaKm } from './mappe';
import { controllaPrenotazione, type Estratta } from './prenotazioni';

describe('codici di prenotazione', () => {
  it('nasconde i codici dopo le parole chiave e li rimette', () => {
    const t = 'Codice di prenotazione: K7QX2M. Volo FR1234 da Bari (BRI) il 15/12 alle 18:40. Booking reference ABCDEF';
    const n = nascondiCodici(t);
    expect(n.testo).not.toContain('K7QX2M');
    expect(n.testo).not.toContain('ABCDEF');
    expect(n.testo).toContain('FR1234'); // il numero di volo resta
    expect(n.testo).toContain('BRI');
    expect(n.testo).toContain('18:40');
    const back = rimettiCodici({ codice: '[CODICE_1]', altro: ['[CODICE_2]'] }, n.mappa);
    expect(back).toEqual({ codice: 'K7QX2M', altro: ['ABCDEF'] });
  });
  it('nasconde anche i numeri di conferma lunghi e i PNR isolati', () => {
    const n = nascondiCodici('Numero di conferma: 4012345678 PIN: 1234. Altro riferimento X9Y8Z7');
    expect(n.testo).not.toMatch(/4012345678|1234\.|X9Y8Z7/);
    expect(Object.keys(n.mappa).length).toBe(3);
  });
  it('non tocca numeri di volo come W62287 o U2 3456, né date e prezzi', () => {
    const s = 'Volo W62287 e U2 3456, 15/12/2026, 129,99 EUR, gate B12';
    expect(nascondiCodici(s).testo).toBe(s);
  });
});

describe('destinazioni', () => {
  it('riconosce Budapest anche scritta in altro modo', () => {
    expect(cercaDestinazione('budapest')?.valuta).toBe('HUF');
    expect(cercaDestinazione('  Budapest ')?.fuso).toBe('Europe/Budapest');
    expect(cercaDestinazione('Wien')?.nome).toBe('Vienna');
    expect(cercaDestinazione('Atlantide')).toBeNull();
  });
});

describe('date', () => {
  it('notti e istanti nel fuso giusto', () => {
    expect(notti('2026-12-15', '2026-12-20')).toBe(5);
    const t = istante('2026-12-15', '18:40', 'Europe/Rome');
    expect(t.toISOString()).toBe('2026-12-15T17:40:00.000Z');
    expect(oraIn(t, 'Europe/Budapest')).toBe('18:40'); // stesso fuso
    expect(istante('2026-07-01', '10:00', 'Europe/Lisbon').toISOString()).toBe('2026-07-01T09:00:00.000Z');
  });
  it('conto alla rovescia', () => {
    const fuso = 'Europe/Rome';
    const ora = new Date('2026-12-14T15:00:00Z');
    expect(contoAllaRovescia(ora, new Date('2026-12-15T06:00:00Z'), fuso)).toEqual({ numero: '15', unita: 'ore' });
    expect(contoAllaRovescia(ora, new Date('2026-12-17T10:00:00Z'), fuso)).toEqual({ numero: '3', unita: 'giorni' });
    expect(contoAllaRovescia(ora, new Date('2026-12-14T15:20:00Z'), fuso)).toEqual({ numero: '20', unita: 'minuti' });
    expect(contoAllaRovescia(ora, new Date('2026-12-14T14:00:00Z'), fuso)).toBeNull();
  });
});

describe('logistica', () => {
  const bus = TRASFERIMENTI_BUD.find((o) => o.id === 'bus100e')!;
  it('dopo l\'atterraggio: uscita, attesa, tragitto', () => {
    const t = trattaArrivo(new Date('2026-12-15T19:40:00Z'), bus, 'BUD', 'Alloggio');
    expect(t.partenza).toBe('2026-12-15T20:20:00.000Z'); // +30 uscita +10 attesa
    expect(t.arrivo).toBe('2026-12-15T21:00:00.000Z');  // +40 viaggio
  });
  it('prima del volo di ritorno: due ore in aeroporto, calcolo a ritroso', () => {
    const t = trattaPartenza(new Date('2026-12-20T15:00:00Z'), bus, 'Alloggio', 'BUD');
    expect(t.arrivo).toBe('2026-12-20T13:00:00.000Z');
    expect(t.partenza).toBe('2026-12-20T12:10:00.000Z');
  });
  it('segnala margini stretti e sovrapposizioni', () => {
    const c: Tratta[] = [
      { id: 'treno', verso: 'andata', mezzo: 'treno', da: 'Casa', a: 'Bari', partenza: '2026-12-15T13:00:00Z', arrivo: '2026-12-15T15:30:00Z', fisso: true },
      { id: 'volo', verso: 'andata', mezzo: 'aereo', da: 'BRI', a: 'BUD', partenza: '2026-12-15T17:00:00Z', arrivo: '2026-12-15T18:40:00Z', fisso: true },
      { id: 'trasf', verso: 'andata', mezzo: 'bus', da: 'BUD', a: 'Alloggio', partenza: '2026-12-15T18:50:00Z', arrivo: '2026-12-15T19:30:00Z', fisso: false },
    ];
    const p = controllaCatena(c);
    expect(p.map((x) => x.tratta)).toEqual(['volo', 'trasf']);
    expect(p[0].testo).toContain('90 minuti in aeroporto');
  });
  it('una catena ben fatta non ha problemi', () => {
    const volo = { id: 'v', verso: 'andata' as const, mezzo: 'aereo' as const, da: 'BRI', a: 'BUD', partenza: '2026-12-15T17:40:00Z', arrivo: '2026-12-15T19:40:00Z', fisso: true };
    const c = [volo, trattaArrivo(new Date(volo.arrivo), bus, 'BUD', 'Alloggio')];
    expect(controllaCatena(c)).toEqual([]);
  });
});

describe('link di Google Maps', () => {
  it('legge le coordinate del luogo', () => {
    const l = leggiLinkMappe('https://www.google.com/maps/place/Appartamento+Esempio/@47.4980,19.0600,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d47.4975!4d19.0612');
    expect(l).toEqual({ lat: 47.4975, lng: 19.0612, nome: 'Appartamento Esempio' });
  });
  it('riconosce i link brevi e quelli non di Maps', () => {
    expect(leggiLinkMappe('https://maps.app.goo.gl/abc123')).toBe('breve');
    expect(leggiLinkMappe('https://www.booking.com/hotel/hu/x.html')).toBeNull();
  });
  it('distanza', () => {
    expect(distanzaKm({ lat: 47.4369, lng: 19.2556 }, { lat: 47.4979, lng: 19.0402 })).toBeCloseTo(17.6, 0);
  });
});

describe('controllo delle prenotazioni lette', () => {
  const volo: Estratta = {
    tipo: 'volo', titolo: 'Volo Bari › Budapest', compagnia: 'Esempio Air', numero: 'VG1001',
    partenza: { luogo: 'Bari', codice: 'BRI', data: '2026-12-15', ora: '18:40', fuso: 'Europe/Rome' },
    arrivo: { luogo: 'Budapest', codice: 'BUD', data: '2026-12-15', ora: '20:30', fuso: 'Europe/Budapest' },
    alloggio: null, ospiti: 2, codice: '[CODICE_1]', prezzo: { importo: 120, valuta: 'EUR' }, incerto: [],
  };
  const viaggio = { dal: '2026-12-15', al: '2026-12-20' };
  it('un volo corretto passa', () => { expect(controllaPrenotazione(volo, viaggio)).toEqual([]); });
  it('arrivo prima della partenza è grave', () => {
    const c = controllaPrenotazione({ ...volo, arrivo: { ...volo.arrivo!, ora: '17:00' } }, viaggio);
    expect(c.some((x) => x.grave && x.testo.includes('prima della partenza'))).toBe(true);
  });
  it('orari e fusi non validi si segnalano invece di indovinare', () => {
    const c = controllaPrenotazione({ ...volo, partenza: { ...volo.partenza!, ora: '25:10', fuso: 'Europa/Bari' } }, viaggio);
    expect(c.filter((x) => x.grave).length).toBe(2);
  });
  it('date fuori dal viaggio e campi incerti diventano avvisi', () => {
    const c = controllaPrenotazione({ ...volo, partenza: { ...volo.partenza!, data: '2026-12-10' }, arrivo: { ...volo.arrivo!, data: '2026-12-10' }, incerto: ['numero del volo'] }, viaggio);
    expect(c.map((x) => x.campo)).toEqual(['date', 'incerto']);
  });
  it('alloggio senza date è grave', () => {
    const a: Estratta = { ...volo, tipo: 'alloggio', partenza: null, arrivo: null, alloggio: { nome: 'Appartamento', indirizzo: 'Via Esempio 1', checkin_data: null, checkin_ora: null, checkout_data: '2026-12-20', checkout_ora: '10:00' } };
    expect(controllaPrenotazione(a, viaggio)[0].grave).toBe(true);
  });
});

import { catena, totaleTrasferimento } from './catena';
import { DESTINAZIONI } from './destinazioni';
import { controllaCatena as cc } from './logistica';
import type { Prenotazione } from './prenotazioni';

describe('catena completa', () => {
  const bud = DESTINAZIONI[0];
  const base = { compagnia: 'Esempio Air', alloggio: null, ospiti: 2, codice: null, prezzo: null, incerto: [], fonte: 'testo' as const, confermata: true };
  const andata: Prenotazione = { ...base, id: 'a', tipo: 'volo', titolo: 'Volo Bari › Budapest', numero: 'VG1001',
    partenza: { luogo: 'Bari', codice: 'BRI', data: '2026-12-15', ora: '18:40', fuso: 'Europe/Rome' },
    arrivo: { luogo: 'Budapest', codice: 'BUD', data: '2026-12-15', ora: '20:20', fuso: 'Europe/Budapest' } };
  const ritorno: Prenotazione = { ...base, id: 'r', tipo: 'volo', titolo: 'Volo Budapest › Bari', numero: 'VG1002',
    partenza: { luogo: 'Budapest', codice: 'BUD', data: '2026-12-20', ora: '16:00', fuso: 'Europe/Budapest' },
    arrivo: { luogo: 'Bari', codice: 'BRI', data: '2026-12-20', ora: '17:40', fuso: 'Europe/Rome' } };
  const treno = { id: 'm1', verso: 'andata' as const, mezzo: 'treno' as const, da: 'Casa', a: 'Bari Centrale', partenza: '2026-12-15T13:00:00Z', arrivo: '2026-12-15T14:30:00Z', fisso: false };
  it('mette in ordine treno, volo, bus e riconosce andata e ritorno', () => {
    const c = catena({ persone: 2, alloggio: { nome: 'Appartamento' }, trasferimento: { andata: 'bus100e', ritorno: 'taxi' } }, bud, [ritorno, andata], [treno]);
    expect(c.map((t) => `${t.verso}:${t.mezzo}`)).toEqual(['andata:treno', 'andata:aereo', 'andata:bus', 'ritorno:taxi', 'ritorno:aereo']);
    expect(c[2].a).toBe('Appartamento');
    expect(cc(c)).toEqual([]);
    // ritorno: decollo 15:00 UTC, in aeroporto alle 13:00, taxi 30+5 -> parte 12:25 UTC
    expect(c[3].partenza).toBe('2026-12-20T12:25:00.000Z');
  });
  it('senza scelta del trasferimento non inventa tratte', () => {
    expect(catena({ persone: 2 }, bud, [andata], []).length).toBe(1);
  });
  it('prenotazioni non confermate restano fuori', () => {
    expect(catena({ persone: 2 }, bud, [{ ...andata, confermata: false }], []).length).toBe(0);
  });
  it('prezzo per il gruppo', () => {
    expect(totaleTrasferimento({ id: 'b', nome: 'Bus', mezzo: 'bus', minuti: 40, attesaMedia: 10, prezzo: { importo: 2500, valuta: 'HUF', per: 'testa' }, nota: '' }, 2)).toBe(5000);
  });
});

import { inOrdine } from './prenotazioni';
describe('ordine delle prenotazioni', () => {
  it('mette prima la partenza più vicina e in fondo quelle senza data', () => {
    const base = { titolo: '', compagnia: null, numero: null, arrivo: null, alloggio: null, ospiti: null, codice: null, prezzo: null, incerto: [] };
    const r = inOrdine([
      { ...base, tipo: 'volo' as const, titolo: 'ritorno', partenza: { luogo: 'BUD', codice: null, data: '2026-12-20', ora: '16:00', fuso: null } },
      { ...base, tipo: 'altro' as const, titolo: 'senza', partenza: null },
      { ...base, tipo: 'alloggio' as const, titolo: 'casa', partenza: null, alloggio: { nome: 'x', indirizzo: null, checkin_data: '2026-12-15', checkin_ora: '15:00', checkout_data: null, checkout_ora: null } },
      { ...base, tipo: 'volo' as const, titolo: 'andata', partenza: { luogo: 'BRI', codice: null, data: '2026-12-15', ora: '18:40', fuso: null } },
    ]);
    expect(r.map((x) => x.titolo)).toEqual(['casa', 'andata', 'ritorno', 'senza']);
  });
});

import { nascondiCodici as nascondi2 } from './codici';
import { mascheraTesto as maschera2 } from './privacy';
describe('codici dopo le parole chiave (revisione)', () => {
  it('nasconde codici di sole lettere, ref, reservation e numeri a gruppi', () => {
    for (const [dentro, codice] of [['Prenotazione: QWERTY', 'QWERTY'], ['Booking ref: QWERTY', 'QWERTY'], ['Reservation number: ABCDEF', 'ABCDEF'], ['Numero di conferma: 4123.456.789', '4123.456.789'], ['Booking number 1234 5678 90 grazie', '1234 5678 90']]) {
      const r = nascondi2(dentro);
      expect(r.testo).not.toContain(codice);
      expect(Object.values(r.mappa)).toContain(codice);
    }
  });
  it('lascia parole normali, date e numeri di volo', () => {
    expect(nascondi2('Prenotazione confermata per 2 ospiti').testo).toBe('Prenotazione confermata per 2 ospiti');
    expect(nascondi2('Prenotazione 2026-12-15, volo FR1234').testo).toBe('Prenotazione 2026-12-15, volo FR1234');
  });
  it('una data con orario non viene presa per un telefono', () => {
    expect(maschera2('Partenza 2026-12-15 18:40').testo).toBe('Partenza 2026-12-15 18:40');
  });
});

import { tratteVoli as voli2 } from './catena';
import { cercaDestinazione as cerca2 } from './destinazioni';
describe('voli con scalo', () => {
  it("il primo tratto dell'andata con scalo resta andata, quello del ritorno resta ritorno", () => {
    const pt = (luogo: string, codice: string, data: string, ora: string) => ({ luogo, codice, data, ora, fuso: 'Europe/Rome' });
    const base = { tipo: 'volo' as const, compagnia: null, numero: null, alloggio: null, ospiti: null, codice: null, prezzo: null, incerto: [], fonte: 'testo' as const, confermata: true };
    const t = voli2(cerca2('Budapest')!, [
      { ...base, id: '1', titolo: 'a1', partenza: pt('Bari', 'BRI', '2026-12-15', '10:00'), arrivo: pt('Vienna', 'VIE', '2026-12-15', '11:30') },
      { ...base, id: '2', titolo: 'a2', partenza: pt('Vienna', 'VIE', '2026-12-15', '13:00'), arrivo: pt('Budapest', 'BUD', '2026-12-15', '14:00') },
      { ...base, id: '3', titolo: 'r1', partenza: pt('Budapest', 'BUD', '2026-12-20', '10:00'), arrivo: pt('Vienna', 'VIE', '2026-12-20', '11:00') },
      { ...base, id: '4', titolo: 'r2', partenza: pt('Vienna', 'VIE', '2026-12-20', '12:30'), arrivo: pt('Bari', 'BRI', '2026-12-20', '14:00') },
    ], { dal: '2026-12-15', al: '2026-12-20' });
    expect(t.map((x) => x.verso)).toEqual(['andata', 'andata', 'ritorno', 'ritorno']);
  });
});
