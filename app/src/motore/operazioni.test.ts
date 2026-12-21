import { describe, expect, it } from 'vitest';
import { applicaOperazioni, type Operazione } from './operazioni';
import type { Giorno, Luogo } from './piano';

const a = '2026-12-16', b = '2026-12-17';
const giorni: Giorno[] = [
  { data: a, titolo: 'Oggi', voci: [{ id: 'm', testo: 'Mercato', durata: 40 }, { id: 'p', luogoId: 'p', durata: 40, bloccata: 840 }, { id: 'v', testo: 'Passeggiata', durata: 30 }] },
  { data: b, titolo: 'Domani', voci: [{ id: 'd', testo: 'Parco', durata: 45 }] },
];
const prenotato: Luogo = { id: 'p', nome: 'Tour', tipo: 'spettacolo', lat: 47.5, lng: 19, durata: 40, orari: null, allAperto: false, prenotare: false, fonte: 'maps', verificato: true, stato: 'parco', aggiunto: '2026-12-15', fisso: { data: a, ora: 840 } };
const op = (op: Operazione['op'], extra: Partial<Operazione> = {}): Operazione => ({ op, voce_id: 'p', luogo_id: null, testo: null, data: null, ora: null, minuti: null, ...extra });
const esegui = (ops: Operazione[]) => applicaOperazioni(giorni, ops, { luoghi: { p: prenotato }, giorniViaggio: [a,b], oggi: a });
describe('Modifiche durante il viaggio', () => {
  it('riordina in un solo giorno senza toccare la prenotazione né domani', () => {
    const r = esegui([op('riordina', { voce_id: 'v', dopo_id: null })]);
    expect(r.errori).toEqual([]);
    expect(r.giorni[0].voci.map((v) => v.id)).toEqual(['v','m','p']);
    expect(r.giorni[1]).toEqual(giorni[1]);
  });
  it('rifiuta il riordino con un riferimento in un altro giorno', () => {
    expect(esegui([op('riordina', { voce_id: 'v', dopo_id: 'd' })]).errori).not.toEqual([]);
  });
  it('rifiuta tutta la richiesta se una delle operazioni cambia la prenotazione', () => {
    const r = esegui([op('sposta', { voce_id: 'v', data: b }), op('orario', { ora: '16:00' })]);
    expect(r.errori[0]).toContain('prenotato');
    expect(r.giorni).toEqual(giorni);
  });
  it('rifiuta una nuova voce ancorata a una tappa di un altro giorno', () => {
    expect(esegui([op('aggiungi', { voce_id: 'd', testo: 'Pausa', data: a })]).errori).not.toEqual([]);
  });
});
