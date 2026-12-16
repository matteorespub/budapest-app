// Cerca (fetta 4): il motore deterministico. Il codice filtra e ordina (tempi, aperture all'ora d'arrivo, prezzo,
// criteri); il Cercatore (Claude) ragiona solo sui risultati e scrive il parere, con una chiamata per ricerca.
// Nessuna funzione qui modifica il piano: si calcola la versione nuova, si mostra cosa cambia, poi si conferma.

import { stima, hm, type Orario, type Punto, type Calcolo, type Riga, type Voce, type Giorno } from './piano';
import { statoAdesso, ultimaVoce, prossimaVoce, fineRiga, type StatoGiornata } from './giornata';
import { fiorini, euro, inEuro, type Cambio } from './valuta';
import type { Locale } from './destinazioni';

export type TipoCerca = 'mangiare' | 'caffe' | 'bere' | 'servizi';

/** Un posto trovato dalla fonte dei luoghi (Google Places, catalogo simulato o ricerca web del Cercatore). */
export interface Posto extends Punto {
  id: string;
  nome: string;
  cat: TipoCerca;
  /** cosa è, in parole: "Cucina ungherese", "Enoteca" */
  genere: string;
  /** valori dei criteri che soddisfa (ung, street, tranq, vino, farmacia…) */
  tag: string[];
  /** parole per il testo libero: cucine e piatti ("georgiana", "khachapuri") */
  cucina?: string[];
  cucinaDaRicerca?: string;
  /** fascia di prezzo 1-3 (0 = non si paga / non si sa) */
  fascia: number;
  /** spesa tipica a testa in fiorini (stima della fonte) */
  ft?: number;
  voto?: number;
  recensioni?: number;
  turistico?: boolean;
  /** null = orari non noti: il posto non si esclude, si dice "orari da verificare" */
  orari: Orario[] | null;
  attesa?: string;
  pro?: string[];
  contro?: string[];
  /** piatti e prezzi in fiorini */
  piatti?: [string, number][];
  nota?: string;
  fonte: 'google' | 'catalogo' | 'web';
  fonteWeb?: { titolo: string; url: string; data: string };
  controllato?: string;
  googleId?: string;
  indirizzo?: string;
  mapsUrl?: string;
}

export interface Criteri {
  cosa: string[];
  prezzo: string[];
  atm: string[];
  /** come arrivarci: solo a piedi, oppure anche con i mezzi */
  arrivo: 'piedi' | 'mezzi';
  /** tempo totale massimo per arrivare, in minuti */
  max: number;
  noTur: boolean;
  nascondiChiusi?: boolean;
  origine?: 'alloggio' | 'gps' | 'citta';
  /** dettagli scritti a mano ("cucina georgiana", "lei non mangia piccante") */
  testo: string;
  /** Sorprendimi: cucine e opzioni che non avreste pensato */
  sorpresa?: boolean;
}

/** Il momento della ricerca: dove siete e quando arrivate, calcolato dal piano. */
export interface Momento {
  data: string;
  /** minuti dalla mezzanotte: da quando si cerca (adesso, o stasera dopo cena per "bere la sera") */
  ora: number;
  qui: Punto;
  /** pranzo o cena libera nel piano: da quando a quando */
  slot?: { da: number; a: number; tipo: 'pranzo' | 'cena' };
  /** la tappa successiva (es. l'Opera alle 13:55) */
  dopo?: { nome: string; ora: number; punto?: Punto };
}

type Opz = [string, string, string?];
export interface Gruppo { id: 'cosa' | 'prezzo' | 'atm'; n: string; multi: boolean; opz: Opz[] }
export interface Categoria { id: TipoCerca; n: string; d: string; titolo: string; gruppi: Gruppo[]; arrivo: Criteri['arrivo']; max: number }

/** Le soglie di prezzo a testa, in fiorini: l'euro accanto lo calcola il codice con il cambio salvato. */
export const SOGLIE: Partial<Record<TipoCerca, number[]>> = { mangiare: [3500, 7000], caffe: [2000], bere: [2500, 4500] };

export const CAT: Record<TipoCerca, Categoria> = {
  mangiare: { id: 'mangiare', n: 'Mangiare', d: 'pranzo, cena, uno spuntino', titolo: 'Pranzo qui vicino', arrivo: 'piedi', max: 10, gruppi: [
    { id: 'cosa', n: 'Cosa vi va', multi: true, opz: [['ung', 'Ungherese tradizionale', 'gulasch, pörkölt, lángos'], ['street', 'Street food', 'veloce, in piedi o quasi'], ['zuppe', 'Zuppe e piatti leggeri', 'főzelék, zuppe calde'], ['veg', 'Vegetariano'], ['mondo', 'Cucine del mondo', 'italiana, ebraica, asiatica']] },
    { id: 'prezzo', n: 'Quanto a testa', multi: true, opz: [['1', '€'], ['2', '€€'], ['3', '€€€']] },
    { id: 'atm', n: 'Che posto', multi: true, opz: [['tipico', 'Tipico', 'dove mangiano gli ungheresi'], ['tranq', 'Tranquillo', 'si parla e ci si scalda'], ['veloce', 'Veloce', "si mangia in mezz'ora"]] }] },
  caffe: { id: 'caffe', n: 'Caffè e dolci', d: 'una pausa al caldo', titolo: 'Caffè e dolci', arrivo: 'piedi', max: 10, gruppi: [
    { id: 'cosa', n: 'Cosa cercate', multi: true, opz: [['storico', 'Caffè storico', "sale d'epoca"], ['dolci', 'Dolci e strudel', 'rétes, torte'], ['spec', 'Caffè fatto bene', 'specialty']] },
    { id: 'prezzo', n: 'Quanto a testa', multi: true, opz: [['1', '€'], ['2', '€€']] },
    { id: 'atm', n: 'Che posto', multi: true, opz: [['tranq', 'Sedersi al caldo'], ['veloce', 'Da portare via']] }] },
  bere: { id: 'bere', n: 'Bere la sera', d: 'vino, birra, cocktail', titolo: 'Un posto per la sera', arrivo: 'mezzi', max: 20, gruppi: [
    { id: 'cosa', n: 'Cosa bere', multi: true, opz: [['vino', 'Vino ungherese', 'Tokaj, Eger'], ['birra', 'Birra', 'artigianale'], ['cocktail', 'Cocktail']] },
    { id: 'prezzo', n: 'Quanto a testa', multi: true, opz: [['1', '€'], ['2', '€€'], ['3', '€€€']] },
    { id: 'atm', n: 'Che posto', multi: true, opz: [['tranq', 'Tranquillo'], ['tipico', 'Tipico'], ['vivace', 'Vivace']] }] },
  servizi: { id: 'servizi', n: 'Servizi', d: 'farmacia, bancomat, bagno, spesa', titolo: 'Servizi qui vicino', arrivo: 'piedi', max: 15, gruppi: [
    { id: 'cosa', n: 'Cosa serve', multi: false, opz: [['farmacia', 'Farmacia'], ['atm', 'Bancomat'], ['wc', 'Bagno'], ['spesa', 'Supermercato']] }] },
};

/** Le categorie con le parole della destinazione: cucina e bevande del posto, mai quelle di un'altra città. */
export function catPer(loc: Locale): Record<TipoCerca, Categoria> {
  const m = CAT.mangiare, b = CAT.bere;
  const sost = (g: Gruppo, id: string, o: Opz): Gruppo => ({ ...g, opz: g.opz.map((x) => (x[0] === id ? o : x)) });
  return { ...CAT,
    mangiare: { ...m, gruppi: [sost(m.gruppi[0], 'ung', ['ung', loc.cucina, loc.piatti]), m.gruppi[1], sost(m.gruppi[2], 'tipico', ['tipico', 'Tipico', `dove mangiano ${loc.abitanti}`])] },
    bere: { ...b, gruppi: [sost(b.gruppi[0], 'vino', ['vino', loc.bere, loc.vini]), ...b.gruppi.slice(1)] } };
}

/** Quanto deve restare aperto dopo l'arrivo perché abbia senso andarci (minuti). */
const PERMANENZA: Record<TipoCerca, number> = { mangiare: 45, caffe: 20, bere: 60, servizi: 5 };
/** Quanto si resta, per il piano. */
export const DURATA: Record<TipoCerca, number> = { mangiare: 60, caffe: 30, bere: 90, servizi: 15 };

export function criteriBase(cat: TipoCerca): Criteri {
  const c = CAT[cat];
  return { cosa: [], prezzo: [], atm: [], arrivo: c.arrivo, max: c.max, noTur: cat !== 'servizi', nascondiChiusi: true, testo: '' };
}

// ---------- prezzi: sempre fiorini con l'euro accanto ----------

/** "4.500 Ft · 12 €" in Ungheria; dove si paga in euro, solo "12 €". Un solo prezzo, senza simboli in più. */
export function prezzoDoppio(ft: number, cambio: Cambio, valuta = 'HUF'): string {
  const e = euro(Math.round(inEuro(ft, cambio)));
  return valuta === 'HUF' ? `${fiorini(ft)} · ${e}` : e;
}
/** Etichetta della fascia di prezzo a testa: "fino a 3.500 Ft · 9 €", "3.500–7.000 Ft · 9–18 €", "oltre 7.000 Ft · 18 €". */
export function fasciaTesto(cat: TipoCerca, f: string, cambio: Cambio, valuta = 'HUF'): string {
  const s = SOGLIE[cat];
  if (!s) return '';
  const i = Number(f) - 1;
  const ft = (n: number) => fiorini(n).replace(' Ft', '');
  const e = (n: number) => String(Math.round(inEuro(n, cambio)));
  const huf = valuta === 'HUF';
  if (i === 0) return huf ? `fino a ${ft(s[0])} Ft · ${e(s[0])} €` : `fino a ${e(s[0])} €`;
  if (i >= s.length) { const x = s[s.length - 1]; return huf ? `oltre ${ft(x)} Ft · ${e(x)} €` : `oltre ${e(x)} €`; }
  return huf ? `${ft(s[i - 1])}–${ft(s[i])} Ft · ${e(s[i - 1])}–${e(s[i])} €` : `${e(s[i - 1])}–${e(s[i])} €`;
}

// ---------- tempi e aperture ----------

/** Come si arriva: a piedi e con i mezzi (stima in linea retta, come nel resto dell'app), e il modo più rapido ammesso. */
export function tempi(qui: Punto, p: Punto, arrivo: Criteri['arrivo']): { piedi: number; mezzi: number; min: number; modo: 'piedi' | 'mezzi' } {
  const s = stima(qui, p);
  const piedi = Math.max(1, s.piedi);
  if (arrivo === 'mezzi' && s.mezzi < piedi) return { piedi, mezzi: s.mezzi, min: s.mezzi, modo: 'mezzi' };
  return { piedi, mezzi: s.mezzi, min: piedi, modo: 'piedi' };
}

/**
 * Il posto è aperto all'ora d'arrivo, e resta aperto abbastanza? Considera anche gli orari della sera prima che
 * passano la mezzanotte. Restituisce null se gli orari non si sanno.
 */
export function apertura(orari: Orario[] | null, data: string, arrivo: number, permanenza: number): { aperto: boolean; chiude?: number; apre?: number } | null {
  if (!orari) return null;
  if ([0, 1, 2, 3, 4, 5, 6].every((g) => orari.some((o) => o.giorno === g && o.apre === 0 && o.chiude >= 1440))) return { aperto: true };
  const spostamento = Math.floor(arrivo / 1440);
  const base = spostamento * 1440;
  const locale = arrivo - base;
  const g = (new Date(data + 'T12:00:00Z').getUTCDay() + spostamento + 7) % 7;
  const oggi = orari.filter((o) => o.giorno === g);
  const ieri = orari.filter((o) => o.giorno === (g + 6) % 7 && o.chiude > 1440).map((o) => ({ ...o, apre: 0, chiude: o.chiude - 1440 }));
  const fasce = [...ieri, ...oggi];
  const dentro = fasce.find((o) => locale >= o.apre && locale < o.chiude);
  if (dentro) return { aperto: locale + permanenza <= dentro.chiude, chiude: dentro.chiude + base };
  const dopo = fasce.filter((o) => o.apre > locale).sort((a, b) => a.apre - b.apre)[0];
  return { aperto: false, apre: dopo ? dopo.apre + base : undefined };
}

// ---------- il testo libero ----------

const norma = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Cucine riconosciute nel testo libero: diventano un criterio vero (filtro), non solo una nota. */
const CUCINE: [RegExp, string][] = [
  [/georgian|gruz|khachapuri|hachapuri|khinkali|hacsapuri/, 'georgiana'], [/thailand|\bthai\b|pad thai/, 'thailandese'], [/giappon|sushi|ramen/, 'giapponese'], [/indian/, 'indiana'], [/vietnam|pho\b/, 'vietnamita'],
  [/italian|pizza|pasta/, 'italiana'], [/ebraic|kosher|israel/, 'ebraica'], [/mediorient|libanes|falafel|hummus/, 'mediorientale'],
  [/messican|taco/, 'messicana'], [/vegan/, 'vegana'], [/cines/, 'cinese'], [/turc|kebab/, 'turca'], [/greca|gyros/, 'greca'],
];
export function cucinaDa(testo: string): string | null {
  const t = norma(testo);
  return CUCINE.find(([re]) => re.test(t))?.[1] ?? null;
}

const PAROLE_VUOTE = new Set(['cucina', 'qualcosa', 'buono', 'buona', 'posto', 'locale', 'vicino', 'dove', 'per', 'con', 'senza', 'non', 'che', 'una', 'uno', 'del', 'della', 'fatto', 'bene']);
const parole = (t: string) => norma(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !PAROLE_VUOTE.has(w));

// ---------- filtro e ordinamento ----------

export interface Risultato extends Posto {
  cucinaDaVerificare?: boolean;
  senzaPartenza?: boolean;
  min: number; modo: 'piedi' | 'mezzi'; piedi: number;
  /** ora d'arrivo (minuti) */
  arrivo: number;
  chiude?: number;
  /** orari non noti */
  orariIgnoti: boolean;
  chiusoAllArrivo?: boolean;
  apre?: number;
  chiudePresto?: boolean;
  /** minuti a tavola prima della tappa successiva (solo pasto con slot) */
  aTavola?: number;
  punti: number;
  /** posizione nella classifica "per voi" (1 = il migliore) */
  rk: number;
}
export interface Escluso { posto: Posto; motivo: string }
export type Ordine = 'voi' | 'vicini' | 'prezzo';

export function etichetta(cat: TipoCerca, gruppo: Gruppo['id'], vals: string[]): string {
  const g = CAT[cat].gruppi.find((x) => x.id === gruppo);
  return vals.map((v) => g?.opz.find((o) => o[0] === v)?.[1] ?? v).join(', ');
}

/** Filtra e ordina. Deterministico: stessi dati, stesso risultato. */
export function valuta(posti: Posto[], cat: TipoCerca, c: Criteri, m: Momento, ord: Ordine = 'voi'): { out: Risultato[]; esc: Escluso[] } {
  const out: Risultato[] = [];
  const esc: Escluso[] = [];
  const nome = c.testo.match(/^\s*nome:\s*(.+?)\s*$/i)?.[1];
  const cucina = nome ? '' : cucinaDa(c.testo);
  const altre = parole(c.testo.replace(/cucina\s+\w+/i, ''));
  for (const p of posti.filter((x) => x.cat === cat)) {
    const t = tempi(m.qui, p, c.arrivo);
    const senzaPartenza = c.origine === 'citta';
    const arrivo = m.ora + (senzaPartenza ? 0 : t.min);
    const ap = apertura(p.orari, m.data, arrivo, 0);
    const chiuso = ap?.aperto === false;
    const chiudePresto = ap?.aperto && ap.chiude !== undefined && ap.chiude - arrivo < PERMANENZA[cat];
    if (!senzaPartenza && t.min > c.max) { esc.push({ posto: p, motivo: c.arrivo === 'piedi' && t.mezzi < t.piedi ? `${t.piedi} min a piedi (coi mezzi ${t.mezzi})` : `${t.min} min ${t.modo === 'mezzi' ? 'coi mezzi' : 'a piedi'}` }); continue; }
    if (chiuso && c.nascondiChiusi !== false) {
      esc.push({ posto: p, motivo: ap.apre !== undefined ? `apre alle ${hm(ap.apre)}` : 'chiuso a quell\'ora' });
      continue;
    }
    if (nome && !norma(p.nome).includes(norma(nome))) { esc.push({ posto: p, motivo: 'nome diverso' }); continue; }
    const cucinaConfermata = !!cucina && ((p.cucina ?? []).includes(cucina) || cucinaDa(p.genere + ' ' + p.nome) === cucina);
    const cucinaDaVerificare = !!cucina && !cucinaConfermata && p.cucinaDaRicerca === cucina && !(p.cucina ?? []).some((x) => !['asian', 'asian_fusion', 'fusion', 'western', 'international', 'european'].includes(x));
    if (cucina && !cucinaConfermata && !cucinaDaVerificare) { esc.push({ posto: p, motivo: `cucina ${cucina} non identificata` }); continue; }
    if (!cucina && c.cosa.length && !c.cosa.some((v) => p.tag.includes(v))) { esc.push({ posto: p, motivo: `non è ${etichetta(cat, 'cosa', c.cosa).toLowerCase()}` }); continue; }
    if (c.prezzo.length && p.fascia && !c.prezzo.includes(String(p.fascia))) { esc.push({ posto: p, motivo: 'fuori prezzo' }); continue; }
    let s = (p.voto ?? 4) * 2;
    c.atm.forEach((a) => { if (p.tag.includes(a)) s += 1.5; });
    if (c.noTur && p.turistico) s -= 3;
    if (!senzaPartenza) s -= t.min * 0.08;
    if (chiuso) s -= 4;
    else if (chiudePresto) s -= 1;
    const testoPosto = norma([p.nome, p.genere, ...(p.cucina ?? []), ...(p.piatti ?? []).map((x) => x[0]), p.nota ?? '', ...(p.pro ?? [])].join(' '));
    altre.forEach((w) => { if (testoPosto.includes(w)) s += 1.5; });
    if (c.sorpresa && !p.tag.includes('ung') && !p.tag.includes('storico')) s += 2;
    let aTavola: number | undefined;
    if (!senzaPartenza && cat === 'mangiare' && m.slot) { aTavola = m.slot.a - arrivo; if (aTavola < 30) s -= 2; }
    out.push({ ...p, senzaPartenza, cucinaDaVerificare, min: t.min, modo: t.modo, piedi: t.piedi, arrivo, chiude: ap?.chiude, apre: ap?.apre, chiusoAllArrivo: chiuso, chiudePresto, orariIgnoti: !ap, aTavola, punti: Math.round(s * 100) / 100, rk: 0 });
  }
  let lista = out;
  // Sorprendimi: un posto per genere, i più diversi tra loro
  if (c.sorpresa) {
    const visti = new Set<string>();
    lista = [...out].sort((a, b) => b.punti - a.punti).filter((x) => { const k = x.genere; if (visti.has(k)) { esc.push({ posto: x, motivo: 'un altro posto dello stesso genere è più adatto' }); return false; } visti.add(k); return true; });
  }
  const rank = [...lista].sort((a, b) => Number(a.cucinaDaVerificare) - Number(b.cucinaDaVerificare) || b.punti - a.punti || a.min - b.min || a.nome.localeCompare(b.nome)).map((x) => x.id);
  lista.forEach((x) => { x.rk = rank.indexOf(x.id) + 1; });
  return { out: ordina(lista, c.origine === 'citta' && ord === 'vicini' ? 'voi' : ord), esc };
}

export function ordina(lista: Risultato[], ord: Ordine): Risultato[] {
  const f = ord === 'vicini' ? (a: Risultato, b: Risultato) => a.min - b.min || a.rk - b.rk
    : ord === 'prezzo' ? (a: Risultato, b: Risultato) => (a.ft ?? 1e9) - (b.ft ?? 1e9) || a.rk - b.rk
    : (a: Risultato, b: Risultato) => a.rk - b.rk;
  return [...lista].sort((a, b) => Number(!!a.cucinaDaVerificare) - Number(!!b.cucinaDaVerificare) || f(a, b));
}

/** Con pochi risultati: quale criterio allargare per trovarne di più (il primo che ne aggiunge di più). */
export function allargamento(posti: Posto[], cat: TipoCerca, c: Criteri, m: Momento): { criteri: Criteri; testo: string; n: number } | null {
  const base = valuta(posti, cat, c, m).out.length;
  const prove: [Criteri, string][] = [];
  const g = CAT[cat].gruppi.map((x) => x.id);
  if (g.includes('prezzo') && c.prezzo.length) prove.push([{ ...c, prezzo: [] }, 'qualsiasi prezzo']);
  if (c.origine !== 'citta' && c.arrivo === 'piedi') prove.push([{ ...c, arrivo: 'mezzi', max: Math.max(c.max, 20) }, 'anche con i mezzi']);
  else if (c.origine !== 'citta' && c.max < 30) prove.push([{ ...c, max: 30 }, 'fino a 30 minuti']);
  if (cat !== 'servizi' && c.cosa.length) prove.push([{ ...c, cosa: [] }, 'qualsiasi genere']);
  let best: { criteri: Criteri; testo: string; n: number } | null = null;
  for (const [cr, testo] of prove) {
    const n = valuta(posti, cat, cr, m).out.length;
    if (n > base && (!best || n > best.n)) best = { criteri: cr, testo, n };
  }
  return best;
}

/** Il motivo della scelta nel confronto, calcolato dal codice. */
export function migliore(xs: Risultato[], cat: TipoCerca): { id: string; motivo: string } | null {
  if (!xs.length) return null;
  const b = [...xs].sort((a, b2) => a.rk - b2.rk)[0];
  const r: string[] = [];
  if (!b.turistico) r.push('non è un posto per turisti');
  if (!b.senzaPartenza && b.min === Math.min(...xs.map((x) => x.min))) r.push('è il più vicino');
  if (b.ft !== undefined && b.ft === Math.min(...xs.map((x) => x.ft ?? 1e9))) r.push('spendete meno');
  if (cat === 'mangiare' && b.aTavola !== undefined && b.aTavola >= 45) r.push('ci state comodi prima della tappa dopo');
  return { id: b.id, motivo: (r.slice(0, 3).join(', ') || 'ha le recensioni migliori') + '.' };
}

// ---------- capire la barra e affinare a parole ----------

/** La barra sola: domanda (informazioni) o ricerca di un tipo di posto, con i criteri già capiti. Codice, niente AI. */
export function capisci(testo: string): { info: true } | { info: false; cat: TipoCerca; criteri: Partial<Criteri> } {
  const t = norma(testo);
  const dom = /\?|perch|come si|si puo|si lascia|mancia|vale |quanto costa|cos'e|cosa vuol|che cos|orari|e vero/.test(t);
  if (dom && !/dove|vicin|trova|cerc/.test(t)) return { info: true };
  if (/farmac|medicin|aspirin|cerott/.test(t)) return { info: false, cat: 'servizi', criteri: { cosa: ['farmacia'] } };
  if (/bancomat|\batm\b|contanti|preliev/.test(t)) return { info: false, cat: 'servizi', criteri: { cosa: ['atm'] } };
  if (/bagn|toilet|\bwc\b/.test(t)) return { info: false, cat: 'servizi', criteri: { cosa: ['wc'] } };
  const marca = t.match(/\b(?:interspar|spar|lidl|aldi|tesco|penny|auchan|coop)\b/)?.[0];
  if (marca || /supermerc|alimentari|spesa|acqua/.test(t)) return { info: false, cat: 'servizi', criteri: { cosa: ['spesa'], ...(marca ? { testo: 'nome: ' + marca, nascondiChiusi: false } : {}) } };
  if (/caff|dolc|strudel|retes|torta|pasticc|cioccolat/.test(t)) {
    const cosa = /strudel|retes|dolc|torta|pasticc/.test(t) ? ['dolci'] : /storic/.test(t) ? ['storico'] : [];
    return { info: false, cat: 'caffe', criteri: /storico|con\s|senza|terrazza/.test(t) ? { cosa: [], testo: testo.trim() } : { cosa } };
  }
  if (/vino|birr|cocktail|\bbere\b|stasera|aperitiv|pub\b|\bbar\b/.test(t)) {
    const cosa = /vino/.test(t) ? ['vino'] : /birr/.test(t) ? ['birra'] : /cocktail/.test(t) ? ['cocktail'] : [];
    return { info: false, cat: 'bere', criteri: { cosa, ...(/con\s|senza|terrazza|musica/.test(t) ? { cosa: [], testo: testo.trim() } : {}), ...(/mezzi|tram|metro/.test(t) ? { arrivo: 'mezzi' as const } : {}) } };
  }
  // nessuna parola di cibo: non è una ricerca di posti ("ho freddo", una domanda senza "?"): va al Cercatore come domanda libera
  if (!cucinaDa(testo) && !/mangi|pranz|cena|cenar|ristor|trattor|osteri|fame|cucin|piatt|pizz|panin|sushi|spuntin|colazion|gulasch|langos|zupp|veg|street|tipic|ungher|econom|non car|bistro|burger|kebab/.test(t)) return { info: true };
  const cr: Partial<Criteri> = {};
  const cucina = cucinaDa(testo);
  if (cucina) { cr.testo = testo.trim(); cr.cosa = []; }
  else if (/veg/.test(t)) cr.cosa = ['veg'];
  else if (/street|langos|veloce/.test(t)) cr.cosa = ['street'];
  else if (/zupp|legger/.test(t)) cr.cosa = ['zuppe'];
  else if (/gulasch|ungher|tipic/.test(t)) { cr.cosa = ['ung']; cr.testo = testo.trim(); }
  if (/econom|non car|poco|spender poco/.test(t)) cr.prezzo = ['1'];
  if (!cr.testo && /senza|con\s|burger|manzo|bistecc|halal|glutin|allerg|terrazz|carne|pesce|colazione|brunch/.test(t)) cr.testo = testo.trim();
  if (/tranquill/.test(t)) cr.atm = ['tranq'];
  if (/vicin/.test(t)) cr.max = 5;
  return { info: false, cat: 'mangiare', criteri: cr };
}

/** Affinare a parole: le richieste comuni diventano criteri; il resto va al Cercatore come nota. */
export function affina(testo: string, cat: TipoCerca, c: Criteri): { criteri: Criteri; msg: string; nota: boolean } {
  const t = norma(testo);
  if (/anche.*chius|ignora.*orar/.test(t)) return { criteri: { ...c, nascondiChiusi: false }, msg: 'Mostro anche i posti chiusi all’arrivo.', nota: false };
  if (/solo.*apert|nascondi.*chius/.test(t)) return { criteri: { ...c, nascondiChiusi: true }, msg: 'Nascondo i posti che risultano chiusi all’arrivo.', nota: false };
  if (/econom|meno car|spender|costa meno/.test(t) && cat !== 'servizi') return { criteri: { ...c, prezzo: ['1'] }, msg: 'Ho tenuto solo i posti più economici.', nota: false };
  if (/mezzi|tram|metro|bus/.test(t)) return { criteri: { ...c, arrivo: 'mezzi', max: Math.max(c.max, 20) }, msg: 'Conto anche i posti raggiungibili con i mezzi.', nota: false };
  if (/vicin|cammin|freddo|stanch/.test(t)) return { criteri: { ...c, arrivo: 'piedi', max: 5 }, msg: 'Solo posti entro 5 minuti a piedi.', nota: false };
  if (/veg/.test(t) && cat === 'mangiare') return { criteri: { ...c, cosa: ['veg'] }, msg: 'Solo posti con piatti vegetariani.', nota: false };
  if (/subito|veloc|fretta/.test(t)) return { criteri: { ...c, atm: ['veloce'] }, msg: 'Prima i posti dove si fa presto.', nota: false };
  if (/tranquill|calm|rumor/.test(t)) return { criteri: { ...c, atm: ['tranq'] }, msg: 'Prima i posti tranquilli.', nota: false };
  if (/qualsiasi|tutto|allarga/.test(t)) return { criteri: { ...c, arrivo: 'mezzi', max: Math.max(c.max, 30) }, msg: 'Ho allargato la zona raggiungibile, anche coi mezzi. Gli altri filtri restano uguali.', nota: false };
  if (cucinaDa(testo)) return { criteri: { ...c, cosa: [], testo: testo.trim() }, msg: `Cerco ${testo.trim()}.`, nota: false };
  return { criteri: { ...c, testo: [c.testo, testo.trim()].filter(Boolean).join('; ') }, msg: `Ne tengo conto: rileggo i posti cercando «${testo.trim()}».`, nota: true };
}

// ---------- il momento, dal piano ----------

type RigaV = Extract<Riga, { t: 'voce' }>;
const durataOre = (m: number) => `${Math.floor(m / 60)} ore${m % 60 ? ` e ${m % 60} minuti` : ''}`.replace(/^1 ore/, "un'ora");

/** Dove siete, stimato dal piano (come in Adesso): alla tappa, a metà strada, o all'ultima tappa fatta. */
export function posizioneStimata(calc: Calcolo | null, st: StatoGiornata, t: number, casa: Punto): Punto {
  if (!calc || !st.riga) return casa;
  const r = st.riga;
  if (r.t === 'voce' && r.luogo) return r.luogo;
  if (r.t === 'spost') { const f = Math.max(0, Math.min(1, (t - r.ora) / Math.max(1, r.s.minuti))); return { lat: r.da.lat + (r.a.lat - r.da.lat) * f, lng: r.da.lng + (r.a.lng - r.da.lng) * f }; }
  if (st.tipo === 'sera' || st.tipo === 'prima') return casa;
  return ultimaVoce(calc, t)?.luogo ?? casa;
}

export interface Proposta { cat: TipoCerca; titolo: string; testo: string; bottone: string }

/** La proposta legata al momento: pranzo, cena, pausa, sera. Calcolata dal codice dall'ora e dal piano. */
export function proposta(calc: Calcolo | null, t: number, nome: (r: RigaV) => string): Proposta {
  const pasti = calc?.righe.filter((r): r is Extract<Riga, { t: 'pasto' }> => r.t === 'pasto') ?? [];
  const pasto = pasti.find((r) => t >= r.ora - 60 && t < r.fine);
  if (pasto) {
    const nx = calc ? prossimaVoce(calc, pasto.fine - 1) : undefined;
    const min = pasto.fine - pasto.ora;
    const libero = min === 60 ? "un'ora libera" : min > 60 ? `${durataOre(min)} liberi` : `${min} minuti liberi`;
    return { cat: 'mangiare', titolo: pasto.tipo === 'pranzo' ? 'È ora di pranzo' : 'È ora di cena',
      testo: `Avete ${libero} qui vicino${nx ? `, poi ${nome(nx)} alle ${hm(nx.ora)}` : ''}.`,
      bottone: pasto.tipo === 'pranzo' ? 'Cerca il pranzo' : 'Cerca la cena' };
  }
  const fine = calc?.rientro ?? null;
  if (t >= 20 * 60 || (fine !== null && t >= fine)) return { cat: 'bere', titolo: 'Un bicchiere prima di rientrare?', testo: 'I posti aperti dopo cena, a piedi o con un tram.', bottone: 'Cerca un posto per la sera' };
  if (t >= 15 * 60) return { cat: 'caffe', titolo: 'Una pausa al caldo', testo: 'Caffè e pasticcerie aperti adesso, vicino a voi.', bottone: 'Cerca caffè e dolci' };
  return { cat: 'caffe', titolo: 'Un caffè prima di ripartire?', testo: 'Posti aperti adesso, a pochi minuti da voi.', bottone: 'Cerca un caffè' };
}

/** Il momento della ricerca per una categoria: "bere la sera" guarda a dopo cena, il resto ad adesso. */
export function momentoPer(cat: TipoCerca, data: string, t: number, calc: Calcolo | null, casa: Punto, nome: (r: RigaV) => string): Momento {
  let ora = t;
  if (cat === 'bere') {
    const cena = calc?.righe.find((r): r is Extract<Riga, { t: 'pasto' }> => r.t === 'pasto' && r.tipo === 'cena');
    ora = Math.max(t, cena ? fineRiga(cena) : 21 * 60 + 30);
  }
  const st = calc ? statoAdesso(calc, ora) : ({ tipo: 'vuoto' } as StatoGiornata);
  const qui = posizioneStimata(calc, st, ora, casa);
  let slot: Momento['slot'], dopo: Momento['dopo'];
  if (cat === 'mangiare' && calc) {
    const p = calc.righe.find((r): r is Extract<Riga, { t: 'pasto' }> => r.t === 'pasto' && t >= r.ora - 60 && t < r.fine);
    if (p) {
      slot = { da: p.ora, a: p.fine, tipo: p.tipo };
      const nx = prossimaVoce(calc, p.fine - 1);
      if (nx) dopo = { nome: nome(nx), ora: nx.ora, punto: nx.luogo };
    }
  }
  return { data, ora, qui, slot, dopo };
}

/**
 * La versione nuova del giorno con il posto scelto: il pranzo o la cena al posto del pasto libero,
 * un caffè subito dopo la tappa in corso, un locale la sera dopo cena. Il piano salvato non cambia qui.
 */
export function conIlPosto(g: Giorno, calc: Calcolo, cat: TipoCerca, luogoId: string, t: number, slot?: Momento['slot']): Giorno {
  const voci = [...g.voci];
  const id = 'c' + luogoId.slice(-6) + Math.round(t);
  const pos = () => { const u = ultimaVoce(calc, slot ? slot.da : t); return u ? voci.findIndex((x) => x.id === u.voce.id) + 1 : 0; };
  let v: Voce;
  if (cat === 'mangiare') v = { id, luogoId, durata: slot ? Math.max(30, Math.min(75, slot.a - slot.da)) : DURATA.mangiare, pasto: slot?.tipo ?? (t >= 17 * 60 ? 'cena' : 'pranzo') };
  else if (cat === 'bere') v = { id, luogoId, durata: DURATA.bere, sera: true };
  else v = { id, luogoId, durata: DURATA[cat] };
  if (cat === 'bere') voci.push(v);
  else voci.splice(pos(), 0, v);
  return { ...g, voci };
}
