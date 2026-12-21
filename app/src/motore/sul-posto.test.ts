import { afterEach, describe, expect, it } from 'vitest';
import { azzeraPosizione, impostaPosizione, posizioneSulPosto, registraCambio, cambiInChiaro } from './sul-posto';
import { calcolaGiorno, cosaCambia, type ContestoGiorno, type Giorno } from './piano';
const data = '2026-12-16';
const piano: Giorno = { data, titolo: 'Oggi', voci: [{ id: 'castello', testo: 'Castello', durata: 60 }, { id: 'tour', testo: 'Tour prenotato', durata: 30, bloccata: 840 }] };
const foto = { lat: 47.4876123, lng: 19.0574321 };
const contesto: ContestoGiorno = { data, alloggio: { lat: 47.5, lng: 19, nome: 'Alloggio' }, criteri: { inizio: 570, limitePiedi: 20, pranzo: true, cena: false }, luoghi: {} };
afterEach(azzeraPosizione);

describe('Cambio di programma sul posto', () => {
  it('registra la passeggiata e la tappa saltata senza modificare la prenotazione', () => {
    const nuovo = registraCambio(piano, { ora: 675, fatto: '  Passeggiata in centro ', rinvia: 'castello' }, {})!;
    expect(nuovo.voci).toEqual([piano.voci[1]]);
    expect(piano.voci).toHaveLength(2);
    expect(cambiInChiaro(nuovo)).toEqual(['Alle 11:15: già fatto: Passeggiata in centro · non svolta: Castello']);
    expect(registraCambio(piano, { ora: 675, rinvia: 'tour' }, {})).toBeNull();
    expect(registraCambio(piano, { ora: 2000, fatto: 'no' }, {})).toBeNull();
  });
  it('fa comparire il cambio anche se non si tolgono tappe e rispetta il pranzo già fatto', () => {
    const nuovo = registraCambio(piano, { ora: 740, fatto: 'Due passi', pranzoFatto: true }, {})!;
    const dopo: ContestoGiorno = { ...contesto, riparti: { ora: 740, pranzoFatto: true } };
    expect(cosaCambia([piano], [nuovo], () => contesto, () => dopo).righe.map((r) => r.nome)).toContain('Cambio di programma');
    expect(calcolaGiorno(nuovo.voci, dopo).righe.some((r) => r.t === 'pasto')).toBe(false);
  });
  it('non sposta in avanti un impegno fisso trascorso', () => {
    const d = calcolaGiorno(piano.voci, { ...contesto, riparti: { ora: 900 } });
    expect(d.orari.tour).toBe(840);
    expect(d.avvisi.some((a) => a.testo.includes('dopo l\'orario fissato'))).toBe(false);
  });
  it('limita la posizione al viaggio, al giorno e a dieci minuti', () => {
    expect(impostaPosizione('id', data, foto, 1000, 100)).toBe(false);
    expect(impostaPosizione('id', data, foto, 10, 100)).toBe(true);
    expect(posizioneSulPosto('altro', data, 100)).toBeUndefined();
    expect(posizioneSulPosto('id', '2026-12-17', 100)).toBeUndefined();
    expect(posizioneSulPosto('id', data, 101)?.punto).toEqual(foto);
    expect(posizioneSulPosto('id', data, 600100)).toBeUndefined();
  });
});
