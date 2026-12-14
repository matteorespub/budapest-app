// Alba e tramonto calcolati dal codice (algoritmo NOAA semplificato).
// Precisione di circa un minuto: basta per decidere quando passare al tema notte.

const RAD = Math.PI / 180;

export interface Luogo { lat: number; lng: number }

/** Budapest, finché non c'è un viaggio con la sua destinazione. */
export const BUDAPEST: Luogo = { lat: 47.4979, lng: 19.0402 };

function giornoGiuliano(d: Date): number {
  return d.getTime() / 86400000 + 2440587.5;
}

/**
 * Restituisce alba e tramonto (istanti assoluti) per il giorno di calendario
 * UTC che contiene `giorno`. Restituisce null nei giorni senza alba o tramonto (poli).
 */
export function albaTramonto(giorno: Date, luogo: Luogo): { alba: Date; tramonto: Date } | null {
  const mezzogiornoUTC = Date.UTC(giorno.getUTCFullYear(), giorno.getUTCMonth(), giorno.getUTCDate(), 12);
  const n = Math.round(giornoGiuliano(new Date(mezzogiornoUTC)) - 2451545.0);
  const jStar = n - luogo.lng / 360;
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const jTransit = 2451545.0 + jStar + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const sinDelta = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD);
  const delta = Math.asin(sinDelta);
  const cosOmega =
    (Math.sin(-0.833 * RAD) - Math.sin(luogo.lat * RAD) * sinDelta) / (Math.cos(luogo.lat * RAD) * Math.cos(delta));
  if (cosOmega < -1 || cosOmega > 1) return null;
  const omega = Math.acos(cosOmega) / RAD;
  const daJ = (j: number) => new Date((j - 2440587.5) * 86400000);
  return { alba: daJ(jTransit - omega / 360), tramonto: daJ(jTransit + omega / 360) };
}

/** È buio (prima dell'alba o dopo il tramonto) nel momento indicato? */
export function eNotte(adesso: Date, luogo: Luogo): boolean {
  const t = albaTramonto(adesso, luogo);
  if (!t) return false;
  return adesso < t.alba || adesso >= t.tramonto;
}

/** Ora locale "15:54" nel fuso indicato. */
export function oraLocale(d: Date, fuso: string): string {
  return new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: fuso }).format(d);
}
