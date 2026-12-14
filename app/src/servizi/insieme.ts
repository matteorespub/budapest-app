// Due telefoni, un viaggio (fetta 5): il motore della sincronizzazione sul telefono.
// - Ogni salvataggio di un dato COMUNE entra in una coda e parte cifrato (rete.ts) appena c'è rete.
// - I cambi dell'altro telefono arrivano ogni 5 secondi (ascoltaCambi) e si applicano senza ripartire.
// - Se un cambio arrivato tocca una tappa cambiata anche qui e non ancora inviata, NON si applica:
//   diventa un conflitto, e l'app mostra "cosa cambia" prima di decidere.
// - Senza indirizzo del servizio o senza collegamento non succede nulla: tutto resta su questo telefono.
import {
  ascoltaCambi, inviaCambio, nuovoId, creaViaggioCondiviso, ErroreRete, riceviCambi,
  type Collegamento, type CambioRicevuto,
} from './rete';
import {
  osservaScritture, leggiGrezzo, leggiTutto, scriviRemoto, svuotaViaggioRemoto, leggiLocale, salvaLocale, leggiPiano,
  ricorda, leggiViaggio,
} from '../dati/db';
import { eComune, senzaSegreti, cambioPiano, riceviPiano, risolvi, NEGOZI_COMUNI, MEMORIA_COMUNE, type Conflitto, type DatiPiano } from '../motore/condiviso';
import { registraEvento } from './diario';
import type { Piano } from '../motore/piano';

export interface Telefono { id: string; nome: string }
/** Ciò che viaggia dentro un cambio cifrato. */
export type DatiCambio =
  | { n: '*'; tutto: Record<string, [string, unknown][]>; chi: string }
  | { n: 'piano'; piano: DatiPiano; chi: string }
  | { n: string; k: string; v: unknown; chi: string };

interface Stato {
  ultimo: number; // ultimo seq ricevuto e applicato
  coda: string[]; // dati cambiati qui e non ancora inviati ("negozio\u0001chiave")
  mieiSeq: Record<string, number>; // per dato (o giorno del piano): seq del mio ultimo invio
  comune: Piano | null; // l'ultima versione del piano comune ai due telefoni
  inviato?: string; ricevuto?: string; // ore dell'ultimo invio e dell'ultima ricezione
  conflitti: Conflitto[];
  altri: Record<string, string>; // id → nome degli altri telefoni visti
}

export type Situazione =
  | { tipo: 'locale' } // nessun servizio o nessun collegamento
  | { tipo: 'ok'; aggiornato?: string; inCoda: number }
  | { tipo: 'senza-rete'; inCoda: number }
  | { tipo: 'errore'; messaggio: string; inCoda: number };

const SEP = '\u0001';
const VUOTO: Stato = { ultimo: 0, coda: [], mieiSeq: {}, comune: null, conflitti: [], altri: {} };

let col: Collegamento | null = null;
let tel: Telefono | null = null;
let st: Stato = { ...VUOTO };
let ferma: (() => void) | null = null;
let situazione: Situazione = { tipo: 'locale' };
let timer: ReturnType<typeof setTimeout> | undefined;
let catena: Promise<unknown> = Promise.resolve(); // un lavoro alla volta: invio e ricezione non si accavallano

const inFila = <T>(f: () => Promise<T>): Promise<T> => { const p = catena.then(f, f); catena = p.catch(() => {}); return p; };
const avvisa = () => dispatchEvent(new CustomEvent('insieme-stato'));
const salvaStato = () => salvaLocale('insieme', st);

function imposta(s: Situazione) { situazione = s; avvisa(); }
export function leggiSituazione(): Situazione { return situazione; }
export function conflitti(): Conflitto[] { return st.conflitti; }
export function collegamento(): Collegamento | null { return col; }
export function questoTelefono(): Telefono | null { return tel; }
export function altriTelefoni(): string[] { return Object.values(st.altri); }
export function statoGrezzo(): Readonly<Stato> { return st; }

/** Nome predefinito del telefono, dal tipo di dispositivo (si può cambiare). */
function nomeDispositivo(): string {
  const ua = navigator.userAgent;
  return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Telefono Android' : 'Questo dispositivo';
}

export async function telefono(): Promise<Telefono> {
  if (tel) return tel;
  tel = await leggiLocale<Telefono>('telefono');
  if (!tel) { tel = { id: nuovoId(), nome: nomeDispositivo() }; await salvaLocale('telefono', tel); }
  return tel;
}
export async function rinominaTelefono(nome: string): Promise<void> {
  const t = await telefono();
  tel = { ...t, nome: nome.trim().slice(0, 40) || t.nome };
  await salvaLocale('telefono', tel);
  avvisa();
}

// ---------- avvio ----------

/** All'apertura dell'app: legge il collegamento e, se c'è, comincia ad ascoltare e a inviare. */
export async function avviaInsieme(): Promise<void> {
  await telefono();
  col = await leggiLocale<Collegamento>('collegamento');
  st = { ...VUOTO, ...(await leggiLocale<Stato>('insieme')) };
  osservaScritture(scrittura);
  addEventListener('online', () => programmaInvio(0));
  if (col) parti();
  else imposta({ tipo: 'locale' });
}

function parti() {
  ferma?.();
  imposta({ tipo: 'ok', aggiornato: st.ricevuto, inCoda: st.coda.length });
  ferma = ascoltaCambi<DatiCambio>(col!, {
    dopo: st.ultimo, telefono: tel!.id,
    quandoArrivano: (cambi, ultimo) => inFila(() => applica(cambi, ultimo)),
    quandoErrore: (e) => {
      if (e.tipo === 'senza-rete') imposta({ tipo: 'senza-rete', inCoda: st.coda.length });
      else imposta({ tipo: 'errore', messaggio: e.message, inCoda: st.coda.length });
    },
  });
  programmaInvio(0);
}

// ---------- invio ----------

function scrittura(negozio: string, chiave: string) {
  if (negozio === '*') { if (col) scollega(); return; } // "Elimina il viaggio da questo telefono": solo qui
  if (!col || !eComune(negozio, chiave)) return;
  const k = negozio + SEP + chiave;
  if (!st.coda.includes(k)) st.coda.push(k);
  salvaStato();
  programmaInvio(400);
}

function programmaInvio(ms: number) {
  if (!col) return;
  clearTimeout(timer);
  timer = setTimeout(() => { inFila(invia).catch(() => {}); }, ms);
}

let pianoLetto: Piano | null = null;
async function datiDi(n: string, k: string): Promise<DatiCambio | null> {
  const chi = tel!.nome;
  if (n === 'piano') {
    const p = await leggiPiano();
    if (!p) return null;
    pianoLetto = p;
    return { n, piano: cambioPiano(st.comune, p), chi };
  }
  if (n === 'memoria') return { n, k, v: ((await leggiGrezzo('memoria', k)) ?? null), chi };
  if (n === 'foto') {
    const b = (await leggiGrezzo('foto', k)) as Blob | undefined;
    if (!b) return { n, k, v: null, chi };
    if (b.size > 350_000) { registraEvento('errore', 'documento troppo grande per l\'altro telefono'); return null; }
    return { n, k, v: await inDataUrl(b), chi };
  }
  return { n, k, v: (await leggiGrezzo(n, k)) ?? null, chi };
}

async function invia(): Promise<void> {
  if (!col || !st.coda.length) { if (col && situazione.tipo !== 'errore') imposta({ tipo: 'ok', aggiornato: st.ricevuto ?? st.inviato, inCoda: 0 }); return; }
  if (!navigator.onLine) { imposta({ tipo: 'senza-rete', inCoda: st.coda.length }); return; }
  // prima si riceve ciò che è arrivato nel frattempo: così un cambio sulla stessa tappa si vede PRIMA di mandare il nostro
  try {
    const r = await riceviCambi<DatiCambio>(col, st.ultimo);
    await applica(r.cambi.filter((x) => x.telefono !== tel!.id), r.ultimo);
  } catch { /* senza rete: lo dirà l'invio */ }
  while (st.coda.length) {
    if (st.conflitti.length && st.coda.every((x) => x.startsWith('piano' + SEP))) break; // si aspetta la vostra decisione
    const k = st.coda.find((x) => !(st.conflitti.length && x.startsWith('piano' + SEP))) ?? st.coda[0];
    st.coda.splice(st.coda.indexOf(k), 1); // tolto subito: se nel frattempo cambia di nuovo, rientra in coda
    const [n, c] = k.split(SEP);
    const dati = await datiDi(n, c);
    try {
      if (dati) {
        const r = await inviaCambio(col, { id: nuovoId(), telefono: tel!.id, ora: new Date().toISOString(), dati: senzaSegreti(dati) });
        if (dati.n === 'piano' && 'piano' in dati) {
          for (const g of dati.piano.giorni) st.mieiSeq[`piano/${g.data}`] = r.seq;
          for (const d of dati.piano.via) st.mieiSeq[`piano/${d}`] = r.seq;
          st.comune = pianoLetto;
        } else st.mieiSeq[k] = r.seq;
      }
      st.inviato = new Date().toISOString();
      await salvaStato();
    } catch (e) {
      if (!st.coda.includes(k)) st.coda.unshift(k);
      await salvaStato();
      const err = e instanceof ErroreRete ? e : new ErroreRete('servizio', String(e));
      if (err.tipo === 'senza-rete') imposta({ tipo: 'senza-rete', inCoda: st.coda.length });
      else { imposta({ tipo: 'errore', messaggio: err.message, inCoda: st.coda.length }); registraEvento('errore', `invio: ${err.tipo}`); }
      programmaInvio(err.tipo === 'senza-rete' ? 10_000 : 30_000);
      return;
    }
  }
  registraEvento('azione', 'cambi inviati');
  imposta({ tipo: 'ok', aggiornato: st.inviato, inCoda: st.coda.length });
}

// ---------- ricezione ----------

async function applica(cambi: CambioRicevuto<DatiCambio>[], ultimo: number): Promise<void> {
  const toccati: string[] = [];
  let da = '';
  for (const c of cambi) {
    const d = c.dati;
    da = d.chi || 'l\'altro telefono';
    st.altri[c.telefono] = da;
    if (d.n === '*' && 'tutto' in d) {
      await svuotaViaggioRemoto();
      for (const [n, righe] of Object.entries(d.tutto)) for (const [k, v] of righe) await scriviRemoto(n, k, n === 'foto' ? await daDataUrl(v as string) : v);
      st.comune = await leggiPiano();
      toccati.push('tutto');
      continue;
    }
    if (d.n === 'piano' && 'piano' in d) {
      const r = riceviPiano({ comune: st.comune, locale: await leggiPiano(), arrivato: d.piano, seq: c.seq, mieiSeq: st.mieiSeq, da, ora: c.ora });
      await scriviRemoto('piano', 'corrente', r.locale);
      st.comune = r.comune;
      for (const x of r.conflitti) { st.conflitti = st.conflitti.filter((y) => y.data !== x.data); st.conflitti.push(x); }
      if (r.conflitti.length) registraEvento('azione', 'conflitto sulla stessa tappa');
      toccati.push('piano');
      continue;
    }
    if ('k' in d) {
      const k = d.n + SEP + d.k;
      if (!eComune(d.n, d.k)) continue; // un dato del telefono non deve arrivare: si ignora
      if (st.coda.includes(k) || (st.mieiSeq[k] ?? 0) > c.seq) continue; // il mio è più recente: vale il mio
      await scriviRemoto(d.n, d.k, d.n === 'foto' && typeof d.v === 'string' ? await daDataUrl(d.v) : d.v);
      toccati.push(d.n === 'memoria' ? d.k : d.n);
    }
  }
  st.ultimo = ultimo;
  if (cambi.length) st.ricevuto = new Date().toISOString();
  await salvaStato();
  if (toccati.length) {
    registraEvento('azione', 'cambi ricevuti');
    dispatchEvent(new CustomEvent('viaggio-aggiornato', { detail: { da, cosa: [...new Set(toccati)] } }));
  }
  imposta({ tipo: 'ok', aggiornato: st.ricevuto ?? st.inviato, inCoda: st.coda.length });
  if (st.coda.length) programmaInvio(0);
}

/** Decisione su un conflitto: tenere la versione arrivata o la vostra. La scelta riparte verso l'altro telefono. */
export async function decidiConflitto(data: string, scelta: 'mio' | 'loro'): Promise<void> {
  await inFila(async () => {
    const c = st.conflitti.find((x) => x.data === data);
    if (!c) return;
    const p = await leggiPiano();
    if (p) {
      const g = risolvi(c, scelta);
      p.giorni = p.giorni.filter((x) => x.data !== data);
      if (g) p.giorni.push(g);
      p.giorni.sort((a, b) => a.data.localeCompare(b.data));
      await scriviRemoto('piano', 'corrente', p);
      if (JSON.stringify(g) !== JSON.stringify(st.comune?.giorni.find((x) => x.data === data))) {
        const k = 'piano' + SEP + 'corrente';
        if (!st.coda.includes(k)) st.coda.push(k);
      }
    }
    st.conflitti = st.conflitti.filter((x) => x.data !== data);
    await salvaStato();
    registraEvento('azione', scelta === 'mio' ? 'conflitto: tenuta la nostra' : 'conflitto: tenuta la loro');
  });
  dispatchEvent(new CustomEvent('viaggio-aggiornato', { detail: { da: '', cosa: ['piano'] } }));
  avvisa();
  programmaInvio(0);
}

// ---------- collegare e scollegare ----------

/** Primo telefono: crea il viaggio condiviso e manda la copia completa (cifrata). */
export async function condividiViaggio(url: string): Promise<Collegamento> {
  await telefono();
  const c = await creaViaggioCondiviso(url);
  col = c;
  st = { ...VUOTO };
  await salvaLocale('collegamento', c);
  await inFila(async () => {
    const tutto: Record<string, [string, unknown][]> = {};
    for (const n of NEGOZI_COMUNI) tutto[n] = await leggiTutto(n);
    tutto.memoria = (await leggiTutto('memoria')).filter(([k]) => (MEMORIA_COMUNE as readonly string[]).includes(k));
    const r = await inviaCambio(c, { id: nuovoId(), telefono: tel!.id, ora: new Date().toISOString(), dati: senzaSegreti({ n: '*', tutto, chi: tel!.nome }) as DatiCambio });
    // i documenti uno per uno (possono essere grandi)
    for (const [k] of (await leggiTutto('foto')).filter(([k]) => eComune('foto', k))) st.coda.push('foto' + SEP + k);
    st.ultimo = 0; st.mieiSeq = {}; st.comune = await leggiPiano(); st.inviato = new Date().toISOString();
    void r;
    await salvaStato();
  });
  registraEvento('azione', 'viaggio condiviso creato');
  parti();
  return c;
}

/** Secondo telefono: entra nel viaggio dal QR. Scarica tutto, lo decifra e lo mette su questo telefono. */
export async function uniscitiAlViaggio(c: Collegamento): Promise<{ da: string; destinazione?: string; dal?: string; al?: string }> {
  await telefono();
  const prima = await riceviCambi<DatiCambio>(c, 0); // controllo: il servizio risponde e la chiave è giusta
  if (!prima.cambi.length && prima.illeggibili) throw new ErroreRete('dati-non-validi', 'Il codice non apre questo viaggio: chiedete all\'altro telefono di mostrarne uno nuovo.');
  if (!prima.cambi.some((x) => x.dati.n === '*')) throw new ErroreRete('non-trovato', 'Il viaggio condiviso è vuoto: sull\'altro telefono riaprite Telefoni collegati.');
  ferma?.();
  col = c;
  st = { ...VUOTO };
  await salvaLocale('collegamento', c);
  // si applica tutto, pagina per pagina, prima di tornare
  let dopo = 0;
  for (let giro = 0; giro < 50; giro++) {
    const r = giro === 0 ? prima : await riceviCambi<DatiCambio>(c, dopo);
    await inFila(() => applica(r.cambi.filter((x) => x.telefono !== tel!.id), r.ultimo));
    dopo = r.ultimo;
    if (!r.altri) break;
  }
  registraEvento('azione', 'unito a un viaggio');
  parti();
  const v = await leggiViaggio();
  const da = prima.cambi.find((x) => x.dati.n === '*')?.dati.chi ?? 'l\'altro telefono';
  return { da, destinazione: v?.destinazione, dal: v?.dal, al: v?.al };
}

/** Questo telefono smette di sincronizzare (il viaggio resta qui com'è). */
export async function scollega(): Promise<void> {
  ferma?.(); ferma = null; col = null; st = { ...VUOTO };
  await salvaLocale('collegamento', null);
  await salvaLocale('insieme', null);
  registraEvento('azione', 'telefono scollegato');
  imposta({ tipo: 'locale' });
}

// ---------- note del viaggio (comuni) ----------

export interface Nota { id: string; testo: string; quando: string; chi: string }
export async function leggiNote(): Promise<Nota[]> { return (await ricorda<Nota[]>('note'))?.valore ?? []; }

// ---------- immagini dei documenti ----------

async function inDataUrl(b: Blob): Promise<string> {
  const buf = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return `data:${b.type || 'image/jpeg'};base64,${btoa(s)}`;
}
async function daDataUrl(u: string | null): Promise<Blob | null> {
  if (!u) return null;
  return (await fetch(u)).blob();
}
