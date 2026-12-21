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
  /** diario d'uso spento (fetta 5): predefinito acceso, dichiarato in Impostazioni */
  diarioSpento?: boolean;
}

export const PREDEFINITE: Impostazioni = {
  tema: 'auto',
  livello: 'bilanciato',
  tettoMeseDollari: 20,
  tettoGiornoEuro: 1,
  cambio: { ftPerEuro: 390, data: '2026-12-14', fonte: 'valore di esempio, da aggiornare' },
};

export const ANTEPRIMA_CERCA = import.meta.env.MODE === 'cerca-prova';
export const UFFICIALE = import.meta.env.MODE === 'completa-ufficiale';
export const ANTEPRIMA_COMPLETA = import.meta.env.MODE === 'completa-prova' || UFFICIALE;
const NOME = ANTEPRIMA_CERCA ? 'viaggio-prova-cerca' : ANTEPRIMA_COMPLETA ? 'viaggio-prova-completa' : 'viaggio';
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
  }).then(async (d) => { if (ANTEPRIMA_CERCA) await preparaCopiaCerca(d); return d; });
  return db;
}

// La prova legge una copia dei soli dati utili a Cerca, nello stesso browser.
async function preparaCopiaCerca(d: IDBPDatabase) {
  if (await d.get('memoria', 'prova-cerca-pronta')) return;
  const originale = await openDB('viaggio', undefined, { upgrade(_db, _old, _new, tx) { void tx.done.catch(() => {}); tx.abort(); } }).catch(() => null);
  const leggi = (s: string, k: string) => originale?.objectStoreNames.contains(s) ? originale.get(s, k) : Promise.resolve(undefined);
  const imp = await leggi('impostazioni', 'principali') as Impostazioni | undefined;
  const v = await leggi('viaggio', 'corrente') as Viaggio | undefined;
  const piano = await leggi('piano', 'corrente');
  const luoghi = originale?.objectStoreNames.contains('luoghi') ? await originale.getAll('luoghi') : [];
  originale?.close();
  const oggi = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date());
  const demo: Viaggio = { id: 'prova-cerca', destinazione: 'budapest', dal: oggi, al: oggi, persone: 2, chi: 'due',
    alloggio: { nome: 'Zona József körút (prova)', lat: 47.4871, lng: 19.0703, confermata: true },
    stato: 'pronto', creato: oggi };
  const copia: Viaggio = v ? { id: demo.id, destinazione: v.destinazione, dal: v.dal, al: v.al,
    persone: v.persone, chi: v.chi, alloggio: v.alloggio && {
      lat: v.alloggio.lat, lng: v.alloggio.lng, zona: v.alloggio.zona, confermata: v.alloggio.confermata,
    }, stato: 'pronto', creato: oggi } : demo;
  const tx = d.transaction(['memoria', 'impostazioni', 'viaggio', 'piano', 'luoghi'], 'readwrite');
  if (await tx.objectStore('memoria').get('prova-cerca-pronta')) { await tx.done; return; }
  await Promise.all([
    tx.objectStore('impostazioni').put({ ...PREDEFINITE, tema: imp?.tema ?? 'auto',
      cambio: imp?.cambio ?? PREDEFINITE.cambio, chiaveGoogle: imp?.chiaveGoogle,
      claudeSimulato: true, diarioSpento: true }, 'principali'),
    tx.objectStore('viaggio').put(copia, 'corrente'),
    ...(piano ? [tx.objectStore('piano').put(piano, 'corrente')] : []),
    ...luoghi.map((l) => tx.objectStore('luoghi').put(l)),
    tx.objectStore('memoria').put(true, 'prova-cerca-pronta'),
    tx.done,
  ]);
}

/** Solo dopo aver toccato il pulsante nell’anteprima; non cambia il database originale. */
export async function copiaChiaveClaudePerProva(): Promise<Pick<Impostazioni, 'chiave' | 'chiaveEsito'> | null> {
  if (!ANTEPRIMA_CERCA && !ANTEPRIMA_COMPLETA) return null;
  const originale = await openDB('viaggio', undefined, { upgrade(_db, _old, _new, tx) { void tx.done.catch(() => {}); tx.abort(); } }).catch(() => null);
  if (!originale) return null;
  try {
    const imp = originale.objectStoreNames.contains('impostazioni') ? await originale.get('impostazioni', 'principali') as Impostazioni | undefined : undefined;
    return imp?.chiave ? { chiave: imp.chiave, chiaveEsito: imp.chiaveEsito } : null;
  } finally { originale.close(); }
}

// Copia locale esplicita, senza allegati, collegamenti tra telefoni o chiavi.
export async function copiaViaggioPerProva(): Promise<'copiato' | 'assente' | 'presente'> {
  if (!ANTEPRIMA_COMPLETA) return 'assente';
  const d = await apri();
  if (await d.get('viaggio', 'corrente')) return 'presente';
  const originale = await openDB('viaggio', undefined, { upgrade(_db, _old, _new, tx) { void tx.done.catch(() => {}); tx.abort(); } }).catch(() => null);
  if (!originale) return 'assente';
  const collezioni = ['prenotazioni', 'tratte', 'luoghi', 'idee'] as const;
  const memorie = ['chiarimento', 'risposte', 'criteri', 'risposte-piano', 'fuori'] as const;
  try {
    const negozi = ['viaggio', 'piano', 'memoria', ...collezioni] as const;
    const esistenti = negozi.filter((s) => originale.objectStoreNames.contains(s));
    if (!esistenti.includes('viaggio')) return 'assente';
    const lettura = originale.transaction(esistenti, 'readonly');
    const singolo = (s: 'viaggio' | 'piano' | 'memoria', k: string) => esistenti.includes(s) ? lettura.objectStore(s).get(k) : Promise.resolve(undefined);
    const [viaggio, piano, liste, memoria] = await Promise.all([
      singolo('viaggio', 'corrente'), singolo('piano', 'corrente'),
      Promise.all(collezioni.map(async (s) => [s, esistenti.includes(s) ? await lettura.objectStore(s).getAll() : []] as const)),
      Promise.all(memorie.map(async (k) => [k, await singolo('memoria', k)] as const)),
    ]);
    await lettura.done;
    if (!viaggio) return 'assente';
    const scrittura = d.transaction(negozi, 'readwrite');
    if (await scrittura.objectStore('viaggio').get('corrente')) { await scrittura.done; return 'presente'; }
    await Promise.all([
      scrittura.objectStore('viaggio').put(viaggio, 'corrente'),
      ...(piano ? [scrittura.objectStore('piano').put(piano, 'corrente')] : []),
      ...liste.flatMap(([s, valori]) => valori.map((v) => scrittura.objectStore(s).put(v))),
      ...memoria.filter(([, v]) => v !== undefined).map(([k, v]) => scrittura.objectStore('memoria').put(v, k)),
      scrittura.done,
    ]);
    return 'copiato';
  } finally { originale.close(); }
}

export async function copiaChiaveGooglePerProva(): Promise<string | null> {
  if (!ANTEPRIMA_COMPLETA) return null;
  const originale = await openDB('viaggio', undefined, { upgrade(_db, _old, _new, tx) { void tx.done.catch(() => {}); tx.abort(); } }).catch(() => null);
  if (!originale) return null;
  try {
    const imp = originale.objectStoreNames.contains('impostazioni') ? await originale.get('impostazioni', 'principali') as Impostazioni | undefined : undefined;
    return imp?.chiaveGoogle ?? null;
  } finally { originale.close(); }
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
import { conAlloggioConfermato } from '../motore/catena';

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
  trasferimento?: { andata?: string; ritorno?: string; google?: Record<string, { minuti: number; dettaglio: string }>; /** posizione dell'alloggio per cui valgono i tempi di Google */ googlePer?: string };
  stato: 'bozza' | 'pronto';
  creato: string;
}

export async function leggiViaggio(): Promise<Viaggio | null> {
  const v = (await (await apri()).get('viaggio', 'corrente')) as Viaggio | undefined;
  return v ? conAlloggioConfermato(v) : null; // viaggi della versione di prima: alloggio con posizione = confermato
}
export async function salvaViaggio(v: Viaggio): Promise<void> {
  await (await apri()).put('viaggio', v, 'corrente');
  segnala('viaggio', 'corrente');
}
export async function leggiPrenotazioni(): Promise<Prenotazione[]> {
  return (await (await apri()).getAll('prenotazioni')) as Prenotazione[];
}
export async function salvaPrenotazione(p: Prenotazione): Promise<void> {
  await (await apri()).put('prenotazioni', p);
  segnala('prenotazioni', p.id);
}
export async function togliPrenotazione(id: string): Promise<void> {
  await (await apri()).delete('prenotazioni', id);
  segnala('prenotazioni', id);
}
export async function leggiTratte(): Promise<Tratta[]> {
  return (await (await apri()).getAll('tratte')) as Tratta[];
}
export async function salvaTratta(t: Tratta): Promise<void> {
  await (await apri()).put('tratte', t);
  segnala('tratte', t.id);
}
export async function togliTratta(id: string): Promise<void> {
  await (await apri()).delete('tratte', id);
  segnala('tratte', id);
}
/** Cancella il viaggio con tutto ciò che gli appartiene (le impostazioni restano). */
export async function eliminaViaggio(): Promise<void> {
  const d = await apri();
  const negozi = ['viaggio', 'prenotazioni', 'tratte', 'luoghi', 'idee', 'piano', 'modifiche', 'memoria', 'foto'] as const;
  const tx = d.transaction([...negozi], 'readwrite');
  await Promise.all([...negozi.map((n) => tx.objectStore(n).clear()), tx.done]);
  segnala('*', '*');
}

// ---- Prepara (fetta 2) ----
import type { Luogo, Idea, Piano } from '../motore/piano';

export interface Modifica { quando: string; testo: string; da: 'voi' | 'consulente' }

export async function leggiLuoghi(): Promise<Luogo[]> {
  return (await (await apri()).getAll('luoghi')) as Luogo[];
}
export async function salvaLuogo(l: Luogo): Promise<void> {
  await (await apri()).put('luoghi', l);
  segnala('luoghi', l.id);
}
export async function leggiIdee(): Promise<Idea[]> {
  return (await (await apri()).getAll('idee')) as Idea[];
}
export async function salvaIdea(i: Idea): Promise<void> {
  await (await apri()).put('idee', i);
  segnala('idee', i.id);
}
export async function togliIdea(id: string): Promise<void> {
  await (await apri()).delete('idee', id);
  segnala('idee', id);
}
export async function leggiPiano(): Promise<Piano | null> {
  return ((await (await apri()).get('piano', 'corrente')) as Piano | undefined) ?? null;
}
/** Il piano si salva solo insieme alla riga dello storico: ogni modifica ha la sua ora e il suo perché. */
export async function salvaPiano(p: Piano, m: Omit<Modifica, 'quando'>, base?: Piano, luogo?: Luogo): Promise<void> {
  const d = await apri();
  const tx = d.transaction(['piano', 'modifiche', 'luoghi'], 'readwrite');
  const prima = await tx.objectStore('piano').get('corrente') as Piano | undefined;
  if (base && JSON.stringify(base) !== JSON.stringify(prima)) {
    await tx.done;
    throw new Error('Il piano è cambiato nel frattempo. Richiedete una nuova anteprima.');
  }
  if (prima) p = { ...p, confermati: [...new Set(p.confermati)].filter(data =>
    JSON.stringify(prima.giorni.find(g => g.data === data)) === JSON.stringify(p.giorni.find(g => g.data === data)) &&
    JSON.stringify(prima.criteri) === JSON.stringify(p.criteri)) };
  const quando = new Date().toISOString();
  const [, n] = await Promise.all([tx.objectStore('piano').put({ ...p, aggiornato: quando }, 'corrente'), tx.objectStore('modifiche').add({ ...m, quando }), ...(luogo ? [tx.objectStore('luoghi').put(luogo)] : []), tx.done]);
  segnala('piano', 'corrente');
  segnala('modifiche', String(n));
  if (luogo) segnala('luoghi', luogo.id);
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
  segnala('memoria', chiave);
}
export async function leggiFoto(id: string): Promise<Blob | null> {
  return ((await (await apri()).get('foto', id)) as Blob | undefined) ?? null;
}
export async function salvaFoto(id: string, b: Blob): Promise<void> {
  await (await apri()).put('foto', b, id);
  segnala('foto', id);
}
/** Immagini di un documento (carte d'imbarco, biglietti): "doc:<id>", poi "doc:<id>:2", "doc:<id>:3"… */
const chiaveDoc = (id: string, n: number) => (n === 1 ? `doc:${id}` : `doc:${id}:${n}`);
export async function leggiImmagini(id: string): Promise<Blob[]> {
  const out: Blob[] = [];
  for (let n = 1; n <= 8; n++) { const b = await leggiFoto(chiaveDoc(id, n)); if (!b) break; out.push(b); }
  return out;
}
export async function aggiungiImmagini(id: string, nuove: Blob[]): Promise<void> {
  const gia = (await leggiImmagini(id)).length;
  for (const [k, b] of nuove.slice(0, 8 - gia).entries()) await salvaFoto(chiaveDoc(id, gia + k + 1), b);
}

// ---- Due telefoni (fetta 5) ----
// Ogni scrittura qui sopra "segnala" cosa è cambiato. Chi sincronizza (servizi/insieme.ts) decide se è un dato
// COMUNE (va all'altro telefono, cifrato) o DEL TELEFONO (non esce mai). Le impostazioni non si segnalano mai:
// chiavi di Claude e Google, tema e servizio restano su questo telefono.
type Osservatore = (negozio: string, chiave: string) => void;
let osservatore: Osservatore | null = null;
export function osservaScritture(f: Osservatore | null): void { osservatore = f; }
function segnala(negozio: string, chiave: string): void { try { osservatore?.(negozio, chiave); } catch { /* chi osserva non blocca il salvataggio */ } }

/** Legge un dato grezzo (per preparare un cambio). */
export async function leggiGrezzo(negozio: string, chiave: string): Promise<unknown> {
  const d = await apri();
  const k = negozio === 'modifiche' ? Number(chiave) : chiave;
  return d.get(negozio, k);
}
/** Tutte le coppie chiave/valore di un archivio (per la copia iniziale del viaggio). */
export async function leggiTutto(negozio: string): Promise<[string, unknown][]> {
  const d = await apri();
  const tx = d.transaction(negozio);
  const out: [string, unknown][] = [];
  for (let c = await tx.store.openCursor(); c; c = await c.continue()) out.push([String(c.key), c.value]);
  return out;
}
/** Scrive un dato arrivato dall'altro telefono, SENZA segnalarlo (non deve ripartire). valore null = togli. */
export async function scriviRemoto(negozio: string, chiave: string, valore: unknown): Promise<void> {
  const d = await apri();
  if (negozio === 'modifiche') { if (valore) await d.add('modifiche', valore); return; }
  const conChiaveInterna = ['prenotazioni', 'tratte', 'luoghi', 'idee'].includes(negozio);
  if (valore === null || valore === undefined) await d.delete(negozio, chiave);
  else if (conChiaveInterna) await d.put(negozio, valore);
  else await d.put(negozio, valore, chiave);
}
/** Svuota gli archivi del viaggio senza segnalarlo (prima di ricevere la copia completa dall'altro telefono). */
export async function svuotaViaggioRemoto(): Promise<void> {
  const d = await apri();
  const negozi = ['viaggio', 'prenotazioni', 'tratte', 'luoghi', 'idee', 'piano', 'modifiche'] as const;
  const tx = d.transaction([...negozi], 'readwrite');
  await Promise.all([...negozi.map((n) => tx.objectStore(n).clear()), tx.done]);
}
/** Dati di questo telefono che non sono impostazioni (collegamento, stato della sincronizzazione, diario d'uso). */
export async function leggiLocale<T>(chiave: string): Promise<T | null> {
  return ((await (await apri()).get('impostazioni', `locale:${chiave}`)) as T | undefined) ?? null;
}
export async function salvaLocale<T>(chiave: string, valore: T | null): Promise<void> {
  const d = await apri();
  if (valore === null) await d.delete('impostazioni', `locale:${chiave}`);
  else await d.put('impostazioni', valore, `locale:${chiave}`);
}
