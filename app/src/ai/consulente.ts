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
  return [l.id, pulito(l.nome), l.tipo, l.zona ?? '', `${l.durata} min`, l.allAperto ? 'all\'aperto' : 'al chiuso', l.prenotare ? 'da prenotare' : '', o, l.nota ? pulito(l.nota) : ''].filter(Boolean).join(' | ');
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

const VOCE = { type: 'object', additionalProperties: false, required: ['luogo_id', 'testo', 'durata', 'ora_fissa'], properties: {
  luogo_id: { type: N, description: 'id di un luogo del parco, oppure null per una voce libera' },
  testo: { type: N, description: 'solo per le voci libere: cosa si fa (es. "Passeggiata sul lungodanubio")' },
  durata: { type: 'integer', description: 'minuti' },
  ora_fissa: { type: N, description: 'HH:MM solo se serve un orario preciso (prenotazione, spettacolo), altrimenti null' } } };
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

// ---------- 2. chiarire ----------

export interface Opzione { id: string; testo: string; sotto: string | null }
export interface Domanda { id: string; testo: string; perche: string; multipla: boolean; opzioni: Opzione[] }
export interface Chiarimento {
  sintesi: string;
  gruppi: { titolo: string; luoghi: string[] }[];
  doppioni: { luoghi: string[]; nota: string }[];
  lacune: string[];
  idee: { id: string; lettura: string }[];
  domande: Domanda[];
}
const SCHEMA_CHIARISCI = { type: 'object', additionalProperties: false, required: ['sintesi', 'gruppi', 'doppioni', 'lacune', 'idee', 'domande'], properties: {
  sintesi: { type: 'string', description: '2-3 frasi: cosa emerge dal parco e dalle idee' },
  gruppi: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['titolo', 'luoghi'], properties: { titolo: { type: 'string' }, luoghi: { type: 'array', items: { type: 'string' } } } } },
  doppioni: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['luoghi', 'nota'], properties: { luoghi: { type: 'array', items: { type: 'string' } }, nota: { type: 'string' } } } },
  lacune: { type: 'array', items: { type: 'string' }, description: 'cose che mancano o vincoli da tenere a mente (meteo, chiusure, prenotazioni)' },
  idee: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'lettura'], properties: { id: { type: 'string' }, lettura: { type: 'string', description: 'come intendete l\'idea e cosa serve chiarire' } } } },
  domande: { type: 'array', description: 'esattamente cinque', items: { type: 'object', additionalProperties: false, required: ['id', 'testo', 'perche', 'multipla', 'opzioni'], properties: {
    id: { type: 'string' }, testo: { type: 'string' }, perche: { type: 'string', description: 'perché la chiedete, in una riga' },
    multipla: { type: 'boolean', description: 'true se ha senso scegliere più risposte' },
    opzioni: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'testo', 'sotto'], properties: { id: { type: 'string' }, testo: { type: 'string' }, sotto: { type: N } } } } } } } } };

export async function chiarisci(o: { chiave: string; livello: Livello; quadro: Quadro }): Promise<Chiarimento> {
  const r = await chiediJSON<Chiarimento>({ chiave: o.chiave, livello: o.livello, compito: 'consulente', schema: SCHEMA_CHIARISCI, flusso: true, maxToken: 12000,
    simulazione: { chiave: 'consulente.chiarisci', dati: o.quadro },
    sistema: REGOLE,
    contenuto: [{ type: 'text', text: `${quadroTesto(o.quadro)}

Leggete il parco come farebbe un agente di viaggio esperto prima di costruire l'itinerario:
- una sintesi di cosa emerge;
- i luoghi raggruppati per tema o zona (usate gli id);
- i doppioni per tipo (es. due terme, troppe chiese) con un consiglio;
- le lacune e i vincoli (giorni di chiusura, meteo, prenotazioni, cose tipiche che mancano);
- come leggete ogni idea vaga;
- poi esattamente cinque domande, coerenti con questo parco, che vi servono davvero per decidere (ritmo, orari, priorità tra doppioni, cibo, sere...). Ogni domanda ha da 3 a 5 opzioni concrete, con una riga sotto quando aiuta.` }] });
  // il codice tiene solo ciò che ha senso: id esistenti, cinque domande
  const ids = new Set(o.quadro.luoghi.map((l) => l.id));
  r.gruppi = r.gruppi.map((g) => ({ ...g, luoghi: g.luoghi.filter((x) => ids.has(x)) })).filter((g) => g.luoghi.length);
  r.doppioni = r.doppioni.map((g) => ({ ...g, luoghi: g.luoghi.filter((x) => ids.has(x)) })).filter((g) => g.luoghi.length > 1);
  // id unici per domande e opzioni: le risposte si salvano per id
  const idDomande = new Set<string>();
  r.domande = r.domande.map((d, i) => {
    const id = !d.id || idDomande.has(d.id) ? `d${i + 1}` : d.id;
    idDomande.add(id);
    const idOpz = new Set<string>();
    return { ...d, id, opzioni: d.opzioni.map((x, k) => { const oid = !x.id || idOpz.has(x.id) ? `o${k + 1}` : x.id; idOpz.add(oid); return { ...x, id: oid }; }) };
  }).filter((d) => d.opzioni.length >= 2).slice(0, 5);
  return r;
}

// ---------- 3. proporre ----------

interface VoceAI { luogo_id: string | null; testo: string | null; durata: number; ora_fissa: string | null }
interface GiornoAI { data: string; titolo: string; tema: string; voci: VoceAI[] }
interface PropostaAI { inizio: string; limite_piedi: number; giorni: GiornoAI[]; fuori: { luogo_id: string; motivo: string }[]; note: string[] }
const SCHEMA_PROPONI = { type: 'object', additionalProperties: false, required: ['inizio', 'limite_piedi', 'giorni', 'fuori', 'note'], properties: {
  inizio: { type: 'string', description: 'HH:MM, a che ora conviene uscire la mattina' },
  limite_piedi: { type: 'integer', description: 'minuti massimi a piedi prima di prendere i mezzi (8-30)' },
  giorni: { type: 'array', items: GIORNO },
  fuori: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['luogo_id', 'motivo'], properties: { luogo_id: { type: 'string' }, motivo: { type: 'string' } } } },
  note: { type: 'array', items: { type: 'string' }, description: 'le scelte importanti spiegate in una riga ciascuna' } } };

const oraValida = (s: string | null) => (s && /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : undefined);
function vociDa(v: VoceAI[]): Voce[] {
  return v.map((x) => ({ id: nuovoId(), ...(x.luogo_id ? { luogoId: x.luogo_id } : { testo: x.testo ?? '' }), durata: Math.round(x.durata), ...(oraValida(x.ora_fissa) !== undefined ? { bloccata: oraValida(x.ora_fissa) } : {}) }));
}

export interface Proposta { piano: Piano; fuori: { luogoId: string; motivo: string }[]; scartateDalCodice: string[] }

export function testoRisposte(domande: Domanda[], risposte: Record<string, Risposta>): string {
  return domande.map((d) => {
    const r = risposte[d.id];
    if (!r || r.decidiTu) return `${d.testo} → decidete voi`;
    const scelte = r.scelte.map((id) => d.opzioni.find((o) => o.id === id)?.testo).filter(Boolean).join(', ');
    return `${d.testo} → ${[scelte, r.testo ? `"${pulito(r.testo)}"` : ''].filter(Boolean).join(' · ')}`;
  }).join('\n');
}

export async function proponi(o: { chiave: string; livello: Livello; quadro: Quadro; risposte: string; giorniViaggio: string[] }): Promise<Proposta> {
  const chiedi = (correzioni?: string[]) => chiediJSON<PropostaAI>({ chiave: o.chiave, livello: o.livello, compito: 'proponi', schema: SCHEMA_PROPONI, flusso: true, maxToken: 16000,
    simulazione: { chiave: 'consulente.proponi', dati: { quadro: o.quadro, giorniViaggio: o.giorniViaggio, risposte: o.risposte, correzioni } },
    sistema: REGOLE,
    contenuto: [{ type: 'text', text: `${quadroTesto(o.quadro)}

Risposte alle vostre domande:
${o.risposte}

Costruite l'itinerario: per ogni giorno del viaggio (${o.giorniViaggio.join(', ')}) un titolo, una riga di tema e le voci in ordine. Ogni luogo del parco al massimo una volta; quelli che non entrano vanno in "fuori" con il motivo. Nei giorni d'arrivo e di partenza tenete conto della nota del giorno. Non mettete pranzi e cene: li inserisce l'app.${correzioni ? `\n\nLa proposta precedente non rispettava queste regole, correggetela:\n- ${correzioni.join('\n- ')}` : ''}` }] });
  const giorniPiano = (r: PropostaAI): Piano => {
    const inizio = oraValida(r.inizio) ?? 9 * 60 + 30;
    const criteri: Criteri = { inizio: Math.min(Math.max(inizio, 7 * 60), 12 * 60), limitePiedi: Math.min(Math.max(r.limite_piedi, 8), 30), pranzo: true, cena: true };
    return { giorni: r.giorni.map((g) => ({ data: g.data, titolo: g.titolo, tema: g.tema, voci: vociDa(g.voci) })), criteri, confermati: [], note: r.note, aggiornato: '' };
  };
  const luoghi = Object.fromEntries(o.quadro.luoghi.map((l) => [l.id, l]));
  let r = await chiedi();
  let piano = giorniPiano(r);
  let errori = controllaPiano(piano, luoghi, o.giorniViaggio);
  if (errori.length) { r = await chiedi(errori); piano = giorniPiano(r); errori = controllaPiano(piano, luoghi, o.giorniViaggio); }
  const scartateDalCodice: string[] = [];
  if (errori.length) piano = ripara(piano, luoghi, o.giorniViaggio, scartateDalCodice);
  // ogni giorno del viaggio c'è, anche vuoto
  for (const d of o.giorniViaggio) if (!piano.giorni.some((g) => g.data === d)) piano.giorni.push({ data: d, titolo: 'Giornata libera', voci: [] });
  piano.giorni.sort((a, b) => a.data.localeCompare(b.data));
  // "fuori" lo calcola il codice: tutto il parco che non è nel piano; il motivo, se c'è, viene dall'AI
  const nelPiano = new Set(piano.giorni.flatMap((g) => g.voci.map((v) => v.luogoId)).filter(Boolean));
  const motivi = new Map(r.fuori.map((f) => [f.luogo_id, f.motivo]));
  const fuori = o.quadro.luoghi.filter((l) => !nelPiano.has(l.id)).map((l) => ({ luogoId: l.id, motivo: motivi.get(l.id) || 'Non è entrato nei giorni: potete aggiungerlo voi in Rivedi.' }));
  return { piano, fuori, scartateDalCodice };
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
