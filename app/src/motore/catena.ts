// La catena completa del viaggio: tratti a mano + voli prenotati + trasferimenti scelti.
import { istante } from './date';
import { trattaArrivo, trattaPartenza, TRASFERIMENTI_BUD, controllaCatena, MARGINE, type Tratta, type OpzioneTrasferimento } from './logistica';
import { scalo, SCALI } from './aeroporti';
import type { Prenotazione } from './prenotazioni';
import type { Destinazione } from './destinazioni';

export interface DatiCatena {
  persone: number;
  dal?: string;
  al?: string;
  alloggio?: { nome?: string; lat?: number; lng?: number };
  trasferimento?: { andata?: string; ritorno?: string; google?: Record<string, { minuti: number; dettaglio: string }>; /** posizione dell'alloggio per cui valgono i tempi di Google */ googlePer?: string };
}

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371, r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Fermata del 100E in centro (Deák Ferenc tér). */
export const DEAK = { lat: 47.4979, lng: 19.0547 };
/** Tariffa ufficiale dei taxi di Budapest (base + al km), usata solo per la STIMA dichiarata senza Google. */
export const TAXI_BUD = { base: 1100, alKm: 440 };

/**
 * Opzioni aeroporto-alloggio. Con la posizione dell'alloggio i tempi e il prezzo del taxi si stimano dalla distanza
 * (linea retta × 1,3 per le strade, 4,5 km/h a piedi, 40 km/h in auto): la stima è dichiarata nel campo "stima".
 */
export function opzioniTrasferimento(dest: Destinazione, alloggio?: { lat?: number; lng?: number }): (OpzioneTrasferimento & { stima?: string })[] {
  if (dest.id !== 'budapest') return [];
  if (alloggio?.lat == null || alloggio.lng == null) return TRASFERIMENTI_BUD;
  const casa = { lat: alloggio.lat, lng: alloggio.lng! };
  const aer = dest.aeroporti[0];
  const piedi = Math.max(1, Math.round((km(DEAK, casa) * 1.3) / 4.5 * 60));
  const strada = km(aer, casa) * 1.3;
  const auto = Math.round((strada / 40) * 60);
  const taxi = Math.round((TAXI_BUD.base + TAXI_BUD.alKm * strada) / 100) * 100;
  const kmTxt = strada.toFixed(0);
  return TRASFERIMENTI_BUD.map((o) => o.id === 'bus100e'
    ? { ...o, nome: `Bus 100E fino a Deák, poi ${piedi} min a piedi`, minuti: o.minuti + piedi, stima: `40 min di bus e ${piedi} min a piedi stimati in linea retta` }
    : o.id === 'taxi'
      ? { ...o, nome: "Taxi fino all'alloggio", minuti: auto, prezzo: { ...o.prezzo, importo: taxi }, stima: `circa ${kmTxt} km di strada stimati, tariffa ufficiale ${TAXI_BUD.base} Ft + ${TAXI_BUD.alKm} Ft/km` }
      : { ...o, minuti: auto, stima: `circa ${kmTxt} km di strada stimati` });
}

/** Le opzioni con i tempi veri di Google al posto delle stime, quando ci sono. */
/** Chiave della posizione dell'alloggio: i tempi di Google valgono solo per quella. */
export const chiavePosizione = (a?: { lat?: number; lng?: number }) => (a?.lat != null && a.lng != null ? `${a.lat.toFixed(4)},${a.lng.toFixed(4)}` : '');

export function opzioniVere(v: DatiCatena, dest: Destinazione, verso: 'andata' | 'ritorno') {
  // tempi calcolati per una posizione vecchia dell'alloggio (corretta dopo) non valgono più
  const validi = !!v.trasferimento?.google && v.trasferimento.googlePer === chiavePosizione(v.alloggio);
  return opzioniTrasferimento(dest, v.alloggio).map((o) => {
    const g = validi ? v.trasferimento?.google?.[`${verso}-${o.id}`] : undefined;
    return g ? { ...o, minuti: g.minuti, attesaMedia: o.id === 'bus100e' ? o.attesaMedia : o.attesaMedia, stima: undefined, google: g.dettaglio } : { ...o, google: undefined as string | undefined };
  });
}

/** Il codice dell'aeroporto di una città ("Bari" → BRI), solo se la città ne ha uno solo nell'elenco. */
function codiceCitta(luogo: string | null): string | null {
  if (!luogo) return null;
  const n = luogo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^(aeroporto( di)?|airport)\s+/, '').trim();
  const x = SCALI.filter((a) => a.citta.toLowerCase() === n || a.nome.toLowerCase() === luogo.toLowerCase());
  return x.length === 1 ? x[0].codice : null;
}

const tocca = (dest: Destinazione, luogo: string | null, codice: string | null) =>
  (!!codice && dest.aeroporti.some((a) => a.codice === codice.toUpperCase())) || (!!luogo && luogo.toLowerCase().includes(dest.nome.toLowerCase()));

/** I voli confermati come tratte, con il verso (andata verso la destinazione, ritorno da lì). */
export function tratteVoli(dest: Destinazione, prenotazioni: Prenotazione[], date?: { dal: string; al: string }): Tratta[] {
  // a metà viaggio: serve per gli scali che non toccano la destinazione (es. Bari › Vienna)
  const meta = date ? new Date((istante(date.dal, '12:00', dest.fuso).getTime() + istante(date.al, '12:00', dest.fuso).getTime()) / 2) : null;
  return prenotazioni
    .filter((p) => p.confermata && (p.tipo === 'volo' || p.tipo === 'treno' || p.tipo === 'bus') && p.partenza?.data && p.partenza.ora && p.partenza.fuso && p.arrivo?.data && p.arrivo.ora && p.arrivo.fuso)
    .map((p) => {
      const parte = istante(p.partenza!.data!, p.partenza!.ora!, p.partenza!.fuso!);
      const verso: Tratta['verso'] = tocca(dest, p.partenza!.luogo, p.partenza!.codice) ? 'ritorno'
        : tocca(dest, p.arrivo!.luogo, p.arrivo!.codice) ? 'andata'
        : meta ? (parte < meta ? 'andata' : 'ritorno') : 'andata';
      return {
        id: 'pren-' + p.id, verso, mezzo: p.tipo === 'volo' ? 'aereo' : p.tipo === 'treno' ? 'treno' : 'bus',
        // un volo "da Bari" parte dall'aeroporto di Bari: senza codice si ricava dalla città, così la catena si chiude
        da: p.partenza!.codice || (p.tipo === 'volo' ? codiceCitta(p.partenza!.luogo) : null) || p.partenza!.luogo || '?',
        a: p.arrivo!.codice || (p.tipo === 'volo' ? codiceCitta(p.arrivo!.luogo) : null) || p.arrivo!.luogo || '?',
        partenza: istante(p.partenza!.data!, p.partenza!.ora!, p.partenza!.fuso!).toISOString(),
        arrivo: istante(p.arrivo!.data!, p.arrivo!.ora!, p.arrivo!.fuso!).toISOString(),
        fisso: true, note: [p.compagnia, p.numero].filter(Boolean).join(' '), fusi: [p.partenza!.fuso!, p.arrivo!.fuso!] as [string, string],
      } satisfies Tratta;
    });
}

export function catena(v: DatiCatena, dest: Destinazione, prenotazioni: Prenotazione[], manuali: Tratta[]): Tratta[] {
  const voli = tratteVoli(dest, prenotazioni, v.dal && v.al ? { dal: v.dal, al: v.al } : undefined);
  const out: Tratta[] = [...manuali, ...voli];
  const alloggio = v.alloggio?.nome || 'Alloggio';
  const volAndata = voli.filter((t) => t.verso === 'andata' && t.mezzo === 'aereo').sort((a, b) => b.arrivo.localeCompare(a.arrivo))[0];
  const volRitorno = voli.filter((t) => t.verso === 'ritorno' && t.mezzo === 'aereo').sort((a, b) => a.partenza.localeCompare(b.partenza))[0];
  const oA = opzioniVere(v, dest, 'andata').find((o) => o.id === v.trasferimento?.andata);
  const oR = opzioniVere(v, dest, 'ritorno').find((o) => o.id === v.trasferimento?.ritorno);
  if (volAndata && oA) out.push(trattaArrivo(new Date(volAndata.arrivo), oA, volAndata.a, alloggio, 'arrivo-trasf', dest.fuso));
  if (volRitorno && oR) out.push(trattaPartenza(new Date(volRitorno.partenza), oR, alloggio, volRitorno.da, 'ritorno-trasf', dest.fuso));
  return out.sort((a, b) => a.partenza.localeCompare(b.partenza));
}

/** Prezzo totale di un trasferimento per il gruppo. */
export function totaleTrasferimento(o: OpzioneTrasferimento, persone: number): number {
  return o.prezzo.per === 'testa' ? o.prezzo.importo * persone : o.prezzo.importo;
}

// ---------- La catena visiva: dalla porta di casa all'alloggio e ritorno ----------

const norma = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
/** Chiave di un posto: gli aeroporti si riconoscono dal codice o da "aeroporto di <città>". */
function chiavePosto(s: string): string {
  const sc = scalo(s);
  if (sc) return 'aero:' + sc.codice;
  const n = norma(s);
  if (/aeroporto|airport/.test(n)) { const x = SCALI.find((a) => n.includes(norma(a.citta))); if (x) return 'aero:' + x.codice; }
  return n.replace(/^stazione (di )?/, '');
}
export const stessoPosto = (a: string, b: string) => chiavePosto(a) === chiavePosto(b);
/** Nome leggibile di un posto: "BRI" diventa "Aeroporto di Bari". */
export const nomePosto = (s: string) => scalo(s)?.nome ?? s;

export type Nodo =
  | { k: 'casa'; verso: 'andata' | 'ritorno'; quando?: string }
  | { k: 'tratta'; verso: 'andata' | 'ritorno'; t: Tratta; nota?: { ok: boolean; testo: string } }
  | { k: 'buco'; verso: 'andata' | 'ritorno'; da: string; a: string; dopo?: string; prima?: string; azione: 'tratta' | 'volo'; testo: string }
  | { k: 'scelta'; verso: 'andata' | 'ritorno' }
  | { k: 'alloggio'; verso: 'andata' | 'ritorno'; quando?: string; orario?: string };

const durata = (min: number) => `${Math.floor(min / 60) ? Math.floor(min / 60) + ' h ' : ''}${min % 60 ? (min % 60) + ' min' : ''}`.trim();

/**
 * Catena in ordine per andata e ritorno. I buchi stanno dove manca un pezzo (tra due tratti che non si toccano,
 * un volo che manca, l'ultimo pezzo verso casa); ogni buco ha la sua azione. I margini li calcola il codice.
 */
export function catenaVisiva(v: DatiCatena, dest: Destinazione, prenotazioni: Prenotazione[], manuali: Tratta[], orari?: { checkin?: string; checkout?: string }): { andata: Nodo[]; ritorno: Nodo[] } {
  const tutte = catena(v, dest, prenotazioni, manuali);
  const problemi = controllaCatena(tutte);
  const nota = (t: Tratta, prima?: Tratta): { ok: boolean; testo: string } | undefined => {
    const pr = problemi.find((x) => x.tratta === t.id);
    if (pr) return { ok: false, testo: pr.testo };
    if (t.mezzo === 'aereo' && prima) {
      const min = Math.round((new Date(t.partenza).getTime() - new Date(prima.arrivo).getTime()) / 60000);
      return { ok: true, testo: `${durata(min)} prima del volo: margine giusto` };
    }
    return undefined;
  };
  const fa = (verso: 'andata' | 'ritorno'): Nodo[] => {
    const lista = tutte.filter((t) => t.verso === verso && !t.id.endsWith('-trasf'));
    const trasf = tutte.find((t) => t.id === (verso === 'andata' ? 'arrivo-trasf' : 'ritorno-trasf'));
    const volo = lista.filter((t) => t.mezzo === 'aereo');
    const out: Nodo[] = [];
    if (verso === 'andata') {
      out.push({ k: 'casa', verso, quando: lista[0]?.partenza });
      if (lista[0] && !/casa/i.test(lista[0].da) && lista[0].mezzo === 'aereo') out.push({ k: 'buco', verso, da: 'Casa', a: nomePosto(lista[0].da), prima: lista[0].partenza, azione: 'tratta', testo: `Come arrivate ${scalo(lista[0].da) ? "all'aeroporto" : 'alla partenza'}?` });
      lista.forEach((t, i) => {
        const prec = lista[i - 1];
        if (prec && !stessoPosto(prec.a, t.da)) out.push({ k: 'buco', verso, da: nomePosto(prec.a), a: nomePosto(t.da), dopo: prec.arrivo, prima: t.partenza, azione: 'tratta', testo: `Da ${nomePosto(prec.a)} a ${nomePosto(t.da)}: manca questo pezzo` });
        out.push({ k: 'tratta', verso, t, nota: nota(t, prec) });
      });
      if (!volo.length) out.push({ k: 'buco', verso, da: 'Italia', a: dest.nome, azione: 'volo', testo: 'Manca il viaggio di andata' });
      if (volo.length) out.push({ k: 'scelta', verso });
      out.push({ k: 'alloggio', verso, quando: trasf?.arrivo, orario: orari?.checkin });
    } else {
      out.push({ k: 'alloggio', verso, quando: trasf?.partenza, orario: orari?.checkout });
      if (volo.length) out.push({ k: 'scelta', verso });
      else out.push({ k: 'buco', verso, da: dest.nome, a: 'Italia', azione: 'volo', testo: 'Manca il viaggio di ritorno' });
      lista.forEach((t, i) => {
        const prec = i === 0 ? trasf : lista[i - 1];
        if (i > 0 && !stessoPosto(lista[i - 1].a, t.da)) out.push({ k: 'buco', verso, da: nomePosto(lista[i - 1].a), a: nomePosto(t.da), dopo: lista[i - 1].arrivo, prima: t.partenza, azione: 'tratta', testo: `Da ${nomePosto(lista[i - 1].a)} a ${nomePosto(t.da)}: manca questo pezzo` });
        out.push({ k: 'tratta', verso, t, nota: nota(t, prec) });
      });
      const ultimo = lista.at(-1);
      if (ultimo && !/casa/i.test(ultimo.a)) out.push({ k: 'buco', verso, da: nomePosto(ultimo.a), a: 'Casa', dopo: ultimo.arrivo, azione: 'tratta', testo: `Da ${nomePosto(ultimo.a)} a casa: come tornate?` });
      out.push({ k: 'casa', verso, quando: ultimo?.arrivo });
    }
    return out;
  };
  return { andata: fa('andata'), ritorno: fa('ritorno') };
}

/** Il primo pezzo della catena (per la Home): un tratto prenotato o un buco da riempire. */
export function primoPasso(c: { andata: Nodo[] }): Nodo | undefined {
  return c.andata.find((n) => n.k === 'tratta' || n.k === 'buco');
}
export { MARGINE };

/**
 * Viaggi creati con la versione di prima non hanno `confermata` sull'alloggio: se la posizione c'è (lat e lng),
 * l'alloggio vale come confermato. Si applica alla lettura del viaggio (dati/db.ts), così ogni schermata lo vede uguale.
 */
export function conAlloggioConfermato<V extends { alloggio?: { lat?: number; lng?: number; confermata?: boolean } }>(v: V): V {
  const a = v.alloggio;
  if (!a || a.confermata !== undefined || a.lat == null || a.lng == null) return v;
  return { ...v, alloggio: { ...a, confermata: true } };
}
