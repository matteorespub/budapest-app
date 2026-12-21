// La fonte dei luoghi per Cerca: Google Places se c'è la chiave; senza, il catalogo simulato
// (e la ricerca web del Cercatore, dichiarata, quando il catalogo non basta). Le ricerche generiche scandagliano
// la zona per tipi; quelle specifiche (una cucina o un genere preciso) usano Text Search.

import { chiama, ErroreGoogle } from './google';
import { orariDaGoogle, type PostoGoogle } from '../motore/servizi';
import { postiSimulati } from './posti-simulati';
import type { Posto, TipoCerca, Criteri } from '../motore/cerca';
import { cucinaDa } from '../motore/cerca';
import type { Punto } from '../motore/piano';

export interface Fonte { posti: Posto[]; fonte: 'google' | 'catalogo'; avviso?: string; ricerca?: string; limite?: boolean }

const TEXT_SEARCH = 'https://places.googleapis.com/v1/places:searchText';
const NEARBY_SEARCH = 'https://places.googleapis.com/v1/places:searchNearby';
const CAMPI = 'places.id,places.displayName,places.location,places.types,places.primaryType,places.formattedAddress,places.primaryTypeDisplayName,places.rating,places.userRatingCount,places.priceLevel,places.priceRange,places.regularOpeningHours.periods,places.googleMapsUri';

type PostoG = PostoGoogle & { primaryType?: string; googleMapsUri?: string; rating?: number; userRatingCount?: number; priceLevel?: string; primaryTypeDisplayName?: { text: string };
  priceRange?: { startPrice?: { currencyCode?: string; units?: string }; endPrice?: { currencyCode?: string; units?: string } } };

const TIPI_SERVIZI = {
  farmacia: ['pharmacy', 'drugstore'],
  atm: ['atm'],
  wc: ['public_bathroom'],
  spesa: ['supermarket', 'grocery_store', 'convenience_store', 'discount_supermarket', 'hypermarket', 'asian_grocery_store', 'food_store'],
} satisfies Record<string, string[]>;
const GRUPPI_CIBO = [
  ['restaurant', 'steak_house', 'bar_and_grill', 'bistro', 'brewpub', 'pub'],
  ['meal_takeaway', 'fast_food_restaurant', 'food_court', 'sandwich_shop', 'deli'],
];
const TIPI_PAUSA = ['cafe', 'coffee_shop', 'bakery', 'pastry_shop', 'confectionery', 'tea_house', 'dessert_shop', 'ice_cream_shop'];
const TIPI_PASTO = new Set(GRUPPI_CIBO.flat());
const SPESA_PRINCIPALE = ['supermarket', 'discount_supermarket', 'hypermarket', 'grocery_store'];
const SPESA_PICCOLA = ['convenience_store', 'asian_grocery_store', 'food_store'];
const MARCA_SPESA = /^(?:interspar|spar|lidl|aldi|tesco|penny|auchan|coop)(?:[\s–-]|$)/i;
const budapest = (p: Punto) => p.lat >= 47.32 && p.lat <= 47.70 && p.lng >= 18.85 && p.lng <= 19.42;
type Servizio = keyof typeof TIPI_SERVIZI;

interface RichiestaGoogle { url: string; corpo: Record<string, unknown>; cucina?: string }

export function richiesteGoogle(cat: TipoCerca, c: Criteri, qui: Punto): RichiestaGoogle[] {
  const radius = Math.max(600, Math.min(25000, c.max * (c.arrivo === 'mezzi' ? 350 : 110)));
  const circle = { center: { latitude: qui.lat, longitude: qui.lng }, radius };
  const ampia = c.origine === 'citta';
  const rectangle = budapest(qui) ? { low: { latitude: 47.34, longitude: 18.91 }, high: { latitude: 47.62, longitude: 19.34 } }
    : { low: { latitude: qui.lat - .13, longitude: qui.lng - .19 }, high: { latitude: qui.lat + .13, longitude: qui.lng + .19 } };
  const nome = c.testo.match(/^\s*nome:\s*(.+?)\s*$/i)?.[1];
  const cucina = !nome && cat === 'mangiare' ? cucinaDa(c.testo) : null;
  const parole = c.testo.trim().slice(0, 100);
  const vicino = (tipi: string[], servizio?: Servizio): RichiestaGoogle => ({ url: NEARBY_SEARCH, corpo: {
    includedTypes: tipi,
    ...(servizio === 'spesa' ? { excludedPrimaryTypes: TIPI_SERVIZI.farmacia } : {}),
    languageCode: 'it', maxResultCount: 20, rankPreference: 'DISTANCE',
    locationRestriction: { circle },
  } });
  // Text Search accetta un cerchio solo come bias; il raggio è poi verificato dal motore.
  const testo = (textQuery: string, cucina?: string, tipo?: string): RichiestaGoogle => ({ url: TEXT_SEARCH, cucina, corpo: {
    textQuery, languageCode: 'it', pageSize: 20, ...(ampia ? { locationRestriction: { rectangle } } : { locationBias: { circle } }),
    ...(tipo ? { includedType: tipo, strictTypeFiltering: true } : {}),
  } });
  if (nome && (cat !== 'servizi' || c.cosa[0] === 'spesa')) return [testo(nome)];
  if (cucina === 'thailandese') return [
    testo(budapest(qui) ? 'thai étterem' : 'Thai restaurant', undefined, 'thai_restaurant'),
    ...(ampia ? [testo('Thai restaurant', undefined, 'thai_restaurant')] : [vicino(['thai_restaurant'])]),
  ];
  if (cucina === 'georgiana') return [testo('Georgian restaurant', cucina), testo(budapest(qui) ? 'grúz étterem' : 'ristorante georgiano', cucina)];
  if (cucina) return [testo(`ristorante cucina ${cucina}`, cucina), ...(ampia ? [] : [vicino(GRUPPI_CIBO[0])])];
  if (parole && cat !== 'servizi') {
    const contesto = cat === 'mangiare' ? 'ristorante' : cat === 'caffe' ? 'caffetteria' : 'bar';
    const normalizzata = parole.toLowerCase();
    return [testo(normalizzata.startsWith(contesto) ? parole : `${contesto} ${parole}`)];
  }
  if (ampia) {
    if (cat === 'mangiare') return [testo('ristoranti', undefined, 'restaurant'), testo('bistrot e ristoranti informali')];
    if (cat === 'caffe') return [testo('caffetterie e pasticcerie')];
    if (cat === 'bere') return [testo('bar pub enoteche')];
    const query = { farmacia: 'farmacia', atm: 'bancomat', wc: 'bagni pubblici', spesa: 'supermercati e alimentari' }[c.cosa[0]];
    return query ? [testo(query)] : [];
  }
  if (cat === 'mangiare') return GRUPPI_CIBO.map((tipi) => vicino(tipi));
  if (cat === 'caffe') return [vicino(TIPI_PAUSA)];
  if (cat === 'bere') return [vicino(['bar', 'pub', 'wine_bar', 'brewery', 'brewpub', 'cocktail_bar'])];
  const servizio = c.cosa[0] as Servizio | undefined;
  if (!servizio || !Object.hasOwn(TIPI_SERVIZI, servizio)) return [];
  if (servizio === 'spesa') return [vicino(SPESA_PRINCIPALE, servizio), vicino(SPESA_PICCOLA, servizio)];
  return [vicino(TIPI_SERVIZI[servizio], servizio)];
}

const tipoPasto = (t: string) => TIPI_PASTO.has(t) || t.endsWith('_restaurant');

export function tipoServizio(tipi: string[], principale?: string): Servizio[] {
  if (principale && TIPI_SERVIZI.spesa.includes(principale) && principale !== 'food_store') return ['spesa'];
  if ([...tipi, principale].some((t) => t && TIPI_SERVIZI.farmacia.includes(t))) return ['farmacia'];
  const tutti = principale ? [...tipi, principale] : tipi;
  const tipiUtili = tutti.some((t) => TIPI_PAUSA.includes(t) || tipoPasto(t)) ? tutti.filter((t) => t !== 'food_store') : tutti;
  return (Object.keys(TIPI_SERVIZI) as Servizio[]).filter((k) =>
    TIPI_SERVIZI[k].some((t) => tipiUtili.includes(t)));
}

/** Identifica la copertura geografica/tipologica già caricata, senza includere i filtri applicati solo nell'app. */
export const firmaRicercaGoogle = (cat: TipoCerca, c: Criteri, qui: Punto): string => JSON.stringify(richiesteGoogle(cat, c, qui));

const FASCIA: Record<string, number> = { PRICE_LEVEL_FREE: 0, PRICE_LEVEL_INEXPENSIVE: 1, PRICE_LEVEL_MODERATE: 2, PRICE_LEVEL_EXPENSIVE: 3, PRICE_LEVEL_VERY_EXPENSIVE: 3 };
const TAG: [string, string][] = [['vegetarian_restaurant', 'veg'], ['vegan_restaurant', 'veg'], ['fast_food_restaurant', 'street'], ['sandwich_shop', 'street'], ['hungarian_restaurant', 'ung'],
  ['meal_takeaway', 'street'], ['food_court', 'street'],
  ['cafe', 'tranq'], ['coffee_shop', 'spec'], ['bakery', 'dolci'], ['dessert_shop', 'dolci'], ['confectionery', 'dolci'], ['wine_bar', 'vino'], ['pub', 'birra'], ['brewery', 'birra'], ['cocktail_bar', 'cocktail'], ['bar', 'cocktail']];

/** Trasforma un posto di Google nel Posto di Cerca. Funzione pura (testata). */
export function postoDaGoogle(p: PostoG, cat: TipoCerca, oggi: string, cucinaDaRicerca?: string): Posto | null {
  if (!p.location || !p.displayName?.text) return null;
  const tipi = [...new Set([...(p.types ?? []), ...(p.primaryType ? [p.primaryType] : [])])];
  if (cat === 'mangiare' && !tipi.some(tipoPasto) && tipi.some((t) => TIPI_PAUSA.includes(t))) return null;
  if (cat === 'caffe' && !tipi.some((t) => TIPI_PAUSA.includes(t))) return null;
  if (cat === 'bere' && !tipi.some((t) => ['bar', 'pub', 'wine_bar', 'brewery', 'brewpub', 'cocktail_bar', 'bar_and_grill'].includes(t))) return null;
  const tag = cat === 'servizi' ? tipoServizio(tipi, p.primaryType) : [...new Set(TAG.filter(([g]) => tipi.includes(g)).map(([, t]) => t))];
  const cucine = tipi.filter((t) => t.endsWith('_restaurant') && !['fast_food_restaurant', 'restaurant'].includes(t)).map((t) => t.replace('_restaurant', ''));
  if (cat === 'mangiare' && !tag.includes('ung') && cucine.some((c) => c !== 'hungarian')) tag.push('mondo');
  const a = Number(p.priceRange?.startPrice?.units), b = Number(p.priceRange?.endPrice?.units);
  const huf = p.priceRange?.startPrice?.currencyCode === 'HUF';
  return {
    id: 'g-' + p.id, googleId: p.id, nome: p.displayName.text, cat, genere: p.primaryTypeDisplayName?.text ?? 'Locale',
    lat: p.location.latitude, lng: p.location.longitude, tag, cucinaDaRicerca, cucina: cucine.map((c) => ({ hungarian: 'ungherese', georgian: 'georgiana', thai: 'thailandese', italian: 'italiana', indian: 'indiana', japanese: 'giapponese', vietnamese: 'vietnamita', chinese: 'cinese', mexican: 'messicana', greek: 'greca', turkish: 'turca', middle_eastern: 'mediorientale', vegan: 'vegana' } as Record<string, string>)[c] ?? c),
    fascia: p.priceLevel ? FASCIA[p.priceLevel] ?? 0 : 0, ft: huf && a ? Math.round(b ? (a + b) / 2 : a) : undefined,
    indirizzo: p.formattedAddress, mapsUrl: p.googleMapsUri,
    voto: p.rating, recensioni: p.userRatingCount, orari: orariDaGoogle(p.regularOpeningHours), fonte: 'google', controllato: oggi,
  };
}

export async function cercaPosti(o: { chiaveGoogle?: string; cat: TipoCerca; criteri: Criteri; qui: Punto }): Promise<Fonte> {
  const catalogo = postiSimulati(o.cat);
  const ricerca = firmaRicercaGoogle(o.cat, o.criteri, o.qui);
  if (!o.chiaveGoogle) return { posti: catalogo, fonte: 'catalogo', ricerca };
  try {
    const richieste = richiesteGoogle(o.cat, o.criteri, o.qui);
    if (!richieste.length) return { posti: [], fonte: 'google', ricerca };
    const esegui = (x: RichiestaGoogle) => chiama<{ places?: PostoG[] }>(x.url, o.chiaveGoogle!, CAMPI, x.corpo);
    const esiti = await Promise.allSettled(richieste.map(esegui));
    const spesaGenerica = o.cat === 'servizi' && o.criteri.cosa[0] === 'spesa' && !o.criteri.testo.trim() && o.criteri.origine !== 'citta';
    const capacita = esiti.map((r) => r.status === 'fulfilled' ? r.value.places?.length ?? 0 : 0);
    if (spesaGenerica && (capacita.some((n) => n >= 20) || capacita.every((n) => n === 0))) {
      const area = richieste[0].corpo.locationRestriction;
      const bonus = { url: TEXT_SEARCH, corpo: { textQuery: budapest(o.qui) ? 'élelmiszerbolt' : 'grocery store',
        languageCode: 'it', pageSize: 20, locationBias: area } };
      richieste.push(bonus);
      esiti.push(...await Promise.allSettled([esegui(bonus)]));
    }
    const riuscite = esiti.filter((x): x is PromiseFulfilledResult<{ places?: PostoG[] }> => x.status === 'fulfilled');
    if (!riuscite.length) throw (esiti[0] as PromiseRejectedResult).reason;
    const grezzi = new Map<string, { posto: PostoG; cucina?: string }>();
    esiti.forEach((esito, i) => {
      if (esito.status !== 'fulfilled') return;
      for (const posto of esito.value.places ?? []) {
        const prima = grezzi.get(posto.id);
        grezzi.set(posto.id, { posto: prima?.posto ?? posto, cucina: prima?.cucina ?? richieste[i].cucina });
      }
    });
    const oggi = new Date().toISOString().slice(0, 10);
    const nome = o.criteri.testo.match(/^\s*nome:\s*(.+?)\s*$/i)?.[1]?.toLowerCase();
    const posti = [...grezzi.values()].flatMap(({ posto, cucina }) => {
      const p = postoDaGoogle(posto, o.cat, oggi, cucina);
      if (!p) return [];
      if (o.cat !== 'servizi' || p.tag.includes(o.criteri.cosa[0])) return [p];
      // Una ricerca esplicita di marca può trovare un alimentare registrato solo come "negozio".
      const marcaAlimentare = MARCA_SPESA.test(p.nome) && (!nome || p.nome.toLowerCase().includes(nome));
      const generici = ['store', 'discount_store', 'general_store'];
      const tipoGenerico = posto.primaryType ? generici.includes(posto.primaryType) : (posto.types ?? []).some((t) => generici.includes(t));
      const farmacia = tipoServizio(posto.types ?? [], posto.primaryType).includes('farmacia');
      return o.criteri.cosa[0] === 'spesa' && marcaAlimentare && tipoGenerico && !farmacia
        ? [{ ...p, tag: ['spesa'] }] : [];
    });
    const parziale = riuscite.length < richieste.length;
    const limite = riuscite.some((r) => (r.value.places?.length ?? 0) >= 20);
    return { posti, fonte: 'google', ricerca, limite, ...(parziale ? { avviso: 'Una parte della scansione non ha risposto: mostro comunque tutti i locali ricevuti.' } : {}) };
  } catch (e) {
    return { posti: catalogo, fonte: 'catalogo', ricerca, avviso: `${e instanceof ErroreGoogle ? e.message : 'Google non ha risposto.'} Uso il catalogo dell'app, da verificare.` };
  }
}

/** Carica una foto solo su richiesta, senza salvare il riferimento temporaneo di Google. */
export async function fotoSchedaGoogle(id: string, chiave: string) {
  type Autore = { displayName: string; uri?: string };
  const host = 'https://places.googleapis.com/v1/';
  const dettaglio = await chiama<{ photos?: { name: string; authorAttributions?: Autore[] }[] }>(
    host + 'places/' + encodeURIComponent(id), chiave, 'photos');
  const foto = dettaglio.photos?.[0];
  if (!foto || !/^places\/[\w-]+\/photos\/[\w-]+$/.test(foto.name)) return null;
  const r = await chiama<{ photoUri?: string }>(
    host + foto.name + '/media?maxWidthPx=800&skipHttpRedirect=true', chiave, '');
  if (!r.photoUri?.startsWith('https://')) return null;
  const autori = (foto.authorAttributions ?? []).filter((a) => a.displayName).map((a) => ({
    displayName: a.displayName, uri: a.uri?.startsWith('https://') ? a.uri : undefined,
  }));
  return { url: r.photoUri, autori };
}

export interface DettagliPostoGoogle {
  sito?: string;
  menu?: string;
  telefono?: string;
  orari: string[];
  descrizione?: string; indirizzo?: string; genere?: string; vegetariani?: boolean; musica?: boolean; terrazza?: boolean; prenotabile?: boolean;
  prezzo?: { da?: number; a?: number; valuta: string };
}

function sitoGoogle(url?: string): string | undefined {
  try {
    const u = new URL(url ?? '');
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : undefined;
  } catch { return undefined; }
}

/** Una chiamata solo su gesto esplicito, senza aggiungere questi campi alla lista. */
export async function dettagliSchedaGoogle(id: string, chiave: string, extra?: { signal: AbortSignal }): Promise<DettagliPostoGoogle> {
  type Prezzo = { units?: string; currencyCode?: string; nanos?: number };
  const dati = await chiama<{
    websiteUri?: string;
    editorialSummary?: { text?: string }; formattedAddress?: string; primaryTypeDisplayName?: { text?: string }; servesVegetarianFood?: boolean; liveMusic?: boolean; outdoorSeating?: boolean; reservable?: boolean;
    nationalPhoneNumber?: string;
    regularOpeningHours?: { weekdayDescriptions?: string[] };
    priceRange?: { startPrice?: Prezzo; endPrice?: Prezzo };
  }>('https://places.googleapis.com/v1/places/' + encodeURIComponent(id) + '?languageCode=it',
    chiave, 'websiteUri,nationalPhoneNumber,regularOpeningHours.weekdayDescriptions,priceRange' + (extra ? ',editorialSummary,formattedAddress,primaryTypeDisplayName,servesVegetarianFood,liveMusic,outdoorSeating,reservable' : ''), undefined, extra ? AbortSignal.any([extra.signal,AbortSignal.timeout(10_000)]) : undefined);
  const sito = sitoGoogle(dati.websiteUri);
  const menu = sito && /(?:^|\/)(?:menu|menus|etlap|étlap|carta|carte)(?:[\/.?#_-]|$)/i.test(sito) ? sito : undefined;
  const valore = (p?: Prezzo) => {
    if (!p?.units) return undefined;
    const n = Number(p.units) + (p.nanos ?? 0) / 1e9;
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };
  const inizio = dati.priceRange?.startPrice, fine = dati.priceRange?.endPrice;
  const valuta = inizio?.currencyCode ?? fine?.currencyCode;
  const da = valore(inizio), a = valore(fine);
  const prezzo = valuta && /^[A-Z]{3}$/.test(valuta) && (da !== undefined || a !== undefined)
    && (!inizio?.currencyCode || !fine?.currencyCode || inizio.currencyCode === fine.currencyCode) ? { da, a, valuta } : undefined;
  const telefono = dati.nationalPhoneNumber?.trim();
  return { sito, menu, ...(extra ? { descrizione: dati.editorialSummary?.text?.trim().slice(0, 500), indirizzo: dati.formattedAddress, genere: dati.primaryTypeDisplayName?.text,
    vegetariani: dati.servesVegetarianFood, musica: dati.liveMusic, terrazza: dati.outdoorSeating, prenotabile: dati.reservable } : {}), telefono: telefono && /^[+\d\s()\-./]+$/.test(telefono) ? telefono : undefined,
    orari: (dati.regularOpeningHours?.weekdayDescriptions ?? []).filter((x) => !!x.trim()), prezzo };
}
