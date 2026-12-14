// La fonte dei luoghi per Cerca: Google Places (Text Search) se c'è la chiave; senza, il catalogo simulato
// (e la ricerca web del Cercatore, dichiarata, quando il catalogo non basta). Una sola richiesta per ricerca.

import { chiama, ErroreGoogle } from './google';
import { orariDaGoogle, type PostoGoogle } from '../motore/servizi';
import { postiSimulati } from './posti-simulati';
import type { Posto, TipoCerca, Criteri } from '../motore/cerca';
import { cucinaDa } from '../motore/cerca';
import type { Punto } from '../motore/piano';

export interface Fonte { posti: Posto[]; fonte: 'google' | 'catalogo'; avviso?: string }

const PLACES = 'https://places.googleapis.com/v1/places:searchText';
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

const FASCIA: Record<string, number> = { PRICE_LEVEL_FREE: 0, PRICE_LEVEL_INEXPENSIVE: 1, PRICE_LEVEL_MODERATE: 2, PRICE_LEVEL_EXPENSIVE: 3, PRICE_LEVEL_VERY_EXPENSIVE: 3 };
const TAG: [string, string][] = [['vegetarian_restaurant', 'veg'], ['vegan_restaurant', 'veg'], ['fast_food_restaurant', 'street'], ['sandwich_shop', 'street'], ['hungarian_restaurant', 'ung'],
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
    const r = await chiama<{ places?: PostoG[] }>(PLACES, o.chiaveGoogle, CAMPI, {
      textQuery: domanda(o.cat, o.criteri), languageCode: 'it', maxResultCount: 20,
      locationBias: { circle: { center: { latitude: o.qui.lat, longitude: o.qui.lng }, radius: 3000 } },
    });
    const oggi = new Date().toISOString().slice(0, 10);
    const posti = (r.places ?? []).map((p) => postoDaGoogle(p, o.cat, oggi)).filter((p): p is Posto => !!p);
    // per i servizi la domanda è già il tipo: ogni risultato lo soddisfa
    if (o.cat === 'servizi') posti.forEach((p) => { if (!p.tag.length) p.tag.push(o.criteri.cosa[0] ?? 'farmacia'); });
    return { posti, fonte: 'google' };
  } catch (e) {
    return { posti: catalogo, fonte: 'catalogo', avviso: `${e instanceof ErroreGoogle ? e.message : 'Google non ha risposto.'} Uso il catalogo dell'app, da verificare.` };
  }
}
