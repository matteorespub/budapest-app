import { describe, it, expect } from 'vitest';
import { bigliettiPer, BKK } from './biglietti';
import type { Soluzione, Passo } from './mezzi';

const m = (linea: string, veicolo: 'bus' | 'metro' | 'tram', parte: string, arriva: string): Passo => ({ tipo: 'mezzo', veicolo, linea, da: 'A', a: 'B', parte: `2026-12-15T${parte}:00+01:00`, arriva: `2026-12-15T${arriva}:00+01:00` });
const sol = (...passi: Passo[]): Soluzione => ({ parte: '', arriva: '', minuti: 60, cambi: passi.length - 1, piedi: 5, passi });

describe('biglietti BKK', () => {
  it('100E diretto: biglietto aeroporto e supplemento per chi ha l\'abbonamento', () => {
    const b = bigliettiPer(sol(m('100E', 'bus', '17:45', '18:25')), 'budapest')!;
    expect(b.voci).toEqual([expect.objectContaining({ ft: BKK.aeroporto })]);
    expect(b.come.join(' ')).toContain('1.000 Ft');
    expect(b.link[0].url).toContain('airport-express');
  });
  it('200E + M3 entro 90 minuti: biglietto 90 minuti', () => {
    const b = bigliettiPer(sol(m('200E', 'bus', '17:45', '18:10'), m('M3', 'metro', '18:15', '18:35')), 'budapest')!;
    expect(b.voci[0]).toMatchObject({ nome: 'Biglietto 90 minuti', ft: 850 });
  });
  it('cambio breve: 30 minuti; metro e metro: singolo', () => {
    expect(bigliettiPer(sol(m('4', 'tram', '10:00', '10:10'), m('M2', 'metro', '10:12', '10:25')), 'budapest')!.voci[0].ft).toBe(600);
    expect(bigliettiPer(sol(m('M2', 'metro', '10:00', '10:10'), m('M3', 'metro', '10:12', '10:25')), 'budapest')!.voci[0].ft).toBe(500);
  });
  it('100E e poi metro: due voci', () => {
    const b = bigliettiPer(sol(m('100E', 'bus', '17:45', '18:25'), m('M2', 'metro', '18:30', '18:35')), 'budapest')!;
    expect(b.voci.map((v) => v.ft)).toEqual([2500, 500]);
  });
  it('altre città: nessuna scheda', () => {
    expect(bigliettiPer(sol(m('U1', 'metro', '10:00', '10:10')), 'vienna')).toBeNull();
  });
});
