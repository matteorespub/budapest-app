import { chiama } from './google';
import type { Punto } from '../motore/piano';
import { distanzaKm } from '../motore/mappe';

type AttrazioneGoogle = { id?: string; displayName?: { text?: string }; location?: { latitude: number; longitude: number };
  formattedAddress?: string; googleMapsUri?: string; primaryTypeDisplayName?: { text?: string }; businessStatus?: string };
export type AttrazioneZona = { id: string; nome: string; punto: Punto; indirizzo?: string; tipo?: string; scheda?: string };
export async function attrazioniZona(chiave: string, gps: Punto, signal: AbortSignal): Promise<AttrazioneZona[]> {
  // Google sees only a rounded search area. Ranking and exact proximity are local.
  const centro = { latitude: Math.round(gps.lat * 100) / 100, longitude: Math.round(gps.lng * 100) / 100 };
  const r = await chiama<{ places?: AttrazioneGoogle[] }>('https://places.googleapis.com/v1/places:searchNearby', chiave,
    'places.id,places.displayName,places.location,places.formattedAddress,places.googleMapsUri,places.primaryTypeDisplayName,places.businessStatus', {
      includedTypes:['tourist_attraction','historical_landmark','monument','park','plaza','museum'],
      maxResultCount:15, languageCode:'it', rankPreference:'DISTANCE',
      locationRestriction: { circle: { center: centro, radius:1650 } },
    }, AbortSignal.any([signal, AbortSignal.timeout(10_000)]));
  return (r.places ?? []).flatMap((p): AttrazioneZona[] => {
    if (!p.id || !p.displayName?.text || p.businessStatus === 'CLOSED_PERMANENTLY' || !Number.isFinite(p.location?.latitude) || !Number.isFinite(p.location?.longitude)) return [];
    const punto = { lat:p.location!.latitude, lng:p.location!.longitude };
    if (distanzaKm(punto, gps) > 1.5) return [];
    return [{ id:p.id, nome:p.displayName.text, punto, indirizzo:p.formattedAddress, tipo:p.primaryTypeDisplayName?.text,
      scheda:/^https:\/\/(?:maps\.google\.com\/|www\.google\.com\/maps\/|maps\.app\.goo\.gl\/)/i.test(p.googleMapsUri ?? '') ? p.googleMapsUri : undefined }];
  }).sort((a,b) => distanzaKm(a.punto,gps) - distanzaKm(b.punto,gps)).slice(0,5);
}
