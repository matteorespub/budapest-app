import { it, expect } from 'vitest';
import { calcolaGiorno, CRITERI_BASE, type ContestoGiorno } from './piano';
const c: ContestoGiorno = { data: '2026-12-16', alloggio: { nome: 'Casa', lat: 47, lng: 19 }, luoghi: {}, criteri: { ...CRITERI_BASE, cena: false } };
it('non duplica il pranzo libero richiesto al consulente', () => {
  const r = calcolaGiorno([{ id: 'a', testo: 'Visita', durata: 180 }, { id: 'p', testo: 'Pranzo', durata: 60 }], c);
  expect(r.righe.filter(x => x.t === 'pasto')).toHaveLength(0);
  expect(r.righe.filter(x => x.t === 'voce' && x.voce.id === 'p')).toHaveLength(1);
});
it('usa lo spazio prima di una prenotazione pomeridiana per pranzare', () => {
  const r = calcolaGiorno([{ id: 'a', testo: 'Labirinto', durata: 150 }, { id: 'b', testo: 'Visita prenotata', durata: 180, bloccata: 780 }], c);
  expect(r.orari.pranzo).toBe(720);
  expect(r.orari.b).toBe(780);
});
it('non torna indietro nel tempo se una prenotazione è irraggiungibile', () => {
  const r = calcolaGiorno([{ id: 'a', testo: 'Visita', durata: 180 }, { id: 'b', testo: 'Prenotazione', durata: 60, bloccata: 600 }], c);
  expect(r.orari.b).toBeGreaterThanOrEqual(750);
  expect(r.avvisi.some(a => a.grave && a.voceId === 'b')).toBe(true);
});
