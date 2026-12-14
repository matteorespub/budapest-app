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
const VERSIONE = 2;

let db: Promise<IDBPDatabase> | null = null;
function apri() {
  db ??= openDB(NOME, VERSIONE, {
    upgrade(d, vecchia) {
      // versione 1 (fetta 0): impostazioni e registro della spesa
      if (vecchia < 1) {
        d.createObjectStore('impostazioni');
        d.createObjectStore('spese', { autoIncrement: true });
      }
      // versione 2 (fetta 1): il viaggio, le prenotazioni e le tratte
      if (vecchia < 2) {
        d.createObjectStore('viaggio');
        d.createObjectStore('prenotazioni', { keyPath: 'id' });
        d.createObjectStore('tratte', { keyPath: 'id' });
      }
    },
    // un'altra scheda aperta con la versione vecchia blocca l'aggiornamento: lo diciamo invece di restare bianchi
    blocked() { document.dispatchEvent(new CustomEvent('db-bloccato')); },
    // se invece siamo noi la versione vecchia, ci chiudiamo e ricarichiamo
    blocking(_v, _n, e) { (e.target as IDBDatabase).close(); location.reload(); },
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

// ---- Viaggio (fetta 1) ----
import type { Prenotazione } from '../motore/prenotazioni';
import type { Tratta } from '../motore/logistica';

export interface Viaggio {
  id: string;
  destinazione: string; // id in motore/destinazioni
  dal: string; al: string;
  persone: number;
  alloggio?: { nome?: string; indirizzo?: string; lat?: number; lng?: number };
  trasferimento?: { andata?: string; ritorno?: string };
  stato: 'bozza' | 'pronto';
  creato: string;
}

export async function leggiViaggio(): Promise<Viaggio | null> {
  return ((await (await apri()).get('viaggio', 'corrente')) as Viaggio | undefined) ?? null;
}
export async function salvaViaggio(v: Viaggio): Promise<void> {
  await (await apri()).put('viaggio', v, 'corrente');
}
export async function leggiPrenotazioni(): Promise<Prenotazione[]> {
  return (await (await apri()).getAll('prenotazioni')) as Prenotazione[];
}
export async function salvaPrenotazione(p: Prenotazione): Promise<void> {
  await (await apri()).put('prenotazioni', p);
}
export async function togliPrenotazione(id: string): Promise<void> {
  await (await apri()).delete('prenotazioni', id);
}
export async function leggiTratte(): Promise<Tratta[]> {
  return (await (await apri()).getAll('tratte')) as Tratta[];
}
export async function salvaTratta(t: Tratta): Promise<void> {
  await (await apri()).put('tratte', t);
}
export async function togliTratta(id: string): Promise<void> {
  await (await apri()).delete('tratte', id);
}
/** Cancella il viaggio con prenotazioni e tratte (le impostazioni restano). */
export async function eliminaViaggio(): Promise<void> {
  const d = await apri();
  const tx = d.transaction(['viaggio', 'prenotazioni', 'tratte'], 'readwrite');
  await Promise.all([tx.objectStore('viaggio').clear(), tx.objectStore('prenotazioni').clear(), tx.objectStore('tratte').clear(), tx.done]);
}
