// Google Places e Routes, chiamati dal telefono con la chiave dell'utente (limitata al nostro indirizzo).
// Ogni risposta passa da motore/servizi.ts. Un tetto giornaliero di chiamate protegge dalle sorprese.

import { orariDaGoogle, tipoDaGoogle, percorsoDaGoogle, type PostoGoogle, type RouteGoogle } from '../motore/servizi';
import type { Luogo, Punto, PercorsiNoti } from '../motore/piano';
import { ricorda, memorizza, salvaFoto } from '../dati/db';
import type { EsitoChiave } from '../dati/db';
import { soluzioneDaGoogle, ordina, aPiediDaGoogle, type Soluzione, type RouteMezziG, type APiedi } from '../motore/mezzi';

export const TETTO_GIORNO = 300; // chiamate al giorno, ben dentro le soglie gratuite mensili

export class ErroreGoogle extends Error {
  constructor(public tipo: 'chiave' | 'servizio' | 'tetto' | 'rete' | 'altro', msg: string) { super(msg); }
}

/**
 * Contatore giornaliero delle chiamate. Sta in localStorage: lettura e scrittura sono sincrone,
 * quindi due chiamate in parallelo non leggono lo stesso numero, e cancellare il viaggio non lo azzera.
 */
function conta(): void {
  const oggi = new Intl.DateTimeFormat('en-CA').format(new Date()); // data del telefono, non UTC
  let r: { giorno: string; n: number } | null = null;
  try { r = JSON.parse(localStorage.getItem('google-chiamate') ?? 'null'); } catch { r = null; }
  const n = r?.giorno === oggi ? r.n : 0;
  if (n >= TETTO_GIORNO) throw new ErroreGoogle('tetto', `Oggi sono già state fatte ${TETTO_GIORNO} richieste a Google: per prudenza riprendiamo domani.`);
  localStorage.setItem('google-chiamate', JSON.stringify({ giorno: oggi, n: n + 1 }));
}

export async function chiama<T>(url: string, chiave: string, campi: string, corpo?: unknown, signal?: AbortSignal): Promise<T> {
  if (!navigator.onLine) throw new ErroreGoogle('rete', 'Nessuna rete.');
  conta();
  let r: Response;
  try {
    r = await fetch(url, {
      method: corpo ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chiave, ...(campi ? { 'X-Goog-FieldMask': campi } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined, signal,
    });
  } catch { throw new ErroreGoogle('rete', 'Google non è raggiungibile.'); }
  if (r.ok) return (await r.json()) as T;
  const testo = await r.text().catch(() => '');
  if (/API_KEY_INVALID|API key not valid/i.test(testo)) throw new ErroreGoogle('chiave', 'Google non accetta questa chiave.');
  if (/REFERRER|referer/i.test(testo)) throw new ErroreGoogle('chiave', "La chiave non è abilitata per l'indirizzo dell'app.");
  if (/SERVICE_DISABLED|has not been used|is disabled/i.test(testo)) throw new ErroreGoogle('servizio', 'Il servizio non è attivo nel progetto Google.');
  if (/BILLING/i.test(testo)) throw new ErroreGoogle('servizio', 'Al progetto Google manca il conto di fatturazione.');
  if (r.status === 429) throw new ErroreGoogle('tetto', 'Google ha raggiunto il limite giornaliero impostato.');
  throw new ErroreGoogle('altro', 'Google ha risposto con un errore.');
}

const PLACES = 'https://places.googleapis.com/v1/places:searchText';
export const ROUTES = 'https://routes.googleapis.com/directions/v2:computeRoutes';

/** Verifica con le richieste più economiche: solo gli identificativi (Places) e un tratto a piedi (Routes). */
export async function verificaChiaveGoogle(chiave: string): Promise<{ esito: EsitoChiave; luoghi: boolean; percorsi: boolean; messaggio?: string }> {
  let luoghi = false, percorsi = false, messaggio: string | undefined, rifiutata = false;
  try { await chiama(PLACES, chiave, 'places.id', { textQuery: 'Budapest', maxResultCount: 1 }); luoghi = true; }
  catch (e) {
    if (e instanceof ErroreGoogle && e.tipo === 'rete') return { esito: 'senza-rete', luoghi, percorsi };
    if (e instanceof ErroreGoogle && e.tipo === 'chiave') rifiutata = true;
    messaggio = `Luoghi: ${(e as Error).message}`;
  }
  if (rifiutata) return { esito: 'non-valida', luoghi, percorsi, messaggio: messaggio!.replace('Luoghi: ', '') };
  try {
    await chiama(ROUTES, chiave, 'routes.duration', { origin: { location: { latLng: { latitude: 47.4979, longitude: 19.0402 } } }, destination: { location: { latLng: { latitude: 47.5008, longitude: 19.0539 } } }, travelMode: 'WALK' });
    percorsi = true;
  } catch (e) { messaggio = [messaggio, `Percorsi: ${(e as Error).message}`].filter(Boolean).join(' '); }
  return { esito: luoghi && percorsi ? 'verificata' : luoghi || percorsi ? 'errore' : 'non-valida', luoghi, percorsi, messaggio };
}

export type Trovato = Omit<Luogo, 'id' | 'durata' | 'allAperto' | 'prenotare' | 'stato' | 'aggiunto' | 'foto'> & { fotoNome?: string; fotoAutore?: string; tipiGoogle: string[] };

export async function cercaLuoghi(chiave: string, testo: string, centro: Punto): Promise<Trovato[]> {
  const campi = 'places.id,places.displayName,places.formattedAddress,places.location,places.types,places.regularOpeningHours.periods,places.photos';
  const r = await chiama<{ places?: PostoGoogle[] }>(PLACES, chiave, campi, {
    textQuery: testo, languageCode: 'it', maxResultCount: 5,
    locationBias: { circle: { center: { latitude: centro.lat, longitude: centro.lng }, radius: 20000 } },
  });
  const oggi = new Date().toISOString().slice(0, 10);
  return (r.places ?? []).filter((p) => p.location && p.displayName?.text).map((p) => ({
    nome: p.displayName!.text, lat: p.location!.latitude, lng: p.location!.longitude, indirizzo: p.formattedAddress,
    tipo: tipoDaGoogle(p.types), tipiGoogle: p.types ?? [], orari: orariDaGoogle(p.regularOpeningHours),
    fonte: 'google' as const, verificato: true, controllato: oggi, googleId: p.id,
    fotoNome: p.photos?.[0]?.name, fotoAutore: p.photos?.[0]?.authorAttributions?.[0]?.displayName,
  }));
}

/** Scarica la foto di un luogo e la tiene sul telefono, così si vede anche senza rete. */
export async function scaricaFoto(chiave: string, fotoNome: string, id: string): Promise<boolean> {
  try {
    const r = await chiama<{ photoUri?: string }>(`https://places.googleapis.com/v1/${fotoNome}/media?maxWidthPx=1200&skipHttpRedirect=true`, chiave, '');
    if (!r.photoUri) return false;
    const b = await (await fetch(r.photoUri)).blob();
    if (!b.type.startsWith('image/')) return false;
    await salvaFoto(id, b);
    return true;
  } catch { return false; }
}

const k = (p: Punto) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
export const chiavePercorso = (a: Punto, b: Punto) => `perc:${k(a)}>${k(b)}`;

/** Percorso a piedi e con i mezzi tra due punti; ricordato per 14 giorni. */
export async function percorsi(chiave: string, a: Punto, b: Punto, partenza?: Date): Promise<PercorsiNoti> {
  const cache = `${chiavePercorso(a, b)}:ora:${Math.floor((partenza?.getTime() ?? Date.now()) / 60000)}`;
  const mem = await ricorda<PercorsiNoti>(cache);
  if (mem && Date.now() - new Date(mem.quando).getTime() < 6 * 3600000) return mem.valore;
  const campi = 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.legs.steps.travelMode,routes.legs.steps.transitDetails.transitLine.name,routes.legs.steps.transitDetails.transitLine.nameShort,routes.legs.steps.transitDetails.transitLine.color,routes.legs.steps.transitDetails.transitLine.textColor,routes.legs.steps.transitDetails.stopDetails.arrivalStop.name';
  const corpo = (modo: 'WALK' | 'TRANSIT') => ({
    origin: { location: { latLng: { latitude: a.lat, longitude: a.lng } } },
    destination: { location: { latLng: { latitude: b.lat, longitude: b.lng } } },
    travelMode: modo, languageCode: 'it', units: 'METRIC',
    ...(modo === 'TRANSIT' && partenza && partenza.getTime() > Date.now() ? { departureTime: partenza.toISOString() } : {}),
  });
  const [p, m] = await Promise.all([
    chiama<{ routes?: RouteGoogle[] }>(ROUTES, chiave, campi, corpo('WALK')),
    // se i mezzi falliscono (rete, limite) non è "nessun mezzo": si usa il percorso a piedi ma non si salva
    chiama<{ routes?: RouteGoogle[] }>(ROUTES, chiave, campi, corpo('TRANSIT')).catch(() => null),
  ]);
  const v: PercorsiNoti = { piedi: percorsoDaGoogle(p.routes?.[0]), mezzi: m ? percorsoDaGoogle(m.routes?.[0]) : undefined };
  if (m) await memorizza(cache, v);
  return v;
}

// ---------- soluzioni con i mezzi (alternative, orari, fermate) ----------
const CAMPI_MEZZI = 'routes.duration,routes.legs.steps.travelMode,routes.legs.steps.staticDuration,routes.legs.steps.distanceMeters,routes.legs.steps.transitDetails,routes.legs.steps.polyline.encodedPolyline,routes.legs.steps.navigationInstruction.instructions';

/**
 * Alternative con i mezzi pubblici per partire a un'ora ("parti") o arrivare entro un'ora ("arriva").
 * Due richieste: meno cammino e meno cambi. Le ricerche immediate non vanno nella cache persistente.
 */
/** Un punto per Google Routes: l'indirizzo, se c'è (terminal di un aeroporto), altrimenti le coordinate. */
export const puntoRoutes = (p: Punto & { indirizzo?: string }) => (p.indirizzo ? { address: p.indirizzo } : { location: { latLng: { latitude: p.lat, longitude: p.lng } } });

export async function soluzioniMezzi(chiave: string, da: Punto & { indirizzo?: string }, a: Punto & { indirizzo?: string }, quando: { parti?: Date; arriva?: Date }): Promise<Soluzione[]> {
  const t = quando.arriva ?? quando.parti ?? new Date();
  const futuro = t.getTime() > Date.now() + 60000;
  const quarto = Math.round(t.getTime() / 900000);
  const kk = `mezzi3:${k(da)}>${k(a)}@${quando.arriva ? 'a' : 'p'}${futuro ? quarto : 'ora'}`;
  const mem = futuro ? await ricorda<Soluzione[]>(kk) : null;
  if (mem && Date.now() - new Date(mem.quando).getTime() < 6 * 3600000) return mem.valore;
  const corpo = (pref: 'LESS_WALKING' | 'FEWER_TRANSFERS') => ({
    origin: puntoRoutes(da), destination: puntoRoutes(a),
    travelMode: 'TRANSIT', computeAlternativeRoutes: true, languageCode: 'it', units: 'METRIC',
    transitPreferences: { routingPreference: pref },
    ...(futuro ? (quando.arriva ? { arrivalTime: t.toISOString() } : { departureTime: t.toISOString() }) : {}),
  });
  const [x, y] = await Promise.all([
    chiama<{ routes?: RouteMezziG[] }>(ROUTES, chiave, CAMPI_MEZZI, corpo('LESS_WALKING')),
    chiama<{ routes?: RouteMezziG[] }>(ROUTES, chiave, CAMPI_MEZZI, corpo('FEWER_TRANSFERS')).catch(() => ({ routes: [] as RouteMezziG[] })),
  ]);
  // con "arriva entro" non si scarta niente per l'ora di partenza
  const rif = quando.arriva ? new Date(0) : futuro ? t : new Date(Date.now() - 5 * 60000);
  const tutte = ordina([...(x.routes ?? []), ...(y.routes ?? [])].map((r) => soluzioneDaGoogle(r, rif)).filter((s): s is Soluzione => !!s));
  // un primo tratto a piedi lunghissimo vuol dire partenza sbagliata o soluzione assurda: si tiene solo se non c'è altro
  const sensate = tutte.filter((s) => !(s.passi[0]?.tipo === 'piedi' && s.passi[0].minuti > 25));
  const out = (sensate.length ? sensate : tutte).slice(0, 6);
  if (futuro) await memorizza(kk, out);
  return out;
}

/** Il percorso a piedi con le indicazioni passo passo, ricordato per 14 giorni. */
export async function percorsoAPiedi(chiave: string, da: Punto, a: Punto): Promise<APiedi> {
  const kk = `piedi1:${k(da)}>${k(a)}`;
  const mem = await ricorda<APiedi>(kk);
  if (mem && Date.now() - new Date(mem.quando).getTime() < 14 * 86400000) return mem.valore;
  const r = await chiama<{ routes?: Parameters<typeof aPiediDaGoogle>[0][] }>(ROUTES, chiave,
    'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.legs.steps.distanceMeters,routes.legs.steps.navigationInstruction.instructions',
    { origin: puntoRoutes(da), destination: puntoRoutes(a), travelMode: 'WALK', languageCode: 'it', units: 'METRIC' });
  const v = aPiediDaGoogle(r.routes?.[0]);
  if (!v) throw new ErroreGoogle('altro', 'Google non ha trovato un percorso a piedi.');
  await memorizza(kk, v);
  return v;
}
