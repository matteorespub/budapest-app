import { describe, it, expect } from 'vitest';
import { eComune, senzaSegreti, cambioPiano, riceviPiano, tappeToccate, unisciGiorno, risolvi, giorniCambiati, fa } from './condiviso';
import type { Piano, Giorno } from './piano';

const crit = { inizio: 570, limitePiedi: 20, pranzo: true, cena: true };
const g17 = (): Giorno => ({ data: '2026-12-17', titolo: 'Mercato e terme', voci: [{ id: 'b1', luogoId: 'mer', durata: 60 }, { id: 'b2', luogoId: 'zoo', durata: 60, bloccata: 900 }, { id: 'b3', luogoId: 'gel', durata: 150 }] });
const g18 = (): Giorno => ({ data: '2026-12-18', titolo: 'Buda', voci: [{ id: 'c1', luogoId: 'bast', durata: 45 }, { id: 'c2', luogoId: 'cas', durata: 120 }] });
const piano = (...giorni: Giorno[]): Piano => ({ giorni, criteri: crit, confermati: [], note: [], aggiornato: '2026-12-14T10:00:00Z' });

describe('cosa entra nel viaggio condiviso', () => {
  it('i dati comuni sì', () => {
    for (const n of ['viaggio', 'prenotazioni', 'tratte', 'luoghi', 'idee', 'piano', 'modifiche']) expect(eComune(n, 'x')).toBe(true);
    for (const k of ['criteri', 'risposte', 'note', 'avvisi', 'cerca-pref']) expect(eComune('memoria', k)).toBe(true);
    expect(eComune('foto', 'doc:p1')).toBe(true);
  });
  it('i dati del telefono no: impostazioni (chiavi, tema), cache, bozze, foto dei luoghi, dati locali', () => {
    expect(eComune('impostazioni', 'principali')).toBe(false);
    expect(eComune('impostazioni', 'locale:collegamento')).toBe(false);
    expect(eComune('spese', '1')).toBe(false);
    for (const k of ['bozza', 'meteo:budapest', 'percorso:1', 'racconto:par', 'posizione', 'adesso', 'ricerca']) expect(eComune('memoria', k)).toBe(false);
    expect(eComune('foto', 'google:abc')).toBe(false);
  });
  it('le chiavi di Claude e Google non escono MAI, neanche se finissero dentro un dato comune', () => {
    const imp = { tema: 'notte', chiave: 'sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAA', chiaveGoogle: 'AIzaSyB1234567890abcdefghijklmn', servizioUrl: 'https://x.workers.dev' };
    const dato = { n: 'memoria', k: 'note', v: [{ testo: `la chiave è ${imp.chiave} e ${imp.chiaveGoogle}`, impostazioni: imp }], chi: 'Pixel' };
    const pulito = JSON.stringify(senzaSegreti(dato));
    expect(pulito).not.toContain('sk-ant-');
    expect(pulito).not.toContain('AIza');
    expect(pulito).not.toContain('workers.dev');
    expect(pulito).toContain('notte'); // il resto resta
    expect(pulito).toContain('[chiave tolta]');
  });
});

describe('cambi del piano', () => {
  it('manda solo i giorni cambiati', () => {
    const a = piano(g17(), g18());
    const b = piano(g17(), { ...g18(), voci: [g18().voci[1], g18().voci[0]] });
    expect(giorniCambiati(a, b)).toEqual(['2026-12-18']);
    expect(cambioPiano(a, b).giorni.map((g) => g.data)).toEqual(['2026-12-18']);
  });
  it('tappe toccate: aggiunte, tolte, cambiate e spostate', () => {
    const b = g17();
    const d = { ...b, voci: [b.voci[0], { ...b.voci[2], durata: 180 }, { id: 'n1', testo: 'riposo', durata: 30 }] };
    expect([...tappeToccate(b, d)].sort()).toEqual(['b2', 'b3', 'n1']);
  });
  it('senza cambi in sospeso si prende il loro', () => {
    const base = piano(g17(), g18());
    const loro = piano({ ...g17(), voci: g17().voci.filter((v) => v.id !== 'b3') }, g18());
    const r = riceviPiano({ comune: base, locale: base, arrivato: cambioPiano(base, loro), seq: 5, mieiSeq: {}, da: 'iPhone', ora: 'x' });
    expect(r.conflitti).toEqual([]);
    expect(r.locale.giorni[0].voci.map((v) => v.id)).toEqual(['b1', 'b2']);
  });
  it('cambi su tappe diverse dello stesso giorno si uniscono da soli', () => {
    const base = piano(g17(), g18());
    const mio = piano({ ...g17(), voci: g17().voci.map((v) => (v.id === 'b1' ? { ...v, durata: 90 } : v)) }, g18());
    const loro = piano({ ...g17(), voci: [...g17().voci, { id: 'x9', testo: 'Isola Margherita', durata: 60 }] }, g18());
    const r = riceviPiano({ comune: base, locale: mio, arrivato: cambioPiano(base, loro), seq: 5, mieiSeq: {}, da: 'iPhone', ora: 'x' });
    expect(r.conflitti).toEqual([]);
    const g = r.locale.giorni[0];
    expect(g.voci.find((v) => v.id === 'b1')!.durata).toBe(90);
    expect(g.voci.map((v) => v.id)).toContain('x9');
    // il comune è il loro: il mio cambio resta da inviare
    expect(giorniCambiati(r.comune, r.locale)).toEqual(['2026-12-17']);
  });
  it('stessa tappa cambiata qui e non inviata: conflitto, il piano di qui non cambia finché non decidete', () => {
    const base = piano(g17(), g18());
    const mio = piano({ ...g17(), voci: g17().voci.map((v) => (v.id === 'b3' ? { ...v, durata: 180 } : v)) }, g18());
    const loro = piano({ ...g17(), voci: g17().voci.filter((v) => v.id !== 'b3') }, g18());
    const r = riceviPiano({ comune: base, locale: mio, arrivato: cambioPiano(base, loro), seq: 5, mieiSeq: {}, da: 'iPhone', ora: '2026-12-16T10:00:00Z' });
    expect(r.conflitti.map((c) => [c.data, c.tappe])).toEqual([['2026-12-17', ['b3']]]);
    expect(r.locale.giorni[0].voci.find((v) => v.id === 'b3')!.durata).toBe(180);
    expect(risolvi(r.conflitti[0], 'loro')!.voci.map((v) => v.id)).toEqual(['b1', 'b2']);
    expect(risolvi(r.conflitti[0], 'mio')!.voci.find((v) => v.id === 'b3')!.durata).toBe(180);
  });
  it('se il mio cambio su quel giorno è già sul servizio dopo il loro, vale il mio (i due telefoni finiscono uguali)', () => {
    const base = piano(g17(), g18());
    const mio = piano(g17(), { ...g18(), titolo: 'Buda mia' });
    const loro = piano(g17(), { ...g18(), titolo: 'Buda loro' });
    const r = riceviPiano({ comune: mio, locale: mio, arrivato: cambioPiano(base, loro), seq: 4, mieiSeq: { 'piano/2026-12-18': 5 }, da: 'iPhone', ora: 'x' });
    expect(r.locale.giorni[1].titolo).toBe('Buda mia');
  });
  it('unire è prevedibile anche quando una tappa si sposta', () => {
    const base = g17();
    const mio = { ...base, voci: [base.voci[1], base.voci[0], base.voci[2]] };
    const loro = { ...base, voci: [...base.voci, { id: 'z', testo: 'caffè', durata: 30 }] };
    expect(unisciGiorno(base, mio, loro, 'mio')!.voci.map((v) => v.id)).toEqual(['b2', 'b1', 'b3', 'z']);
  });
});

describe('stato visibile', () => {
  it('aggiornato … fa', () => {
    const t = Date.parse('2026-12-16T10:00:00Z');
    expect(fa('2026-12-16T09:59:55Z', t)).toBe('5 s fa');
    expect(fa('2026-12-16T09:50:00Z', t)).toBe('10 min fa');
    expect(fa(undefined, t)).toBe('mai');
  });
});
