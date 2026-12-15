import { describe, it, expect } from 'vitest';
import { indirizzoUngherese, cambioDaFrankfurter, verificaPiano } from './strumenti';
import { CRITERI_BASE, type Luogo } from './piano';

describe('Strumenti', () => {
  it('indirizzo per il taxi: prima la città, poi via e numero', () => {
    expect(indirizzoUngherese('Dob utca 61, Budapest')).toEqual({ testo: 'Budapest, Dob utca 61', ungherese: true });
    expect(indirizzoUngherese('Via Inventata 12, Budapest VII')!.ungherese).toBe(false);
    expect(indirizzoUngherese('')).toBeNull();
  });
  it('cambio dalla BCE: accetta solo numeri sensati', () => {
    expect(cambioDaFrankfurter({ amount: 1, base: 'EUR', date: '2026-12-14', rates: { HUF: 391.237 } })).toEqual({ ftPerEuro: 391.24, data: '2026-12-14', fonte: 'BCE, via Frankfurter' });
    expect(cambioDaFrankfurter({ rates: { HUF: 'x' }, date: '2026-12-14' })).toBeNull();
    expect(cambioDaFrankfurter({ rates: { HUF: 3.9 }, date: '2026-12-14' })).toBeNull();
    expect(cambioDaFrankfurter(null)).toBeNull();
  });
  it('verifica del piano: chiusure e pioggia dal motore', () => {
    const sin: Luogo = { id: 's', nome: 'Grande Sinagoga', lat: 47.4958, lng: 19.0604, tipo: 'chiesa', durata: 90, orari: [{ giorno: 1, apre: 600, chiude: 960 }], allAperto: false, prenotare: false, fonte: 'ai', verificato: false, stato: 'parco', aggiunto: '' };
    const bas: Luogo = { ...sin, id: 'b', nome: 'Bastione dei Pescatori', lat: 47.5022, lng: 19.0348, orari: null, allAperto: true };
    const piano = { giorni: [{ data: '2026-12-19', titolo: 'x', voci: [{ id: 'v1', luogoId: 's', durata: 90 }, { id: 'v2', luogoId: 'b', durata: 45 }] }], criteri: CRITERI_BASE, confermati: [], note: [], aggiornato: '' };
    const r = verificaPiano(piano, { s: sin, b: bas }, ['2026-12-19'], (d) => ({ data: d, alloggio: { lat: 47.5, lng: 19.06, nome: 'A' }, luoghi: { s: sin, b: bas }, criteri: CRITERI_BASE, pioggia: [9, 10, 11, 12, 13] }));
    expect(r.controlli.some((c) => c.grave && /chiuso di sabato/.test(c.testo))).toBe(true);
    expect(r.controlli.some((c) => !c.grave && /all'aperto/.test(c.testo))).toBe(true);
    expect(r.errori).toEqual([]);
  });
});

import { sicurezzaDi, DESTINAZIONI } from './destinazioni';
describe('sicurezza per destinazione', () => {
  it('Budapest: 112, frase in ungherese, ambasciata a Budapest', () => {
    const s = sicurezzaDi(DESTINAZIONI.find((d) => d.id === 'budapest'));
    expect(s.emergenze).toBe('112'); expect(s.taxi?.lingua).toBe('ungherese'); expect(s.ambasciata).toBe("Ambasciata d'Italia a Budapest");
  });
  it('Lisbona: niente dati di Budapest', () => {
    const s = sicurezzaDi(DESTINAZIONI.find((d) => d.id === 'lisbona'));
    expect(s.taxi?.lingua).toBe('portoghese'); expect(s.ambasciata).toContain('Lisbona'); expect(JSON.stringify(s)).not.toMatch(/Budapest|Kérem/);
  });
  it('Cracovia: ambasciata nella capitale', () => { expect(sicurezzaDi(DESTINAZIONI.find((d) => d.id === 'cracovia')).ambasciata).toContain('Varsavia'); });
  it('città sconosciuta: da verificare', () => {
    const s = sicurezzaDi({ id: 'xyz', nome: 'Tbilisi', paese: 'Georgia' });
    expect(s.emergenze).toBeNull(); expect(s.taxi).toBeNull(); expect(s.cerca).toContain('Georgia');
  });
});
