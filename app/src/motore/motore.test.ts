import { describe, it, expect } from 'vitest';
import { albaTramonto, eNotte, oraLocale, BUDAPEST } from './tramonto';
import { temaDa } from './tema';
import { euro, fiorini, inEuro, inFiorini } from './valuta';
import { sceltaPer, nomeBreve } from './modelli';
import { costoDollari, totaleDelMese, dollari, totaleDelGiorno, controllaTetti, stimaChiamata, costoTipicoEuro, circaEuro } from './spesa';
import { filtra, mascheraTesto } from './privacy';

const minuti = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

describe('alba e tramonto', () => {
  it('Budapest a metà dicembre: tramonto verso le 15:53, alba verso le 7:25 (ora di Budapest)', () => {
    const t = albaTramonto(new Date('2026-12-16T12:00:00Z'), BUDAPEST)!;
    expect(Math.abs(minuti(oraLocale(t.tramonto, 'Europe/Budapest')) - minuti('15:53'))).toBeLessThanOrEqual(4);
    expect(Math.abs(minuti(oraLocale(t.alba, 'Europe/Budapest')) - minuti('07:25'))).toBeLessThanOrEqual(5);
  });
  it('Budapest a fine giugno: tramonto verso le 20:45', () => {
    const t = albaTramonto(new Date('2026-06-21T12:00:00Z'), BUDAPEST)!;
    expect(Math.abs(minuti(oraLocale(t.tramonto, 'Europe/Budapest')) - minuti('20:45'))).toBeLessThanOrEqual(5);
  });
  it('notte e giorno', () => {
    expect(eNotte(new Date('2026-12-16T10:00:00Z'), BUDAPEST)).toBe(false); // 11:00 a Budapest
    expect(eNotte(new Date('2026-12-16T16:00:00Z'), BUDAPEST)).toBe(true);  // 17:00
    expect(eNotte(new Date('2026-12-16T04:00:00Z'), BUDAPEST)).toBe(true);  // 5:00
  });
});

describe('tema', () => {
  it('la scelta manuale vince sempre', () => {
    expect(temaDa('chiaro', new Date('2026-12-16T20:00:00Z'), BUDAPEST)).toBe('A');
    expect(temaDa('notte', new Date('2026-12-16T10:00:00Z'), BUDAPEST)).toBe('B');
  });
  it('automatico segue il tramonto', () => {
    expect(temaDa('auto', new Date('2026-12-16T13:00:00Z'), BUDAPEST)).toBe('A');
    expect(temaDa('auto', new Date('2026-12-16T15:30:00Z'), BUDAPEST)).toBe('B');
  });
});

describe('valuta', () => {
  const cambio = { ftPerEuro: 390, data: '2026-12-14', fonte: 'esempio' };
  it('converte e formatta come nei prototipi', () => {
    expect(euro(inEuro(2900, cambio))).toBe('7,44 €');
    expect(euro(inEuro(3900, cambio))).toBe('10 €');
    expect(fiorini(12500)).toBe('12.500 Ft');
    expect(fiorini(inFiorini(10, cambio))).toBe('3.900 Ft');
  });
  it('si ferma con un cambio non valido invece di indovinare', () => {
    expect(() => inEuro(100, { ...cambio, ftPerEuro: 0 })).toThrow();
  });
});

describe('modelli per compito', () => {
  it('il livello bilanciato usa Opus solo per costruire l\'itinerario', () => {
    expect(sceltaPer('proponi', 'bilanciato')).toEqual({ modello: 'claude-opus-5-5', sforzo: 'medium' });
    expect(sceltaPer('consulente', 'bilanciato')).toEqual({ modello: 'claude-sonnet-5-5', sforzo: 'medium' });
    expect(sceltaPer('guida', 'bilanciato')).toEqual({ modello: 'claude-sonnet-5-5', sforzo: 'low' });
    expect(sceltaPer('sistema', 'bilanciato')).toEqual({ modello: 'claude-haiku-5-5', sforzo: 'low' });
    for (const c of ['consulente', 'guida', 'cercatore', 'sentinella', 'sistema'] as const) expect(nomeBreve(sceltaPer(c, 'bilanciato').modello)).not.toBe('Opus');
  });
  it('essenziale non usa mai Opus; massimo usa Opus high per Proponi', () => {
    for (const c of ['sistema', 'consulente', 'proponi', 'guida', 'cercatore', 'sentinella'] as const) expect(sceltaPer(c, 'essenziale').modello).not.toBe('claude-opus-5-5');
    expect(sceltaPer('proponi', 'essenziale')).toEqual({ modello: 'claude-sonnet-5-5', sforzo: 'medium' });
    expect(sceltaPer('proponi', 'massimo')).toEqual({ modello: 'claude-opus-5-5', sforzo: 'high' });
  });
  it('il sistema resta su Haiku a ogni livello', () => {
    for (const l of ['essenziale', 'bilanciato', 'massimo'] as const) expect(sceltaPer('sistema', l).modello).toBe('claude-haiku-5-5');
  });
});

describe('spesa', () => {
  it('calcola il costo dai token', () => {
    // 10.000 in + 2.000 out su Opus: 0,04 + 0,04 = 0,08 $
    expect(costoDollari({ modello: 'claude-opus-5-5', input: 10_000, output: 2_000 })).toBeCloseTo(0.08, 6);
    // Sonnet con 5 ricerche web: 0,002 + 0,01 + 0,05
    expect(costoDollari({ modello: 'claude-sonnet-5-5', input: 1_000, output: 1_000, ricercheWeb: 5 })).toBeCloseTo(0.062, 6);
  });
  it('Haiku oltre i 100.000 token costa di più', () => {
    expect(costoDollari({ modello: 'claude-haiku-5-5', input: 200_000, output: 0 })).toBeCloseTo(0.1, 6);
    expect(costoDollari({ modello: 'claude-haiku-5-5', input: 100_000, output: 0 })).toBeCloseTo(0.01, 6);
  });
  it('somma solo il mese richiesto, per compito', () => {
    const voci = [
      { quando: '2026-12-15T10:00:00Z', compito: 'guida', consumo: { modello: 'claude-sonnet-5-5' as const, input: 1_000_000, output: 0 } },
      { quando: '2026-12-16T10:00:00Z', compito: 'guida', consumo: { modello: 'claude-sonnet-5-5' as const, input: 0, output: 100_000 } },
      { quando: '2026-11-30T10:00:00Z', compito: 'guida', consumo: { modello: 'claude-opus-5-5' as const, input: 1_000_000, output: 0 } },
    ];
    const t = totaleDelMese(voci, '2026-12');
    expect(t.dollari).toBeCloseTo(3, 6);
    expect(t.perCompito.guida).toBeCloseTo(3, 6);
    expect(dollari(t.dollari)).toBe('3,00 $');
  });
});

describe('filtro privacy', () => {
  const campi = {
    piano: { classe: 'libero' as const, valore: 'Parlamento alle 10' },
    zonaAlloggio: { classe: 'seServe' as const, valore: 'Quartiere VII' },
    codicePrenotazione: { classe: 'mai' as const, valore: 'ABC123' },
    chiave: { classe: 'mai' as const, valore: 'sk-ant-xxxxxxxxxxxx' },
  };
  it('i dati "se serve" partono solo se il compito li chiede', () => {
    expect(filtra(campi, []).dati).toEqual({ piano: 'Parlamento alle 10' });
    expect(filtra(campi, ['zonaAlloggio']).dati).toEqual({ piano: 'Parlamento alle 10', zonaAlloggio: 'Quartiere VII' });
  });
  it('i dati "mai" non partono neanche se chiesti per errore', () => {
    const e = filtra(campi, ['codicePrenotazione', 'chiave', 'zonaAlloggio']);
    expect(e.dati).not.toHaveProperty('codicePrenotazione');
    expect(e.dati).not.toHaveProperty('chiave');
    expect(e.tolti.sort()).toEqual(['chiave', 'codicePrenotazione']);
  });
  it('maschera chiavi, email, IBAN e telefoni scritti nel testo libero', () => {
    const m = mascheraTesto('Scrivi a mario.rossi@example.com o chiama +39 333 1234567, IBAN IT60 X054 2811 1010 0000 0123 456, chiave sk-ant-abcdefgh123');
    expect(m.testo).not.toMatch(/example\.com|333 1234567|IT60|sk-ant-abc/);
    expect(m.trovati.sort()).toEqual(['chiave', 'email', 'iban', 'telefono']);
  });
  it('lascia stare orari, prezzi e numeri di tram', () => {
    const s = 'Tram 2 alle 10:30, ingresso 12.500 Ft, 15-20 dicembre';
    expect(mascheraTesto(s).testo).toBe(s);
  });
});

import { leggiNumero } from './valuta';
import { maschera } from './privacy';

describe('revisione: casi limite', () => {
  it('legge i numeri scritti a mano senza indovinare', () => {
    expect(leggiNumero('10.000')).toBe(10000);
    expect(leggiNumero('7,40')).toBe(7.4);
    expect(leggiNumero('390,5')).toBe(390.5);
    expect(leggiNumero('1.234,5')).toBe(1234.5);
    expect(leggiNumero('2.5')).toBe(2.5);
    expect(leggiNumero('390.5')).toBe(390.5);
    expect(leggiNumero('')).toBeNull();
    expect(leggiNumero('abc')).toBeNull();
    expect(leggiNumero('1,2,3')).toBeNull();
    expect(leggiNumero('10.00.0')).toBeNull();
  });
  it('euro con migliaia, senza -0, errore su NaN', () => {
    expect(euro(1234.5)).toBe('1.234,50 €');
    expect(euro(-0.001)).toBe('0 €');
    expect(() => euro(NaN)).toThrow();
  });
  it('la scrittura in cache costa 1,25 volte l\'input', () => {
    expect(costoDollari({ modello: 'claude-opus-5-5', input: 0, output: 0, cacheScrittura: 1_000_000 })).toBeCloseTo(5, 6);
  });
  it('maschera anche dentro oggetti e liste, IBAN minuscoli e telefoni con trattini', () => {
    const v = maschera({ note: ['scrivi a a@b.it'], host: { tel: '333-123-4567' }, iban: 'it60x0542811101000000123456' }) as any;
    expect(JSON.stringify(v)).not.toMatch(/a@b\.it|333-123|it60/);
  });
  it('non scambia una data per un telefono', () => {
    expect(mascheraTesto('dal 2026 12 15').testo).toBe('dal 2026 12 15');
  });
});

describe('tetti di spesa', () => {
  const voce = (quando: string, output: number) => ({ quando, compito: 'proponi', consumo: { modello: 'claude-opus-5-5' as const, input: 0, output } });
  const adesso = new Date('2026-12-16T10:00:00');
  it('somma solo il giorno di oggi', () => {
    expect(totaleDelGiorno([voce('2026-12-16T08:00:00', 10_000), voce('2026-12-15T08:00:00', 10_000)], '2026-12-16')).toBeCloseTo(0.2, 6);
  });
  it('blocca prima di superare il tetto giornaliero e lo dice', () => {
    // 1,00 $ già spesi (0,86 €) + 0,20 $ stimati = 1,03 € > 1 €
    const r = controllaTetti({ voci: [voce('2026-12-16T08:00:00', 50_000)], adesso, stimaDollari: 0.2, tettoGiornoEuro: 1, tettoMeseDollari: 20 });
    expect(r.ok).toBe(false);
    if (!r.ok) { expect(r.quale).toBe('giorno'); expect(r.messaggio).toContain('1,00 €'); }
  });
  it('sotto il tetto si procede', () => {
    expect(controllaTetti({ voci: [], adesso, stimaDollari: 0.2, tettoGiornoEuro: 1, tettoMeseDollari: 20 }).ok).toBe(true);
  });
  it('rispetta anche il tetto del mese', () => {
    const r = controllaTetti({ voci: [voce('2026-12-02T08:00:00', 1_000_000)], adesso, stimaDollari: 0.1, tettoGiornoEuro: 5, tettoMeseDollari: 20 });
    expect(r.ok === false && r.quale === 'mese').toBe(true);
  });
  it('stima prudente: richiesta come scrittura in cache (×1,25) e uscita al massimo dei token', () => {
    // 1000 token × 2 $/M × 1,25 = 0,0025; 2000 token × 10 $/M = 0,02
    expect(stimaChiamata({ modello: 'claude-sonnet-5-5', caratteri: 3500, maxToken: 2000 })).toBeCloseTo(0.0025 + 0.02, 6);
  });
  it('costo tipico: costruire l\'itinerario con Opus costa circa 10 centesimi', () => {
    expect(circaEuro(costoTipicoEuro('proponi', 'bilanciato'))).toBe('circa 0,11 €');
    expect(costoTipicoEuro('sistema', 'bilanciato')).toBeLessThan(0.01);
    expect(circaEuro(0.004)).toBe('meno di 1 centesimo');
  });
});
