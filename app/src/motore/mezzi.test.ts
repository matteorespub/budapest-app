import { describe, it, expect } from 'vitest';
import { soluzioneDaGoogle, ordina, riassunto } from './mezzi';

const passoMezzo = (linea: string, tipo: string, da: string, a: string, parte: string, arriva: string, fermate = 5) => ({ travelMode: 'TRANSIT', staticDuration: '600s',
  transitDetails: { stopDetails: { departureStop: { name: da }, arrivalStop: { name: a }, departureTime: parte, arrivalTime: arriva }, headsign: 'Deák Ferenc tér', stopCount: fermate, headway: '600s', transitLine: { nameShort: linea, vehicle: { type: tipo } } } });
const piedi = (s: number, m: number) => ({ travelMode: 'WALK', staticDuration: `${s}s`, distanceMeters: m });
const rotta = { duration: '3000s', legs: [{ steps: [piedi(120, 150), piedi(60, 80), passoMezzo('100E', 'BUS', 'Terminal 2', 'Deák Ferenc tér', '2026-12-15T16:42:00Z', '2026-12-15T17:20:00Z', 3), piedi(180, 200), passoMezzo('M2', 'SUBWAY', 'Deák Ferenc tér', 'Blaha Lujza tér', '2026-12-15T17:27:00Z', '2026-12-15T17:31:00Z', 2), piedi(300, 400)] }] };

describe('soluzioni con i mezzi', () => {
  const s = soluzioneDaGoogle(rotta, new Date('2026-12-15T16:30:00Z'))!;
  it('legge linee, fermate, orari; somma i tratti a piedi vicini', () => {
    expect(s.passi.map((p) => (p.tipo === 'mezzo' ? `${p.veicolo}:${p.linea}` : `piedi:${p.minuti}`))).toEqual(['piedi:3', 'bus:100E', 'piedi:3', 'metro:M2', 'piedi:5']);
    expect(s.cambi).toBe(1);
    expect(s.piedi).toBe(11);
  });
  it('uscita = primo mezzo meno il primo tratto a piedi; arrivo = ultimo mezzo più l\'ultimo tratto a piedi', () => {
    expect(s.parte).toBe('2026-12-15T16:39:00.000Z');
    expect(s.arriva).toBe('2026-12-15T17:36:00.000Z');
    expect(s.minuti).toBe(57);
  });
  it('una soluzione che parte prima dell\'ora chiesta non serve', () => {
    expect(soluzioneDaGoogle(rotta, new Date('2026-12-15T16:50:00Z'))).toBeNull();
  });
  it('senza mezzi (tutto a piedi) non è una soluzione', () => {
    expect(soluzioneDaGoogle({ duration: '600s', legs: [{ steps: [piedi(600, 800)] }] }, new Date(0))).toBeNull();
  });
  it('doppioni tolti, in ordine di arrivo', () => {
    const tardi = { ...s, arriva: '2026-12-15T18:00:00.000Z', passi: [{ ...s.passi[1], parte: 'x' }] } as typeof s;
    expect(ordina([tardi, s, s]).map((x) => x.arriva)).toEqual([s.arriva, tardi.arriva]);
  });
  it('riassunto per il piano', () => {
    expect(riassunto(s, (iso) => iso.slice(11, 16))).toBe('bus 100E alle 16:42, poi metro M2; arrivo 17:36');
  });
});
