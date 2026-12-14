// Calcoli degli Strumenti: indirizzo per il taxi, cambio letto da una fonte gratuita, controlli del piano.
import { calcolaGiorno, controllaPiano, type Piano, type Luogo, type ContestoGiorno } from './piano';
import type { Cambio } from './valuta';

/**
 * L'indirizzo dell'alloggio nell'ordine ungherese (città, poi via e numero), da mostrare al taxi.
 * Non traduce e non inventa: se l'indirizzo non è scritto all'ungherese (utca, út, tér…) lo dice.
 */
export function indirizzoUngherese(ind?: string): { testo: string; ungherese: boolean } | null {
  const s = ind?.trim();
  if (!s) return null;
  const parti = s.split(',').map((x) => x.trim()).filter(Boolean);
  const citta = parti.findIndex((x) => /budapest/i.test(x));
  const ordinate = citta > 0 ? [parti[citta], ...parti.filter((_, i) => i !== citta)] : parti;
  const ungherese = /\b(utca|út|útja|tér|körút|köz|sor|sétány|rakpart|u\.)\b/i.test(s);
  return { testo: ordinate.join(', '), ungherese };
}

/** Cambio euro → fiorini da Frankfurter (dati BCE, gratuito, senza chiave). null se la risposta non è sensata. */
export function cambioDaFrankfurter(j: unknown): Cambio | null {
  const r = j as { rates?: { HUF?: unknown }; date?: unknown };
  const n = r?.rates?.HUF;
  if (typeof n !== 'number' || !(n > 100 && n < 1000) || typeof r.date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(r.date)) return null;
  return { ftPerEuro: Math.round(n * 100) / 100, data: r.date, fonte: 'BCE, via Frankfurter' };
}

export interface Controllo { data: string; testo: string; grave: boolean }

/** Verifica del piano: i controlli del motore su tutti i giorni (chiusure, orari fissi, pioggia) più le regole fisse. */
export function verificaPiano(p: Piano, luoghi: Record<string, Luogo>, giorni: string[], contesto: (d: string) => ContestoGiorno): { controlli: Controllo[]; errori: string[] } {
  const controlli: Controllo[] = [];
  for (const g of p.giorni) {
    const c = calcolaGiorno(g.voci, contesto(g.data));
    for (const a of c.avvisi) {
      // "va prenotato" non serve per ciò che è già prenotato (orario fisso letto dal codice)
      const v = g.voci.find((x) => x.id === a.voceId);
      if (/va prenotato/.test(a.testo) && v?.luogoId && luoghi[v.luogoId]?.fisso) continue;
      controlli.push({ data: g.data, testo: a.testo, grave: a.grave });
    }
  }
  return { controlli, errori: controllaPiano(p, luoghi, giorni) };
}
