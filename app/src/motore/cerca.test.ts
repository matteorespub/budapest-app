import { describe, it, expect } from 'vitest';
import { catPer, valuta, apertura, tempi, criteriBase, capisci, affina, prezzoDoppio, fasciaTesto, allargamento, migliore, conIlPosto, proposta, cucinaDa, type Posto, type Momento } from './cerca';
import { calcolaGiorno, CRITERI_BASE, type Luogo, type Voce } from './piano';
import { POSTI_SIMULATI } from '../servizi/posti-simulati';
import { firmaRicercaGoogle, postoDaGoogle, richiesteGoogle } from '../servizi/posti';

const cambio = { ftPerEuro: 390, data: '2026-12-14', fonte: 'esempio' };
const BASILICA = { lat: 47.5008, lng: 19.0539 };
const ogni = (a: number, c: number) => [0, 1, 2, 3, 4, 5, 6].map((giorno) => ({ giorno, apre: a, chiude: c }));
const P = (x: Partial<Posto> & { id: string }): Posto => ({ nome: x.id, cat: 'mangiare', genere: 'Cucina ungherese', lat: 47.501, lng: 19.054, tag: ['ung'], fascia: 1, ft: 3000, voto: 4.5, orari: ogni(660, 1320), fonte: 'catalogo', ...x });
// mercoledì 16 dicembre, 12:40, alla Basilica; pranzo libero 12:45-13:45
const M: Momento = { data: '2026-12-16', ora: 760, qui: BASILICA, slot: { da: 765, a: 825, tipo: 'pranzo' } };

describe('tempi e aperture', () => {
  it('a piedi e con i mezzi: con i mezzi conta il più rapido', () => {
    const lontano = { lat: 47.4842, lng: 19.0727 };
    const a = tempi(BASILICA, lontano, 'piedi'), b = tempi(BASILICA, lontano, 'mezzi');
    expect(a.modo).toBe('piedi');
    expect(b.modo).toBe('mezzi');
    expect(b.min).toBeLessThan(a.min);
  });
  it('aperto all\'ora d\'arrivo e abbastanza a lungo', () => {
    expect(apertura(ogni(660, 1200), '2026-12-16', 780, 45)).toEqual({ aperto: true, chiude: 1200 });
    expect(apertura(ogni(1080, 1380), '2026-12-16', 780, 45)).toEqual({ aperto: false, apre: 1080 });
    expect(apertura(ogni(600, 800), '2026-12-16', 780, 45)?.aperto).toBe(false); // chiude 20 minuti dopo l'arrivo
    expect(apertura(null, '2026-12-16', 780, 45)).toBeNull();
  });
  it('gli orari della sera prima che passano la mezzanotte contano', () => {
    const notte = [{ giorno: 2, apre: 1080, chiude: 1560 }]; // martedì 18:00 - mercoledì 02:00
    expect(apertura(notte, '2026-12-16', 30, 60)?.aperto).toBe(true);
    expect(apertura(notte, '2026-12-16', 180, 60)?.aperto).toBe(false);
  });
  it('un giorno di chiusura', () => {
    expect(apertura([{ giorno: 1, apre: 600, chiude: 1200 }], '2026-12-16', 780, 30)?.aperto).toBe(false);
  });
});

describe('filtro e ordinamento', () => {
  const posti = [
    P({ id: 'vicino', lat: 47.5011, lng: 19.0541, voto: 4.2 }),
    P({ id: 'bravo', lat: 47.5020, lng: 19.0525, voto: 4.8 }),
    P({ id: 'turistico', lat: 47.5009, lng: 19.0540, voto: 4.8, turistico: true }),
    P({ id: 'caro', fascia: 3, ft: 12000 }),
    P({ id: 'sera', orari: ogni(1080, 1380) }),
    P({ id: 'lontano', lat: 47.4842, lng: 19.0727 }),
    P({ id: 'veg', tag: ['veg'] }),
    P({ id: 'ignoto', orari: null, lat: 47.5015, lng: 19.0530 }),
  ];
  const c = { ...criteriBase('mangiare'), cosa: ['ung'], prezzo: ['1', '2'], max: 10 };
  const r = valuta(posti, 'mangiare', c, M);
  const motivo = (id: string) => r.esc.find((e) => e.posto.id === id)?.motivo;
  it('esclude con il motivo: chiuso, lontano, prezzo, genere', () => {
    expect(motivo('sera')).toBe('apre alle 18:00');
    expect(motivo('lontano')).toMatch(/min a piedi/);
    expect(motivo('caro')).toBe('fuori prezzo');
    expect(motivo('veg')).toMatch(/^non è ungherese/i);
  });
  it('orari non noti: non si esclude, si dice', () => {
    expect(r.out.find((x) => x.id === 'ignoto')?.orariIgnoti).toBe(true);
  });
  it('per voi: il voto conta, i turistici vanno in fondo', () => {
    expect(r.out[0].id).toBe('bravo');
    expect(r.out[r.out.length - 1].id).toBe('turistico');
    expect(r.out.map((x) => x.rk)).toEqual(r.out.map((_, i) => i + 1));
  });
  it('più vicini e prezzo', () => {
    const v = valuta(posti, 'mangiare', c, M, 'vicini').out;
    expect(v.map((x) => x.min)).toEqual([...v.map((x) => x.min)].sort((a, b) => a - b));
  });
  it('minuti a tavola prima della tappa successiva', () => {
    const x = r.out.find((y) => y.id === 'vicino')!;
    expect(x.aTavola).toBe(825 - (760 + x.min));
  });
  it('anche con i mezzi: il posto lontano rientra', () => {
    const r2 = valuta(posti, 'mangiare', { ...c, arrivo: 'mezzi', max: 25 }, M);
    const x = r2.out.find((y) => y.id === 'lontano');
    expect(x?.modo).toBe('mezzi');
  });
  it('cucina scritta a mano: diventa un filtro', () => {
    expect(cucinaDa('cucina georgiana')).toBe('georgiana');
    const r3 = valuta(posti, 'mangiare', { ...c, cosa: [], testo: 'cucina georgiana' }, M);
    expect(r3.out).toHaveLength(0);
    expect(r3.esc.some((e) => e.motivo === 'cucina georgiana non identificata')).toBe(true);
  });
  it('allargare quando i risultati sono pochi', () => {
    const a = allargamento(posti, 'mangiare', { ...c, max: 5 }, M);
    expect(a && a.n).toBeGreaterThan(valuta(posti, 'mangiare', { ...c, max: 5 }, M).out.length);
  });
  it('confronto: il migliore e il perché, dal codice', () => {
    const b = migliore(r.out.slice(0, 3), 'mangiare');
    expect(b?.id).toBe('bravo');
    expect(b?.motivo).toMatch(/\.$/);
  });
});

describe('catalogo simulato', () => {
  it('pranzo vicino alla Basilica alle 12:40: tanti posti, con esclusi', () => {
    const r = valuta(POSTI_SIMULATI, 'mangiare', criteriBase('mangiare'), M);
    expect(r.out.length).toBeGreaterThanOrEqual(5);
    expect(r.esc.some((e) => /apre alle 18:00/.test(e.motivo))).toBe(true);
  });
  it('bere la sera alle 21:30: coi mezzi entra la birreria lontana', () => {
    const sera: Momento = { data: '2026-12-16', ora: 1290, qui: { lat: 47.4955, lng: 19.0485 } };
    const piedi = valuta(POSTI_SIMULATI, 'bere', { ...criteriBase('bere'), arrivo: 'piedi', max: 20 }, sera).out.map((x) => x.id);
    const mezzi = valuta(POSTI_SIMULATI, 'bere', { ...criteriBase('bere'), arrivo: 'mezzi', max: 20 }, sera).out.map((x) => x.id);
    expect(piedi).not.toContain('s-eleszto');
    expect(mezzi).toContain('s-eleszto');
  });
});

describe('prezzi in fiorini con l\'euro accanto', () => {
  it('prezzo doppio', () => expect(prezzoDoppio(3900, cambio)).toBe('3.900 Ft · 10 €'));
  it('fasce del filtro', () => {
    expect(fasciaTesto('mangiare', '1', cambio)).toBe('fino a 3.500 Ft · 9 €');
    expect(fasciaTesto('mangiare', '2', cambio)).toBe('3.500–7.000 Ft · 9–18 €');
    expect(fasciaTesto('mangiare', '3', cambio)).toBe('oltre 7.000 Ft · 18 €');
    // dove si paga in euro: solo euro, niente fiorini
    expect(fasciaTesto('mangiare', '2', cambio, 'EUR')).toBe('9–18 €');
    expect(prezzoDoppio(4500, cambio, 'EUR')).toBe('12 €');
  });
});

describe('barra e affinare', () => {
  it('domande e ricerche', () => {
    expect(capisci('si lascia la mancia?').info).toBe(true);
    // frasi che non sono un tipo di posto: al Cercatore come domanda, non "Mangiare" vuoto
    expect(capisci('ho freddo').info).toBe(true);
    expect(capisci('dove compro una giacca?').info).toBe(true);
    expect(capisci('dove mangiare qui vicino')).toMatchObject({ info: false, cat: 'mangiare' });
    expect(capisci('farmacia aperta')).toMatchObject({ info: false, cat: 'servizi', criteri: { cosa: ['farmacia'] } });
    expect(capisci('un vino stasera, anche col tram')).toMatchObject({ cat: 'bere', criteri: { cosa: ['vino'], arrivo: 'mezzi' } });
    expect(capisci('cucina georgiana')).toMatchObject({ cat: 'mangiare', criteri: { testo: 'cucina georgiana' } });
    expect(capisci('gulasch buono e non caro')).toMatchObject({ cat: 'mangiare', criteri: { cosa: ['ung'], prezzo: ['1'] } });
  });
  it('affinare a parole', () => {
    const c = criteriBase('mangiare');
    expect(affina('più economico', 'mangiare', c).criteri.prezzo).toEqual(['1']);
    expect(affina('anche coi mezzi', 'mangiare', c).criteri.arrivo).toBe('mezzi');
    const n = affina('lei non mangia piccante', 'mangiare', c);
    expect(n.nota).toBe(true);
    expect(n.criteri.testo).toBe('lei non mangia piccante');
  });
});

describe('dal momento al piano', () => {
  const L = (id: string, lat: number, lng: number): Luogo => ({ id, nome: id, lat, lng, tipo: 'monumento', durata: 60, orari: null, allAperto: false, prenotare: false, fonte: 'mano', verificato: false, stato: 'parco', aggiunto: '' });
  const luoghi = { bas: L('bas', 47.5008, 19.0539), ope: L('ope', 47.5025, 19.0583), ris: { ...L('ris', 47.5013, 19.0512), tipo: 'locale' as const } };
  const ctx = { data: '2026-12-16', alloggio: { lat: 47.5003, lng: 19.0689, nome: 'Alloggio' }, luoghi, criteri: { ...CRITERI_BASE, inizio: 600 } };
  const voci: Voce[] = [{ id: 'a', luogoId: 'bas', durata: 120 }, { id: 'b', luogoId: 'ope', durata: 60 }];
  const calc = calcolaGiorno(voci, ctx);
  it('la proposta del momento è il pranzo', () => {
    const pranzo = calc.righe.find((r) => r.t === 'pasto')!;
    expect(proposta(calc, pranzo.ora - 5, (r) => r.voce.luogoId!).cat).toBe('mangiare');
    expect(proposta(calc, 21 * 60 + 30, (r) => r.voce.luogoId!).cat).toBe('bere');
  });
  it('il ristorante scelto prende il posto del pranzo libero', () => {
    const pranzo = calc.righe.find((r) => r.t === 'pasto')!;
    const g = conIlPosto({ data: '2026-12-16', titolo: '', voci }, calc, 'mangiare', 'ris', pranzo.ora, { da: pranzo.ora, a: pranzo.t === 'pasto' ? pranzo.fine : 0, tipo: 'pranzo' });
    const c2 = calcolaGiorno(g.voci, ctx);
    expect(c2.righe.some((r) => r.t === 'pasto' && r.tipo === 'pranzo')).toBe(false);
    expect(g.voci.map((v) => v.luogoId)).toEqual(['bas', 'ris', 'ope']);
  });
});

describe('Filtro orari di Cerca', () => {
  const chiuso = P({ id: 'chiuso', orari: ogni(840, 1320) });
  const aBreve = P({ id: 'a-breve', orari: ogni(660, 780) });
  const sconosciuto = P({ id: 'sconosciuto', orari: null });
  const c = criteriBase('mangiare');

  it('non scarta un locale ancora aperto ma avverte se chiude presto', () => {
    const esito = valuta([chiuso, aBreve, sconosciuto], 'mangiare', c, M);
    expect(esito.esc[0]).toMatchObject({ motivo: 'apre alle 14:00' });
    expect(esito.out.find((p) => p.id === 'a-breve')).toMatchObject({ chiusoAllArrivo: false, chiudePresto: true });
    expect(esito.out.find((p) => p.id === 'sconosciuto')).toMatchObject({ orariIgnoti: true });
  });

  it('il filtro spento conserva i chiusi con etichetta, ma non cambia raggio o richieste Google', () => {
    const spento = { ...c, nascondiChiusi: false };
    const lontano = P({ id: 'lontano', lat: 47.40 });
    const esito = valuta([chiuso, lontano], 'mangiare', spento, M);
    expect(esito.out[0]).toMatchObject({ chiusoAllArrivo: true, apre: 840 });
    expect(esito.esc[0]?.posto.id).toBe('lontano');
    expect(firmaRicercaGoogle('mangiare', c, M.qui)).toBe(firmaRicercaGoogle('mangiare', spento, M.qui));
  });

  it('un arrivo oltre mezzanotte usa il giorno giusto e non avverte di chiusure per un 24/7', () => {
    expect(apertura([{ giorno: 4, apre: 0, chiude: 120 }], M.data, 1450, 45)).toMatchObject({ aperto: true, chiude: 1560 });
    expect(apertura(ogni(0, 1440), M.data, 1435, 45)).toEqual({ aperto: true });
  });

  it('allargare una ricerca di spesa non cambia tipo di servizio', () => {
    const spesa = { ...criteriBase('servizi'), cosa: ['spesa'] };
    expect(affina('allarga', 'servizi', spesa).criteri.cosa).toEqual(['spesa']);
  });
});

describe('Zona ampia e cucina', () => {
  it('allargare non cancella la cucina selezionata o il limite già superiore', () => {
    const c = { ...criteriBase('mangiare'), testo: 'ristorante thailandese', max: 45 };
    const a = affina('allarga', 'mangiare', c);
    expect(a.criteri).toMatchObject({ testo: c.testo, max: 45, arrivo: 'mezzi' });
    expect(cucinaDa(c.testo)).toBe('thailandese');
  });
  it('il luogo lontano è escluso da vicino ma non dalla ricerca in città', () => {
    const p = P({ id: 'lontano', lat: 47.56, nome: 'Thai Esempio', cucina: ['thailandese'] });
    const c = { ...criteriBase('mangiare'), testo: 'ristorante thailandese', max: 30 };
    expect(valuta([p], 'mangiare', c, M).out).toEqual([]);
    expect(valuta([p], 'mangiare', { ...c, origine: 'citta' }, M).out[0]).toMatchObject({ senzaPartenza: true });
  });
  it('la ricerca thai è circoscritta al tipo, con rettangolo solo in città', () => {
    const c = { ...criteriBase('mangiare'), testo: 'thai' };
    expect(richiesteGoogle('mangiare', c, BASILICA)[0].corpo).toMatchObject({ includedType: 'thai_restaurant', strictTypeFiltering: true });
    const ampie = richiesteGoogle('mangiare', { ...c, origine: 'citta' }, BASILICA);
    expect(ampie.every((r) => r.url.endsWith('searchText') && !!(r.corpo.locationRestriction as { rectangle: unknown }).rectangle)).toBe(true);
    expect(ampie.every((r) => !('locationBias' in r.corpo))).toBe(true);
  });
});

describe('Google Places', () => {
  it('trasforma un posto con prezzo in fiorini', () => {
    const p = postoDaGoogle({ id: 'x1', displayName: { text: 'Bistro' }, location: { latitude: 47.5, longitude: 19.05 }, types: ['hungarian_restaurant', 'restaurant'], rating: 4.6, userRatingCount: 300, priceLevel: 'PRICE_LEVEL_MODERATE',
      priceRange: { startPrice: { currencyCode: 'HUF', units: '4000' }, endPrice: { currencyCode: 'HUF', units: '6000' } } }, 'mangiare', '2026-12-16');
    expect(p).toMatchObject({ fascia: 2, ft: 5000, voto: 4.6, tag: ['ung'], fonte: 'google', cucina: ['ungherese'] });
  });
  it('una ricerca generica scandaglia ristoranti e locali informali nelle vicinanze', () => {
    const richieste = richiesteGoogle('mangiare', criteriBase('mangiare'), BASILICA);
    expect(richieste).toHaveLength(2);
    expect(richieste.every((x) => x.url.endsWith('places:searchNearby'))).toBe(true);
    expect(richieste[0].corpo).toMatchObject({ includedTypes: expect.arrayContaining(['restaurant', 'steak_house', 'bar_and_grill']), maxResultCount: 20, rankPreference: 'DISTANCE' });
    expect(richieste[1].corpo).toMatchObject({ includedTypes: expect.arrayContaining(['meal_takeaway', 'fast_food_restaurant']) });
    expect(richieste.flatMap((r) => r.corpo.includedTypes)).not.toContain('cafe');
    expect(richieste[0].corpo).toMatchObject({ locationRestriction: { circle: { radius: 1100 } } });
  });
  it('una cucina precisa resta una ricerca testuale, ma limitata alla zona raggiungibile', () => {
    const c = { ...criteriBase('mangiare'), testo: 'cucina georgiana' };
    const richieste = richiesteGoogle('mangiare', c, BASILICA);
    expect(richieste).toHaveLength(2);
    expect(richieste[0].url).toMatch(/places:searchText$/);
    expect(richieste[0].corpo).toMatchObject({ textQuery: 'Georgian restaurant', locationBias: { circle: { radius: 1100 } } });
    expect(richieste[0].corpo).not.toHaveProperty('locationRestriction');
  });
  it('cambiando raggio o mezzo la copertura viene considerata diversa', () => {
    const base = criteriBase('mangiare');
    const a = firmaRicercaGoogle('mangiare', base, BASILICA);
    expect(firmaRicercaGoogle('mangiare', { ...base, max: 20 }, BASILICA)).not.toBe(a);
    expect(firmaRicercaGoogle('mangiare', { ...base, arrivo: 'mezzi' }, BASILICA)).not.toBe(a);
  });
  it('riconosce take-away e food court come opzioni veloci', () => {
    const p = postoDaGoogle({ id: 'x2', displayName: { text: 'Da asporto' }, location: { latitude: 47.5, longitude: 19.05 }, types: ['meal_takeaway', 'food_court'] }, 'mangiare', '2026-12-16');
    expect(p?.tag).toContain('street');
  });
});

describe('Cerca fuori da Budapest', () => {
  it('le categorie usano la cucina e le bevande della destinazione', async () => {
    const { localeDi, DESTINAZIONI } = await import('./destinazioni');
    const lis = catPer(localeDi(DESTINAZIONI.find((d) => d.id === 'lisbona')));
    const testo = JSON.stringify(lis);
    expect(testo).toContain('Portoghese tradizionale');
    expect(testo).not.toMatch(/ungher|gulasch|Tokaj/i);
    expect(JSON.stringify(catPer(localeDi(null)))).not.toMatch(/ungher|gulasch|Tokaj/i);
  });
});
