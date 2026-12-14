// Motore del giorno e banco degli imprevisti (fetta 2).
import { describe, it, expect } from 'vitest';
import { calcolaGiorno, cosaCambia, controllaPiano, giorniDelViaggio, scegliSpostamento, CRITERI_BASE, hm, type Luogo, type ContestoGiorno, type Giorno, type Piano } from './piano';

const L = (id: string, nome: string, lat: number, lng: number, extra: Partial<Luogo> = {}): Luogo => ({
  id, nome, lat, lng, tipo: 'monumento', durata: 60, orari: null, allAperto: false, prenotare: false, fonte: 'mano', verificato: false, stato: 'parco', aggiunto: '2026-12-14', ...extra });
const tutti = (apre: number, chiude: number) => [0, 1, 2, 3, 4, 5, 6].map((g) => ({ giorno: g, apre, chiude }));
const luoghi: Record<string, Luogo> = Object.fromEntries([
  L('parl', 'Parlamento', 47.5071, 19.0457, { orari: tutti(8 * 60, 18 * 60), prenotare: true }),
  L('bast', 'Bastione dei Pescatori', 47.5022, 19.0348, { allAperto: true }),
  L('basi', 'Basilica di Santo Stefano', 47.5008, 19.0539, { orari: tutti(9 * 60, 17 * 60) }),
  L('szec', 'Terme Széchenyi', 47.5186, 19.0823, { durata: 150, orari: tutti(7 * 60, 22 * 60) }),
  L('sina', 'Grande Sinagoga', 47.4958, 19.0604, { orari: [1, 2, 3, 4, 5].map((g) => ({ giorno: g, apre: 10 * 60, chiude: 16 * 60 })) }),
  L('lont', 'Memento Park', 47.4268, 18.9975, { durata: 90 }),
  L('mer', 'Mercato Centrale', 47.4869, 19.0584, { orari: [1, 2, 3, 4, 5, 6].map((g) => ({ giorno: g, apre: 6 * 60, chiude: g === 6 ? 15 * 60 : 18 * 60 })) }),
].map((l) => [l.id, l]));
const ctx = (data: string, extra: Partial<ContestoGiorno> = {}): ContestoGiorno => ({
  data, alloggio: { lat: 47.4979, lng: 19.0622, nome: 'Alloggio' }, luoghi, criteri: CRITERI_BASE, ...extra });
const v = (id: string, luogoId?: string, durata = 60, extra = {}) => ({ id, luogoId, durata, ...extra });

describe('motore del giorno', () => {
  it('una giornata normale: parte e torna in alloggio, orari crescenti, pranzo e cena', () => {
    const c = calcolaGiorno([v('a', 'basi'), v('b', 'parl', 90), v('c', 'bast')], ctx('2026-12-16'));
    expect(c.righe[0].t).toBe('casa');
    expect(c.righe.at(-1)!.t).toBe('casa');
    const ore = c.righe.map((r) => r.ora);
    for (let i = 1; i < ore.length; i++) expect(ore[i]).toBeGreaterThanOrEqual(ore[i - 1]);
    expect(c.orari.pranzo).toBeGreaterThanOrEqual(12 * 60);
    expect(c.orari.cena).toBeGreaterThanOrEqual(19 * 60);
    // ogni luogo ha il suo spostamento prima
    c.righe.forEach((r, i) => { if (r.t === 'voce' && r.luogo) expect(['spost', 'pasto', 'libero']).toContain(c.righe[i - 1].t); });
    expect(c.avvisi.filter((a) => a.grave)).toEqual([]);
    expect(c.avvisi.some((a) => a.testo.includes('va prenotato'))).toBe(true);
  });
  it('nessuna sovrapposizione tra le voci', () => {
    const c = calcolaGiorno([v('a', 'basi'), v('b', 'sina', 90), v('c', 'mer'), v('d', 'szec', 150)], ctx('2026-12-16'));
    const occupate = c.righe.filter((r) => r.t === 'voce' || r.t === 'pasto') as { ora: number; fine: number }[];
    for (let i = 1; i < occupate.length; i++) expect(occupate[i].ora).toBeGreaterThanOrEqual(occupate[i - 1].fine);
  });
});

describe('banco degli imprevisti', () => {
  it('chiusura: la Sinagoga di sabato è chiusa', () => {
    const c = calcolaGiorno([v('a', 'sina')], ctx('2026-12-19'));
    expect(c.avvisi).toContainEqual(expect.objectContaining({ grave: true, testo: 'Grande Sinagoga è chiuso di sabato.' }));
  });
  it('chiusura anticipata: il Mercato il sabato chiude alle 15', () => {
    const c = calcolaGiorno([v('a', 'parl', 150), v('b', 'bast', 120), v('c', 'mer')], ctx('2026-12-19'));
    expect(c.avvisi.some((a) => a.grave && a.testo.startsWith('Mercato Centrale chiude alle 15:00'))).toBe(true);
  });
  it('pioggia: avviso per il luogo all\'aperto e meno strada a piedi', () => {
    const asciutto = calcolaGiorno([v('a', 'parl'), v('b', 'bast')], ctx('2026-12-17'));
    const bagnato = calcolaGiorno([v('a', 'parl'), v('b', 'bast')], ctx('2026-12-17', { pioggia: [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21] }));
    expect(bagnato.avvisi.some((a) => a.testo.includes('all\'aperto') && !a.grave)).toBe(true);
    expect(bagnato.minutiMezzi).toBeGreaterThan(asciutto.minutiMezzi);
  });
  it('orario fissato non raggiungibile', () => {
    const c = calcolaGiorno([v('a', 'szec', 150), v('b', 'bast', 60, { bloccata: 11 * 60 })], ctx('2026-12-16'));
    expect(c.avvisi.some((a) => a.grave && a.testo.includes("dopo l'orario fissato delle 11:00"))).toBe(true);
  });
  it('orario fissato rispettato quando c\'è tempo, con tempo libero prima', () => {
    const c = calcolaGiorno([v('a', 'basi', 60), v('b', 'szec', 150, { bloccata: 15 * 60 })], ctx('2026-12-16'));
    expect(c.orari.b).toBe(15 * 60);
    expect(c.avvisi.filter((a) => a.grave)).toEqual([]);
  });
  it('giorno di partenza: non si sfora l\'uscita dall\'alloggio', () => {
    const c = calcolaGiorno([v('a', 'parl', 120), v('b', 'bast', 90)], ctx('2026-12-20', { finestra: { a: 12 * 60 } }));
    expect(c.avvisi.some((a) => a.grave && a.testo.includes('dovete lasciare l\'alloggio alle 12:00'))).toBe(true);
    expect(c.orari.cena).toBeUndefined();
  });
  it('giorno d\'arrivo la sera: si parte dall\'arrivo, niente pranzo', () => {
    const c = calcolaGiorno([], ctx('2026-12-15', { finestra: { da: 21 * 60 + 40 } }));
    expect(c.orari.pranzo).toBeUndefined();
    expect(c.righe[0]).toMatchObject({ t: 'casa', testo: "Dopo l'arrivo in alloggio" });
  });
  it('luogo lontano aggiunto: si va con i mezzi', () => {
    const c = calcolaGiorno([v('a', 'lont', 90)], ctx('2026-12-18'));
    const sp = c.righe.find((r) => r.t === 'spost');
    expect(sp && sp.t === 'spost' && sp.s.modo).toBe('mezzi');
  });
  it('stanchezza: uscire più tardi sposta tutta la giornata', () => {
    const presto = calcolaGiorno([v('a', 'basi'), v('b', 'parl')], ctx('2026-12-16'));
    const tardi = calcolaGiorno([v('a', 'basi'), v('b', 'parl')], ctx('2026-12-16', { criteri: { ...CRITERI_BASE, inizio: 11 * 60 } }));
    expect(tardi.orari.a).toBeGreaterThan(presto.orari.a);
  });
  it('i percorsi veri, quando ci sono, vincono sulla stima', () => {
    const s = scegliSpostamento(luoghi.basi, luoghi.szec, 20, false, { mezzi: { minuti: 14, linee: [{ nome: 'M1', colore: '#FFD800' }] }, piedi: { minuti: 38 } });
    expect(s).toMatchObject({ modo: 'mezzi', minuti: 14, fonte: 'google', linee: [{ nome: 'M1', colore: '#FFD800' }] });
  });
  it('un luogo tolto dal parco non sparisce in silenzio', () => {
    const c = calcolaGiorno([v('a', 'nonce')], ctx('2026-12-16'));
    expect(c.avvisi.some((a) => a.grave)).toBe(true);
  });
});

describe('orari spezzati e feste', () => {
  const pausa = { ...luoghi, spz: L('spz', 'Museo con pausa', 47.4979, 19.0622, { orari: tutti(10 * 60, 13 * 60).concat(tutti(15 * 60, 18 * 60)) }) };
  it('arrivando durante la pausa si aspetta la riapertura del pomeriggio', () => {
    const c = calcolaGiorno([v('a', 'spz', 60, { bloccata: undefined })], ctx('2026-12-16', { luoghi: pausa, criteri: { ...CRITERI_BASE, inizio: 13 * 60 + 30, pranzo: false } }));
    expect(c.orari.a).toBe(15 * 60);
    expect(c.avvisi.filter((x) => x.grave)).toEqual([]);
  });
  it('nei giorni di festa avvisa che gli orari possono cambiare', () => {
    const c = calcolaGiorno([v('a', 'basi')], ctx('2026-12-24'));
    expect(c.avvisi.some((x) => x.testo.includes('giorno di festa'))).toBe(true);
    expect(calcolaGiorno([v('a', 'basi')], ctx('2026-12-16')).avvisi.some((x) => x.testo.includes('giorno di festa'))).toBe(false);
  });
});

describe('cosa cambia', () => {
  const g = (data: string, voci: ReturnType<typeof v>[]): Giorno => ({ data, titolo: '', voci });
  it('spostare un luogo da un giorno all\'altro mostra dove va e gli orari che cambiano', () => {
    const prima = [g('2026-12-16', [v('a', 'basi'), v('b', 'szec', 150)]), g('2026-12-17', [v('c', 'parl')])];
    const dopo = [g('2026-12-16', [v('a', 'basi')]), g('2026-12-17', [v('c', 'parl'), v('b', 'szec', 150)])];
    const r = cosaCambia(prima, dopo, (d) => ctx(d));
    expect(r.righe).toContainEqual(expect.objectContaining({ data: '2026-12-16', tipo: 'tolta', nome: 'Terme Széchenyi' }));
    expect(r.righe).toContainEqual(expect.objectContaining({ data: '2026-12-17', tipo: 'aggiunta', nome: 'Terme Széchenyi' }));
  });
  it('un cambio che crea un problema lo dice', () => {
    const prima = [g('2026-12-19', [v('a', 'parl')])];
    const dopo = [g('2026-12-19', [v('a', 'parl'), v('s', 'sina')])];
    const r = cosaCambia(prima, dopo, (d) => ctx(d));
    expect(r.nuoviAvvisi.some((a) => a.grave && a.testo.includes('Sinagoga'))).toBe(true);
  });
  it('se cambiano i criteri, si vedono tutti gli orari che si spostano, anche a voci uguali', () => {
    const p = [g('2026-12-16', [v('a', 'basi'), v('b', 'parl')])];
    const r = cosaCambia(p, JSON.parse(JSON.stringify(p)), (d) => ctx(d), (d) => ctx(d, { criteri: { ...CRITERI_BASE, inizio: 11 * 60 } }));
    expect(r.righe[0]).toEqual(expect.objectContaining({ tipo: 'criteri' }));
    expect(r.righe).toContainEqual(expect.objectContaining({ tipo: 'ora', nome: 'Basilica di Santo Stefano' }));
  });
  it('una durata cambiata sull\'ultima voce si vede, anche se nessun inizio cambia', () => {
    const prima = [g('2026-12-16', [v('a', 'basi'), v('b', 'szec', 120)])];
    const dopo = [g('2026-12-16', [v('a', 'basi'), v('b', 'szec', 150)])];
    const r = cosaCambia(prima, dopo, (d) => ctx(d));
    expect(r.righe).toContainEqual(expect.objectContaining({ tipo: 'durata', nome: 'Terme Széchenyi' }));
  });
  it('un orario fissato uguale a quello calcolato si vede lo stesso', () => {
    const prima = [g('2026-12-16', [v('a', 'basi')])];
    const ora = calcolaGiorno(prima[0].voci, ctx('2026-12-16')).orari.a;
    const dopo = [g('2026-12-16', [v('a', 'basi', 60, { bloccata: ora })])];
    expect(cosaCambia(prima, dopo, (d) => ctx(d)).righe).toContainEqual(expect.objectContaining({ tipo: 'fisso' }));
  });
  it('un giorno confermato che torna da rivedere si vede', () => {
    const prima = [g('2026-12-16', [v('a', 'basi')])];
    const dopo = [g('2026-12-16', [v('a', 'basi', 90)])];
    const r = cosaCambia(prima, dopo, (d) => ctx(d), undefined, { prima: ['2026-12-16'], dopo: [] });
    expect(r.righe).toContainEqual(expect.objectContaining({ tipo: 'conferma', data: '2026-12-16' }));
  });
  it('nessun cambio, nessuna riga', () => {
    const p = [g('2026-12-16', [v('a', 'basi')])];
    expect(cosaCambia(p, JSON.parse(JSON.stringify(p)), (d) => ctx(d)).righe).toEqual([]);
  });
});

describe('regole fisse del piano', () => {
  const base: Piano = { giorni: [], criteri: CRITERI_BASE, confermati: [], note: [], aggiornato: '' };
  const giorni = giorniDelViaggio('2026-12-15', '2026-12-20');
  it('i giorni del viaggio sono sei', () => expect(giorni).toEqual(['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']));
  it('rifiuta doppioni, luoghi sconosciuti, scartati, giorni fuori viaggio, durate assurde', () => {
    const scartato = { ...luoghi, x: L('x', 'Scartato', 47.5, 19.05, { stato: 'scartato' }) };
    const e = controllaPiano({ ...base, giorni: [
      { data: '2026-12-16', titolo: '', voci: [v('a', 'basi'), v('b', 'basi'), v('c', 'boh'), v('d', 'x'), v('e', undefined, 5)] },
      { data: '2026-12-25', titolo: '', voci: [] },
    ] }, scartato, giorni);
    expect(e.length).toBe(6);
  });
  it('rifiuta due voci con lo stesso codice', () => {
    const e = controllaPiano({ ...base, giorni: [{ data: '2026-12-16', titolo: '', voci: [{ id: 'r', testo: 'Riposo', durata: 60 }, { id: 'r', testo: 'Riposo', durata: 60 }] }] }, luoghi, giorni);
    expect(e).toContain('Due voci del piano hanno lo stesso codice.');
  });
  it('un piano corretto passa', () => {
    expect(controllaPiano({ ...base, giorni: [{ data: '2026-12-16', titolo: '', voci: [v('a', 'basi'), { id: 'l', testo: 'Passeggiata sul Danubio', durata: 45 }] }] }, luoghi, giorni)).toEqual([]);
  });
  it('hm scrive le ore', () => expect(hm(9 * 60 + 5)).toBe('09:05'));
});
