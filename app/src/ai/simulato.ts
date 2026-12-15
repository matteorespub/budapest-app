// Claude simulato: risposte registrate, gratis, per lo sviluppo e per provare l'app senza chiave.
// È ATTIVO finché l'utente non lo spegne in Impostazioni, anche con la chiave salvata (revisione fetta 7:
// chi aggiornava dall'anteprima con la chiave già salvata si ritrovava Claude vero senza saperlo).
//
// Come aggiungere le risposte della propria area: create un file in src/ai/simulazioni/<area>.ts che chiama
//   registraSimulazione('area.compito', (r) => ({ ...risposta nello schema... }))
// e nella chiamata vera passate a chiediJSON  simulazione: { chiave: 'area.compito', dati: { ...ciò che serve } }.
// I file in simulazioni/ si caricano da soli (solo quando serve una risposta simulata): nessun elenco da aggiornare.
// Le risposte devono essere verosimili, come risponderebbe davvero Claude, e usare i dati ricevuti.

import type Anthropic from '@anthropic-ai/sdk';
import type { Compito } from '../motore/modelli';
import { ErroreAI } from './errore';

/** Ciò che riceve una simulazione: la stessa richiesta che sarebbe andata a Claude. */
export interface RichiestaSimulata {
  compito: Compito;
  sistema: string;
  /** tutto il testo del messaggio, unito */
  testo: string;
  contenuto: Anthropic.ContentBlockParam[];
  schema: Record<string, unknown>;
  /** i dati passati in simulazione.dati (per esempio il Quadro del Consulente) */
  dati?: unknown;
  ricercaWeb?: { maxUsi: number };
  /** true se nel contenuto c'è un'immagine o un documento */
  conAllegato: boolean;
}

export type Simulatore = (r: RichiestaSimulata) => unknown;

const REGISTRO = new Map<string, Simulatore>();

/** Registra la risposta simulata per una chiave (es. 'consulente.proponi'). Una seconda registrazione sostituisce la prima. */
export function registraSimulazione(chiave: string, fn: Simulatore): void {
  REGISTRO.set(chiave, fn);
}

/** La simulazione registrata per una chiave (per i test). */
export function simulazione(chiave: string): Simulatore | undefined {
  return REGISTRO.get(chiave);
}

/** Claude simulato è attivo? Senza chiave sempre; con la chiave finché l'utente non lo spegne esplicitamente (claudeSimulato === false). */
export function simulatoAttivo(imp: { chiave?: string; claudeSimulato?: boolean }): boolean {
  if (!imp.chiave) return true;
  return imp.claudeSimulato !== false;
}

/** Si può chiedere qualcosa a Claude (vero o simulato)? Da usare al posto di "c'è la chiave?" nelle schermate. */
export function claudeDisponibile(imp: { chiave?: string; claudeSimulato?: boolean }): boolean {
  return !!imp.chiave || simulatoAttivo(imp);
}

// stato per l'interfaccia: main.tsx lo aggiorna a ogni cambio delle impostazioni, il contenitore dell'assistente lo legge
let modo = true;
export function impostaModoSimulato(attivo: boolean): void { modo = attivo; }
/** true se le risposte di Claude in questo momento sono simulate (per l'etichetta "simulato"). */
export function modoSimulato(): boolean { return modo; }

let caricati: Promise<unknown> | null = null;
function caricaSimulazioni(): Promise<unknown> {
  caricati ??= Promise.all(Object.values(import.meta.glob('./simulazioni/*.ts')).map((f) => f()));
  return caricati;
}

/** Attesa realistica tra 0,6 e 1,5 secondi (le prove possono accorciarla con localStorage 'simulato-attesa' = millisecondi). */
function attesa(): Promise<void> {
  const fissa = Number(globalThis.localStorage?.getItem('simulato-attesa'));
  const ms = Number.isFinite(fissa) && fissa >= 0 && globalThis.localStorage?.getItem('simulato-attesa') !== null ? fissa : 600 + Math.random() * 900;
  return new Promise((r) => setTimeout(r, ms));
}

/** Risponde come Claude, senza chiamarlo. Usata solo da chiediJSON. */
export async function rispostaSimulata<T>(o: {
  compito: Compito; sistema: string; contenuto: Anthropic.ContentBlockParam[]; schema: Record<string, unknown>;
  ricercaWeb?: { maxUsi: number }; simulazione?: { chiave: string; dati?: unknown };
}): Promise<T> {
  await caricaSimulazioni();
  const chiave = o.simulazione?.chiave ?? o.compito;
  const fn = REGISTRO.get(chiave);
  if (!fn) throw new ErroreAI('altro', `Claude simulato non ha una risposta registrata per "${chiave}". Disattivate Claude simulato in Impostazioni per usare Claude vero.`);
  await attesa();
  const r: RichiestaSimulata = {
    compito: o.compito, sistema: o.sistema, contenuto: o.contenuto, schema: o.schema, dati: o.simulazione?.dati, ricercaWeb: o.ricercaWeb,
    testo: o.contenuto.map((b) => (b.type === 'text' ? b.text : '')).join('\n'),
    conAllegato: o.contenuto.some((b) => b.type === 'image' || b.type === 'document'),
  };
  // passa da JSON come una risposta vera: niente oggetti condivisi con chi l'ha registrata
  return JSON.parse(JSON.stringify(fn(r))) as T;
}

/** Fonti simulate per la ricerca web: siti veri e generici, con la data di oggi. Le risposte vere avranno le loro. */
export function fontiSimulate(argomento: string): { titolo: string; url: string; data: string }[] {
  const oggi = new Date().toISOString().slice(0, 10);
  return [
    { titolo: `${argomento} · Budapest Info (simulato)`, url: 'https://www.budapestinfo.hu/', data: oggi },
    { titolo: `${argomento} · Google Maps (simulato)`, url: 'https://www.google.com/maps', data: oggi },
  ];
}
