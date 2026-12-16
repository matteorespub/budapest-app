import type { Punto } from './piano';

export const MOOVIT_BUDAPEST = 'https://moovitapp.com/index/en/public_transit-Budapest-602';

/** Solo la destinazione. Moovit sceglie la partenza secondo i propri permessi, non riceve il GPS di Viaggio. */
export function indicazioniMoovit(citta: string, a: Punto, nome: string): string | undefined {
  if (citta !== 'budapest' || !Number.isFinite(a.lat) || Math.abs(a.lat) > 90 || !Number.isFinite(a.lng) || Math.abs(a.lng) > 180) return;
  return 'moovit://directions?' + new URLSearchParams({
    dest_lat: String(a.lat), dest_lon: String(a.lng), dest_name: nome, auto_run: 'true', partner_id: 'Viaggio',
  });
}
