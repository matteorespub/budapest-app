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

import { avvisiSoluzione, consigliata, cambiDi } from './mezzi';
describe('affidabilità delle corse', () => {
  const mz = (linea: string, a: string, parte: string, arriva: string) => ({ tipo: 'mezzo' as const, veicolo: 'bus' as const, linea, da: 'X', a, parte: `2026-12-15T${parte}:00Z`, arriva: `2026-12-15T${arriva}:00Z` });
  const ora = (iso: string) => iso.slice(11, 16);
  const diretta = { parte: '2026-12-15T16:40:00Z', arriva: '2026-12-15T17:30:00Z', minuti: 50, cambi: 0, piedi: 6, passi: [mz('100E', 'Deák', '16:43', '17:25')] };
  const stretta = { parte: '2026-12-15T16:40:00Z', arriva: '2026-12-15T17:22:00Z', minuti: 42, cambi: 1, piedi: 8, passi: [mz('200E', 'Kőbánya', '16:42', '17:00'), { tipo: 'piedi' as const, minuti: 3, metri: 200 }, mz('M3', 'Corvin', '17:04', '17:18')] };
  it('trova il cambio stretto', () => {
    expect(cambiDi(stretta)).toEqual([{ dove: 'Kőbánya', margine: 1, piedi: 3 }]);
    expect(avvisiSoluzione(stretta, new Date('2026-12-15T16:40:00Z'), ora).join(' ')).toContain('Cambio stretto a Kőbánya');
  });
  it('avvisa di attesa lunga', () => {
    expect(avvisiSoluzione(diretta, new Date('2026-12-15T16:00:00Z'), ora)[0]).toContain('40 minuti dopo');
  });
  it('consiglia la diretta anche se arriva 8 minuti dopo una con cambio stretto', () => {
    expect(consigliata([stretta, diretta])).toEqual({ indice: 1, motivo: 'un cambio in meno, 8 min più tardi' });
  });
});

import { soluzioneDaGoogle as sdg, aPiediDaGoogle } from './mezzi';
describe('tracciati e indicazioni', () => {
  it('tiene polilinee, fermate e indicazioni a piedi', () => {
    const s = sdg({ duration: '1200s', legs: [{ steps: [
      { travelMode: 'WALK', staticDuration: '120s', distanceMeters: 150, polyline: { encodedPolyline: 'aa' }, navigationInstruction: { instructions: 'Procedi verso nord\nsu Király u.' } },
      { travelMode: 'WALK', staticDuration: '60s', distanceMeters: 60, polyline: { encodedPolyline: 'bb' }, navigationInstruction: { instructions: 'Svolta a destra' } },
      { travelMode: 'TRANSIT', polyline: { encodedPolyline: 'cc' }, transitDetails: { stopDetails: { departureStop: { name: 'X', location: { latLng: { latitude: 47.5, longitude: 19.05 } } }, arrivalStop: { name: 'Y' }, departureTime: '2026-12-16T09:05:00Z', arrivalTime: '2026-12-16T09:20:00Z' }, transitLine: { nameShort: '2', vehicle: { type: 'TRAM' } } } },
    ] }] }, new Date('2026-12-16T09:00:00Z'))!;
    const piedi = s.passi[0] as Extract<typeof s.passi[0], { tipo: 'piedi' }>;
    expect(piedi.istruzioni).toEqual([{ testo: 'Procedi verso nord · su Király u.', metri: 150 }, { testo: 'Svolta a destra', metri: 60 }]);
    expect(piedi.poly).toEqual(['aa', 'bb']);
    expect(s.passi[1]).toMatchObject({ poly: 'cc', daPos: [47.5, 19.05] });
  });
  it('percorso a piedi', () => {
    expect(aPiediDaGoogle({ duration: '600s', distanceMeters: 800, polyline: { encodedPolyline: 'zz' }, legs: [{ steps: [{ distanceMeters: 800, navigationInstruction: { instructions: 'Vai dritto' } }] }] }))
      .toEqual({ minuti: 10, metri: 800, poly: 'zz', istruzioni: [{ testo: 'Vai dritto', metri: 800 }] });
  });
});
