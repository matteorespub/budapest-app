// Tempi veri aeroporto-alloggio con Google Routes (se c'è la chiave): mezzi pubblici con le linee, e auto per taxi e transfer.
// Senza chiave restano le stime dichiarate di motore/catena.ts.
import { chiama, ROUTES } from './google';
import { percorsoDaGoogle, type RouteGoogle } from '../motore/servizi';

type Punto = { lat: number; lng: number };
const campi = 'routes.duration,routes.distanceMeters,routes.legs.steps.travelMode,routes.legs.steps.transitDetails.transitLine.name,routes.legs.steps.transitDetails.transitLine.nameShort';

export async function tempiGoogle(chiave: string, da: Punto, a: Punto, quando: Date): Promise<Record<string, { minuti: number; dettaglio: string }>> {
  const corpo = (modo: 'TRANSIT' | 'DRIVE') => ({
    origin: { location: { latLng: { latitude: da.lat, longitude: da.lng } } },
    destination: { location: { latLng: { latitude: a.lat, longitude: a.lng } } },
    travelMode: modo, languageCode: 'it', units: 'METRIC',
    ...(quando.getTime() > Date.now() ? (modo === 'TRANSIT' ? { departureTime: quando.toISOString() } : {}) : {}),
  });
  const [m, d] = await Promise.all([
    chiama<{ routes?: RouteGoogle[] }>(ROUTES, chiave, campi, corpo('TRANSIT')).catch(() => null),
    chiama<{ routes?: RouteGoogle[] }>(ROUTES, chiave, campi, corpo('DRIVE')).catch(() => null),
  ]);
  const out: Record<string, { minuti: number; dettaglio: string }> = {};
  const mezzi = percorsoDaGoogle(m?.routes?.[0]);
  if (mezzi) out.bus100e = { minuti: mezzi.minuti, dettaglio: `Google: ${mezzi.linee?.map((l) => l.nome).join(', poi ') ?? 'mezzi pubblici'}, ${mezzi.minuti} min` };
  const auto = percorsoDaGoogle(d?.routes?.[0]);
  if (auto) { out.taxi = { minuti: auto.minuti, dettaglio: `Google: ${auto.minuti} min in auto` }; out.transfer = out.taxi; }
  return out;
}
