// Costo delle chiamate a Claude, calcolato dal codice a partire dai token
// che la risposta dichiara (campo usage). Prezzi in dollari per milione di token.
// Fonte: listino Anthropic, controllato il 14 dicembre 2026. Da ricontrollare a ogni fetta.

import type { Modello } from './modelli';

interface Listino { input: number; output: number; cacheLettura: number }

/** La scrittura in cache (5 minuti) costa 1,25 volte l'input. */
const CACHE_SCRITTURA = 1.25;

const PREZZI: Record<Modello, Listino> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheLettura: 0.01 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheLettura: 0.1 },
  'claude-opus-5-5': { input: 4, output: 20, cacheLettura: 0.2 },
};

/** Haiku 5.5 costa di più oltre i 100.000 token di richiesta. */
const HAIKU_SOGLIA = 100_000;
const HAIKU_OLTRE: Listino = { input: 0.5, output: 2.5, cacheLettura: 0.05 };

/** Ricerca web: 10 dollari ogni 1.000 ricerche (da ricontrollare quando si attiva, fetta 4). */
const RICERCA_WEB = 0.01;

export interface Consumo {
  modello: Modello;
  input: number;
  output: number;
  cacheLettura?: number;
  cacheScrittura?: number;
  ricercheWeb?: number;
}

export function costoDollari(c: Consumo): number {
  const totaleRichiesta = c.input + (c.cacheLettura ?? 0) + (c.cacheScrittura ?? 0);
  let p = PREZZI[c.modello];
  if (c.modello === 'claude-haiku-5-5' && totaleRichiesta > HAIKU_SOGLIA) p = HAIKU_OLTRE;
  const token = (c.input * p.input + c.output * p.output + (c.cacheLettura ?? 0) * p.cacheLettura + (c.cacheScrittura ?? 0) * p.input * CACHE_SCRITTURA) / 1_000_000;
  return token + (c.ricercheWeb ?? 0) * RICERCA_WEB;
}

export interface VoceSpesa { quando: string; compito: string; consumo: Consumo }

/** "2026-12" per il mese di una data ISO. */
export function meseDi(iso: string): string {
  return iso.slice(0, 7);
}

export function totaleDelMese(voci: VoceSpesa[], mese: string): { dollari: number; perCompito: Record<string, number> } {
  const perCompito: Record<string, number> = {};
  let dollari = 0;
  for (const v of voci) {
    if (meseDi(v.quando) !== mese) continue;
    const c = costoDollari(v.consumo);
    dollari += c;
    perCompito[v.compito] = (perCompito[v.compito] ?? 0) + c;
  }
  return { dollari, perCompito };
}

export function dollari(n: number): string {
  return new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + ' $';
}
