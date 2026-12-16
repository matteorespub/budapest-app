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
- Desideri nuovi, anche vaghi ("musei interessanti", "mercati", "opzioni che non abbiamo considerato"): op "idea", una per desiderio. Un luogo preciso nuovo (es. "il Mercato centrale") è anch'esso una "idea" con il suo 