// Diario d'uso (fetta 5): cosa succede nell'app su QUESTO telefono, per capire dove si inciampa.
// Eventi anonimi: quale schermata si apre, quale azione, quale errore. Niente testi scritti, niente luoghi,
// niente chiavi. Resta in IndexedDB su questo telefono; si consulta, si esporta e si spegne in Impostazioni.
import { leggiLocale, salvaLocale } from '../dati/db';

export interface EventoDiario { quando: string; tipo: 'schermata' | 'azione' | 'errore'; nome: string }
const MAX = 400;
let acceso = true;
let attesa: Promise<unknown> = Promise.resolve();

export function impostaDiario(a: boolean): void { acceso = a; }
export function diarioAcceso(): boolean { return acceso; }

/** La schermata, senza dati: "#/adesso/2026-12-16/0930" → "adesso", "#/prepara/giorno/2026-12-17" → "prepara/giorno". */
export function nomeSchermata(hash: string): string {
  const parti = hash.replace(/^#\/?/, '').split('/').filter((x) => x && !/\d/.test(x) && !x.includes('=') && x.length < 24);
  return parti.slice(0, 2).join('/') || 'adesso';
}

export function registraEvento(tipo: EventoDiario['tipo'], nome: string): void {
  if (!acceso) return;
  const e: EventoDiario = { quando: new Date().toISOString(), tipo, nome: nome.slice(0, 80) };
  attesa = attesa.then(async () => {
    const l = (await leggiLocale<EventoDiario[]>('diario')) ?? [];
    l.push(e);
    await salvaLocale('diario', l.slice(-MAX));
  }).catch(() => {});
}

export async function leggiDiario(): Promise<EventoDiario[]> { await attesa; return (await leggiLocale<EventoDiario[]>('diario')) ?? []; }
export async function svuotaDiario(): Promise<void> { await attesa; await salvaLocale('diario', null); }

/** File JSON da scaricare (per mandarlo a chi sviluppa, se lo volete). */
export async function esportaDiario(): Promise<Blob> {
  const l = await leggiDiario();
  return new Blob([JSON.stringify({ app: 'Viaggio', esportato: new Date().toISOString(), eventi: l }, null, 1)], { type: 'application/json' });
}
