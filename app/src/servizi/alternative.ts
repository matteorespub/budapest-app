import { chiama } from './google';
import { orariDaGoogle, tipoDaGoogle, type PostoGoogle } from '../motore/servizi';
import { normalizzaLuogo, type GenereAlternativa } from '../motore/alternative';
import type { Luogo, Punto, TipoLuogo } from '../motore/piano';

type Risultato = PostoGoogle & { businessStatus?: string; primaryTypeDisplayName?: { text?: string }; rating?: number; userRatingCount?: number };
export type AccentoAlternativa = 'tematico' | 'tipico' | 'panorama' | 'museo' | 'vegetariano';
export type SchedaBreveAlternativa = { genere?: string; indirizzo?: string; voto?: number; recensioni?: number };
export interface LuogoAlternativa extends Luogo { scheda: SchedaBreveAlternativa }
const PAROLE: Record<AccentoAlternativa, string> = { tematico: 'themed restaurant', tipico:'Hungarian restaurant', panorama: 'scenic viewpoint', museo: 'museum', vegetariano: 'vegetarian restaurant' };
export const accentoAlternativa = (t: string, genere: GenereAlternativa): AccentoAlternativa | undefined => {
  const x = normalizzaLuogo(t);
  if (genere === 'pasto' && /\b(vegetarian\w*|vegan\w*)\b/.test(x)) return 'vegetariano';
  if (genere === 'pasto' && /\b(tematic\w*|a tema|fantasy|magia|scenografic\w*)\b/.test(x)) return 'tematico';
  if (genere === 'pasto' && /\b(tipic\w*|ungheres\w*|tradizional\w*)\b/.test(x)) return 'tipico';
  if (genere === 'passeggiata' && /\b(panoram\w*|vista|belvedere)\b/.test(x)) return 'panorama';
  if (genere === 'visita' && /\b(museo|musei)\b/.test(x)) return 'museo';
};
const ristoranti = ['restaurant', 'bistro', 'bar_and_grill', 'diner', 'food_court'];
const bar = ['bar', 'pub', 'wine_bar', 'cocktail_bar'];
const visita = ['museum', 'art_museum', 'history_museum', 'art_gallery', 'church', 'monument', 'historical_landmark', 'cultural_landmark', 'observation_deck'];
const passeggiata = ['park', 'garden', 'botanical_garden', 'scenic_spot', 'observation_deck', 'bridge', 'historical_landmark'];
const simili: Record<TipoLuogo, string[]> = {
  monumento: visita, vista: passeggiata, museo: ['museum', 'art_gallery'], chiesa: ['church', 'synagogue'],
  terme: ['spa', 'public_bath'], mercato: ['market'], passeggiata, spettacolo: ['performing_arts_theater', 'concert_hall'],
  locale: [...ristoranti, ...bar], altro: visita,
};
export async function cercaAlternative(o: { chiave: string; origine: Punto; genere: GenereAlternativa; tipo?: TipoLuogo; max: number; signal: AbortSignal; accento?: AccentoAlternativa }): Promise<LuogoAlternativa[]> {
  const tipi = o.genere === 'pasto' ? ristoranti : o.genere === 'bar' ? bar : o.genere === 'visita' ? visita :
    o.genere === 'passeggiata' ? passeggiata : simili[o.tipo ?? 'altro'];
  // Cerca per categoria in una zona arrotondata. Il filtro dei minuti e l'esclusione dell'intero viaggio restano sul telefono.
  const centro = { latitude: Math.round(o.origine.lat * 100) / 100, longitude: Math.round(o.origine.lng * 100) / 100 };
  const circle = { center: centro, radius: o.max * 60 + 750 };
  const mirata = o.accento ? PAROLE[o.accento] : undefined;
  const r = await chiama<{ places?: Risultato[] }>(`https://places.googleapis.com/v1/places:${mirata ? 'searchText' : 'searchNearby'}`, o.chiave,
    'places.id,places.displayName,places.location,places.types,places.primaryType,places.primaryTypeDisplayName,places.formattedAddress,places.rating,places.userRatingCount,places.regularOpeningHours.periods,places.businessStatus', mirata ? {
      textQuery: mirata, languageCode: 'it', pageSize: 20, locationBias: { circle },
      ...(o.accento === 'tipico' ? { includedType: 'hungarian_restaurant', strictTypeFiltering: true } :
        o.accento === 'vegetariano' ? { includedType: 'vegetarian_restaurant', strictTypeFiltering: true } : {}),
    } : {
      includedTypes: tipi, excludedTypes: ['dog_park'], maxResultCount: 20, languageCode: 'it', rankPreference: 'DISTANCE',
      locationRestriction: { circle },
    }, AbortSignal.any([o.signal, AbortSignal.timeout(12_000)]));
  return (r.places ?? []).flatMap(p => {
    const lista = [...(p.types ?? []), ...(p.primaryType ? [p.primaryType] : [])];
    if (!p.id || !p.displayName?.text || p.businessStatus?.startsWith('CLOSED') ||
        !Number.isFinite(p.location?.latitude) || !Number.isFinite(p.location?.longitude)) return [];
    if (lista.some(t => ['dog_park','transit_station','bus_station','subway_station','parking'].includes(t)) ||
        /\b(kutyafuttato|dog park|area cani)\b/.test(normalizzaLuogo(p.displayName.text))) return [];
    if (!lista.some(t => tipi.includes(t)) && !(o.genere === 'pasto' && lista.some(t => t.endsWith('_restaurant')))) return [];
    if (o.accento === 'tipico' && !lista.includes('hungarian_restaurant')) return [];
    if (o.accento === 'vegetariano' && !lista.includes('vegetarian_restaurant') && !lista.includes('vegan_restaurant')) return [];
    if (o.accento === 'panorama' && !lista.some(t => ['scenic_spot','observation_deck'].includes(t))) return [];
    if (o.accento === 'museo' && !lista.some(t => /(?:^|_)museum$/.test(t))) return [];
    const tipo = o.genere === 'pasto' || o.genere === 'bar' ? 'locale' : o.genere === 'passeggiata' && lista.includes('bridge') ? 'vista' : lista.some(t => ['art_museum','history_museum'].includes(t)) ? 'museo' : tipoDaGoogle(lista);
    const allAperto = o.genere === 'passeggiata' || tipo === 'passeggiata' || tipo === 'vista';
    const orari = orariDaGoogle(p.regularOpeningHours);
    return [{ id: 'g-' + p.id, googleId: p.id, nome: p.displayName.text, lat: p.location!.latitude, lng: p.location!.longitude,
      tipo, allAperto, orari, stato: 'parco' as const, fonte: 'google' as const, verificato: true, prenotare: false,
      durata: o.genere === 'pasto' ? 65 : tipo === 'museo' ? 60 : tipo === 'terme' ? 100 : tipo === 'locale' ? 40 : allAperto ? 30 : 35,
      scheda: { genere: p.primaryTypeDisplayName?.text?.slice(0, 100), indirizzo: p.formattedAddress?.slice(0, 180), voto: p.rating, recensioni: p.userRatingCount },
      aggiunto: new Date().toISOString(), controllato: new Date().toISOString().slice(0, 10) }];
  });
}
