import { describe, expect, it } from 'vitest';
import { calcolaGiorno, type ContestoGiorno, type Giorno, type Luogo } from './piano';
import { aggiungiNellaPausa, finestraPausa, recupero, stimaPausa } from './pausa';
import { domandaPausa, zonaApprossimata } from '../ai/pausa';

const data = '2026-12-16';
const qui = { lat: 47.4994231, lng: 19.0334217 };
const luogo = (id: string, extra: Partial<Luogo> = {}): Luogo => ({ id, nome: id, ...qui, tipo: 'monumento', durata: 25, orari: null,
  allAperto: true, prenotare: false, verificato: true, fonte: 'maps', aggiunto: '2026-12-01', stato: 'parco', ...extra });
const lab = luogo('Labirinto', { lng: 19.035, fisso: { data, ora: 870 } });
const castello = luogo('Castello di Buda', { durata: 90, orari: [{ giorno: 4, apre: 600, chiude: 1020 }] });
const vista = luogo('Passeggiata al bastione');
const domani: Giorno = { data: '2026-12-17', titolo: 'Domani', voci: [{ id: 'm', luogoId: 'Museo', durata: 45, bloccata: 930 }] };
const oggi: Giorno = { data, titolo: 'Oggi',
  voci: [{ id: 'lab', luogoId: lab.id, durata: 40, bloccata: 870 }],
  cambiSulPosto: [{ ora: 720, rinviata: { id: 'vecchio', nome: castello.nome, luogoId: castello.id, durata: 80 } }],
};
const ctx = (d: string): ContestoGiorno => ({ data: d, alloggio: { ...qui, nome: 'Alloggio' },
  luoghi: { [lab.id]: lab, [castello.id]: castello, Museo: luogo('Museo') },
  criteri: { inizio: 570, limitePiedi: 20, pranzo: true, cena: false },
  ...(d === data ? { riparti: { ora: 720, punto: qui } } : {}) });

describe('pausa e recupero tappe', () => {
  it('blocca la fine della visita se non ci stanno il pranzo e il margine prima del Labirinto', () => {
    const c = ctx(data);
    const f = finestraPausa(oggi, calcolaGiorno(oggi.voci, c), 740, 60, 45);
    expect(f.dur).toBe(60);
    expect(f.prossima?.ora).toBe(870);
    expect(stimaPausa(vista, f, qui)?.sta).toBe(true);
    expect(stimaPausa({ ...vista, durata: 60 }, f, qui)?.sta).toBe(false);
    expect(stimaPausa(vista, f, undefined)).toBeNull();
    const g = aggiungiNellaPausa({ l: vista, g: oggi, ctx: c, f, id: 'pausa', punto: qui })!;
    expect(g.voci.map((v) => v.id)).toEqual(['pausa', 'pausa-pranzo', 'lab']);
    const dopo = calcolaGiorno(g.voci, { ...c, luoghi: { ...c.luoghi, [vista.id]: vista } });
    expect(dopo.orari.lab).toBe(870);
    expect(dopo.orari['pausa-pranzo']).toBeGreaterThan(dopo.orari.pausa);
    expect(dopo.avvisi.some((a) => a.grave)).toBe(false);
    const tardi = finestraPausa(oggi, calcolaGiorno(oggi.voci, c), 844, 60, 45);
    expect(tardi.dur).toBe(0);
    expect(aggiungiNellaPausa({ l: vista, g: oggi, ctx: c, f: tardi, id: 'pausa', punto: qui })).toBeNull();
  });
  it('trova un altro giorno per la tappa saltata senza spostare il Museo e legge i vecchi registri', () => {
    const futuroChiuso = { data: '2026-12-18', titolo: 'Venerdì', voci: [] };
    const [proposta] = recupero({ nome: castello.nome, id: 'vecchio' }, oggi, [oggi, domani, futuroChiuso], ctx, 'recupero');
    expect(proposta.g.data).toBe(domani.data);
    expect(proposta.orariNoti).toBe(true);
    expect(proposta.l.nome).toBe(castello.nome);
    expect(calcolaGiorno(proposta.g.voci, ctx(domani.data)).orari.m).toBe(930);
    expect(domani.voci).toHaveLength(1);
    expect(recupero({ nome: castello.nome, id: 'vecchio' }, oggi, [oggi, proposta.g], ctx, 'altro')).toEqual([]);
  });
  it('manda solo la zona approssimativa e distingue una domanda da un ordine di modifica', () => {
    expect(zonaApprossimata(qui)).toEqual({ lat: 47.5, lng: 19.03 });
    expect(domandaPausa('Cosa c’è qui vicino da visitare prima di pranzo?')).toBe(true);
    expect(domandaPausa('Aggiungi una passeggiata qui vicino')).toBe(false);
  });
});

describe('pranzo flessibile già nel piano', () => {
  const libero: Giorno = { ...oggi, voci: [{ id:'pranzo-previsto', testo:'Pranzo', durata:60 }, ...oggi.voci],
    cambiSulPosto: [{ ora: 725, fatto: 'Passeggiata in centro' }] };
  const cont = { ...ctx(data), riparti: { ora: 725, punto: qui } };
  it('alle 12:37 guarda al Labirinto delle 14:30, non al pranzo flessibile delle 12:05', () => {
    const c = calcolaGiorno(libero.voci, cont);
    expect(c.orari['pranzo-previsto']).toBe(725);
    const f = finestraPausa(libero, c, 757, 30, 60);
    expect(f.prossima?.luogo?.nome).toBe('Labirinto');
    expect(f.dur).toBe(30);
    expect(f.pranzo).toBe(60);
    const g = aggiungiNellaPausa({ l: vista, g: libero, ctx: cont, f, id: 'uscita', punto: qui })!;
    expect(g.voci.map((v) => v.id)).toEqual(['uscita','pranzo-previsto','lab']);
    const calc = calcolaGiorno(g.voci, { ...cont, luoghi: { ...cont.luoghi, [vista.id]: vista } });
    expect(calc.orari.lab).toBe(870);
    expect(calc.orari['pranzo-previsto']).toBeGreaterThan(calc.orari.uscita);
  });
  it('non sposta né conta due volte un pranzo con un orario fissato', () => {
    const g = { ...oggi, voci: [{ id:'pranzo-prenotato', testo:'Pranzo', durata:45, bloccata:795 }, ...oggi.voci] };
    const f = finestraPausa(g, calcolaGiorno(g.voci, cont), 757, 60, 60);
    expect(f.prossima?.voce.id).toBe('pranzo-prenotato');
    expect(f.pranzo).toBe(0);
    expect(f.dur).toBe(28);
  });
});
