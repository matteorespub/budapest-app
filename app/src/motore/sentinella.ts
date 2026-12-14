// La Sentinella sul telefono (fetta 6): dati per i controlli del servizio, avvisi dai suoi eventi e dai controlli
// locali (meteo, chiusure dal motore), regole di "Da sapere", e le azioni delle proposte trasformate in un piano
// nuovo. Funzioni pure e testate: il codice calcola, Claude propone soltanto.
import { calcolaGiorno, orariDel, hm, nomeVoce, type Piano, type Luogo, type ContestoGiorno, type Giorno, type Voce } from './piano';
import type { MeteoGiorno } from './servizi';
import type { Tratta } from './logistica';
import type { DatiSentinella, EventoSentinella } from '../servizi/rete';

export type TipoAvviso = 'meteo' | 'chiusura' | 'mezzi' | 'volo' | 'trasferimento' | 'riepilogo' | 'freddo' | 'caldo';

export interface Avviso {
  id: string;
  chiave: string; // stesso fatto = stessa chiave: non si ripete
  tipo: TipoAvviso;
  titolo: string; // grande, nel dettaglio
  breve: string; // nella lista
  testo: string; // cosa è successo
  data: string; // giorno toccato
  fonte: string; // es. "Open-Meteo"
  letto: string; // quando la fonte è stata letta (ISO)
  creato: string;
  tocca: string[]; // id delle voci del piano toccate
  dec: boolean; // serve una decisione
  stato: 'nuovo' | 'rimandato' | 'deciso' | 'letto';
  esito?: { scelta: string; quando: string; da?: string };
  origine: 'servizio' | 'telefono' | 'prova';
  /** solo per i trasferimenti dell'aeroporto: andata o ritorno */
  verso?: 'andata' | 'ritorno';
}

export interface Impostazioni { meteo: boolean; aperture: boolean; mezzi: boolean; voli: boolean; ritmo: boolean; quando: 'subito' | 'sera'; notte: boolean }
export const IMPOSTAZIONI_AVVISI: Impostazioni = { meteo: true, aperture: true, mezzi: true, voli: true, ritmo: true, quando: 'subito', notte: true };

const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
export const giornoSett = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay();
export const nomeGiorno = (d: string) => `${GIORNI[giornoSett(d)]} ${Number(d.slice(8))}`;
export const giornoLungo = (d: string) => `${nomeGiorno(d)} ${MESI[Number(d.slice(5, 7)) - 1]}`;

// ---------- dati per il servizio ("quando serve": niente nomi di persone, codici, indirizzo) ----------

export function datiSentinella(o: {
  citta: { nome: string; lat: number; lng: number; fuso: string };
  piano: Piano | null; luoghi: Record<string, Luogo>; contesto: (data: string) => ContestoGiorno;
  tratte: Tratta[]; voli: { numero: string; data: string; ora?: string }[]; alloggio?: string;
}): DatiSentinella {
  const luoghi: DatiSentinella['luoghi'] = [];
  for (const g of o.piano?.giorni ?? []) {
    const calc = calcolaGiorno(g.voci, o.contesto(g.data));
    for (const r of calc.righe) {
      if (r.t !== 'voce' || !r.luogo) continue;
      const or = orariDel(r.luogo, giornoSett(g.data));
      luoghi.push({ id: r.voce.id, nome: r.luogo.nome.slice(0, 120), lat: r.luogo.lat, lng: r.luogo.lng, data: g.data, dalle: hm(r.ora), alle: hm(Math.min(r.fine, 23 * 60 + 59)),
        ...(or?.length ? { apre: hm(or[0].apre), chiude: hm(Math.min(or[or.length - 1].chiude, 23 * 60 + 59)) } : {}), allAperto: r.luogo.allAperto });
    }
  }
  const pulisci = (t: string) => (o.alloggio && t.includes(o.alloggio) ? 'alloggio' : t);
  return {
    citta: o.citta,
    trasferimenti: o.tratte.filter((t) => !Number.isNaN(Date.parse(t.partenza))).slice(0, 20)
      .map((t) => ({ id: t.id.replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 64) || 'tratta', quando: t.partenza, descrizione: `${pulisci(t.da)} → ${pulisci(t.a)}`.slice(0, 120) })),
    voli: o.voli.slice(0, 10).map((v) => ({ numero: v.numero.replace(/\s+/g, ''), data: v.data, ...(v.ora ? { partenza: v.ora } : {}) })),
    luoghi: luoghi.slice(0, 200),
  };
}

// ---------- dagli eventi del servizio agli avvisi ----------

const TIPO_EVENTO: Record<EventoSentinella['tipo'], TipoAvviso> = { pioggia: 'meteo', freddo: 'freddo', caldo: 'caldo', trasferimento: 'trasferimento', riepilogo: 'riepilogo' };

export function daEvento(e: EventoSentinella, piano: Piano | null): Avviso {
  const voci = new Set((piano?.giorni ?? []).flatMap((g) => g.voci.map((v) => v.id)));
  const tipo = TIPO_EVENTO[e.tipo] ?? 'meteo';
  return {
    id: `s${e.seq}`, chiave: e.chiave, tipo, titolo: e.titolo, breve: e.titolo, testo: e.testo, data: e.data, fonte: e.fonte,
    letto: e.previsione, creato: e.creato, tocca: e.tocca.filter((x) => voci.has(x)), dec: tipo !== 'riepilogo' && e.tocca.some((x) => voci.has(x)),
    stato: 'nuovo', origine: 'servizio',
  };
}

/** Aggiunge gli avvisi nuovi, senza doppioni (stessa chiave = stesso fatto). I più recenti in cima. */
export function unisciAvvisi(vecchi: Avviso[], nuovi: Avviso[]): Avviso[] {
  const visti = new Set(vecchi.map((a) => a.chiave));
  const aggiunti = nuovi.filter((a) => !visti.has(a.chiave) && (visti.add(a.chiave), true));
  return [...aggiunti, ...vecchi].sort((a, b) => b.creato.localeCompare(a.creato)).slice(0, 60);
}

// ---------- controlli locali (anche senza servizio) ----------

/**
 * Meteo: un luogo all'aperto di oggi o di domani nelle ore con pioggia probabile.
 * Chiusure: il motore dice che a quell'ora il luogo è chiuso (o chiude prima della fine della visita).
 */
export function controlliLocali(o: {
  piano: Piano | null; contesto: (data: string) => ContestoGiorno; meteo: MeteoGiorno[] | null; giorni: string[]; adesso: string; impostazioni?: Impostazioni;
}): Avviso[] {
  const imp = o.impostazioni ?? IMPOSTAZIONI_AVVISI;
  const out: Avviso[] = [];
  for (const d of o.giorni) {
    const g = o.piano?.giorni.find((x) => x.data === d);
    if (!g?.voci.length) continue;
    const ctx = o.contesto(d);
    const calc = calcolaGiorno(g.voci, ctx);
    const met = o.meteo?.find((m) => m.data === d);
    if (imp.meteo && met?.pioggia.length) {
      for (const r of calc.righe) {
        if (r.t !== 'voce' || !r.luogo?.allAperto) continue;
        const ore = met.pioggia.filter((h) => h * 60 < r.fine && (h + 1) * 60 > r.ora);
        if (!ore.length) continue;
        const da = Math.min(...met.pioggia.filter((h) => h <= ore[0] + 6 && h >= ore[0] - 6)), a = Math.max(...met.pioggia.filter((h) => h >= ore[0] - 6 && h <= ore[0] + 8)) + 1;
        const prob = Math.max(...(met.ore ?? []).filter((x) => ore.includes(x.ora)).map((x) => x.p), 50);
        out.push({ id: `m-${d}-${r.voce.id}`, chiave: `meteo:${d}:${r.voce.id}`, tipo: 'meteo', dec: true, stato: 'nuovo', origine: 'telefono', data: d,
          breve: `${cap(nomeGiorno(d))}: pioggia dalle ${hm(da * 60)} alle ${hm(a * 60)}`,
          titolo: `${cap(nomeGiorno(d))} piove proprio durante ${r.luogo.nome}`,
          testo: `${cap(giornoLungo(d))} la probabilità di pioggia arriva all'${prob}% tra le ${hm(da * 60)} e le ${hm(a * 60)}. Nel piano, alle ${hm(r.ora)}, c'è ${r.luogo.nome}, che è all'aperto.`,
          fonte: 'Open-Meteo', letto: o.adesso, creato: o.adesso, tocca: [r.voce.id] });
      }
    }
    if (imp.aperture) {
      for (const a of calc.avvisi) {
        if (!a.grave || !a.voceId || !/chius|chiude/.test(a.testo)) continue;
        out.push({ id: `c-${d}-${a.voceId}`, chiave: `chiusura:${d}:${a.voceId}:${a.testo}`, tipo: 'chiusura', dec: true, stato: 'nuovo', origine: 'telefono', data: d,
          breve: a.testo.replace(/\.$/, ''), titolo: a.testo.replace(/:.*$/, '').replace(/\.$/, ''), testo: `${a.testo} Lo dicono gli orari che conosciamo del luogo: controllateli sul posto.`,
          fonte: 'Orari del luogo nel parco', letto: o.adesso, creato: o.adesso, tocca: [a.voceId] });
      }
    }
  }
  return out;
}

// ---------- regole di "Da sapere" ----------

/** Al massimo due avvisi in Adesso: prima quelli da decidere, poi il giorno più vicino, poi il più recente. */
export function perDaSapere(avvisi: Avviso[], oggi: string, max = 2): Avviso[] {
  return avvisi
    .filter((a) => (a.stato === 'nuovo' || a.stato === 'rimandato') && a.data >= oggi && a.tipo !== 'riepilogo')
    .sort((a, b) => Number(b.dec) - Number(a.dec) || a.data.localeCompare(b.data) || b.creato.localeCompare(a.creato))
    .slice(0, max);
}

export function daDecidere(avvisi: Avviso[]): Avviso[] { return avvisi.filter((a) => a.dec && (a.stato === 'nuovo' || a.stato === 'rimandato')); }

/** Silenzio di notte (23-7) salvo voli e trasferimenti. */
export function daNotificare(a: Avviso, oraLocale: number, imp: Impostazioni): boolean {
  if (imp.notte && (oraLocale >= 23 || oraLocale < 7) && a.tipo !== 'volo' && a.tipo !== 'trasferimento') return false;
  if (imp.quando === 'sera' && a.tipo !== 'volo' && a.tipo !== 'trasferimento') return false;
  const per: Partial<Record<TipoAvviso, keyof Impostazioni>> = { meteo: 'meteo', freddo: 'meteo', caldo: 'meteo', chiusura: 'aperture', mezzi: 'mezzi', volo: 'voli', trasferimento: 'voli' };
  const k = per[a.tipo];
  return k ? !!imp[k] : true;
}

// ---------- azioni delle proposte → piano nuovo ----------

export type Azione =
  | { tipo: 'sposta'; voce: string; data: string; dopo: string | null } // dopo = id della voce che la precede (null = in testa)
  | { tipo: 'togli'; voce: string }
  | { tipo: 'aggiungi'; luogo: string; data: string; dopo: string | null; durata: number }
  | { tipo: 'durata'; voce: string; minuti: number }
  | { tipo: 'sblocca'; voce: string }
  | { tipo: 'trasferimento'; verso: 'andata' | 'ritorno'; scelta: string };

/** Applica le azioni a una copia del piano. Errore chiaro se un'azione non si può fare (niente da indovinare). */
export function applicaAzioni(p: Piano, azioni: Azione[], nuovoId: () => string = () => Math.random().toString(36).slice(2, 10)): Piano {
  const q: Piano = structuredClone(p);
  const trova = (id: string) => { for (const g of q.giorni) { const i = g.voci.findIndex((v) => v.id === id); if (i >= 0) return { g, i }; } return null; };
  const metti = (v: Voce, data: string, dopo: string | null) => {
    const g = q.giorni.find((x) => x.data === data);
    if (!g) throw new Error(`Il giorno ${data} non è nel piano.`);
    const j = dopo ? g.voci.findIndex((x) => x.id === dopo) : -1;
    if (dopo && j < 0) throw new Error('La tappa di riferimento non è più nel piano.');
    g.voci.splice(j + 1, 0, v);
  };
  for (const a of azioni) {
    if (a.tipo === 'trasferimento') continue; // non è nel piano: lo applica chi gestisce la logistica
    if (a.tipo === 'aggiungi') {
      if (q.giorni.some((g) => g.voci.some((v) => v.luogoId === a.luogo))) throw new Error('Il luogo è già nel piano.');
      metti({ id: nuovoId(), luogoId: a.luogo, durata: a.durata }, a.data, a.dopo);
      continue;
    }
    const x = trova(a.voce);
    if (!x) throw new Error('La tappa non è più nel piano: forse è già cambiato.');
    if (a.tipo === 'togli') x.g.voci.splice(x.i, 1);
    else if (a.tipo === 'durata') x.g.voci[x.i] = { ...x.g.voci[x.i], durata: Math.max(10, Math.min(600, a.minuti)) };
    else if (a.tipo === 'sblocca') { const { bloccata: _b, ...v } = x.g.voci[x.i]; x.g.voci[x.i] = v; }
    else if (a.tipo === 'sposta') {
      const [v] = x.g.voci.splice(x.i, 1);
      // un orario fisso non si sposta d'ufficio su un altro giorno: diventa libero
      const libera = a.data !== x.g.data && v.bloccata !== undefined ? (({ bloccata: _b, ...r }) => r)(v) : v;
      metti(libera, a.data, a.dopo);
    }
  }
  return q;
}

/** Le tappe del giorno toccato, con l'ora calcolata e cosa le riguarda (per "Cosa tocca del piano"). */
export function righeToccate(g: Giorno | undefined, ctx: ContestoGiorno, a: Pick<Avviso, 'tocca' | 'tipo'>, nota: string): { ora: string; nome: string; nota?: string }[] {
  if (!g) return [];
  const calc = calcolaGiorno(g.voci, ctx);
  return calc.righe.filter((r) => r.t === 'voce' || r.t === 'pasto').map((r) => r.t === 'voce'
    ? { ora: hm(r.ora), nome: nomeVoce(r.voce, ctx.luoghi), ...(a.tocca.includes(r.voce.id) ? { nota } : {}) }
    : { ora: hm(r.ora), nome: r.tipo === 'pranzo' ? 'Pranzo libero' : 'Cena libera' });
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export { cap };
