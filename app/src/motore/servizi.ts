// Lettura delle risposte dei servizi esterni (Google Places e Routes, Open-Meteo).
// Funzioni pure e testate: trasformano i dati grezzi negli oggetti dell'app, senza indovinare.

import type { Orario, TipoLuogo, Percorso, Linea } from './piano';

// ---------- Google Places ----------

export interface PostoGoogle {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  types?: string[];
  primaryType?: string;
  regularOpeningHours?: { periods?: { open: { day: number; hour?: number; minute?: number }; close?: { day: number; hour?: number; minute?: number } }[] };
  photos?: { name: string; authorAttributions?: { displayName?: string }[] }[];
  googleMapsUri?: string;
}

/** Orari settimanali da Google. Aperto sempre = un periodo senza chiusura. */
export function orariDaGoogle(p: PostoGoogle['regularOpeningHours']): Orario[] | null {
  const per = p?.periods;
  if (!per || !per.length) return null;
  if (per.length === 1 && !per[0].close) return [0, 1, 2, 3, 4, 5, 6].map((g) => ({ giorno: g, apre: 0, chiude: 24 * 60 }));
  return per.filter((x) => x.close).map((x) => {
    const apre = (x.open.hour ?? 0) * 60 + (x.open.minute ?? 0);
    let chiude = (x.close!.hour ?? 0) * 60 + (x.close!.minute ?? 0);
    const giorni = (x.close!.day - x.open.day + 7) % 7;
    chiude += giorni * 24 * 60; // chiude dopo mezzanotte
    return { giorno: x.open.day, apre, chiude };
  });
}

const TIPI: [string[], TipoLuogo][] = [
  [['spa', 'public_bath', 'sauna'], 'terme'],
  [['museum', 'art_gallery'], 'museo'],
  [['church', 'place_of_worship', 'synagogue', 'mosque', 'hindu_temple'], 'chiesa'],
  [['market', 'farmers_market', 'christmas_market', 'shopping_mall', 'flea_market'], 'mercato'],
  [['park', 'garden', 'national_park', 'botanical_garden', 'hiking_area', 'island'], 'passeggiata'],
  [['observation_deck', 'scenic_spot'], 'vista'],
  [['performing_arts_theater', 'opera_house', 'concert_hall', 'movie_theater', 'night_club', 'event_venue'], 'spettacolo'],
  [['restaurant', 'cafe', 'bar', 'bakery', 'coffee_shop', 'food_court', 'pub', 'wine_bar'], 'locale'],
  [['historical_landmark', 'monument', 'castle', 'tourist_attraction', 'historical_place', 'cultural_landmark', 'bridge', 'plaza'], 'monumento'],
];
export function tipoDaGoogle(tipi: string[] = []): TipoLuogo {
  for (const [lista, t] of TIPI) if (tipi.some((x) => lista.includes(x))) return t;
  return 'altro';
}

// ---------- Google Routes ----------

interface PassoRoute { travelMode?: string; transitDetails?: { transitLine?: { name?: string; nameShort?: string; color?: string; textColor?: string }; stopDetails?: { departureStop?: { name?: string }; arrivalStop?: { name?: string } } } }
export interface RouteGoogle { duration?: string; distanceMeters?: number; polyline?: { encodedPolyline?: string }; legs?: { steps?: PassoRoute[] }[] }

export function percorsoDaGoogle(r: RouteGoogle | undefined): Percorso | undefined {
  if (!r?.duration) return undefined;
  const sec = Number(r.duration.replace('s', ''));
  if (!Number.isFinite(sec)) return undefined;
  const linee: Linea[] = [];
  for (const leg of r.legs ?? []) for (const s of leg.steps ?? []) {
    const t = s.transitDetails;
    if (s.travelMode === 'TRANSIT' && t?.transitLine) {
      linee.push({ nome: t.transitLine.nameShort || t.transitLine.name || 'linea', colore: t.transitLine.color, testo: t.transitLine.textColor, fermata: t.stopDetails?.arrivalStop?.name });
    }
  }
  return { minuti: Math.max(1, Math.round(sec / 60)), metri: r.distanceMeters, poly: r.polyline?.encodedPolyline, linee: linee.length ? linee : undefined };
}

/** Decodifica una polilinea di Google in coppie [lng, lat] per la mappa. */
export function decodificaPolilinea(s: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0, lat = 0, lng = 0;
  while (i < s.length) {
    for (const k of [0, 1]) {
      let b, shift = 0, res = 0;
      do { b = s.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20 && i <= s.length);
      const d = res & 1 ? ~(res >> 1) : res >> 1;
      if (k === 0) lat += d; else lng += d;
    }
    out.push([lng / 1e5, lat / 1e5]);
  }
  return out;
}

// ---------- Open-Meteo ----------

export interface MeteoGiorno {
  data: string;
  min: number; max: number;
  pioggia: number[]; // ore con probabilità di precipitazioni dal 50% in su
  neve: boolean;
  sintesi: 'sereno' | 'nuvoloso' | 'pioggia' | 'neve' | 'nebbia';
  /** ora per ora (fetta 3): temperatura, probabilità di pioggia, codice del tempo */
  ore?: { ora: number; t: number; p: number; c: number }[];
}
export interface RispostaOpenMeteo { hourly?: { time?: string[]; temperature_2m?: (number | null)[]; precipitation_probability?: (number | null)[]; weather_code?: (number | null)[] } }

/** Meteo per giorno dalle previsioni orarie (ora locale della destinazione). */
export function meteoDaOpenMeteo(j: RispostaOpenMeteo): MeteoGiorno[] {
  const h = j.hourly;
  if (!h?.time?.length) return [];
  const giorni = new Map<string, { t: number[]; p: number[]; c: number[]; ore: { ora: number; t: number; p: number; c: number }[] }>();
  h.time.forEach((iso, i) => {
    const d = iso.slice(0, 10), ora = Number(iso.slice(11, 13));
    if (!giorni.has(d)) giorni.set(d, { t: [], p: [], c: [], ore: [] });
    const g = giorni.get(d)!;
    const t = h.temperature_2m?.[i], p = h.precipitation_probability?.[i], c = h.weather_code?.[i];
    if (typeof t === 'number') g.t.push(t);
    if (typeof p === 'number' && p >= 50) g.p.push(ora);
    if (typeof c === 'number' && ora >= 8 && ora <= 22) g.c.push(c);
    if (typeof t === 'number') g.ore.push({ ora, t: Math.round(t), p: typeof p === 'number' ? p : 0, c: typeof c === 'number' ? c : 0 });
  });
  return [...giorni].filter(([, g]) => g.t.length).map(([data, g]) => {
    const neve = g.c.some((c) => (c >= 71 && c <= 77) || c === 85 || c === 86);
    const piove = g.c.filter((c) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95).length;
    const nebbia = g.c.filter((c) => c === 45 || c === 48).length;
    const nuvole = g.c.filter((c) => c === 2 || c === 3).length;
    const sintesi: MeteoGiorno['sintesi'] = neve ? 'neve' : piove >= 3 || g.p.length >= 4 ? 'pioggia' : nebbia >= 5 ? 'nebbia' : nuvole >= g.c.length / 2 ? 'nuvoloso' : 'sereno';
    return { data, min: Math.round(Math.min(...g.t)), max: Math.round(Math.max(...g.t)), pioggia: g.p, neve, sintesi, ore: g.ore };
  });
}
