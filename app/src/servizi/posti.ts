// La fonte dei luoghi per Cerca: Google Places se c'è la chiave; senza, il catalogo simulato
// (e la ricerca web del Cercatore, dichiarata, quando il catalogo non basta). Le ricerche generiche scandagliano
// la zona per tipi; quelle specifiche (una cucina o un genere preciso) usano Text Search.

import { chiama, ErroreGoogle } from './google';
import { orariDaGoogle, type PostoGoogle } from '../motore/servizi';
import { postiSimulati } from './posti-simulati';
import type { Posto, TipoCerca, Criteri } from '../motore/cerca';
import { cucinaDa } from '../motore/cerca';
import type { Punto } from '../motore/piano';

export interface Fonte { posti: Posto[]; fonte: 'google' | 'catalogo'; avviso?: string; ricerca?: string }

const TEXT_SEARCH = 'https://places.googleapis.com/v1/places:searchText';
const NEARBY_SEARCH = 'https://places.googleapis.com/v1/places:searchNearby';
const CAMPI = 'places.id,places.displayName,places.location,places.types,places.primaryTypeDisplayName,places.rating,places.userRatingCount,places.priceLevel,places.priceRange,places.regularOpeningHours.periods,places.googleMapsUri';

type PostoG = PostoGoogle & { rating?: number; userRatingCount?: number; priceLevel?: string; primaryTypeDisplayName?: { text: string };
  priceRange?: { startPrice?: { currencyCode?: string; units?: string }; endPrice?: { currencyCode?: string; units?: string } } };

const SERVIZI: Record<string, string> = { farmacia: 'farmacia', atm: 'bancomat', wc: 'bagno pubblico', spesa: 'supermercato' };
function domanda(cat: TipoCerca, c: Criteri): string {
  const cucina = cucinaDa(c.testo);
  if (cat === 'mangiare') return cucina ? `ristorante cucina ${cucina}` : c.cosa.includes('veg') ? 'ristorante vegetariano' : c.cosa.includes('street') ? 'street food lángos' : 'ristorante ungherese';
  if (cat === 'caffe') return c.cosa.includes('storico') ? 'caffè storico' : c.cosa.includes('spec') ? 'specialty coffee' : 'caffè pasticceria';
  if (cat === 'bere') return c.cosa.includes('vino') ? 'wine bar' : c.cosa.includes('birra') ? 'craft beer pub' : c.cosa.includes('cocktail') ? 'cocktail bar' : 'bar';
  return SERVIZI[c.cosa[0] ?? 'farmacia'];
}

interface RichiestaGoogle { url: string; corpo: Record<string, unknown> }

/**
 * Piano di ricerca Google. Nearby Search ha un massimo di 20 risultati: per "Mangiare" senza un genere preciso
 * separiamo ristoranti e locali informali, poi uniamo i risultati per id. In questo modo caffè, panifici, take-away
 * e fast food vicini non vengono soffocati dai soli ristoranti più popolari.
 */
export function richiesteGoogle(cat: TipoCerca, c: Criteri, qui: Punto): RichiestaGoogle[] {
  const radius = Math.max(600, Math.min(10000, c.max * (c.arrivo === 'mezzi' ? 350 : 110)));
  const circle = { center: { latitude: qui.lat, longitude: qui.lng }, radius };
  const testoSpecifico = !!cucinaDa(c.testo);
  if (testoSpecifico) return [{ url: TEXT_SEARCH, corpo: {
    textQuery: domanda(cat, c), languageCode: 'it', maxResultCount: 20,
    locationRestriction: { circle },
  } }];

  const vicino = (includedTypes: string[]): RichiestaGoogle => ({ url: NEARBY_SEARCH, corpo: {
    includedTypes, languageCode: 'it', maxResultCount: 20, rankPreference: 'DISTANCE',
    locationRestriction: { circle },
  } });
  if (cat === 'mangiare') return [
    vicino(['restaurant']),
    vicino(['cafe', 'bakery', 'meal_takeaway', 'fast_food_restaurant', 'food_court', 'sandwich_shop']),
  ];
  if (cat === 'caffe') return [vicino(['cafe', 'coffee_shop', 'bakery', 'pastry_shop', 'confectionery'])];
  if (cat === 'bere') return [vicino(['bar', 'pub', 'wine_bar', 'brewery'])];
  const servizio = ({ farmacia: 'pharmacy', atm: 'atm', wc: 'public_bathroom', spesa: 'supermarket' } as Record<string, string>)[c.cosa[0] ?? 'farmacia'];
  return [vicino([servizio])];
}

/** Identifica la copertura geografica/tipologica già caricata, senza includere i filtri applicati solo nell'app. */
export const firmaRicercaGoogle = (cat: TipoCerca, c: Criteri, qui: Punto): string => JSON.stringify(richiesteGoogle(cat, c, qui));

const FASCIA: Record<string, number> = { PRICE_LEVEL_FREE: 0, PRICE_LEVEL_INEXPENSIVE: 1, PRICE_LEVEL_MODERATE: 2, PRICE_LEVEL_EXPENSIVE: 3, PRICE_LEVEL_VERY_EXPENSIVE: 3 };
const TAG: [string, string][] = [['vegetarian_restaurant', 'veg'], ['vegan_restaurant', 'veg'], ['fast_food_restaurant', 'street'], ['sandwich_shop', 'street'], ['hungarian_restaurant', 'ung'],
  ['meal_takeaway', 'street'], ['food_court', 'street'],
  ['cafe', 'tranq'], ['coffee_shop', 'spec'], ['bakery', 'dolci'], ['dessert_shop', 'dolci'], ['confectionery', 'dolci'], ['wine_bar', 'vino'], ['pub', 'birra'], ['brewery', 'birra'], ['cocktail_bar', 'cocktail'], ['bar', 'cocktail'],
  ['pharmacy', 'farmacia'], ['drugstore', 'farmacia'], ['atm', 'atm'], ['public_bathroom', 'wc'], ['supermarket', 'spesa'], ['grocery_store', 'spesa']];

/** Trasforma un posto di Google nel Posto di Cerca. Funzione pura (testata). */
export function postoDaGoogle(p: PostoG, cat: TipoCerca, oggi: string): Posto | null {
  if (!p.location || !p.displayName?.text) return null;
  const tipi = p.types ?? [];
  const tag = [...new Set(TAG.filter(([g]) => tipi.includes(g)).map(([, t]) => t))];
  const cucine = tipi.filter((t) => t.endsWith('_restaurant') && !['fast_food_restaurant', 'restaurant'].includes(t)).map((t) => t.replace('_restaurant', ''));
  if (cat === 'mangiare' && !tag.includes('ung') && cucine.some((c) => c !== 'hungarian')) tag.push('mondo');
  const a = Number(p.priceRange?.startPrice?.units), b = Number(p.priceRange?.endPrice?.units);
  const huf = p.priceRange?.startPrice?.currencyCode === 'HUF';
  return {
    id: 'g-' + p.id, googleId: p.id, nome: p.displayName.text, cat, genere: p.primaryTypeDisplayName?.text ?? 'Locale',
    lat: p.location.latitude, lng: p.location.longitude, tag, cucina: cucine.map((c) => ({ hungarian: 'ungherese', italian: 'italiana', indian: 'indiana', japanese: 'giapponese', vietnamese: 'vietnamita', chinese: 'cinese', mexican: 'messicana', greek: 'greca', turkish: 'turca', middle_eastern: 'mediorientale', vegan: 'vegana' } as Record<string, string>)[c] ?? c),
    fascia: p.priceLevel ? FASCIA[p.priceLevel] ?? 0 : 0, ft: huf && a ? Math.round(b ? (a + b) / 2 : a) : undefined,
    voto: p.rating, recensioni: p.userRatingCount, orari: orariDaGoogle(p.regularOpeningHours), fonte: 'google', controllato: oggi,
  };
}

export async function cercaPosti(o: { chiaveGoogle?: string; cat: TipoCerca; criteri: Criteri; qui: Punto }): Promise<Fonte> {
  const catalogo = postiSimulati(o.cat);
  if (!o.chiaveGoogle) return { posti: catalogo, fonte: 'catalogo' };
  try {
    const richieste = richiesteGoogle(o.cat, o.criteri, o.qui);
    const esiti = await Promise.allSettled(richieste.map((x) => chiama<{ places?: PostoG[] }>(x.url, o.chiaveGoogle!, CAMPI, x.corpo)));
    const riuscite = esiti.filter((x): x is PromiseFulfilledResult<{ places?: PostoG[] }> => x.status === 'fulfilled');
    if (!riuscite.length) throw (esiti[0] as PromiseRejectedResult).reason;
    const viste = new Set<string>();
    const grezzi = riuscite.flatMap((x) => x.value.places ?? []).filter((p) => {
      if (viste.has(p.id)) return false;
      viste.add(p.id);
      return true;
    });
    const oggi = new Date().toISOString().slice(0, 10);
    const posti = grezzi.map((p) => postoDaGoogle(p, o.cat, oggi)).filter((p): p is Posto => !!p);
    // per i servizi la domanda è già il tipo: ogni risultato lo soddisfa
    if (o.cat === 'servizi') posti.forEach((p) => { if (!p.tag.length) p.tag.push(o.criteri.cosa[0] ?? 'farmacia'); });
    const parziale = riuscite.length < richieste.length;
    return { posti, fonte: 'google', ricerca: firmaRicercaGoogle(o.cat, o.criteri, o.qui), ...(parziale ? { avviso: 'Una parte della scansione non ha risposto: mostro comunque tutti i locali ricevuti.' } : {}) };
  } catch (e) {
    return { posti: catalogo, fonte: 'catalogo', avviso: `${e instanceof ErroreGoogle ? e.message : 'Google non ha risposto.'} Uso il catalogo dell'app, da verificare.` };
  }
}
