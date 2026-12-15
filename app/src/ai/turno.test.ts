import { describe, it, expect } from 'vitest';
import { validaTurno, contestoTesto, conCoppia, storicoMessaggi, MAX_COPPIE, type ContestoTurno, type Coppia } from './turno';
import { classifica } from './classifica';
import { rispondiSimulato } from './simulazioni/turno';
import { applicaOperazioni, type Operazione } from '../motore/operazioni';
import { cosaCambia, type Luogo, type Giorno, type ContestoGiorno } from '../motore/piano';

const base = { fonti: [], opzioni: [], operazioni: [], ricerca: null, criterio: null, esempi: [], scelta: null };

describe('validazione del turno', () => {
  it('accetta una risposta semplice', () => { expect(validaTurno({ ...base, tipo: 'risposta', testo: 'Ok.' }).ok).toBe(true); });
  it('rifiuta tipi sconosciuti e testo vuoto', () => {
    expect(validaTurno({ ...base, tipo: 'boh', testo: 'x' }).ok).toBe(false);
    expect(validaTurno({ ...base, tipo: 'risposta', testo: '  ' }).ok).toBe(false);
    expect(validaTurno(null).ok).toBe(false);
  });
  it('un tipo incompleto diventa una risposta semplice, senza azioni (messaggi lunghi non vanno persi)', () => {
    for (const x of [{ tipo: 'domanda', opzioni: ['A'] }, { tipo: 'proposta' }, { tipo: 'non_capito', esempi: ['uno'] }, { tipo: 'criterio' }]) {
      const r = validaTurno({ ...base, ...x, testo: 'Ho capito questo.' });
      expect(r.ok && r.turno.tipo).toBe('risposta');
      expect(r.ok && r.turno.operazioni.length + r.turno.opzioni.length + r.turno.esempi.length).toBe(0);
    }
  });
  it('pulisce fonti senza url e taglia le opzioni a 4', () => {
    const r = validaTurno({ ...base, tipo: 'domanda', testo: 'Quale?', opzioni: ['a', 'b', 'c', 'd', 'e'], fonti: [{ titolo: 'x', url: 'javascript:1', data: '2026-12-15' }] });
    expect(r.ok && r.turno.opzioni.length).toBe(4);
    expect(r.ok && r.turno.fonti.length).toBe(0);
  });
});

describe('filtro privacy sul contesto', () => {
  it('maschera email, telefoni e chiavi in ogni campo', () => {
    const c: ContestoTurno = { assistente: 'guida', citta: 'Budapest', dove: 'Adesso', memoria: 'x', tappe: [{ id: 'v1', nome: 'Cena da mario.rossi@example.com' }], preferenze: ['chiamate +39 333 123 4567', 'sk-ant-abcdefghijkl'] };
    const t = contestoTesto(c);
    expect(t).not.toMatch(/example\.com|333 123|sk-ant-abc/);
    expect(t).toMatch(/non inviato/);
  });
});

describe('memoria breve', () => {
  it('tiene solo le ultime 4 coppie e le passa come messaggi alternati', () => {
    let m: Coppia[] = [];
    for (let i = 0; i < 7; i++) m = conCoppia(m, { q: `d${i}`, r: `r${i}`, tipo: 'risposta', quando: '' });
    expect(m.length).toBe(MAX_COPPIE);
    expect(m[0].q).toBe('d3');
    const s = storicoMessaggi(m);
    expect(s.length).toBe(8);
    expect(s[0]).toEqual({ role: 'user', content: 'd3' });
    expect(s[1].role).toBe('assistant');
  });
});

// ---------- operazioni applicate dal motore, con cosa cambia ----------
const L = (id: string, nome: string, x: Partial<Luogo> = {}): Luogo => ({ id, nome, lat: 47.49 + Math.random() / 100, lng: 19.05, tipo: 'museo', durata: 90, orari: null, allAperto: false, prenotare: false, fonte: 'mano', verificato: false, stato: 'parco', aggiunto: '', ...x });
const luoghi = Object.fromEntries([L('mus', 'Museo Nazionale'), L('isola', 'Isola Margherita', { tipo: 'passeggiata', allAperto: true }), L('zoo', 'Zoo Café', { tipo: 'locale' }), L('ged', 'Terme Gellért', { tipo: 'terme', durata: 150 })].map((l) => [l.id, l]));
const giorni: Giorno[] = [
  { data: '2026-12-16', titolo: 'A', voci: [{ id: 'v1', luogoId: 'mus', durata: 90 }, { id: 'v2', luogoId: 'isola', durata: 60 }] },
  { data: '2026-12-17', titolo: 'B', voci: [{ id: 'v3', luogoId: 'zoo', durata: 60, bloccata: 15 * 60 }] },
];
const gv = ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
const ctxG = (data: string): ContestoGiorno => ({ data, alloggio: { lat: 47.5, lng: 19.06, nome: 'Alloggio' }, luoghi, criteri: { inizio: 570, limitePiedi: 20, pranzo: true, cena: true } });
const op = (o: Partial<Operazione> & { op: Operazione['op'] }): Operazione => ({ voce_id: null, luogo_id: null, testo: null, data: null, minuti: null, ora: null, ...o });

describe('operazioni sul piano', () => {
  it('togli: il motore calcola cosa cambia; il piano originale resta intatto', () => {
    const r = applicaOperazioni(giorni, [op({ op: 'togli', voce_id: 'v2' })], { luoghi, giorniViaggio: gv });
    expect(r.errori).toEqual([]);
    expect(giorni[0].voci.length).toBe(2);
    const c = cosaCambia(giorni, r.giorni, ctxG);
    expect(c.righe.some((x) => x.tipo === 'tolta' && x.nome === 'Isola Margherita')).toBe(true);
  });
  it('sostituisci, sposta, durata, aggiungi', () => {
    const r = applicaOperazioni(giorni, [op({ op: 'sostituisci', voce_id: 'v1', luogo_id: 'ged' }), op({ op: 'sposta', voce_id: 'v2', data: '2026-12-18' })], { luoghi, giorniViaggio: gv });
    expect(r.errori).toEqual([]);
    expect(r.giorni[0].voci.map((v) => v.luogoId)).toEqual(['ged']);
    expect(r.giorni.find((g) => g.data === '2026-12-18')!.voci[0].luogoId).toBe('isola');
    const d = applicaOperazioni(giorni, [op({ op: 'durata', voce_id: 'v1', minuti: 120 })], { luoghi, giorniViaggio: gv });
    expect(d.giorni[0].voci[0].durata).toBe(120);
    expect(cosaCambia(giorni, d.giorni, ctxG).righe.some((x) => x.tipo === 'durata')).toBe(true);
    const a = applicaOperazioni(giorni, [op({ op: 'aggiungi', luogo_id: 'ged', data: '2026-12-17' })], { luoghi, giorniViaggio: gv });
    expect(a.giorni[1].voci.some((v) => v.luogoId === 'ged')).toBe(true);
  });
  it('rifiuta orari fissi, id inventati, doppioni e giorni fuori dal viaggio, senza applicare niente', () => {
    for (const o of [op({ op: 'togli', voce_id: 'v3' }), op({ op: 'togli', voce_id: 'inventato' }), op({ op: 'aggiungi', luogo_id: 'mus', data: '2026-12-17' }), op({ op: 'sposta', voce_id: 'v1', data: '2027-01-01' }), op({ op: 'sostituisci', voce_id: 'v1', luogo_id: 'nessuno' })]) {
      const r = applicaOperazioni(giorni, [op({ op: 'durata', voce_id: 'v1', minuti: 100 }), o], { luoghi, giorniViaggio: gv });
      expect(r.errori.length).toBeGreaterThan(0);
      expect(r.giorni).toBe(giorni);
    }
  });
});

// ---------- classificatore e simulazioni ----------
const FRASI: [string, string][] = [
  ['il museo è chiuso, cosa facciamo?', 'sostituisci'], ['boh', 'vago'], ['no aspetta, intendevo il bagno termale', 'terme'], ['dov\'è il bagno?', 'ricerca'],
  ['togli il museo', 'togli'], ['saltiamo la prossima tappa', 'togli'], ['piove giovedì, spostiamo l\'isola a venerdì', 'sposta'], ['restiamo ancora mezz\'ora', 'durata'],
  ['siamo stanchi', 'stanchi'], ['preferiamo posti tranquilli e poco turistici', 'criterio'], ['perché mi chiedi del budget?', 'domanda'], ['quanto manca alla prossima tappa?', 'domanda'],
  ['ho fame', 'ricerca'], ['un caffè con una torta', 'ricerca'], ['dove beviamo un vino stasera', 'ricerca'], ['farmacia', 'ricerca'],
  ['asdfghjkl', 'senza_senso'], ['xkcd qwrtz pfff', 'senza_senso'], ['????', 'vago'], ['aggiungi le terme Gellért', 'terme'],
  ['The museum is closed, what now?', 'sostituisci'], ['we are tired', 'stanchi'], ['where can I buy a winter jacket?', 'ricerca'], ['skip the next stop', 'togli'],
  ['I meant the thermal baths', 'terme'], ['we prefer quiet places', 'criterio'], ['what time is the next stop?', 'domanda'], ['idk', 'vago'],
  ['move the island to friday', 'sposta'], ['aggiungi il Museo Nazionale a venerdì', 'aggiungi'],
];

describe('classificatore locale (30 frasi, anche in inglese)', () => {
  it.each(FRASI)('%s → %s', (f, atteso) => { expect(classifica(f).intento).toBe(atteso); });
  it('riconosce la lingua', () => { expect(classifica('The museum is closed, what now?').lingua).toBe('en'); expect(classifica('il museo è chiuso').lingua).toBe('it'); });
});

describe('simulazioni del turno: risposte plausibili e valide', () => {
  const c: ContestoTurno = { assistente: 'guida', citta: 'Budapest', dove: 'Adesso', memoria: 'adesso:2026-12-16', data: '2026-12-16', ora: '10:00', giorni: gv,
    qui: { id: 'v1', nome: 'Museo Nazionale' },
    tappe: [{ id: 'v1', nome: 'Museo Nazionale', data: '2026-12-16', ora: '09:45', fine: '11:15', tipo: 'museo', alChiuso: true }, { id: 'v2', nome: 'Isola Margherita', data: '2026-12-16', ora: '12:00', fine: '13:00', tipo: 'passeggiata', alChiuso: false }],
    parco: [{ id: 'ged', nome: 'Terme Gellért', tipo: 'terme', alChiuso: true, minuti: 12 }, { id: 'opera', nome: 'Opera', tipo: 'monumento', alChiuso: true, minuti: 8 }], meteo: ['pioggia: mattina no, pomeriggio sì, sera no'] };
  it.each(FRASI)('%s: risposta valida', (f) => { expect(validaTurno(rispondiSimulato(c, f)).ok).toBe(true); });
  it('casi dell\'audit', () => {
    const chiuso = rispondiSimulato(c, 'il museo è chiuso, cosa facciamo?');
    expect(chiuso.tipo).toBe('proposta'); expect(chiuso.operazioni[0]).toMatchObject({ op: 'sostituisci', voce_id: 'v1' });
    expect(rispondiSimulato(c, 'boh').tipo).toBe('domanda');
    const terme = rispondiSimulato(c, 'no aspetta, intendevo il bagno termale');
    expect(terme.testo).toMatch(/terme/i); expect(terme.testo).not.toMatch(/servizi|WC/);
    expect(rispondiSimulato(c, 'perché mi chiedi del budget?').tipo).not.toBe('criterio');
    expect(rispondiSimulato(c, 'asdfghjkl').tipo).toBe('non_capito');
    expect(rispondiSimulato({ ...c, assistente: 'consulente' }, 'togli il museo').tipo).toBe('proposta');
    expect(rispondiSimulato(c, 'The museum is closed, what now?').testo).toMatch(/instead|closed/);
  });
  it('una risposta a una domanda precedente riprende la richiesta', () => {
    const m: Coppia[] = [{ q: 'togli una tappa', r: 'Quale tappa togliamo?', tipo: 'domanda', quando: '' }];
    const r = rispondiSimulato({ ...c, qui: null }, 'Isola Margherita', m);
    expect(r.tipo).toBe('proposta');
  });
});
