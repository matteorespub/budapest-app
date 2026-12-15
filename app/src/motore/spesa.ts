// Costo delle chiamate a Claude, calcolato dal codice a partire dai token
// che la risposta dichiara (campo usage). Prezzi in dollari per milione di token.
// Fonte: listino Anthropic, controllato il 14 dicembre 2026. Da ricontrollare a ogni fetta.

import { sceltaPer, type Compito, type Livello, type Modello } from './modelli';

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

export interface VoceSpesa { quando: string; compito: string; consumo: Consumo; /** risposta di Claude simulato: costo zero */ simulata?: boolean }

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

// ---------- tetti di spesa (giornaliero in euro, mensile in dollari) ----------

/** Cambio indicativo dollaro→euro per il tetto giornaliero. Valore approssimato, da aggiornare: serve solo a non superare il tetto. */
export const EURO_PER_DOLLARO = 0.86;

/** "2026-12-15" per il giorno di una data, nell'ora del telefono. */
export function giornoDi(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function totaleDelGiorno(voci: VoceSpesa[], giorno: string): number {
  return voci.filter((v) => giornoDi(new Date(v.quando)) === giorno).reduce((s, v) => s + costoDollari(v.consumo), 0);
}

/**
 * Stima prudente (per eccesso) di una chiamata, prima di farla, per il controllo dei tetti:
 * richiesta di circa 1 token ogni 3,5 caratteri contata tutta come scrittura in cache (1,25 volte l'input),
 * risposta pari al massimo concesso, più le ricerche web possibili.
 */
export function stimaChiamata(o: { modello: Modello; caratteri: number; maxToken: number; ricercheWeb?: number }): number {
  return costoDollari({ modello: o.modello, input: 0, cacheScrittura: Math.ceil(o.caratteri / 3.5), output: o.maxToken, ricercheWeb: o.ricercheWeb ?? 0 });
}

/** Consumo tipico di una richiesta per compito (token), per i costi indicativi mostrati all'utente. Stime, non misure. */
const TIPICO: Record<Compito, { input: number; output: number; ricercheWeb: number }> = {
  sistema: { input: 3000, output: 800, ricercheWeb: 0 },
  consulente: { input: 6000, output: 3000, ricercheWeb: 0 },
  proponi: { input: 6000, output: 5000, ricercheWeb: 0 },
  guida: { input: 2500, output: 800, ricercheWeb: 1 },
  cercatore: { input: 4000, output: 1500, ricercheWeb: 1 },
  sentinella: { input: 3000, output: 1000, ricercheWeb: 0 },
};

/** Costo indicativo in euro di una richiesta tipica per quel compito e livello. */
export function costoTipicoEuro(compito: Compito, livello: Livello): number {
  const t = TIPICO[compito];
  return costoDollari({ modello: sceltaPer(compito, livello).modello, ...t }) * EURO_PER_DOLLARO;
}

/** "circa 0,10 €" (sotto il centesimo: "meno di 1 centesimo"). */
export function circaEuro(euro: number): string {
  if (euro < 0.01) return 'meno di 1 centesimo';
  return 'circa ' + new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(euro) + ' €';
}

export type EsitoTetto = { ok: true } | { ok: false; quale: 'giorno' | 'mese'; messaggio: string };

/** Si può fare la chiamata senza superare i tetti? Il codice decide, prima di spendere. */
export function controllaTetti(o: { voci: VoceSpesa[]; adesso: Date; stimaDollari: number; tettoGiornoEuro: number; tettoMeseDollari: number }): EsitoTetto {
  const oggi = totaleDelGiorno(o.voci, giornoDi(o.adesso));
  const mese = totaleDelMese(o.voci, meseDi(o.adesso.toISOString())).dollari;
  const fmtE = (n: number) => new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + ' €';
  if ((oggi + o.stimaDollari) * EURO_PER_DOLLARO > o.tettoGiornoEuro)
    return { ok: false, quale: 'giorno', messaggio: `Oggi avete speso circa ${fmtE(oggi * EURO_PER_DOLLARO)} con Claude e questa richiesta costa fino a circa ${fmtE(o.stimaDollari * EURO_PER_DOLLARO)}: supererebbe il tetto di ${fmtE(o.tettoGiornoEuro)} al giorno. Potete alzarlo in Impostazioni.` };
  if (mese + o.stimaDollari > o.tettoMeseDollari)
    return { ok: false, quale: 'mese', messaggio: `Questa richiesta supererebbe il tetto del mese (${dollari(o.tettoMeseDollari)}; spesi ${dollari(mese)}). Potete alzarlo in Impostazioni.` };
  return { ok: true };
}
