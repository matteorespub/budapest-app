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
  chiaveGoogle?: string; // classe "mai": serve per luoghi e percorsi, non va all'AI
  chiaveGoogleEsito?: { esito: EsitoChiave; quando: string };
  tettoMeseDollari: number;
  /** tetto di spesa giornaliero con Claude, in euro: prima di superarlo l'app si ferma e avvisa */
  tettoGiornoEuro: number;
  /** Claude simulato (risposte registrate, gratis). Se non è mai stato scelto: attivo finché non c'è una chiave. */
  claudeSimulato?: boolean;
  cambio: Cambio;
  /** indirizzo del servizio in rete (Cloudflare), scritto in Impostazioni (fetta 3); il collegamento lo usa la fetta 5 */
  servizioUrl?: string;
}

export const PREDEFINITE: Impostazioni = {
  tema: 'auto',
  livello: 'bilanciato',
  tettoMeseDollari: 20,
  tettoGiornoEuro: 1,
  cambio: { ftPerEuro: 390, data: '2026-12-14', fonte: 'valore di esempio, da aggiornare' },
};

const NOME = 'viaggio';
const VERSIONE = 3;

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
      // versione 3 (fetta 2): parco dei luoghi, idee, piano, storico delle modifiche, memoria dei servizi, foto
      if (vecchia < 3) {
        d.createObjectStore('luoghi', { keyPath: 'id' });
        d.createObjectStore('idee', { keyPath: 'id' });
        d.createObjectStore('piano');
        d.createObjectStore('modifiche', { autoIncrement: true });
        d.createObjectStore('memoria');
        d.createObjectStore('foto');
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
  /** chi viaggia (fetta 1 rifatta): solo, due, famiglia, amici; e come chiamarvi (facoltativo) */
  chi?: 'solo' | 'due' | 'fam' | 'amici';
  nomi?: string;
  /** indirizzo: classe "mai" per l'AI (all'AI va solo la zona). posizione: da dove è stata presa; confermata sulla mappa */
  alloggio?: { nome?: string; indirizzo?: string; lat?: number; lng?: number; zona?: string; posizione?: 'link' | 'google' | 'mappe' | 'via' ; confermata?: boolean };
  trasferimento?: { andata?: string; ritorno?: string; google?: Record<string, { minuti: number; dettaglio: string }> };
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
/** Cancella il viaggio con tutto ciò che gli appartiene (le impostazioni restano). */
export async function eliminaViaggio(): Promise<void> {
  const d = await apri();
  const negozi = ['viaggio', 'prenotazioni', 'tratte', 'luoghi', 'idee', 'piano', 'modifiche', 'memoria', 'foto'] as const;
  const tx = d.transaction([...negozi], 'readwrite');
  await Promise.all([...negozi.map((n) => tx.objectStore(n).clear()), tx.done]);
}

// ---- Prepara (fetta 2) ----
import type { Luogo, Idea, Piano } from '../motore/piano';

export interface Modifica { quando: string; testo: string; da: 'voi' | 'consulente' }

export async function leggiLuoghi(): Promise<Luogo[]> {
  return (await (await apri()).getAll('luoghi')) as Luogo[];
}
export async function salvaLuogo(l: Luogo): Promise<void> {
  await (await apri()).put('luoghi', l);
}
export async function leggiIdee(): Promise<Idea[]> {
  return (await (await apri()).getAll('idee')) as Idea[];
}
export async function salvaIdea(i: Idea): Promise<void> {
  await (await apri()).put('idee', i);
}
export async function togliIdea(id: string): Promise<void> {
  await (await apri()).delete('idee', id);
}
export async function leggiPiano(): Promise<Piano | null> {
  return ((await (await apri()).get('piano', 'corrente')) as Piano | undefined) ?? null;
}
/** Il piano si salva solo insieme alla riga dello storico: ogni modifica ha la sua ora e il suo perché. */
export async function salvaPiano(p: Piano, m: Omit<Modifica, 'quando'>): Promise<void> {
  const d = await apri();
  const tx = d.transaction(['piano', 'modifiche'], 'readwrite');
  const quando = new Date().toISOString();
  await Promise.all([tx.objectStore('piano').put({ ...p, aggiornato: quando }, 'corrente'), tx.objectStore('modifiche').add({ ...m, quando }), tx.done]);
}
export async function leggiModifiche(): Promise<Modifica[]> {
  return (await (await apri()).getAll('modifiche')) as Modifica[];
}
/** Memoria dei servizi (percorsi, meteo, ricerche): valore e momento in cui è stato preso. */
export async function ricorda<T>(chiave: string): Promise<{ valore: T; quando: string } | null> {
  return ((await (await apri()).get('memoria', chiave)) as { valore: T; quando: string } | undefined) ?? null;
}
export async function memorizza<T>(chiave: string, valore: T): Promise<void> {
  await (await apri()).put('memoria', { valore, quando: new Date().toISOString() }, chiave);
}
export async function leggiFoto(id: string): Promise<Blob | null> {
  return ((await (await apri()).get('foto', id)) as Blob | undefined) ?? null;
}
export async function salvaFoto(id: string, b: Blob): Promise<void> {
  await (await apri()).put('foto', b, id);
}
