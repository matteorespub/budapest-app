// Servizio in rete (Cloudflare Workers): sincronizzazione cifrata tra i telefoni e Sentinella.
//
// Regole:
// - la chiave del viaggio nasce sul primo telefono e passa all'altro solo dentro il QR: il servizio non la vede mai;
// - ogni cambio parte cifrato (AES-GCM 256): il servizio conserva solo un blob illeggibile;
// - alla Sentinella vanno in chiaro solo i dati che servono ai controlli (classe "quando serve");
// - senza indirizzo del servizio tutto resta su questo telefono, e lo si dice.
// Il servizio non chiama mai l'AI.

export const MESSAGGIO_SOLO_LOCALE = 'Servizio in rete non configurato: il viaggio resta solo su questo telefono.';

export type TipoErroreRete = 'non-configurato' | 'senza-rete' | 'non-autorizzato' | 'non-trovato' | 'troppe-richieste' | 'troppo-grande' | 'dati-non-validi' | 'servizio';

export class ErroreRete extends Error {
  tipo: TipoErroreRete;
  attesaSecondi?: number;
  constructor(tipo: TipoErroreRete, messaggio: string, attesaSecondi?: number) {
    super(messaggio);
    this.name = 'ErroreRete';
    this.tipo = tipo;
    this.attesaSecondi = attesaSecondi;
  }
}

/** Ciò che serve per usare il viaggio condiviso. Va nel QR e resta sul telefono (classe "mai" per l'AI). */
export interface Collegamento {
  url: string; // indirizzo del servizio
  viaggio: string; // identificativo casuale del viaggio condiviso
  segreto: string; // segreto di scrittura e lettura
  chiave: string; // chiave AES del viaggio, base64url (32 byte): non va mai al servizio
}

// ---------- base64url ----------

export function b64url(dati: ArrayBuffer | Uint8Array): string {
  const b = dati instanceof Uint8Array ? dati : new Uint8Array(dati);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function daB64url(s: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('Testo base64url non valido.');
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Identificativo casuale (per cambi e telefoni): 16 byte, 22 caratteri. */
export function nuovoId(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(16)));
}

// ---------- indirizzo del servizio ----------

/** Pulisce l'indirizzo scritto in Impostazioni. Ammessi https e, per le prove, http su localhost. */
export function normalizzaUrl(url: string): string {
  const t = url.trim().replace(/\/+$/, '');
  let u: URL;
  try { u = new URL(t); } catch { throw new ErroreRete('dati-non-validi', 'Indirizzo del servizio non valido.'); }
  const locale = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  if (u.protocol !== 'https:' && !locale) throw new ErroreRete('dati-non-validi', "L'indirizzo del servizio deve iniziare con https://");
  if (u.search || u.hash || u.username || u.password) throw new ErroreRete('dati-non-validi', 'Indirizzo del servizio non valido.');
  return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
}

/** Stato da mostrare in Impostazioni: senza indirizzo tutto resta locale. */
export function statoRete(url?: string | null): { attivo: boolean; messaggio: string } {
  if (!url || !url.trim()) return { attivo: false, messaggio: MESSAGGIO_SOLO_LOCALE };
  try {
    normalizzaUrl(url);
    return { attivo: true, messaggio: 'Servizio in rete configurato: copia cifrata del viaggio e avvisi della Sentinella.' };
  } catch (e) {
    return { attivo: false, messaggio: (e as Error).message };
  }
}

// ---------- cifratura ----------

const VERSIONE_BLOB = 1;

/** Nuova chiave del viaggio (AES-GCM 256), in base64url. Si crea una volta sul primo telefono. */
export async function generaChiave(): Promise<string> {
  const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  return b64url((await crypto.subtle.exportKey('raw', k)) as ArrayBuffer);
}

async function chiaveAes(chiave: string): Promise<CryptoKey> {
  const raw = daB64url(chiave);
  if (raw.length !== 32) throw new ErroreRete('dati-non-validi', 'Chiave del viaggio non valida.');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/**
 * Cifra un dato qualsiasi (JSON). `contesto` lega il blob al suo posto (viaggio e cambio):
 * se il servizio spostasse un blob altrove, la decifratura fallirebbe.
 * Formato: base64url( versione(1) | iv(12) | testo cifrato con etichetta ).
 */
export async function cifra(chiave: string, dati: unknown, contesto: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const chiaro = new TextEncoder().encode(JSON.stringify(dati));
  const cifrato = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(contesto) }, await chiaveAes(chiave), chiaro));
  const out = new Uint8Array(1 + 12 + cifrato.length);
  out[0] = VERSIONE_BLOB;
  out.set(iv, 1);
  out.set(cifrato, 13);
  return b64url(out);
}

/** Decifra un blob fatto da `cifra`. Chiave o contesto sbagliati, o blob alterato: errore. */
export async function decifra<T = unknown>(chiave: string, blob: string, contesto: string): Promise<T> {
  let b: Uint8Array<ArrayBuffer>;
  try { b = daB64url(blob); } catch { throw new ErroreRete('dati-non-validi', 'Cambio illeggibile.'); }
  if (b.length < 13 + 16 || b[0] !== VERSIONE_BLOB) throw new ErroreRete('dati-non-validi', 'Cambio illeggibile.');
  try {
    const chiaro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(1, 13), additionalData: new TextEncoder().encode(contesto) }, await chiaveAes(chiave), b.slice(13));
    return JSON.parse(new TextDecoder().decode(chiaro)) as T;
  } catch {
    throw new ErroreRete('dati-non-validi', 'Cambio illeggibile: chiave del viaggio diversa o dato alterato.');
  }
}

// ---------- QR per collegare il secondo telefono ----------

const PREFISSO_QR = 'VIAGGIO1:';
const ID_SERVIZIO = /^[A-Za-z0-9_-]{8,64}$/;

/** Testo da mettere nel QR. Contiene chiave e segreto: chi lo fotografa entra nel viaggio. */
export function codificaQR(c: Collegamento): string {
  return PREFISSO_QR + b64url(new TextEncoder().encode(JSON.stringify({ u: c.url, v: c.viaggio, s: c.segreto, k: c.chiave })));
}

/** Legge il QR inquadrato (anche se incollato dentro un link "#unisciti=…"). Errore chiaro se non è un QR del viaggio. */
export function leggiQR(testo: string): Collegamento {
  const t = testo.trim();
  const da = t.includes('#unisciti=') ? t.slice(t.indexOf('#unisciti=') + '#unisciti='.length) : t;
  if (!da.startsWith(PREFISSO_QR)) throw new ErroreRete('dati-non-validi', 'Questo QR non è quello di un viaggio.');
  let o: Record<string, unknown>;
  try { o = JSON.parse(new TextDecoder().decode(daB64url(da.slice(PREFISSO_QR.length)))); } catch {
    throw new ErroreRete('dati-non-validi', 'QR del viaggio rovinato: inquadratelo di nuovo.');
  }
  const { u, v, s, k } = o;
  if (typeof u !== 'string' || typeof v !== 'string' || typeof s !== 'string' || typeof k !== 'string') throw new ErroreRete('dati-non-validi', 'QR del viaggio incompleto.');
  if (!ID_SERVIZIO.test(v) || !ID_SERVIZIO.test(s)) throw new ErroreRete('dati-non-validi', 'QR del viaggio incompleto.');
  let chiaveOk = false;
  try { chiaveOk = daB64url(k).length === 32; } catch { /* sotto */ }
  if (!chiaveOk) throw new ErroreRete('dati-non-validi', 'QR del viaggio: chiave non valida.');
  return { url: normalizzaUrl(u), viaggio: v, segreto: s, chiave: k };
}

// ---------- chiamate al servizio ----------

const MESSAGGI: Record<number, [TipoErroreRete, string]> = {
  401: ['non-autorizzato', 'Il servizio non riconosce questo telefono: ricollegatelo con il QR.'],
  404: ['non-trovato', 'Il viaggio condiviso non esiste più sul servizio.'],
  413: ['troppo-grande', 'Il cambio è troppo grande per il servizio.'],
  429: ['troppe-richieste', 'Troppe richieste al servizio: riprovo tra poco.'],
  507: ['troppo-grande', 'Lo spazio del viaggio sul servizio è finito.'],
};

async function chiamata<T>(url: string | null | undefined, percorso: string, opz: { metodo?: string; segreto?: string; corpo?: unknown } = {}): Promise<T> {
  if (!url || !url.trim()) throw new ErroreRete('non-configurato', MESSAGGIO_SOLO_LOCALE);
  const base = normalizzaUrl(url);
  const h: Record<string, string> = {};
  if (opz.segreto) h.Authorization = `Bearer ${opz.segreto}`;
  if (opz.corpo !== undefined) h['Content-Type'] = 'application/json';
  let r: Response;
  try {
    r = await fetch(base + percorso, { method: opz.metodo ?? 'GET', headers: h, body: opz.corpo === undefined ? undefined : JSON.stringify(opz.corpo) });
  } catch {
    throw new ErroreRete('senza-rete', 'Servizio non raggiungibile: niente rete o servizio spento. I cambi restano sul telefono e ripartono dopo.');
  }
  let dati: unknown = null;
  try { dati = await r.json(); } catch { /* corpo vuoto o non JSON */ }
  if (!r.ok) {
    const [tipo, testo] = MESSAGGI[r.status] ?? ['servizio', `Il servizio ha risposto con un errore (${r.status}).`];
    const dettaglio = (dati as { errore?: string } | null)?.errore;
    const attesa = Number(r.headers.get('Retry-After')) || undefined;
    throw new ErroreRete(r.status === 400 ? 'dati-non-validi' : tipo, r.status === 400 && dettaglio ? dettaglio : testo, attesa);
  }
  return dati as T;
}

/** Il servizio risponde? Utile in Impostazioni dopo aver incollato l'indirizzo. */
export async function provaServizio(url: string | null | undefined): Promise<{ notifiche: boolean }> {
  const r = await chiamata<{ servizio?: string; notifiche?: string }>(url, '/');
  if (r?.servizio !== 'viaggio') throw new ErroreRete('servizio', "A questo indirizzo non c'è il servizio del viaggio.");
  return { notifiche: r.notifiche === 'attive' };
}

/** Primo telefono: crea il viaggio condiviso sul servizio e la chiave (che resta qui e va nel QR). */
export async function creaViaggioCondiviso(url: string | null | undefined): Promise<Collegamento> {
  const r = await chiamata<{ viaggio: string; segreto: string }>(url, '/v1/viaggi', { metodo: 'POST' });
  return { url: normalizzaUrl(url!), viaggio: r.viaggio, segreto: r.segreto, chiave: await generaChiave() };
}

/** Toglie il viaggio condiviso dal servizio (cambi, Sentinella, notifiche). Sui telefoni resta tutto. */
export async function eliminaViaggioCondiviso(c: Collegamento): Promise<void> {
  await chiamata(c.url, `/v1/viaggi/${c.viaggio}`, { metodo: 'DELETE', segreto: c.segreto });
}

// ---------- cambi ----------

/** Un cambio del viaggio: cosa è cambiato (dati, a scelta dell'app), quando e da quale telefono. */
export interface Cambio<T = unknown> { id: string; telefono: string; ora: string; dati: T }
export interface CambioRicevuto<T = unknown> extends Cambio<T> { seq: number }

const contestoCambio = (c: Collegamento, id: string) => `viaggio:${c.viaggio}/cambio:${id}`;

/** Prepara il blob cifrato di un cambio (funzione pura, usata da inviaCambio). */
export async function cifraCambio<T>(c: Collegamento, cambio: Cambio<T>): Promise<string> {
  return cifra(c.chiave, { telefono: cambio.telefono, ora: cambio.ora, dati: cambio.dati }, contestoCambio(c, cambio.id));
}

/** Invia un cambio. Si può ritentare con lo stesso id: il servizio non crea doppioni. */
export async function inviaCambio<T>(c: Collegamento, cambio: Cambio<T>): Promise<{ seq: number; gia: boolean }> {
  const blob = await cifraCambio(c, cambio);
  const r = await chiamata<{ seq: number; gia?: boolean }>(c.url, `/v1/viaggi/${c.viaggio}/cambi/${encodeURIComponent(cambio.id)}`, {
    metodo: 'PUT', segreto: c.segreto, corpo: { ora: cambio.ora, telefono: cambio.telefono, blob },
  });
  return { seq: r.seq, gia: !!r.gia };
}

interface CambioGrezzo { seq: number; id: string; ora: string; telefono: string; blob: string }

/**
 * Riceve i cambi arrivati dopo `dopo` (0 = dall'inizio), già decifrati e in ordine.
 * I cambi che non si decifrano (chiave diversa o alterati) non entrano: si contano in `illeggibili`.
 * `ultimo` è il punto da cui ripartire la volta dopo; `altri` dice se ce ne sono ancora.
 */
export async function riceviCambi<T = unknown>(c: Collegamento, dopo: number): Promise<{ cambi: CambioRicevuto<T>[]; illeggibili: number; ultimo: number; altri: boolean }> {
  const r = await chiamata<{ cambi: CambioGrezzo[]; ultimo: number; altri: boolean }>(c.url, `/v1/viaggi/${c.viaggio}/cambi?dopo=${dopo}`, { segreto: c.segreto });
  const cambi: CambioRicevuto<T>[] = [];
  let illeggibili = 0;
  for (const g of r.cambi) {
    try {
      const d = await decifra<{ telefono: string; ora: string; dati: T }>(c.chiave, g.blob, contestoCambio(c, g.id));
      cambi.push({ seq: g.seq, id: g.id, telefono: d.telefono, ora: d.ora, dati: d.dati });
    } catch {
      illeggibili++;
    }
  }
  return { cambi, illeggibili, ultimo: r.ultimo, altri: r.altri };
}

export interface OpzioniAscolto<T> {
  dopo: number; // da dove ripartire (l'ultimo seq già applicato)
  telefono?: string; // se indicato, i cambi di questo telefono si saltano (li ha già)
  ogniMs?: number; // ogni quanto chiedere (5 secondi)
  quandoArrivano: (cambi: CambioRicevuto<T>[], ultimo: number) => void | Promise<void>;
  quandoErrore?: (e: ErroreRete) => void;
}

/**
 * Chiede i cambi nuovi ogni pochi secondi. Restituisce la funzione per fermarsi.
 * Con l'app nascosta non chiede nulla; senza rete riprova con calma (fino a un minuto).
 * Si ferma da solo se il viaggio non esiste più o il segreto non vale.
 */
export function ascoltaCambi<T = unknown>(c: Collegamento, o: OpzioniAscolto<T>): () => void {
  let fermo = false, dopo = o.dopo, attesa = o.ogniMs ?? 5000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const giro = async () => {
    if (fermo) return;
    const nascosta = typeof document !== 'undefined' && document.hidden;
    let subito = false;
    if (!nascosta) {
      try {
        const r = await riceviCambi<T>(c, dopo);
        const nuovi = o.telefono ? r.cambi.filter((x) => x.telefono !== o.telefono) : r.cambi;
        if (nuovi.length && !fermo) await o.quandoArrivano(nuovi, r.ultimo);
        else if (r.ultimo !== dopo && !fermo) await o.quandoArrivano([], r.ultimo);
        dopo = r.ultimo;
        subito = r.altri;
        attesa = o.ogniMs ?? 5000;
      } catch (e) {
        const err = e instanceof ErroreRete ? e : new ErroreRete('servizio', (e as Error).message);
        o.quandoErrore?.(err);
        if (err.tipo === 'non-autorizzato' || err.tipo === 'non-trovato' || err.tipo === 'non-configurato') { fermo = true; return; }
        attesa = err.attesaSecondi ? err.attesaSecondi * 1000 : Math.min(60000, attesa * 2);
      }
    }
    if (!fermo) timer = setTimeout(giro, subito ? 0 : attesa);
  };
  timer = setTimeout(giro, 0);
  return () => { fermo = true; if (timer) clearTimeout(timer); };
}

// ---------- Sentinella ----------

/** Stessa forma del servizio (worker/src/regole.ts). Niente nomi di persone, codici o indirizzo dell'alloggio. */
export interface DatiSentinella {
  citta: { nome: string; lat: number; lng: number; fuso: string };
  trasferimenti: { id: string; quando: string; descrizione: string }[]; // quando: ISO con fuso, es. 2026-12-20T17:05:00+01:00
  voli: { numero: string; data: string; partenza?: string }[];
  luoghi: { id: string; nome: string; lat: number; lng: number; data: string; dalle?: string; alle?: string; apre?: string; chiude?: string; allAperto: boolean }[];
}

export interface EventoSentinella {
  seq: number;
  creato: string;
  chiave: string;
  tipo: 'pioggia' | 'freddo' | 'caldo' | 'trasferimento' | 'riepilogo';
  titolo: string;
  testo: string;
  data: string;
  tocca: string[];
  fonte: 'Open-Meteo';
  previsione: string;
}

/** Manda (o aggiorna) i dati dei controlli. Da richiamare quando il piano cambia. */
export async function registraSentinella(c: Collegamento, dati: DatiSentinella): Promise<{ luoghi: number; trasferimenti: number; voli: number }> {
  return chiamata(c.url, `/v1/viaggi/${c.viaggio}/sentinella`, { metodo: 'POST', segreto: c.segreto, corpo: dati });
}

export async function togliSentinella(c: Collegamento): Promise<void> {
  await chiamata(c.url, `/v1/viaggi/${c.viaggio}/sentinella`, { metodo: 'DELETE', segreto: c.segreto });
}

/** Eventi preparati dalla Sentinella dopo `dopo` (0 = tutti). */
export async function leggiEventi(c: Collegamento, dopo: number): Promise<{ eventi: EventoSentinella[]; ultimo: number }> {
  return chiamata(c.url, `/v1/viaggi/${c.viaggio}/eventi?dopo=${dopo}`, { segreto: c.segreto });
}

// ---------- notifiche push ----------

type Ambiente = { navigator?: unknown; Notification?: unknown; PushManager?: unknown; matchMedia?: (q: string) => { matches: boolean } };

/**
 * Le notifiche si possono attivare qui? Su iPhone solo con l'app aggiunta alla schermata Home (iOS 16.4+).
 */
export function supportoNotifiche(amb: Ambiente = globalThis as unknown as Ambiente): { ok: boolean; motivo?: string } {
  const nav = amb.navigator as { serviceWorker?: unknown; standalone?: boolean; userAgent?: string } | undefined;
  const ios = !!nav?.userAgent && /iPhone|iPad|iPod/.test(nav.userAgent);
  const installata = nav?.standalone === true || !!amb.matchMedia?.('(display-mode: standalone)').matches;
  if (ios && !installata) return { ok: false, motivo: "Su iPhone gli avvisi arrivano solo con l'app aggiunta alla schermata Home (Condividi › Aggiungi a Home)." };
  if (!nav?.serviceWorker || !amb.PushManager || !amb.Notification) return { ok: false, motivo: 'Questo browser non riceve notifiche dalle app web.' };
  return { ok: true };
}

/** Converte la chiave pubblica VAPID nel formato che vuole PushManager.subscribe. */
export function chiaveVapidInByte(chiave: string): Uint8Array<ArrayBuffer> {
  const b = daB64url(chiave);
  if (b.length !== 65 || b[0] !== 4) throw new ErroreRete('servizio', 'Chiave delle notifiche del servizio non valida.');
  return b;
}

export type EsitoNotifiche = 'attive' | 'negate' | 'non-supportate' | 'non-configurate';

/**
 * Chiede il permesso, iscrive il telefono e lo registra sul servizio.
 * Va chiamata da un tocco dell'utente (su iPhone il permesso si chiede solo così).
 */
export async function attivaNotifiche(c: Collegamento, telefono: string): Promise<{ esito: EsitoNotifiche; messaggio: string }> {
  const s = supportoNotifiche();
  if (!s.ok) return { esito: 'non-supportate', messaggio: s.motivo! };
  let chiave: string;
  try {
    chiave = (await chiamata<{ chiavePubblica: string }>(c.url, '/v1/vapid')).chiavePubblica;
  } catch (e) {
    if (e instanceof ErroreRete && e.tipo === 'servizio') return { esito: 'non-configurate', messaggio: 'Il servizio non ha ancora le chiavi delle notifiche: va ripubblicato.' };
    throw e;
  }
  const permesso = await Notification.requestPermission();
  if (permesso !== 'granted') return { esito: 'negate', messaggio: 'Notifiche non permesse. Si possono riattivare dalle impostazioni del telefono.' };
  const reg = await navigator.serviceWorker.ready;
  let iscr = await reg.pushManager.getSubscription();
  if (iscr) {
    // se il servizio ha cambiato chiave, l'iscrizione vecchia non vale più
    const vecchia = iscr.options.applicationServerKey;
    if (vecchia && b64url(vecchia) !== chiave) { await iscr.unsubscribe(); iscr = null; }
  }
  iscr ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chiaveVapidInByte(chiave) });
  await chiamata(c.url, `/v1/viaggi/${c.viaggio}/push`, { metodo: 'POST', segreto: c.segreto, corpo: { telefono, iscrizione: iscr.toJSON() } });
  return { esito: 'attive', messaggio: 'Avvisi della Sentinella attivi su questo telefono.' };
}

export async function disattivaNotifiche(c: Collegamento, telefono: string): Promise<void> {
  await chiamata(c.url, `/v1/viaggi/${c.viaggio}/push/${encodeURIComponent(telefono)}`, { metodo: 'DELETE', segreto: c.segreto });
  try { await (await (await navigator.serviceWorker?.ready)?.pushManager.getSubscription())?.unsubscribe(); } catch { /* già tolta */ }
}

/** Manda una notifica di prova a questo telefono (massimo 5 all'ora). */
export async function notificaDiProva(c: Collegamento, telefono: string): Promise<'inviata' | 'scaduta' | 'errore'> {
  const r = await chiamata<{ esito: 'inviata' | 'scaduta' | 'errore' }>(c.url, `/v1/viaggi/${c.viaggio}/push/${encodeURIComponent(telefono)}/prova`, { metodo: 'POST', segreto: c.segreto });
  return r.esito;
}
