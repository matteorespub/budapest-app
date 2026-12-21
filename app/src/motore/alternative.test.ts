import { describe, expect, it } from 'vitest';
import { alternativeFattibili, controllaNuoveAlternative, esclusiViaggio, fattoNelTesto, richiestaAlternative } from './alternative';
import { calcolaGiorno, type Luogo, type Giorno, type Piano, type ContestoGiorno } from './piano';

const punto = { lat:47.5, lng:19.05 };
const data = '2026-12-17';
const l = (id: string, nome: string, modifiche: Partial<Luogo> = {}): Luogo => ({ id, nome, ...punto, tipo:'locale', durata:60, orari:[{ giorno:4, apre:700, chiude:1320 }], allAperto:false, prenotare:false, fonte:'mano', verificato:true, stato:'parco', aggiunto:'', ...modifiche });
const luoghi = {
  magic: l('magic', 'The Magic Budapest'), museo: l('museo', 'Museo domani', { googleId:'museum-1', tipo:'museo' }), altro: l('altro', 'Giardino ieri', { tipo:'passeggiata' }),
  dopo: l('dopo','Labirinto', { tipo:'museo', fisso:{ data, ora:1125 } }),
};
const voce = { id:'magic', luogoId:'magic', durata:60, pasto:'cena' as const };
const fisso = { id:'fisso', luogoId:'dopo', durata:30, bloccata:1125 };
const g: Giorno = { data, titolo:'Oggi', voci:[voce,fisso], cambiSulPosto:[{ ora:1000, fatto:'Abbiamo visitato Vörösmarty tér' }] };
const domani: Giorno = { data:'2026-12-18', titolo:'Domani', voci:[{ id:'museo', luogoId:'museo', durata:60 }] };
const ieri: Giorno = { data:'2026-12-16', titolo:'Ieri', voci:[{ id:'altro', luogoId:'altro', durata:60 }] };
const criteri = { inizio:900, limitePiedi:20, pranzo:false, cena:true };
const piano: Piano = { giorni:[ieri,g,domani], criteri, confermati:[], note:[], aggiornato:'' };
const contesto: ContestoGiorno = { alloggio:{ ...punto,nome:'Alloggio' }, data, luoghi, criteri, riparti:{ ora:1000,punto } };
const base = { piano, giorno:g, contesto, origine:punto, voce, genere:'pasto' as const, limitePiedi:20, ora:1010 };

describe('alternative nel piano intero', () => {
  it('riconosce una richiesta di alternativa senza intercettare uno spostamento o un recupero', () => {
    expect(richiestaAlternative('Cerco alternative a The Magic perché non posso prenotare')).toBe(true);
    expect(richiestaAlternative('Sposta il museo a domani')).toBe(false);
    expect(richiestaAlternative('Quando possiamo recuperare il castello?')).toBe(false);
  });
  it('esclude passato, futuro, duplicati anche senza lo stesso ID e luoghi esplicitamente già fatti', () => {
    const e = esclusiViaggio(piano.giorni, luoghi, fattoNelTesto('Abbiamo visto anche il Ponte delle Catene ieri; possiamo fare altro?'));
    expect(e.esclude(l('vv', 'Vörösmarty Square'))).toBe(true);
    expect(e.esclude(l('alias', 'Nome diverso', { googleId: 'museum-1' }))).toBe(true);
    expect(e.esclude(l('x','Ponte delle Catene'))).toBe(true);
    expect(e.esclude(l('x','Giardino ieri'))).toBe(true);
    expect(e.esclude(l('x','Un altro posto'))).toBe(false);
  });
  it('non sposta giorni futuri e conserva prenotazioni e pasto, scarta chiusi, lunghi, lontani o già in piano', () => {
    const esiti = alternativeFattibili({ ...base, candidati:[
      l('m2','The Magic Restaurant'), l('vv','Vörösmarty Square'), l('alias','Nome diverso',{ googleId:'museum-1' }),
      l('pren','Serve prenotare',{ prenotare:true }),
      l('chiuso','Chiuso',{ orari:[] }), l('lungo','Troppo lungo',{ durata:240 }), l('lontano','Lontano',{ lng:20 }), l('nuovo','Bistrot nuovo'),
    ] });
    expect(esiti.map(a => a.l.id)).toEqual(['nuovo']);
    const [a] = esiti;
    expect(a.giorni[0]).toBe(ieri); expect(a.giorni[2]).toBe(domani);
    expect(a.giorni[1].voci[1]).toEqual(fisso);
    expect(a.giorni[1].voci[0].pasto).toBe('cena');
    expect(a.ora).toBeGreaterThanOrEqual(1010);
    expect(calcolaGiorno(a.giorni[1].voci, {...contesto,luoghi:{ ...luoghi,nuovo:a.l }}).orari.fisso).toBe(1125);
    expect(g.voci[0]).toBe(voce);
  });
  it('può cambiare posizione nel giorno quando la nuova apertura non regge nello slot originario', () => {
    const [a] = alternativeFattibili({ ...base, candidati:[l('tardi','Bistrot tardi',{ orari:[{ giorno:4, apre:1160, chiude:1300 }] })] });
    expect(a.sposta).toBe(1);
    expect(a.giorni[1].voci[0]).toBe(fisso);
    expect(a.ora).toBe(1160);
  });
  it('cerca rimpiazzi per un semplice orario fisso, ma per una prenotazione permette solo il confronto', () => {
    const conOrario = { ...voce, bloccata: 1030 };
    const giorno = { ...g, voci:[conOrario, fisso] };
    const candidati=[l('nuovo','Bistrot nuovo')];
    const dati = { ...base, giorno, piano:{ ...piano,giorni:[ieri,giorno,domani] }, voce:conOrario,candidati };
    expect(alternativeFattibili(dati)).toHaveLength(0);
    expect(alternativeFattibili({ ...dati, confrontoOrarioFisso:true })).toHaveLength(1);
    const conPrenotazione = { ...dati, confrontoOrarioFisso:true, contesto:{ ...contesto,luoghi:{ ...luoghi, magic:{ ...luoghi.magic, fisso:{data,ora:1030} } } } };
    expect(alternativeFattibili(conPrenotazione)).toHaveLength(0);
    expect(alternativeFattibili({ ...conPrenotazione, soloConfronto:true })).toHaveLength(1);
  });
  it('blocca anche una proposta IA che reinserisce una tappa come testo libero con un nome diverso', () => {
    expect(controllaNuoveAlternative(piano.giorni, luoghi, [{ op:'aggiungi', voce_id:null, luogo_id:null, testo:'Vörösmarty Square', data, minuti:30, ora:null }], '')).toContain('già');
  });
});
