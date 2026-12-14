// Due telefoni, un viaggio (fetta 5): cosa è COMUNE e cosa resta DEL TELEFONO, e come si uniscono i cambi.
// Funzioni pure, senza rete né database, testate in condiviso.test.ts.
//
// Comune (va all'altro telefono, cifrato): viaggio, prenotazioni, logistica, parco, idee, piano, storico delle
// decisioni, preferenze, note, documenti, avvisi decisi.
// Del telefono (non esce mai): impostazioni (chiavi di Claude e Google, tema, livello, servizio), posizione,
// stato di Adesso, ricerca in corso, memoria dei servizi (meteo, percorsi, racconti), bozze non confermate.

import type { Giorno, Piano } from './piano';

export const NEGOZI_COMUNI = ['viaggio', 'prenotazioni', 'tratte', 'luoghi', 'idee', 'piano', 'modifiche'] as const;
/** Voci della memoria che sono del viaggio (le altre sono cache del telefono: meteo, percorsi, racconti, bozza). */
export const MEMORIA_COMUNE = ['criteri', 'risposte', 'risposte-piano', 'chiarimento', 'fuori', 'cerca-pref', 'note', 'avvisi'] as const;

/** Questo dato va nel viaggio condiviso? */
export function eComune(negozio: string, chiave: string): boolean {
  if ((NEGOZI_COMUNI as readonly string[]).includes(negozio)) return true;
  if (negozio === 'memoria') return (MEMORIA_COMUNE as readonly string[]).includes(chiave);
  if (negozio === 'foto') return chiave.startsWith('doc:'); // immagini dei documenti sì, foto dei luoghi (cache di Google) no
  return false; // impostazioni, locale:*, e tutto ciò che non conosciamo
}

// ---------- niente segreti nel viaggio condiviso ----------

/** Nomi di campo che non devono mai uscire, ovunque compaiano. */
const CAMPI_VIETATI = /^(chiave|chiaveGoogle|chiaveEsito|chiaveGoogleEsito|apiKey|api_key|servizioUrl|segreto|token)$/i;
/** Forme di chiavi note (Anthropic, Google): se finissero in un testo, si coprono. */
const FORME_CHIAVE = /sk-ant-[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{20,}/g;

/** Copia "pulita" di un dato prima di cifrarlo: senza campi vietati e senza chiavi scritte nei testi. */
export function senzaSegreti<T>(x: T): T {
  const giro = (v: unknown): unknown => {
    if (typeof v === 'string') return v.replace(FORME_CHIAVE, '[chiave tolta]');
    if (Array.isArray(v)) return v.map(giro);
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {};
      for (const [k, w] of Object.entries(v)) if (!CAMPI_VIETATI.test(k)) o[k] = giro(w);
      return o;
    }
    return v;
  };
  return giro(x) as T;
}

// ---------- il piano: cambi per giorno e per tappa ----------

export interface DatiPiano {
  giorni: Giorno[]; // solo i giorni cambiati
  via: string[]; // giorni tolti
  criteri: Piano['criteri']; confermati: string[]; note: string[]; aggiornato: string;
}

const uguali = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const giornoDi = (p: Piano | null | undefined, d: string) => p?.giorni.find((g) => g.data === d);

/** Date dei giorni diversi tra due versioni del piano. */
export function giorniCambiati(a: Piano | null | undefined, b: Piano | null | undefined): string[] {
  const date = [...new Set([...(a?.giorni ?? []), ...(b?.giorni ?? [])].map((g) => g.data))].sort();
  return date.filter((d) => !uguali(giornoDi(a, d), giornoDi(b, d)));
}

/** Il cambio del piano da mandare: i giorni cambiati rispetto all'ultima versione comune, più criteri e conferme. */
export function cambioPiano(comune: Piano | null, locale: Piano): DatiPiano {
  const date = giorniCambiati(comune, locale);
  return {
    giorni: locale.giorni.filter((g) => date.includes(g.data)),
    via: date.filter((d) => !giornoDi(locale, d)),
    criteri: locale.criteri, confermati: locale.confermati, note: locale.note, aggiornato: locale.aggiornato,
  };
}

/** Le tappe (id delle voci) che una versione del giorno ha toccato rispetto alla base: aggiunte, tolte o cambiate. */
export function tappeToccate(base: Giorno | undefined, dopo: Giorno | undefined): Set<string> {
  const out = new Set<string>();
  const a = new Map((base?.voci ?? []).map((v) => [v.id, v])), b = new Map((dopo?.voci ?? []).map((v) => [v.id, v]));
  for (const [id, v] of a) if (!b.has(id) || !uguali(v, b.get(id))) out.add(id);
  for (const id of b.keys()) if (!a.has(id)) out.add(id);
  // l'ordine: una tappa che cambia posto rispetto alle altre rimaste è toccata anche lei
  const comuni = [...a.keys()].filter((id) => b.has(id));
  const ordB = [...b.keys()].filter((id) => a.has(id));
  comuni.forEach((id, i) => { if (ordB[i] !== id) out.add(id); });
  if ((base?.titolo ?? '') !== (dopo?.titolo ?? '') || (base?.tema ?? '') !== (dopo?.tema ?? '')) out.add('#titolo');
  return out;
}

/**
 * Unisce due versioni dello stesso giorno nate dalla stessa base: si parte da "loro" (l'ordine arrivato)
 * e si riportano i cambi "miei". Sulle tappe toccate da entrambi vince `vince`.
 */
export function unisciGiorno(base: Giorno | undefined, mio: Giorno | undefined, loro: Giorno | undefined, vince: 'mio' | 'loro'): Giorno | undefined {
  if (!mio && !loro) return undefined;
  const tM = tappeToccate(base, mio), tL = tappeToccate(base, loro);
  const conta = (id: string) => tM.has(id) && (!tL.has(id) || vince === 'mio');
  if (!loro) return vince === 'mio' || ![...tL].length ? mio : undefined; // giorno tolto da loro
  if (!mio) return vince === 'loro' || ![...tM].length ? loro : undefined;
  let voci = [...loro.voci];
  for (const id of tM) {
    if (id === '#titolo' || !conta(id)) continue;
    const v = mio.voci.find((x) => x.id === id);
    const i = voci.findIndex((x) => x.id === id);
    if (!v) { if (i >= 0) voci.splice(i, 1); continue; } // tolta da me
    if (i >= 0) voci.splice(i, 1);
    // rimettila dopo la tappa che la precede nella mia versione (se c'è anche qui), altrimenti in testa
    const prima = mio.voci[mio.voci.indexOf(v) - 1];
    const j = prima ? voci.findIndex((x) => x.id === prima.id) : -1;
    voci.splice(j + 1, 0, v);
  }
  voci = voci.filter((v, i) => voci.findIndex((x) => x.id === v.id) === i);
  const titolo = tM.has('#titolo') && (!tL.has('#titolo') || vince === 'mio') ? { titolo: mio.titolo, tema: mio.tema } : { titolo: loro.titolo, tema: loro.tema };
  return { ...loro, ...titolo, voci };
}

export interface Conflitto {
  data: string;
  tappe: string[]; // tappe toccate da entrambi
  base?: Giorno; mio?: Giorno; loro?: Giorno;
  da: string; ora: string; // chi e quando ha fatto il cambio arrivato
}

/**
 * Applica un cambio del piano arrivato dall'altro telefono.
 * - giorno senza cambi miei in sospeso: si prende il loro;
 * - giorno cambiato anche qui (non ancora inviato) su tappe diverse: si uniscono da soli;
 * - stessa tappa: conflitto, si mostra "cosa cambia" e decidete voi (intanto resta la versione di qui);
 * - il mio cambio su quel giorno è già sul servizio DOPO il loro (seq più alto): vale il mio, il loro si salta.
 */
export function riceviPiano(o: {
  comune: Piano | null; locale: Piano | null; arrivato: DatiPiano; seq: number; mieiSeq: Record<string, number>; da: string; ora: string;
}): { comune: Piano; locale: Piano; conflitti: Conflitto[] } {
  const { arrivato: r } = o;
  const vuoto: Piano = { giorni: [], criteri: r.criteri, confermati: [], note: [], aggiornato: r.aggiornato };
  const comune: Piano = structuredClone(o.comune ?? o.locale ?? vuoto);
  const locale: Piano = structuredClone(o.locale ?? comune);
  const conflitti: Conflitto[] = [];
  const metti = (p: Piano, d: string, g: Giorno | undefined) => {
    p.giorni = p.giorni.filter((x) => x.data !== d);
    if (g) p.giorni.push(g);
    p.giorni.sort((a, b) => a.data.localeCompare(b.data));
  };
  const date = [...r.giorni.map((g) => g.data), ...r.via];
  for (const d of date) {
    if ((o.mieiSeq[`piano/${d}`] ?? 0) > o.seq) continue;
    const loro = r.giorni.find((g) => g.data === d);
    const base = giornoDi(o.comune, d), mio = giornoDi(o.locale, d);
    const inSospeso = !!o.locale && !uguali(base, mio);
    metti(comune, d, loro);
    if (!inSospeso) { metti(locale, d, loro); continue; }
    const tM = tappeToccate(base, mio), tL = tappeToccate(base, loro);
    const entrambi = [...tM].filter((x) => tL.has(x));
    if (!entrambi.length) { metti(locale, d, unisciGiorno(base, mio, loro, 'mio')); continue; }
    conflitti.push({ data: d, tappe: entrambi, base, mio, loro, da: o.da, ora: o.ora });
  }
  const restoMio = o.locale && o.comune && !uguali([o.locale.criteri, o.locale.confermati, o.locale.note], [o.comune.criteri, o.comune.confermati, o.comune.note]);
  comune.criteri = r.criteri; comune.confermati = r.confermati; comune.note = r.note; comune.aggiornato = r.aggiornato;
  if (!restoMio) { locale.criteri = r.criteri; locale.confermati = r.confermati; locale.note = r.note; }
  locale.aggiornato = r.aggiornato > locale.aggiornato ? r.aggiornato : locale.aggiornato;
  return { comune, locale, conflitti };
}

/** La decisione su un conflitto: il giorno che resta qui (e che poi riparte verso l'altro telefono). */
export function risolvi(c: Conflitto, scelta: 'mio' | 'loro'): Giorno | undefined {
  return unisciGiorno(c.base, c.mio, c.loro, scelta);
}

// ---------- "aggiornato 5 s fa" ----------

export function fa(iso: string | undefined, adesso = Date.now()): string {
  if (!iso) return 'mai';
  const s = Math.max(0, Math.round((adesso - Date.parse(iso)) / 1000));
  if (s < 60) return `${s} s fa`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min fa`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h fa` : `${Math.round(h / 24)} g fa`;
}
