// Prenotazioni lette dall'AI e controllate dal codice prima di chiedere la conferma.
import { istante } from './date';
import { durataVolo } from './aeroporti';

export type TipoPrenotazione = 'volo' | 'alloggio' | 'treno' | 'bus' | 'altro';

export interface Punto { luogo: string | null; codice: string | null; data: string | null; ora: string | null; fuso: string | null }
export interface Estratta {
  tipo: TipoPrenotazione;
  titolo: string;
  compagnia: string | null;
  numero: string | null; // numero del volo o del treno
  partenza: Punto | null;
  arrivo: Punto | null;
  alloggio: { nome: string | null; indirizzo: string | null; checkin_data: string | null; checkin_ora: string | null; checkout_data: string | null; checkout_ora: string | null } | null;
  ospiti: number | null;
  codice: string | null; // classe "mai": resta sul telefono
  /** nomi completi dei passeggeri (classe "mai"): restano sul telefono, coperti */
  passeggeri?: string[];
  /** campi calcolati dal codice e non letti (es. 'arrivo'): si mostrano "da confermare" */
  stimati?: string[];
  prezzo: { importo: number; valuta: string } | null;
  incerto: string[];
}

export interface Prenotazione extends Estratta { id: string; fonte: 'testo' | 'pdf' | 'foto' | 'mano'; confermata: boolean }

const N = ['string', 'null'];
const PUNTO = { type: ['object', 'null'], additionalProperties: false, required: ['luogo', 'codice', 'data', 'ora', 'fuso'],
  properties: { luogo: { type: N }, codice: { type: N, description: 'codice IATA o stazione' }, data: { type: N, description: 'YYYY-MM-DD, ora locale del luogo' }, ora: { type: N, description: 'HH:MM, 24 ore, ora locale' }, fuso: { type: N, description: 'fuso IANA del luogo, es. Europe/Rome' } } };

/** Schema per le risposte strutturate: l'AI può rispondere solo in questa forma. */
export const SCHEMA_PRENOTAZIONI = {
  type: 'object', additionalProperties: false, required: ['prenotazioni'],
  properties: {
    prenotazioni: { type: 'array', items: {
      type: 'object', additionalProperties: false,
      required: ['tipo', 'titolo', 'compagnia', 'numero', 'partenza', 'arrivo', 'alloggio', 'ospiti', 'codice', 'passeggeri', 'prezzo', 'incerto'],
      properties: {
        tipo: { type: 'string', enum: ['volo', 'alloggio', 'treno', 'bus', 'altro'] },
        titolo: { type: 'string', description: 'breve, es. "Volo Bari › Budapest"' },
        compagnia: { type: N }, numero: { type: N },
        partenza: PUNTO, arrivo: PUNTO,
        alloggio: { type: ['object', 'null'], additionalProperties: false, required: ['nome', 'indirizzo', 'checkin_data', 'checkin_ora', 'checkout_data', 'checkout_ora'],
          properties: { nome: { type: N }, indirizzo: { type: N }, checkin_data: { type: N }, checkin_ora: { type: N }, checkout_data: { type: N }, checkout_ora: { type: N } } },
        ospiti: { type: ['integer', 'null'] },
        codice: { type: N, description: 'il segnaposto [CODICE_n] se presente, altrimenti null' },
        passeggeri: { type: 'array', items: { type: 'string' }, description: 'nomi dei passeggeri come scritti (restano sul telefono)' },
        prezzo: { type: ['object', 'null'], additionalProperties: false, required: ['importo', 'valuta'], properties: { importo: { type: 'number' }, valuta: { type: 'string' } } },
        incerto: { type: 'array', items: { type: 'string' }, description: 'campi letti con dubbio, in italiano' },
      } } },
  },
} as const;

const fusoValido = (f: string) => { try { new Intl.DateTimeFormat('it', { timeZone: f }); return true; } catch { return false; } };
const dataOk = (d: string | null) => !d || (/^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + 'T00:00:00Z')));
const oraOk = (o: string | null) => !o || /^([01]\d|2[0-3]):[0-5]\d$/.test(o);

export interface Controllo { campo: string; testo: string; grave: boolean }

/** Controlli del codice su una prenotazione letta: formato, ordine degli orari, date del viaggio. */
export function controllaPrenotazione(p: Estratta, viaggio: { dal: string; al: string } | null): Controllo[] {
  const c: Controllo[] = [];
  for (const [nome, pt] of [['partenza', p.partenza], ['arrivo', p.arrivo]] as const) {
    if (!pt) continue;
    if (!dataOk(pt.data)) c.push({ campo: nome, testo: `Data di ${nome} non leggibile.`, grave: true });
    if (!oraOk(pt.ora)) c.push({ campo: nome, testo: `Ora di ${nome} non leggibile.`, grave: true });
    if (pt.fuso && !fusoValido(pt.fuso)) c.push({ campo: nome, testo: `Fuso orario di ${nome} sconosciuto.`, grave: true });
    if (!pt.fuso && (pt.data || pt.ora)) c.push({ campo: nome, testo: `Scegliete l'ora di quale città vale per la ${nome}.`, grave: true });
  }
  if ((p.tipo === 'volo' || p.tipo === 'treno' || p.tipo === 'bus')) {
    if (!p.partenza?.data || !p.partenza.ora) c.push({ campo: 'partenza', testo: 'Manca data o ora di partenza.', grave: true });
    if (!p.arrivo?.data || !p.arrivo.ora) c.push({ campo: 'arrivo', testo: "Manca data o ora d'arrivo.", grave: true });
    const pa = p.partenza, ar = p.arrivo;
    if (pa?.data && pa.ora && pa.fuso && ar?.data && ar.ora && ar.fuso && !c.some((x) => x.grave)) {
      const a = istante(pa.data, pa.ora, pa.fuso), b = istante(ar.data, ar.ora, ar.fuso);
      const ore = (b.getTime() - a.getTime()) / 3600000;
      if (ore <= 0) c.push({ campo: 'arrivo', testo: "L'arrivo risulta prima della partenza: controllate gli orari.", grave: true });
      else if (ore > 20) c.push({ campo: 'arrivo', testo: `Il viaggio durerebbe ${Math.round(ore)} ore: controllate le date.`, grave: false });
    }
  }
  if (p.tipo === 'alloggio') {
    const a = p.alloggio;
    if (!a?.checkin_data || !a.checkout_data) c.push({ campo: 'alloggio', testo: 'Mancano le date di arrivo o partenza.', grave: true });
    else if (!dataOk(a.checkin_data) || !dataOk(a.checkout_data)) c.push({ campo: 'alloggio', testo: 'Date non leggibili.', grave: true });
    else if (a.checkout_data <= a.checkin_data) c.push({ campo: 'alloggio', testo: 'La partenza è prima dell\'arrivo.', grave: true });
    if (a && (!oraOk(a.checkin_ora) || !oraOk(a.checkout_ora))) c.push({ campo: 'alloggio', testo: 'Orari non leggibili.', grave: true });
  }
  if (viaggio) {
    const date = [p.partenza?.data, p.arrivo?.data, p.alloggio?.checkin_data, p.alloggio?.checkout_data].filter((d): d is string => !!d && dataOk(d));
    const fuori = date.filter((d) => d < giornoPrima(viaggio.dal) || d > giornoDopo(viaggio.al));
    if (fuori.length) c.push({ campo: 'date', testo: `Una data (${fuori[0]}) è fuori dalle date del viaggio.`, grave: false });
  }
  for (const x of p.incerto) c.push({ campo: 'incerto', testo: `Da controllare: ${x}.`, grave: false });
  return c;
}

function sposta(d: string, giorni: number) { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + giorni); return t.toISOString().slice(0, 10); }
const giornoPrima = (d: string) => sposta(d, -1);
const giornoDopo = (d: string) => sposta(d, 1);

/** Chiave per ordinare le prenotazioni nel tempo: data e ora di partenza o di check-in. */
function quando(p: Estratta): string {
  if (p.partenza?.data) return `${p.partenza.data}T${p.partenza.ora ?? '00:00'}`;
  if (p.alloggio?.checkin_data) return `${p.alloggio.checkin_data}T${p.alloggio.checkin_ora ?? '23:59'}`;
  return '9999';
}
/** Ordina dalla prima all'ultima; quelle senza data vanno in fondo. */
export function inOrdine<T extends Estratta>(lista: T[]): T[] {
  return [...lista].sort((a, b) => quando(a).localeCompare(quando(b)));
}

const normaNumero = (n: string | null) => (n ?? '').toUpperCase().replace(/\s+/g, '');

/**
 * Due carte d'imbarco dello stesso volo (stesso numero, stessa data di partenza) diventano UN volo
 * con più passeggeri. I nomi e i codici restano sul telefono; i codici diversi si tengono tutti.
 */
export function unisciStessoVolo<T extends Estratta>(lista: T[]): T[] {
  const out: T[] = [];
  for (const p of lista) {
    const gemello = p.tipo === 'volo' && p.numero && p.partenza?.data
      ? out.find((x) => x.tipo === 'volo' && normaNumero(x.numero) === normaNumero(p.numero) && x.partenza?.data === p.partenza!.data)
      : undefined;
    if (!gemello) { out.push({ ...p, passeggeri: [...(p.passeggeri ?? [])] }); continue; }
    const nomi = [...(gemello.passeggeri ?? [])];
    for (const n of p.passeggeri ?? []) if (!nomi.some((x) => x.toLowerCase() === n.toLowerCase())) nomi.push(n);
    const codici = [...new Set([gemello.codice, p.codice].filter((c): c is string => !!c).flatMap((c) => c.split(/,\s*/)))];
    // con i nomi si contano le persone (la stessa carta letta due volte non raddoppia); senza nomi ogni carta è una persona in più
    const ospiti = nomi.length ? Math.max(nomi.length, gemello.ospiti ?? 0, p.ospiti ?? 0) : (gemello.ospiti ?? 1) + (p.ospiti ?? 1);
    const imm = [...((gemello as { immagini?: Blob[] }).immagini ?? []), ...((p as { immagini?: Blob[] }).immagini ?? [])];
    if (imm.length) (gemello as { immagini?: Blob[] }).immagini = imm;
    // se una delle due carte ha l'orario d'arrivo e l'altra no, si tiene quello letto
    // un orario letto vale più di uno stimato dalla tratta
    const stimG = !!gemello.stimati?.includes('arrivo'), stimP = !!p.stimati?.includes('arrivo');
    const prendiP = !!p.arrivo?.ora && (!gemello.arrivo?.ora || (stimG && !stimP));
    const arrivo = prendiP ? p.arrivo : gemello.arrivo ?? p.arrivo;
    const stimati = (prendiP ? p.stimati : gemello.stimati) ?? [];
    Object.assign(gemello, { passeggeri: nomi, ospiti, codice: codici.join(', ') || null, arrivo, stimati, incerto: [...new Set([...gemello.incerto, ...p.incerto])] });
  }
  return out;
}

/**
 * Orario d'arrivo mancante di un volo: lo stima il codice dalla tratta (distanza tra gli scali) e lo segna "da confermare".
 * Se non si conoscono gli scali, l'orario resta vuoto e la conferma chiede di scriverlo.
 */
export function stimaArrivo<T extends Estratta>(p: T): T {
  if (p.tipo !== 'volo' || !p.partenza?.data || !p.partenza.ora || !p.partenza.fuso || p.arrivo?.ora) return p;
  const min = durataVolo(p.partenza.codice ?? '', p.arrivo?.codice ?? '');
  if (!min || !p.arrivo?.fuso) return p;
  const arr = new Date(istante(p.partenza.data, p.partenza.ora, p.partenza.fuso).getTime() + min * 60000);
  const parti = new Intl.DateTimeFormat('en-CA', { timeZone: p.arrivo.fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(arr);
  const v = (t: string) => parti.find((x) => x.type === t)!.value;
  return {
    ...p,
    arrivo: { ...p.arrivo, data: `${v('year')}-${v('month')}-${v('day')}`, ora: `${v('hour')}:${v('minute')}` },
    stimati: [...new Set([...(p.stimati ?? []), 'arrivo'])],
    incerto: p.incerto.filter((x) => !/arriv/i.test(x)),
  };
}
