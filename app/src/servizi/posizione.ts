// Posizione dell'alloggio da nome e indirizzo, senza link. L'indirizzo esatto NON va mai all'AI:
// 1. Google Places, se c'è la chiave;  2. la geocodifica gratuita di OpenStreetMap (Nominatim), se raggiungibile;
// 3. senza rete: le vie più comuni di Budapest scritte qui (posizione della via, approssimata).
// In ogni caso la posizione si conferma sulla mappa: il codice non la dà mai per certa.
import { cercaLuoghi } from './google';

export interface Posizione { lat: number; lng: number; zona?: string; fonte: 'google' | 'mappe' | 'via'; nota: string }

/** Vie di Budapest (punto a metà via, approssimato) e quartiere. Solo per quando mancano Google e rete. */
const VIE: { via: string; lat: number; lng: number; zona: string }[] = [
  { via: 'dob utca', lat: 47.4995, lng: 19.0668, zona: 'Quartiere VII, Erzsébetváros' },
  { via: 'kiraly utca', lat: 47.5005, lng: 19.0625, zona: 'Quartiere VII, Erzsébetváros' },
  { via: 'wesselenyi utca', lat: 47.4988, lng: 19.0665, zona: 'Quartiere VII, Erzsébetváros' },
  { via: 'akacfa utca', lat: 47.4993, lng: 19.0672, zona: 'Quartiere VII, Erzsébetváros' },
  { via: 'kazinczy utca', lat: 47.4983, lng: 19.0618, zona: 'Quartiere VII, Erzsébetváros' },
  { via: 'rakoczi ut', lat: 47.4952, lng: 19.0662, zona: 'Quartiere VII-VIII' },
  { via: 'andrassy ut', lat: 47.5055, lng: 19.064, zona: 'Quartiere VI, Terézváros' },
  { via: 'nagymezo utca', lat: 47.5035, lng: 19.0585, zona: 'Quartiere VI, Terézváros' },
  { via: 'vaci utca', lat: 47.4928, lng: 19.0538, zona: 'Quartiere V, Belváros' },
  { via: 'october 6 utca', lat: 47.5013, lng: 19.0505, zona: 'Quartiere V, Lipótváros' },
  { via: 'raday utca', lat: 47.4874, lng: 19.0625, zona: 'Quartiere IX, Ferencváros' },
  { via: 'fo utca', lat: 47.5045, lng: 19.0385, zona: 'Quartiere I, Víziváros' },
];
const norma = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

export function cercaVia(indirizzo: string): Posizione | null {
  const n = norma(indirizzo).replace(/\bu\b/g, 'utca').replace(/\butca\b/, 'utca');
  const v = VIE.find((x) => n.includes(x.via));
  return v ? { lat: v.lat, lng: v.lng, zona: v.zona, fonte: 'via', nota: 'Posizione della via, approssimata: spostatevi sulla mappa se non è giusta.' } : null;
}

export async function trovaAlloggio(o: { nome: string; indirizzo: string; citta: string; centro: { lat: number; lng: number }; chiaveGoogle?: string }): Promise<Posizione | null> {
  const testo = [o.nome, o.indirizzo].filter(Boolean).join(', ');
  if (o.chiaveGoogle) {
    try {
      const r = (await cercaLuoghi(o.chiaveGoogle, `${testo}, ${o.citta}`, o.centro))[0];
      if (r) return { lat: r.lat, lng: r.lng, fonte: 'google', nota: `Trovato su Google: ${r.indirizzo ?? r.nome}.` };
    } catch { /* si prova senza Google */ }
  }
  if (o.indirizzo.trim()) {
    try {
      const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&accept-language=it&q=${encodeURIComponent(`${o.indirizzo}, ${o.citta}`)}`;
      const r = await fetch(u, { headers: { Accept: 'application/json' } });
      if (r.ok) {
        const j = (await r.json()) as { lat: string; lon: string; address?: { suburb?: string; city_district?: string } }[];
        if (j[0]) return { lat: Number(j[0].lat), lng: Number(j[0].lon), zona: j[0].address?.suburb ?? j[0].address?.city_district, fonte: 'mappe', nota: 'Trovato con OpenStreetMap (gratuito): l\'indirizzo è andato solo al servizio di mappe, non all\'AI.' };
      }
    } catch { /* senza rete: si prova con le vie note */ }
  }
  return cercaVia(o.indirizzo);
}
