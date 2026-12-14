// Destinazioni conosciute dall'app senza servizi esterni. Dati stabili (coordinate, fuso, valuta, aeroporti).
// Altre città arriveranno con Google Places; per ora l'app dice chiaramente che non le conosce.

export interface Aeroporto { codice: string; nome: string; lat: number; lng: number }
export interface Destinazione {
  id: string; nome: string; paese: string; lat: number; lng: number; fuso: string; valuta: 'HUF' | 'EUR' | 'CZK' | 'PLN' | 'GBP' | 'CHF' | 'DKK';
  aeroporti: Aeroporto[];
}

export const DESTINAZIONI: Destinazione[] = [
  { id: 'budapest', nome: 'Budapest', paese: 'Ungheria', lat: 47.4979, lng: 19.0402, fuso: 'Europe/Budapest', valuta: 'HUF',
    aeroporti: [{ codice: 'BUD', nome: 'Aeroporto Ferenc Liszt', lat: 47.4369, lng: 19.2556 }] },
  { id: 'vienna', nome: 'Vienna', paese: 'Austria', lat: 48.2082, lng: 16.3738, fuso: 'Europe/Vienna', valuta: 'EUR',
    aeroporti: [{ codice: 'VIE', nome: 'Aeroporto di Vienna-Schwechat', lat: 48.1103, lng: 16.5697 }] },
  { id: 'praga', nome: 'Praga', paese: 'Repubblica Ceca', lat: 50.0755, lng: 14.4378, fuso: 'Europe/Prague', valuta: 'CZK',
    aeroporti: [{ codice: 'PRG', nome: 'Aeroporto Václav Havel', lat: 50.1008, lng: 14.26 }] },
  { id: 'cracovia', nome: 'Cracovia', paese: 'Polonia', lat: 50.0647, lng: 19.945, fuso: 'Europe/Warsaw', valuta: 'PLN',
    aeroporti: [{ codice: 'KRK', nome: 'Aeroporto Giovanni Paolo II', lat: 50.0777, lng: 19.7848 }] },
  { id: 'berlino', nome: 'Berlino', paese: 'Germania', lat: 52.52, lng: 13.405, fuso: 'Europe/Berlin', valuta: 'EUR',
    aeroporti: [{ codice: 'BER', nome: 'Aeroporto di Berlino Brandeburgo', lat: 52.3667, lng: 13.5033 }] },
  { id: 'parigi', nome: 'Parigi', paese: 'Francia', lat: 48.8566, lng: 2.3522, fuso: 'Europe/Paris', valuta: 'EUR',
    aeroporti: [{ codice: 'CDG', nome: 'Aeroporto Charles de Gaulle', lat: 49.0097, lng: 2.5479 }, { codice: 'ORY', nome: 'Aeroporto di Orly', lat: 48.7262, lng: 2.3652 }] },
  { id: 'lisbona', nome: 'Lisbona', paese: 'Portogallo', lat: 38.7223, lng: -9.1393, fuso: 'Europe/Lisbon', valuta: 'EUR',
    aeroporti: [{ codice: 'LIS', nome: 'Aeroporto Humberto Delgado', lat: 38.7742, lng: -9.1342 }] },
  { id: 'londra', nome: 'Londra', paese: 'Regno Unito', lat: 51.5072, lng: -0.1276, fuso: 'Europe/London', valuta: 'GBP',
    aeroporti: [{ codice: 'STN', nome: 'Aeroporto di Stansted', lat: 51.886, lng: 0.2389 }, { codice: 'LGW', nome: 'Aeroporto di Gatwick', lat: 51.1537, lng: -0.1821 }] },
  { id: 'amsterdam', nome: 'Amsterdam', paese: 'Paesi Bassi', lat: 52.3676, lng: 4.9041, fuso: 'Europe/Amsterdam', valuta: 'EUR',
    aeroporti: [{ codice: 'AMS', nome: 'Aeroporto di Schiphol', lat: 52.3105, lng: 4.7683 }] },
  { id: 'copenaghen', nome: 'Copenaghen', paese: 'Danimarca', lat: 55.6761, lng: 12.5683, fuso: 'Europe/Copenhagen', valuta: 'DKK',
    aeroporti: [{ codice: 'CPH', nome: 'Aeroporto di Kastrup', lat: 55.618, lng: 12.6508 }] },
];

const pulisci = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const ALIAS: Record<string, string> = { budapesti: 'budapest', wien: 'vienna', prague: 'praga', praha: 'praga', krakow: 'cracovia', berlin: 'berlino', paris: 'parigi', lisbon: 'lisbona', lisboa: 'lisbona', london: 'londra', copenhagen: 'copenaghen', kobenhavn: 'copenaghen' };

export function cercaDestinazione(testo: string): Destinazione | null {
  const t = pulisci(testo);
  if (!t) return null;
  const id = ALIAS[t] ?? t;
  return DESTINAZIONI.find((d) => d.id === id || pulisci(d.nome) === id) ?? null;
}
