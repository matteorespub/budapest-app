// Catena dalla porta di casa all'alloggio e ritorno. Orari e margini li calcola il codice.
import { istante } from './date';

export type Mezzo = 'piedi' | 'auto' | 'treno' | 'bus' | 'metro' | 'tram' | 'taxi' | 'transfer' | 'aereo';

export interface Tratta {
  id: string;
  verso: 'andata' | 'ritorno';
  mezzo: Mezzo;
  da: string;
  a: string;
  partenza: string; // ISO assoluto
  arrivo: string;   // ISO assoluto
  fisso: boolean;   // true se viene da una prenotazione (volo, treno)
  note?: string;
  prezzo?: { importo: number; valuta: string; per: 'testa' | 'tutto' };
  fusi?: [string, string]; // fuso della partenza e dell'arrivo, per mostrare le ore locali
}

export interface Problema { tratta: string; tipo: 'margine' | 'ordine' | 'sovrapposizione'; testo: string }

/** Margini minimi prima di un volo e dopo l'atterraggio (minuti). Voli dentro l'area Schengen. */
export const MARGINE = { arrivoInAeroporto: 120, uscitaDopoAtterraggio: 30, cambioMezzo: 10 };

/** Controlla la catena: ogni tratta parte dopo che la precedente è arrivata, con i margini giusti. */
export function controllaCatena(tratte: Tratta[]): Problema[] {
  const problemi: Problema[] = [];
  for (const verso of ['andata', 'ritorno'] as const) {
    const c = tratte.filter((t) => t.verso === verso).sort((a, b) => a.partenza.localeCompare(b.partenza));
    for (const t of c) {
      if (new Date(t.arrivo) <= new Date(t.partenza)) problemi.push({ tratta: t.id, tipo: 'ordine', testo: `${t.da} › ${t.a}: l'arrivo è prima della partenza.` });
    }
    for (let i = 1; i < c.length; i++) {
      const prima = c[i - 1], dopo = c[i];
      const pausa = (new Date(dopo.partenza).getTime() - new Date(prima.arrivo).getTime()) / 60000;
      let serve = MARGINE.cambioMezzo;
      if (dopo.mezzo === 'aereo') serve = MARGINE.arrivoInAeroporto;
      else if (prima.mezzo === 'aereo') serve = MARGINE.uscitaDopoAtterraggio;
      if (pausa < 0) problemi.push({ tratta: dopo.id, tipo: 'sovrapposizione', testo: `${dopo.da} › ${dopo.a} parte prima che finisca la tratta precedente.` });
      else if (pausa < serve) {
        const cosa = dopo.mezzo === 'aereo' ? 'in aeroporto prima del volo' : prima.mezzo === 'aereo' ? "per uscire dall'aeroporto" : 'per il cambio';
        problemi.push({ tratta: dopo.id, tipo: 'margine', testo: `Solo ${Math.round(pausa)} minuti ${cosa}: ne servono almeno ${serve}.` });
      }
    }
  }
  return problemi;
}

export interface OpzioneTrasferimento {
  id: string; nome: string; mezzo: Mezzo; minuti: number; attesaMedia: number;
  prezzo: { importo: number; valuta: string; per: 'testa' | 'tutto' }; nota: string;
}

/** Aeroporto di Budapest -> centro. Stime da verificare prima di partire (fonte: siti BKK e Főtaxi, controllo del 14 dic 2026). */
export const TRASFERIMENTI_BUD: OpzioneTrasferimento[] = [
  { id: 'bus100e', nome: 'Bus 100E', mezzo: 'bus', minuti: 40, attesaMedia: 10, prezzo: { importo: 2500, valuta: 'HUF', per: 'testa' }, nota: 'Diretto per il centro (Deák Ferenc tér). Biglietto apposito, non vale il normale.' },
  { id: 'taxi', nome: 'Taxi ufficiale', mezzo: 'taxi', minuti: 30, attesaMedia: 5, prezzo: { importo: 12000, valuta: 'HUF', per: 'tutto' }, nota: "Banco Főtaxi all'uscita, tariffa a zone." },
  { id: 'transfer', nome: 'Transfer prenotato', mezzo: 'transfer', minuti: 30, attesaMedia: 0, prezzo: { importo: 30, valuta: 'EUR', per: 'tutto' }, nota: "Autista all'uscita con il vostro nome. Da prenotare prima." },
];

/** Tratta dall'aeroporto all'alloggio dopo l'atterraggio. */
export function trattaArrivo(atterraggio: Date, o: OpzioneTrasferimento, aeroporto: string, alloggio: string, id = 'arrivo-trasf', fuso?: string): Tratta {
  const parte = new Date(atterraggio.getTime() + (MARGINE.uscitaDopoAtterraggio + o.attesaMedia) * 60000);
  return { id, verso: 'andata', mezzo: o.mezzo, da: aeroporto, a: alloggio, partenza: parte.toISOString(), arrivo: new Date(parte.getTime() + o.minuti * 60000).toISOString(), fisso: false, note: o.nome, prezzo: o.prezzo, ...(fuso ? { fusi: [fuso, fuso] as [string, string] } : {}) };
}

/** Tratta dall'alloggio all'aeroporto, calcolata a ritroso dall'orario del volo. */
export function trattaPartenza(decollo: Date, o: OpzioneTrasferimento, alloggio: string, aeroporto: string, id = 'ritorno-trasf', fuso?: string): Tratta {
  const arriva = new Date(decollo.getTime() - MARGINE.arrivoInAeroporto * 60000);
  const parte = new Date(arriva.getTime() - (o.minuti + o.attesaMedia) * 60000);
  return { id, verso: 'ritorno', mezzo: o.mezzo, da: alloggio, a: aeroporto, partenza: parte.toISOString(), arrivo: arriva.toISOString(), fisso: false, note: o.nome, prezzo: o.prezzo, ...(fuso ? { fusi: [fuso, fuso] as [string, string] } : {}) };
}

export { istante };
