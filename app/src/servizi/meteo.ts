// Previsioni da Open-Meteo (gratuito, senza chiave). Arrivano fino a 16 giorni avanti; si ricordano per 3 ore.
import { meteoDaOpenMeteo, type MeteoGiorno, type RispostaOpenMeteo } from '../motore/servizi';
import { ricorda, memorizza } from '../dati/db';
import type { Destinazione } from '../motore/destinazioni';

export interface Meteo { giorni: MeteoGiorno[]; quando: string; fonte: 'Open-Meteo' }

export async function meteo(dest: Destinazione, dal: string, al: string): Promise<Meteo | null> {
  const chiave = `meteo:${dest.id}:${dal}:${al}`;
  const mem = await ricorda<MeteoGiorno[]>(chiave);
  if (mem && (Date.now() - new Date(mem.quando).getTime() < 3 * 3600000 || !navigator.onLine)) return { giorni: mem.valore, quando: mem.quando, fonte: 'Open-Meteo' };
  const giornoA = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: dest.fuso }).format(new Date(t)); // "oggi" nella città, non in UTC
  const oggi = giornoA(Date.now());
  const limite = giornoA(Date.now() + 15 * 86400000);
  const da = dal < oggi ? oggi : dal, a = al > limite ? limite : al;
  if (da > a) return mem ? { giorni: mem.valore, quando: mem.quando, fonte: 'Open-Meteo' } : null; // troppo presto per le previsioni
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${dest.lat}&longitude=${dest.lng}&hourly=temperature_2m,precipitation_probability,weather_code&timezone=${encodeURIComponent(dest.fuso)}&start_date=${da}&end_date=${a}`;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error();
    const giorni = meteoDaOpenMeteo((await r.json()) as RispostaOpenMeteo);
    await memorizza(chiave, giorni);
    return { giorni, quando: new Date().toISOString(), fonte: 'Open-Meteo' };
  } catch {
    return mem ? { giorni: mem.valore, quando: mem.quando, fonte: 'Open-Meteo' } : null;
  }
}
