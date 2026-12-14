// Dati locali nel database del browser (IndexedDB). Restano su questo telefono.
import { openDB, type IDBPDatabase } from 'idb';
import type { SceltaTema } from '../motore/tema';
import type { Livello } from '../motore/modelli';
import type { VoceSpesa } from '../motore/spesa';
import type { Cambio } from '../motore/valuta';

export type EsitoChiave = 'verificata' | 'non-valida' | 'senza-rete' | 'errore';

export interface Impostazioni {
  tema: SceltaTema;
  livello: Livello;
  chiave?: string; // classe "mai": non va all'AI come dato, non va nel repository
  chiaveEsito?: { esito: EsitoChiave; quando: string };
  tettoMeseDollari: number;
  cambio: Cambio;
}

export const PREDEFINITE: Impostazioni = {
  tema: 'auto',
  livello: 'bilanciato',
  tettoMeseDollari: 20,
  cambio: { ftPerEuro: 390, data: '2026-12-14', fonte: 'valore di esempio, da aggiornare' },
};

const NOME = 'viaggio';
const VERSIONE = 1;

let db: Promise<IDBPDatabase> | null = null;
function apri() {
  db ??= openDB(NOME, VERSIONE, {
    upgrade(d) {
      // versione 1: impostazioni e registro della spesa. Gli oggetti del viaggio arrivano dalla fetta 1.
      d.createObjectStore('impostazioni');
      d.createObjectStore('spese', { autoIncrement: true });
    },
  });
  return db;
}

export async function leggiImpostazioni(): Promise<Impostazioni> {
  const v = (await (await apri()).get('impostazioni', 'principali')) as Partial<Impostazioni> | undefined;
  return { ...PREDEFINITE, ...v };
}

export async function salvaImpostazioni(i: Impostazioni): Promise<void> {
  await (await apri()).put('impostazioni', i, 'principali');
}

export async function registraSpesa(v: VoceSpesa): Promise<void> {
  await (await apri()).add('spese', v);
}

export async function leggiSpese(): Promise<VoceSpesa[]> {
  return (await (await apri()).getAll('spese')) as VoceSpesa[];
}
