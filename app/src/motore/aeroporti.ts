// Aeroporti e stazioni che servono alla catena del viaggio (dati stabili: coordinate e fuso).
// Servono al codice per stimare un orario d'arrivo mancante e per capire se due tratti si toccano.

export interface Scalo { codice: string; citta: string; nome: string; lat: number; lng: number; fuso: string }

export const SCALI: Scalo[] = [
  { codice: 'BRI', citta: 'Bari', nome: 'Aeroporto di Bari', lat: 41.1389, lng: 16.7606, fuso: 'Europe/Rome' },
  { codice: 'BDS', citta: 'Brindisi', nome: 'Aeroporto di Brindisi', lat: 40.6576, lng: 17.947, fuso: 'Europe/Rome' },
  { codice: 'NAP', citta: 'Napoli', nome: 'Aeroporto di Napoli', lat: 40.886, lng: 14.2908, fuso: 'Europe/Rome' },
  { codice: 'FCO', citta: 'Roma', nome: 'Aeroporto di Fiumicino', lat: 41.8003, lng: 12.2389, fuso: 'Europe/Rome' },
  { codice: 'CIA', citta: 'Roma', nome: 'Aeroporto di Ciampino', lat: 41.7994, lng: 12.5949, fuso: 'Europe/Rome' },
  { codice: 'MXP', citta: 'Milano', nome: 'Aeroporto di Malpensa', lat: 45.6306, lng: 8.7281, fuso: 'Europe/Rome' },
  { codice: 'BGY', citta: 'Bergamo', nome: 'Aeroporto di Orio al Serio', lat: 45.6739, lng: 9.7042, fuso: 'Europe/Rome' },
  { codice: 'BLQ', citta: 'Bologna', nome: 'Aeroporto di Bologna', lat: 44.5354, lng: 11.2887, fuso: 'Europe/Rome' },
  { codice: 'VCE', citta: 'Venezia', nome: 'Aeroporto di Venezia', lat: 45.5053, lng: 12.3519, fuso: 'Europe/Rome' },
  { codice: 'PSA', citta: 'Pisa', nome: 'Aeroporto di Pisa', lat: 43.6839, lng: 10.3927, fuso: 'Europe/Rome' },
  { codice: 'CTA', citta: 'Catania', nome: 'Aeroporto di Catania', lat: 37.4668, lng: 15.0664, fuso: 'Europe/Rome' },
  { codice: 'PMO', citta: 'Palermo', nome: 'Aeroporto di Palermo', lat: 38.1759, lng: 13.091, fuso: 'Europe/Rome' },
  { codice: 'TRN', citta: 'Torino', nome: 'Aeroporto di Torino', lat: 45.2008, lng: 7.6496, fuso: 'Europe/Rome' },
  { codice: 'BUD', citta: 'Budapest', nome: 'Aeroporto Ferenc Liszt', lat: 47.4369, lng: 19.2556, fuso: 'Europe/Budapest' },
  { codice: 'VIE', citta: 'Vienna', nome: 'Aeroporto di Vienna', lat: 48.1103, lng: 16.5697, fuso: 'Europe/Vienna' },
  { codice: 'PRG', citta: 'Praga', nome: 'Aeroporto di Praga', lat: 50.1008, lng: 14.26, fuso: 'Europe/Prague' },
  { codice: 'KRK', citta: 'Cracovia', nome: 'Aeroporto di Cracovia', lat: 50.0777, lng: 19.7848, fuso: 'Europe/Warsaw' },
  { codice: 'BER', citta: 'Berlino', nome: 'Aeroporto di Berlino', lat: 52.3667, lng: 13.5033, fuso: 'Europe/Berlin' },
  { codice: 'CDG', citta: 'Parigi', nome: 'Aeroporto Charles de Gaulle', lat: 49.0097, lng: 2.5479, fuso: 'Europe/Paris' },
  { codice: 'ORY', citta: 'Parigi', nome: 'Aeroporto di Orly', lat: 48.7262, lng: 2.3652, fuso: 'Europe/Paris' },
  { codice: 'LIS', citta: 'Lisbona', nome: 'Aeroporto di Lisbona', lat: 38.7742, lng: -9.1342, fuso: 'Europe/Lisbon' },
  { codice: 'STN', citta: 'Londra', nome: 'Aeroporto di Stansted', lat: 51.886, lng: 0.2389, fuso: 'Europe/London' },
  { codice: 'LGW', citta: 'Londra', nome: 'Aeroporto di Gatwick', lat: 51.1537, lng: -0.1821, fuso: 'Europe/London' },
  { codice: 'AMS', citta: 'Amsterdam', nome: 'Aeroporto di Schiphol', lat: 52.3105, lng: 4.7683, fuso: 'Europe/Amsterdam' },
  { codice: 'CPH', citta: 'Copenaghen', nome: 'Aeroporto di Copenaghen', lat: 55.618, lng: 12.6508, fuso: 'Europe/Copenhagen' },
];

export const scalo = (codice: string | null | undefined) => (codice ? SCALI.find((s) => s.codice === codice.toUpperCase().trim()) : undefined);

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Durata stimata di un volo, in minuti: 40 minuti tra rullaggio, salita e discesa, più la distanza a 800 km/h,
 * arrotondata ai 5 minuti. È una STIMA: l'app la mostra come "da confermare".
 */
export function durataVolo(da: string, a: string): number | null {
  const x = scalo(da), y = scalo(a);
  if (!x || !y) return null;
  return Math.round((40 + (km(x, y) / 800) * 60) / 5) * 5;
}
