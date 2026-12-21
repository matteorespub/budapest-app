// Il Consulente: chiarisce, propone e rivede l'itinerario. Non tocca mai il piano:
// restituisce proposte in un formato fisso, che il motore controlla e voi confermate.

import { chiediJSON } from './claude';
import { mascheraTesto } from '../motore/privacy';
import { NOMI_GIORNO, giornoSettimana, hm, controllaPiano, type Luogo, type Idea, type Giorno, type Voce, type Piano, type Criteri, type Risposta, type TipoLuogo } from '../motore/piano';
import type { MeteoGiorno } from '../motore/servizi';
import type { Livello } from '../motore/modelli';

const N = ['string', 'null'];
const pulito = (t: string) => mascheraTesto(t).testo;
const nuovoId = () => Math.random().toString(36).slice(2, 10);

export interface GiornoContesto { data: string; nota?: string; meteo?: MeteoGiorno }
export interface Quadro {
  citta: string; persone: number;
  zonaAlloggio: string; // solo la zona: l'indirizzo esatto non serve
  giorni: GiornoContesto[];
  luoghi: Luogo[]; idee: Idea[];
}

const sigla = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
function rigaLuogo(l: Luogo): string {
  const o = l.orari === null ? 'orari sconosciuti' : l.orari.length === 0 ? 'orari: mai aperto' :
    'orari: ' + [0, 1, 2, 3, 4, 5, 6].map((g) => { const x = l.orari!.filter((y) => y.giorno === g); return `${sigla[g]} ${x.length ? x.map((y) => `${hm(y.apre)}-${hm(y.chiude)}`).join(',') : 'chiuso'}`; }).join('; ');
  return [l.id, pulito(l.nome), l.tipo, l.zona ?? '', `${l.durata} min`, l.allAperto ? 'all\'aperto' : 'al chiuso', l.fisso ? `GIÀ PRENOTATO ${l.fisso.data} alle ${hm(l.fisso.ora)}` : l.prenotare ? 'da prenotare' : '', o, l.nota ? pulito(l.nota) : ''].filter(Boolean).join(' | ');
}
function rigaGiorno(g: GiornoContesto): string {
  const m = g.meteo ? ` · meteo ${g.meteo.min}…${g.meteo.max} °C, ${g.meteo.sintesi}${g.meteo.pioggia.length ? `, pioggia probabile ${g.meteo.pioggia[0]}-${g.meteo.pioggia.at(-1)! + 1}` : ''}` : ' · meteo non ancora disponibile';
  return `${g.data} ${NOMI_GIORNO[giornoSettimana(g.data)]}${g.nota ? ` · ${g.nota}` : ''}${m}`;
}
function quadroTesto(q: Quadro): string {
  return [
    `Città: ${q.citta}. Persone: ${q.persone}. Alloggio in zona: ${q.zonaAlloggio}.`,
    'Giorni:', ...q.giorni.map(rigaGiorno),
    'Parco dei luoghi (id | nome | tipo | zona | durata | aperto/chiuso | prenotazione | orari | nota):',
    ...(q.luoghi.length ? q.luoghi.map(rigaLuogo) : ['(vuoto)']),
    'Idee anche vaghe (id | testo):', ...(q.idee.length ? q.idee.map((i) => `${i.id} | ${pulito(i.testo)}`) : ['(nessuna)']),
  ].join('\n');
}

const VOCE = { type: 'object', additionalProperties: false, required: ['luogo_id', 'testo', 'durata', 'ora_fissa', 'sera'], properties: {
  luogo_id: { type: N, description: 'id di un luogo del parco, oppure null per una voce libera' },
  testo: { type: N, description: 'solo per le voci libere: cosa si fa (es. "Passeggiata sul lungodanubio")' },
  durata: { type: 'integer', description: 'minuti' },
  ora_fissa: { type: N, description: 'HH:MM solo se serve un orario preciso (prenotazione, spettacolo), altrimenti null' },
  sera: { type: 'boolean', description: 'true se va dopo cena (locale, spettacolo, passeggiata serale)' } } };
const GIORNO = { type: 'object', additionalProperties: false, required: ['data', 'titolo', 'tema', 'voci'], properties: {
  data: { type: 'string' }, titolo: { type: 'string', description: 'titolo breve e concreto del giorno' }, tema: { type: 'string', description: 'una riga sul carattere del giorno' },
  voci: { type: 'array', items: VOCE } } };

const REGOLE = `Siete il Consulente di un'app di viaggio: un esperto del posto, pacato, che ragiona ad alta voce e spiega il perché. Parlate in italiano semplice, date del "voi", frasi brevi, niente gergo e niente toni da venditore.
Regole fisse:
- Il piano lo decidono loro: voi proponete.
- Gli orari, i tempi degli spostamenti, i pasti e i controlli li calcola l'app: voi scegliete solo quali luoghi, in che giorno, in che ordine e per quanto tempo.
- Usate solo i luoghi del parco con il loro id. Per qualcosa che non è nel parco usate una voce libera.
- Rispettate gli orari di apertura, i giorni di chiusura, il meteo (al chiuso quando piove) e la vicinanza tra i luoghi dello stesso giorno.
- Se un dato manca o è incerto, ditelo invece di inventare.`;

// ---------- 1. scheda di un luogo ----------

const TIPI: TipoLuogo[] = ['monumento', 'vista', 'museo', 'chiesa', 'terme', 'mercato', 'passeggiata', 'spettacolo', 'locale', 'altro'];
export interface Scheda { trovato: boolean; nome: string; lat: number | null; lng: number | null; tipo: TipoLuogo; durata: number; all_aperto: boolean; prenotare: boolean; zona: string | null; nota: string }
const SCHEMA_SCHEDA = { type: 'object', additionalProperties: false, required: ['trovato', 'nome', 'lat', 'lng', 'tipo', 'durata', 'all_aperto', 'prenotare', 'zona', 'nota'], properties: {
  trovato: { type: 'boolean', description: 'false se non siete sicuri di quale luogo si tratti' },
  nome: { type: 'string' }, lat: { type: ['number', 'null'] }, lng: { type: ['number', 'null'] },
  tipo: { type: 'string', enum: TIPI }, durata: { type: 'integer', description: 'minuti di visita consigliati' },
  all_aperto: { type: 'boolean' }, prenotare: { type: 'boolean', description: 'true se di solito conviene prenotare o comprare il biglietto prima' },
  zona: { type: N, description: 'quartiere o zona della città' }, nota: { type: 'string', description: 'una riga: cos\'è e perché vale la visita' } } };

/** Completa un luogo: con i dati di Google aggiunge solo durata, aperto/chiuso e zona; senza, prova anche la posizione (da verificare). */
export async function schedaLuogo(o: { chiave: string; livello: Livello; citta: string; nome: string; tipiGoogle?: string[]; indirizzo?: string }): Promise<Scheda> {
  const daGoogle = !!o.tipiGoogle;
  return chiediJSON<Scheda>({ chiave: o.chiave, livello: o.livello, compito: 'consulente', schema: SCHEMA_SCHEDA, maxToken: 1500,
    simulazione: { chiave: 'consulente.scheda', dati: { nome: o.nome, daGoogle } },
    sistema: 'Compilate la scheda di un luogo turistico. Rispondete solo con ciò che sapete con buona sicurezza.',
    contenuto: [{ type: 'text', text: daGoogle
      ? `Città: ${o.citta}. Luogo: ${pulito(o.nome)}. Indirizzo: ${o.indirizzo ? pulito(o.indirizzo) : '?'}. Categorie: ${o.tipiGoogle!.join(', ')}. La posizione è già nota: mettete lat e lng a null.`
      : `Città: ${o.citta}. Luogo scritto dall'utente: "${pulito(o.nome)}". Indicate il nome ufficiale e le coordinate del punto d'ingresso, se siete sicuri. Se il nome è ambiguo o non lo conoscete, trovato = false.` }] });
}

// ---------- 1b. capire cosa avete scritto (una sola casella) ----------

export interface Trovato {
  nome: string; lat: number; lng: number; tipo: TipoLuogo; zona: string | null; durata: number; all_aperto: boolean; prenotare: boolean;
  nota: string; differenza: string | null;
  orari: { giorno: number; apre: string; chiude: string }[] | null;
  fonte: { titolo: string; url: string; data: string } | null;
}
export interface Lettura { genere: 'luogo' | 'tipo' | 'idea' | 'nessuno'; risposta: string; risultati: Trovato[] }
const SCHEMA_LETTURA = { type: 'object', additionalProperties: false, required: ['genere', 'risposta', 'risultati'], properties: {
  genere: { type: 'string', enum: ['luogo', 'tipo', 'idea', 'nessuno'], description: 'luogo = un posto preciso; tipo = un genere di posto (es. "terme"); idea = un desiderio vago; nessuno = non trovato' },
  risposta: { type: 'string', description: 'una o due frasi per loro: cosa avete capito e cosa propone' },
  risultati: { type: 'array', description: 'luogo: 1-3 candidati se il nome è ambiguo; tipo: 2-4 opzioni diverse tra loro; idea e nessuno: vuoto', items: { type: 'object', additionalProperties: false,
    required: ['nome', 'lat', 'lng', 'tipo', 'zona', 'durata', 'all_aperto', 'prenotare', 'nota', 'differenza', 'orari', 'fonte'], properties: {
      nome: { type: 'string' }, lat: { type: 'number' }, lng: { type: 'number' }, tipo: { type: 'string', enum: TIPI }, zona: { type: N },
      durata: { type: 'integer', description: 'minuti di visita consigliati' }, all_aperto: { type: 'boolean' }, prenotare: { type: 'boolean' },
      nota: { type: 'string', description: 'una riga: cos\'è' }, differenza: { type: N, description: 'per i tipi: in cosa si distingue dalle altre opzioni' },
      orari: { type: ['array', 'null'], description: 'solo se trovati con la ricerca; giorno 0 = domenica', items: { type: 'object', additionalProperties: false, required: ['giorno', 'apre', 'chiude'], properties: { giorno: { type: 'integer' }, apre: { type: 'string' }, chiude: { type: 'string' } } } },
      fonte: { type: ['object', 'null'], additionalProperties: false, required: ['titolo', 'url', 'data'], properties: { titolo: { type: 'string' }, url: { type: 'string' }, data: { type: 'string', description: 'AAAA-MM-GG della pagina o del controllo' } } } } } } } };

/** Capisce se il testo è un luogo, un tipo di posto o un'idea; per luoghi poco noti e tipi cerca sul web (al massimo 3 ricerche). */
export async function capisci(o: { chiave: string; livello: Livello; citta: string; testo: string; parco: string[]; prenotato?: string }): Promise<Lettura> {
  const r = await chiediJSON<Lettura>({ chiave: o.chiave, livello: o.livello, compito: 'consulente', schema: SCHEMA_LETTURA, maxToken: 4000, ricercaWeb: { maxUsi: 3 }, verificaFontiRisultati: true,
    simulazione: { chiave: 'consulente.capisci', dati: { testo: o.testo, parco: o.parco } },
    sistema: `${REGOLE}\nVi scrivono nella casella di Raccogli: può essere un luogo preciso, un tipo di posto o un'idea vaga. Per ogni luogo cercate sul web una pagina attendibile che confermi nome e posizione (1-3 candidati se ambiguo). Se è un tipo, proponete 2-4 opzioni diverse tra loro, con la differenza e una fonte consultata per ciascuna. Non usate orari non verificati. Non inventate posizioni: se non trovate, genere "nessuno".`,
    contenuto: [{ type: 'text', text: `Città: ${o.citta}. Già nel parco: ${o.parco.map(pulito).join(', ') || '(niente)'}.\nHanno scritto: "${pulito(o.testo)}"${o.prenotato ? `\n(L'app ha letto che è già prenotato ${o.prenotato}: non serve che lo diciate.)` : ''}` }] });
  r.risultati = r.risultati.filter((x) => x.nome?.trim() && x.fonte?.url.startsWith('https://')
    && Number.isFinite(x.lat) && Math.abs(x.lat) <= 90 && Number.isFinite(x.lng) && Math.abs(x.lng) <= 180).slice(0, 4);
  if (!r.risultati.length && (r.genere === 'luogo' || r.genere === 'tipo')) {
    return { genere: 'nessuno', risposta: 'Non ho trovato una fonte che confermi il posto. Prova con il nome esatto o una zona, oppure salvalo come idea.', risultati: [] };
  }
  return r;
}

// ---------- 1c. correggere il parco a parole (Raccogli e Chiarisci) ----------
// Un messaggio può contenere molte cose insieme: ogni cosa diventa una modifica, che l'app mostra in elenco e voi confermate.

export type ModificaParco =
  | { op: 'nota'; luogo_id: string; testo: string; durata: number | null; prenotare: boolean | null }
  | { op: 'diventa_idea'; luogo_id: string; testo: string }
  | { op: 'idea'; testo: string }
  | { op: 'prenotato'; luogo_id: string; data: string; ora: string; durata: number | null }
  | { op: 'togli'; luogo_id: string }
  | { op: 'criterio'; testo: string };
export interface Aggiornamento { risposta: string; modifiche: ModificaParco[] }
const MOD = { type: 'object', additionalProperties: false, required: ['op', 'luogo_id', 'testo', 'data', 'ora', 'durata', 'prenotare'], properties: {
  op: { type: 'string', enum: ['nota', 'diventa_idea', 'idea', 'prenotato', 'togli', 'criterio'] },
  luogo_id: { type: N, description: 'id di un luogo del parco (nota, diventa_idea, prenotato, togli)' },
  testo: { type: N, description: 'nota: come vogliono vivere il luogo (es. "solo da fuori, senza biglietto"); diventa_idea / idea: l\'idea aperta in poche parole (es. "Terme: scegliere quali"); criterio: la preferenza' },
  data: { type: N, description: 'prenotato: AAAA-MM-GG' }, ora: { type: N, description: 'prenotato: HH:MM' },
  durata: { type: ['integer', 'null'], description: 'minuti, se li dicono (es. "un\'ora e mezza" = 90)' },
  prenotare: { type: ['boolean', 'null'], description: 'nota: false se non serve biglietto o prenotazione' } } };
const SCHEMA_AGGIORNA = { type: 'object', additionalProperties: false, required: ['risposta', 'modifiche'], properties: {
  risposta: { type: 'string', description: 'due-quattro frasi: cosa avete capito e, se hanno fatto domande, la risposta' },
  modifiche: { type: 'array', items: MOD, description: 'una per ogni cosa da cambiare; vuoto se hanno solo chiesto qualcosa' } } };

/** Legge un messaggio libero sul parco e lo traduce in modifiche. Non salva niente: le applica l'app dopo il vostro sì. */
export async function aggiornaParco(o: { chiave: string; livello: Livello; quadro: Quadro; testo: string; giorniViaggio: string[] }): Promise<Aggiornamento> {
  const r = await chiediJSON<Aggiornamento>({ chiave: o.chiave, livello: o.livello, compito: 'consulente', schema: SCHEMA_AGGIORNA, maxToken: 6000,
    simulazione: { chiave: 'consulente.aggiorna', dati: { quadro: o.quadro, testo: o.testo } },
    sistema: `${REGOLE}\nVi scrivono per correggere o completare il parco prima dell'itinerario. Un messaggio può contenere molte cose: traducetele TUTTE in modifiche, una per cosa.
- Un luogo del parco che per loro era solo un esempio di qualcosa di più generale (es. "avevo scritto terme, va valutato quale") diventa un'idea aperta: op "diventa_idea".
- Più sedi o più opzioni da valutare (es. "due sedi, scegliere la più comoda"): "diventa_idea" con il testo che lo dice.
- Desideri nuovi, anche vaghi ("musei interessanti", "mercati", "opzioni che non abbiamo considerato"): op "idea", una per desiderio. Un luogo preciso nuovo (es. "il Mercato centrale") è anch'esso una "idea" con il suo nome.
- Come vogliono vivere un luogo ("solo da fuori", "senza biglietto", "di sera"): op "nota".
- Una prenotazione già fatta con giorno e ora: op "prenotato" sul luogo del parco; giorno tra ${o.giorniViaggio.join(', ')}.
- Usate solo id del parco ricevuti.`,
    contenuto: [{ type: 'text', text: `${quadroTesto(o.quadro)}\n\nHanno scritto: "${pulito(o.testo)}"` }] });
  const ids = new Set(o.quadro.luoghi.map((l) => l.id));
  const ora = /^([01]\d|2[0-3]):[0-5]\d$/;
  r.modifiche = (r.modifiche ?? []).filter((m) => {
    const x = m as Record<string, unknown>;
    if (['nota', 'diventa_idea', 'prenotato', 'togli'].includes(m.op) && !ids.has(String(x.luogo_id))) return false;
    if ((m.op === 'idea' || m.op === 'diventa_idea' || m.op === 'nota' || m.op === 'criterio') && !String(x.testo ?? '').trim()) return false;
    if (m.op === 'prenotato' && (!o.giorniViaggio.includes(String(x.data)) || !ora.test(String(x.ora)))) return false;
    return true;
  }).slice(0, 12);
  return r;
}

/** Orari "HH:MM" della ricerca in minuti; null se mancano o non tornano. */
export function orariDaTrovato(t: Trovato): Luogo['orari'] {
  if (!t.orari?.length) return null;
  const m = (s: string) => (/^\d{1,2}:\d{2}$/.test(s) ? Number(s.split(':')[0]) * 60 + Number(s.split(':')[1]) : NaN);
  const o = t.orari.map((x) => ({ giorno: x.giorno, apre: m(x.apre), chiude: m(x.chiude) <= m(x.apre) ? m(x.chiude) + 24 * 60 : m(x.chiude) }));
  return o.every((x) => x.giorno >= 0 && x.giorno <= 6 && Number.isFinite(x.apre) && Number.isFinite(x.chiude)) ? o : null;
}

// ---------- 2. chiarire ----------

export interface Opzione { id: string; testo: string; sotto: string | null }
export interface Domanda { id: string; testo: string; perche: string; multipla: boolean; opzioni: Opzione[] }
export interface Chiarimento {
  sintesi: string;
  idee: { id: string; lettura: string }[];
  criteri: { titolo: string; sotto: string }[];
  domande: Domanda[];
}
const SCHEMA_CHIARISCI = { type: 'object', additionalProperties: false, required: ['sintesi', 'idee', 'criteri', 'domande'], properties: {
  sintesi: { type: 'string', description: '1-2 frasi: cosa emerge dal parco e dalle idee' },
  idee: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'lettura'], properties: { id: { type: 'string' }, lettura: { type: 'string', description: 'come intendete l\'idea e cosa serve chiarire' } } } },
  criteri: { type: 'array', description: '3-5 criteri che leggete nelle loro scelte (es. "Architettura e vedute"), con sotto i luoghi o il motivo', items: { type: 'object', additionalProperties: false, required: ['titolo', 'sotto'], properties: { titolo: { type: 'string' }, sotto: { type: 'string' } } } },
  domande: { type: 'array', description: 'esattamente cinque', items: { type: 'object', additionalProperties: false, required: ['id', 'testo', 'perche', 'multipla', 'opzioni'], properties: {
    id: { type: 'string' }, testo: { type: 'string' }, perche: { type: 'string', description: 'perché la chiedete, in una riga, con i numeri del loro parco' },
    multipla: { type: 'boolean', description: 'true se ha senso scegliere più risposte' },
    opzioni: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'testo', 'sotto'], properties: { id: { type: 'string' }, testo: { type: 'string' }, sotto: { type: N } } } } } } } } };

export async function chiarisci(o: { chiave: string; livello: Livello; quadro: Quadro; osservazioni: string }): Promise<Chiarimento> {
  const r = await chiediJSON<Chiarimento>({ chiave: o.chiave, livello: o.livello, compito: 'consulente', schema: SCHEMA_CHIARISCI, flusso: true, maxToken: 8000,
    simulazione: { chiave: 'consulente.chiarisci', dati: o.quadro },
    sistema: REGOLE,
    contenuto: [{ type: 'text', text: `${quadroTesto(o.quadro)}

Cosa ha già calcolato l'app sul parco (doppioni, chiusure, meteo, zone):
${o.osservazioni}

Prima di costruire l'itinerario:
- in una sintesi breve, cosa emerge;
- come leggete ogni idea vaga;
- i criteri che leggete nelle loro scelte;
- poi esattamente cinque domande, coerenti con questo parco, che vi servono davvero per decidere (doppioni da sciogliere, ritmo, mattina, cibo, sere...). Ogni domanda ha da 3 a 5 opzioni concrete, con una riga sotto quando aiuta.` }] });
  // id unici per domande e opzioni: le risposte si salvano per id
  const idDomande = new Set<string>();
  r.domande = r.domande.map((d, i) => {
    let id = d.id || `d${i + 1}`;
    while (idDomande.has(id)) id += '_';
    idDomande.add(id);
    const idOpz = new Set<string>();
    return { ...d, id, opzioni: d.opzioni.map((x, k) => { let oid = x.id || `o${k + 1}`; while (idOpz.has(oid)) oid += '_'; idOpz.add(oid); return { ...x, id: oid }; }) };
  }).filter((d) => d.opzioni.length >= 2).slice(0, 5);
  r.criteri = (r.criteri ?? []).slice(0, 6);
  return r;
}

// ---------- 3. proporre ----------

interface VoceAI { luogo_id: string | null; testo: string | null; durata: number; ora_fissa: string | null; sera?: boolean }
interface GiornoAI { data: string; titolo: string; tema: string; voci: VoceAI[] }
interface NuovoAI { id: string; nome: string; lat: number; lng: number; tipo: TipoLuogo; zona: string | null; durata: number; nota: string; fonte_url: string | null }
interface PropostaAI { inizio: string; limite_piedi: number; giorni: GiornoAI[]; fuori: { luogo_id: string; motivo: string }[]; note: string[]; nuovi_luoghi: NuovoAI[] }
const SCHEMA_PROPONI = { type: 'object', additionalProperties: false, required: ['inizio', 'limite_piedi', 'giorni', 'fuori', 'note', 'nuovi_luoghi'], properties: {
  inizio: { type: 'string', description: 'HH:MM, a che ora conviene uscire la mattina' },
  limite_piedi: { type: 'integer', description: 'minuti massimi a piedi prima di prendere i mezzi (8-30)' },
  giorni: { type: 'array', items: GIORNO },
  fuori: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['luogo_id', 'motivo'], properties: { luogo_id: { type: 'string' }, motivo: { type: 'string' } } } },
  note: { type: 'array', items: { type: 'string' }, description: 'le scelte importanti spiegate in una riga ciascuna' },
  nuovi_luoghi: { type: 'array', description: 'luoghi veri scelti per le idee aperte, o per ciò che manca (es. locali per la sera): luoghi veri trovati con la ricerca, con id "web-..." da usare nelle voci', items: { type: 'object', additionalProperties: false,
    required: ['id', 'nome', 'lat', 'lng', 'tipo', 'zona', 'durata', 'nota', 'fonte_url'], properties: { id: { type: 'string' }, nome: { type: 'string' }, lat: { type: 'number' }, lng: { type: 'number' }, tipo: { type: 'string', enum: TIPI }, zona: { type: N }, durata: { type: 'integer' }, nota: { type: 'string' }, fonte_url: { type: N } } } } } };

const oraValida = (s: string | null) => (s && /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : undefined);
function vociDa(v: VoceAI[]): Voce[] {
  return v.map((x) => ({ id: nuovoId(), ...(x.luogo_id ? { luogoId: x.luogo_id } : { testo: x.testo ?? '' }), durata: Math.round(x.durata), ...(oraValida(x.ora_fissa) !== undefined ? { bloccata: oraValida(x.ora_fissa) } : {}), ...(x.sera ? { sera: true } : {}) }));
}

export interface Proposta { piano: Piano; fuori: { luogoId: string; motivo: string }[]; scartateDalCodice: string[]; nuovi: Luogo[] }

export function testoRisposte(domande: Domanda[], risposte: Record<string, Risposta>): string {
  return domande.map((d) => {
    const r = risposte[d.id];
    if (!r || r.decidiTu) return `${d.testo} → decidete voi${r?.testo ? ` · "${pulito(r.testo)}"` : ''}`;
    const scelte = r.scelte.map((id) => d.opzioni.find((o) => o.id === id)?.testo).filter(Boolean).join(', ');
    return `${d.testo} → ${[scelte, r.testo ? `"${pulito(r.testo)}"` : ''].filter(Boolean).join(' · ')}`;
  }).join('\n');
}

/** I luoghi già prenotati stanno nel loro giorno, all'ora fissata: lo garantisce il codice, qualunque cosa proponga l'AI. */
export function rispettaFissi(p: Piano, luoghi: Luogo[], note: string[]): Piano {
  const fissi = luoghi.filter((l) => l.fisso && p.giorni.some((g) => g.data === l.fisso!.data));
  if (!fissi.length) return p;
  const giorni = p.giorni.map((g) => ({ ...g, voci: g.voci.filter((v) => !fissi.some((l) => l.id === v.luogoId && g.data !== l.fisso!.data)) }));
  for (const l of fissi) {
    const g = giorni.find((x) => x.data === l.fisso!.data)!;
    const v = g.voci.find((x) => x.luogoId === l.id);
    const voce: Voce = { ...(v ?? { id: nuovoId(), luogoId: l.id, durata: l.durata }), bloccata: l.fisso!.ora };
    const altre = g.voci.filter((x) => x !== v);
    // si mette dove cade il suo orario: prima le voci che finiscono in tempo
    let t = p.criteri.inizio, i = 0;
    while (i < altre.length && (altre[i].bloccata ?? t) + altre[i].durata + 20 <= l.fisso!.ora && !altre[i].sera) { t = (altre[i].bloccata ?? t) + altre[i].durata + 20; i++; }
    g.voci = [...altre.slice(0, i), voce, ...altre.slice(i)];
    if (!v || v.bloccata !== l.fisso!.ora) note.push(`${l.nome} è già prenotato ${NOMI_GIORNO[giornoSettimana(l.fisso!.data)]} ${Number(l.fisso!.data.slice(8))} alle ${hm(l.fisso!.ora)}: l'ho fissato a quell'ora.`);
  }
  return { ...p, giorni };
}

export async function proponi(o: { chiave: string; livello: Livello; quadro: Quadro; risposte: string; giorniViaggio: string[]; cercaSere?: boolean; taglio?: string }): Promise<Proposta> {
  const chiedi = (correzioni?: string[]) => chiediJSON<PropostaAI>({ chiave: o.chiave, livello: o.livello, compito: 'proponi', schema: SCHEMA_PROPONI, flusso: true, maxToken: 16000,
    ricercaWeb: { maxUsi: Math.min(8, 3 + (o.cercaSere ? 2 : 0) + 2 * o.quadro.idee.length) }, verificaFontiNuoviLuoghi: true,
    simulazione: { chiave: 'consulente.proponi', dati: { quadro: o.quadro, giorniViaggio: o.giorniViaggio, risposte: o.risposte, correzioni, cercaSere: o.cercaSere } },
    sistema: REGOLE,
    contenuto: [{ type: 'text', text: `${quadroTesto(o.quadro)}

Risposte alle vostre domande:
${o.risposte}

Taglio: ${o.taglio ?? 'Equilibrato'}. Organizzate per zone, aperture, orari fissi, spostamenti, pause e meteo. Spiegate i compromessi per giorno. Lasciate fino a sei alternative concrete non inserite, con nome, coordinate, fonte web consultata e motivo (per esempio quale tappa sostituire con pioggia o poco tempo). Mettetele in nuovi_luoghi e in fuori, non nelle voci. Non inventate orari né fonti.
Costruite l'itinerario: per ogni giorno del viaggio (${o.giorniViaggio.join(', ')}) un titolo, una riga di tema e le voci in ordine. Ogni luogo del parco al massimo una volta; quelli che non entrano vanno in "fuori" con il motivo. Nei giorni d'arrivo e di partenza tenete conto della nota del giorno. I luoghi GIÀ PRENOTATI vanno nel loro giorno con ora_fissa. Non mettete pranzi e cene: li inserisce l'app. Le voci della sera (locali, spettacoli, passeggiate dopo cena) hanno sera = true e vanno in fondo al giorno.${o.quadro.idee.length ? `
Idee aperte: ognuna va trasformata in luoghi veri. Per ogni idea scegliete il posto più adatto (zona vicina al resto del giorno, orari aperti quel giorno, al chiuso se piove, gusti emersi dalle risposte); per desideri al plurale come mercatini, mercati o musei anche 2-3 posti, in giorni diversi. Se l'idea nomina un posto preciso (es. "Mercato centrale") è quel posto; se elenca alcune opzioni ("uno tra A, B"), sceglietene una. Cercate i posti sul web, metteteli in nuovi_luoghi con id "web-..." e usateli nelle voci. In "note" spiegate in una riga ogni scelta e perché avete preferito quell'opzione.` : ''}${o.cercaSere ? '\nHanno chiesto vita notturna ma nel parco non ci sono locali: cercate 2-3 locali serali veri vicino all\'alloggio e metteteli in nuovi_luoghi.' : ''}${correzioni ? `\n\nLa proposta precedente non rispettava queste regole, correggetela:\n- ${correzioni.join('\n- ')}` : ''}` }] });
  const giorniPiano = (r: PropostaAI): Piano => {
    const inizio = oraValida(r.inizio) ?? 9 * 60 + 30;
    const criteri: Criteri = { inizio: Math.min(Math.max(inizio, 7 * 60), 12 * 60), limitePiedi: Math.min(Math.max(r.limite_piedi, 8), 30), pranzo: true, cena: true };
    return { giorni: r.giorni.map((g) => ({ data: g.data, titolo: g.titolo, tema: g.tema, voci: vociDa(g.voci) })), criteri, confermati: [], note: r.note, aggiornato: '' };
  };
  const nuoviDa = (r: PropostaAI): Luogo[] => {
    const ids = new Set(o.quadro.luoghi.map((l) => l.id));
    return (r.nuovi_luoghi ?? []).filter((x) => {
      if (!x.id?.startsWith('web-') || ids.has(x.id) || !x.nome?.trim() || !x.fonte_url?.startsWith('https://')
        || !Number.isFinite(x.lat) || Math.abs(x.lat) > 90 || !Number.isFinite(x.lng) || Math.abs(x.lng) > 180) return false;
      ids.add(x.id); return true;
    }).map((x) => ({
    id: x.id.startsWith('web-') ? x.id : `web-${x.id}`, nome: x.nome, lat: x.lat, lng: x.lng, tipo: TIPI.includes(x.tipo) ? x.tipo : 'locale', zona: x.zona ?? undefined,
    durata: Math.min(Math.max(x.durata, 30), 240), orari: null, allAperto: false, prenotare: false, nota: x.nota, fonte: 'ai', verificato: false, stato: 'parco', aggiunto: new Date().toISOString(), proposto: true,
    ...(x.fonte_url ? { fonteWeb: { titolo: x.nome, url: x.fonte_url, data: new Date().toISOString().slice(0, 10) } } : {}) }));
  };
  let r = await chiedi();
  let nuovi = nuoviDa(r);
  const luoghiCon = (n: Luogo[]) => Object.fromEntries([...o.quadro.luoghi, ...n].map((l) => [l.id, l]));
  let piano = giorniPiano(r);
  let errori = controllaPiano(piano, luoghiCon(nuovi), o.giorniViaggio);
  if (errori.length) { r = await chiedi(errori); nuovi = nuoviDa(r); piano = giorniPiano(r); errori = controllaPiano(piano, luoghiCon(nuovi), o.giorniViaggio); }
  const luoghi = luoghiCon(nuovi);
  const scartateDalCodice: string[] = [];
  if (errori.length) piano = ripara(piano, luoghi, o.giorniViaggio, scartateDalCodice);
  // ogni giorno del viaggio c'è, anche vuoto
  for (const d of o.giorniViaggio) if (!piano.giorni.some((g) => g.data === d)) piano.giorni.push({ data: d, titolo: 'Giornata libera', voci: [] });
  piano.giorni.sort((a, b) => a.data.localeCompare(b.data));
  piano = rispettaFissi(piano, o.quadro.luoghi, piano.note);
  // si tengono solo i luoghi nuovi davvero usati
  const nelPiano = new Set(piano.giorni.flatMap((g) => g.voci.map((v) => v.luogoId)).filter(Boolean));
  const motivati = new Set(r.fuori.filter((f) => f.motivo?.trim()).map((f) => f.luogo_id));
  const alternative = nuovi.filter((l) => !nelPiano.has(l.id) && motivati.has(l.id)).slice(0, 6);
  nuovi = [...nuovi.filter((l) => nelPiano.has(l.id)), ...alternative];
  if (nuovi.length) piano.note.push('Per i nuovi luoghi ho trovato una fonte. Orari e biglietti restano da verificare.');
  // "fuori" lo calcola il codice: tutto il parco che non è nel piano; il motivo, se c'è, viene dall'AI
  const motivi = new Map(r.fuori.map((f) => [f.luogo_id, f.motivo]));
  const fuori = [...o.quadro.luoghi, ...alternative].filter((l) => !nelPiano.has(l.id)).map((l) => ({ luogoId: l.id, motivo: motivi.get(l.id) || 'Non è entrato nei giorni: potete aggiungerlo voi in Rivedi.' }));
  return { piano, fuori, scartateDalCodice, nuovi };
}

/** Ultima difesa: toglie ciò che viola le regole fisse e lo dice. */
function ripara(p: Piano, luoghi: Record<string, Luogo>, giorni: string[], log: string[]): Piano {
  const visti = new Set<string>();
  const out: Giorno[] = [];
  for (const g of p.giorni) {
    if (!giorni.includes(g.data) || out.some((x) => x.data === g.data)) { log.push(`Tolto un giorno non valido (${g.data}).`); continue; }
    out.push({ ...g, voci: g.voci.filter((v) => {
      if (v.luogoId && (!luoghi[v.luogoId] || luoghi[v.luogoId].stato === 'scartato')) { log.push('Tolta una voce con un luogo che non è nel parco.'); return false; }
      if (v.luogoId && visti.has(v.luogoId)) { log.push(`Tolto un doppione di ${luoghi[v.luogoId].nome}.`); return false; }
      if (!v.luogoId && !v.testo?.trim()) { log.push('Tolta una voce vuota.'); return false; }
      if (v.luogoId) visti.add(v.luogoId);
      v.durata = Math.min(Math.max(v.durata, 10), 600);
      return true;
    }) });
  }
  return { ...p, giorni: out };
}

// ---------- 4. rivedere a parole ----------

interface RevisioneAI { capito: string; domanda: string | null; giorni: GiornoAI[]; spiegazione: string }
const SCHEMA_RIVEDI = { type: 'object', additionalProperties: false, required: ['capito', 'domanda', 'giorni', 'spiegazione'], properties: {
  capito: { type: 'string', description: 'cosa avete capito della richiesta, in una riga' },
  domanda: { type: N, description: 'se la richiesta non è chiara, una sola domanda; altrimenti null' },
  giorni: { type: 'array', description: 'solo i giorni che cambiano, completi di tutte le voci', items: GIORNO },
  spiegazione: { type: 'string', description: 'perché proponete questo, in due righe' } } };

export interface Revisione { capito: string; domanda: string | null; giorni: Giorno[]; spiegazione: string; errori: string[] }

function pianoTesto(p: Piano, luoghi: Record<string, Luogo>): string {
  return p.giorni.map((g) => `${g.data} "${pulito(g.titolo)}": ${g.voci.map((v) => `${v.luogoId ? `[${v.luogoId}] ${luoghi[v.luogoId]?.nome ?? '?'}` : `(libera) ${pulito(v.testo ?? '')}`} ${v.durata} min${v.bloccata !== undefined ? ` alle ${hm(v.bloccata)}` : ''}`).join(' → ') || '(vuoto)'}`).join('\n');
}

export async function rivedi(o: { chiave: string; livello: Livello; quadro: Quadro; piano: Piano; richiesta: string; giorno?: string; giorniViaggio: string[] }): Promise<Revisione> {
  const r = await chiediJSON<RevisioneAI>({ chiave: o.chiave, livello: o.livello, compito: 'consulente', schema: SCHEMA_RIVEDI, flusso: true, maxToken: 8000,
    simulazione: { chiave: 'consulente.rivedi', dati: { quadro: o.quadro, piano: o.piano, richiesta: o.richiesta, giorno: o.giorno } },
    sistema: REGOLE,
    contenuto: [{ type: 'text', text: `${quadroTesto(o.quadro)}

Il piano attuale:
${pianoTesto(o.piano, Object.fromEntries(o.quadro.luoghi.map((l) => [l.id, l])))}

${o.giorno ? `Stanno guardando il giorno ${o.giorno}.\n` : ''}La loro richiesta: "${pulito(o.richiesta)}"

Proponete la modifica più semplice che la soddisfa, cambiando il meno possibile. Restituite solo i giorni che cambiano, completi.` }] });
  if (r.giorni.some((g, i) => !o.giorniViaggio.includes(g.data) || r.giorni.findIndex((x) => x.data === g.data) !== i)) {
    return { capito: r.capito, domanda: null, giorni: [], spiegazione: r.spiegazione, errori: ['Giorni non validi nella proposta. Il piano non è cambiato.'] };
  }
  const giorni = r.giorni.map((g) => ({ data: g.data, titolo: g.titolo, tema: g.tema, voci: vociDa(g.voci) }));
  // riusa gli id delle voci che restano uguali, così "cosa cambia" non mostra spostamenti finti
  const vecchie = o.piano.giorni.flatMap((g) => g.voci);
  const usati = new Set<string>();
  for (const g of giorni) for (const v of g.voci) {
    const uguale = vecchie.find((x) => !usati.has(x.id) && (v.luogoId ? x.luogoId === v.luogoId : !x.luogoId && x.testo === v.testo));
    if (uguale) { v.id = uguale.id; usati.add(uguale.id); }
  }
  const luoghi = Object.fromEntries(o.quadro.luoghi.map((l) => [l.id, l]));
  const nuovo: Piano = { ...o.piano, giorni: o.piano.giorni.map((g) => giorni.find((x) => x.data === g.data) ?? g) };
  return { capito: r.capito, domanda: r.domanda, giorni, spiegazione: r.spiegazione, errori: controllaPiano(nuovo, luoghi, o.giorniViaggio) };
}
