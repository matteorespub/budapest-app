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
  spesa: ['supermarket', 'grocery_store', 'convenience_store', 'discount_supermarket', 'hypermarket', 'asian_grocery_store'],
} satisfies Record<string, string[]>;
const GRUPPI_CIBO = [
  ['restaurant', 'steak_house', 'bar_and_grill', 'bistro', 'brewpub', 'pub'],
  ['cafe', 'bakery', 'meal_takeaway', 'fast_food_restaurant', 'food_court', 'sandwich_shop', 'deli'],
];
type Servizio = keyof typeof TIPI_SERVIZI;

interface RichiestaGoogle { url: string; corpo: Record<string, unknown> }

export function richiesteGoogle(cat: TipoCerca, c: Criteri, qui: Punto): RichiestaGoogle[] {
  const radius = Math.max(600, Math.min(10000, c.max * (c.arrivo === 'mezzi' ? 350 : 110)));
  const circle = { center: { latitude: qui.lat, longitude: qui.lng }, radius };
  const cucina = cat === 'mangiare' ? cucinaDa(c.testo) : '';
  const nome = cat !== 'servizi' ? c.testo.match(/^\s*nome:\s*(.+?)\s*$/i)?.[1] : undefined;
  const vicino = (tipi: string[], servizio?: Servizio): RichiestaGoogle => ({ url: NEARBY_SEARCH, corpo: {
    includedTypes: tipi,
    ...(servizio === 'spesa' ? { excludedPrimaryTypes: TIPI_SERVIZI.farmacia } : {}),
    languageCode: 'it', maxResultCount: 20, rankPreference: 'DISTANCE',
    locationRestriction: { circle },
  } });
  // Text Search accetta un cerchio solo come bias; il raggio è poi verificato dal motore.
  const testo = (textQuery: string): RichiestaGoogle => ({ url: TEXT_SEARCH, corpo: {
    textQuery, languageCode: 'it', pageSize: 20, locationBias: { circle },
  } });
  if (nome) return [testo(nome)];
  if (cucina) return [testo(`ristorante cucina ${cucina}`), vicino(GRUPPI_CIBO[0])];
  if (cat === 'mangiare') return GRUPPI_CIBO.map((tipi) => vicino(tipi));
  if (cat === 'caffe') return [vicino(['cafe', 'coffee_shop', 'bakery', 'pastry_shop', 'confectionery'])];
  if (cat === 'bere') return [vicino(['bar', 'pub', 'wine_bar', 'brewery'])];
  const servizio = c.cosa[0] as Servizio | undefined;
  if (!servizio || !Object.hasOwn(TIPI_SERVIZI, servizio)) return [];
  return [vicino(TIPI_SERVIZI[servizio], servizio)];
}

export function tipoServizio(tipi: string[], principale?: string): Servizio[] {
  if (principale && TIPI_SERVIZI.spesa.includes(principale)) return ['spesa'];
  if ([...tipi, principale].some((t) => t && TIPI_SERVIZI.farmacia.includes(t))) return ['farmacia'];
  const tipiUtili = principale ? [...tipi, principale] : tipi;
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
export function postoDaGoogle(p: PostoG, cat: TipoCerca, oggi: string): Posto | null {
  if (!p.location || !p.displayName?.text) return null;
  const tipi = [...new Set([...(p.types ?? []), ...(p.primaryType ? [p.primaryType] : [])])];
  const tag = cat === 'servizi' ? tipoServizio(tipi, p.primaryType) : [...new Set(TAG.filter(([g]) => tipi.includes(g)).map(([, t]) => t))];
  const cucine = tipi.filter((t) => t.endsWith('_restaurant') && !['fast_food_restaurant', 'restaurant'].includes(t)).map((t) => t.replace('_restaurant', ''));
  if (cat === 'mangiare' && !tag.includes('ung') && cucine.some((c) => c !== 'hungarian')) tag.push('mondo');
  const a = Number(p.priceRange?.startPrice?.units), b = Number(p.priceRange?.endPrice?.units);
  const huf = p.priceRange?.startPrice?.currencyCode === 'HUF';
  return {
    id: 'g-' + p.id, googleId: p.id, nome: p.displayName.text, cat, genere: p.primaryTypeDisplayName?.text ?? 'Locale',
    lat: p.location.latitude, lng: p.location.longitude, tag, cucina: cucine.map((c) => ({ hungarian: 'ungherese', italian: 'italiana', indian: 'indiana', japanese: 'giapponese', vietnamese: 'vietnamita', chinese: 'cinese', mexican: 'messicana', greek: 'greca', turkish: 'turca', middle_eastern: 'mediorientale', vegan: 'vegana' } as Record<string, string>)[c] ?? c),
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
    const posti = grezzi.map((p) => postoDaGoogle(p, o.cat, oggi)).filter((p): p is Posto => !!p && (o.cat !== 'servizi' || p.tag.includes(o.criteri.cosa[0])));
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
