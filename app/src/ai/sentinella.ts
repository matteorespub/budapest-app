// La Sentinella con Claude: SOLO quando aprite un avviso (o scrivete "Altro?"), mai in automatico.
// Riceve l'avviso, il giorno toccato con gli orari calcolati dall'app, gli altri giorni in breve, il meteo e
// i luoghi del parco non ancora nel piano. Restituisce 2-3 proposte con pro e contro e le AZIONI sul piano:
// il piano nuovo lo calcola il codice (motore/sentinella.ts applicaAzioni) e si mostra "cosa cambia".
import { chiediJSON } from './claude';
import { ErroreAI } from './errore';
import { mascheraTesto } from '../motore/privacy';
import type { Livello } from '../motore/modelli';
import type { Azione, Avviso } from '../motore/sentinella';

export interface Proposta { titolo: string; descrizione: string; consiglio: boolean; pro: string[]; contro: string[]; azioni: Azione[]; esito: string }
export interface RispostaSentinella { ragionamento: string; proposte: Proposta[] }

/** Ciò che serve a Claude (e alla simulazione): niente indirizzi, codici, nomi di persone. */
export interface Quadro {
  avviso: Pick<Avviso, 'tipo' | 'titolo' | 'testo' | 'data' | 'tocca' | 'fonte' | 'verso'>;
  giorni: { data: string; titolo: string; pioggia: number[]; sintesi?: string; voci: { id: string; ora: string; fine: string; nome: string; luogoId?: string; allAperto: boolean; fisso: boolean; lat?: number; lng?: number }[] }[];
  parco: { id: string; nome: string; tipo: string; allAperto: boolean; durata: number; lat: number; lng: number }[];
  trasferimento?: { andata?: string; ritorno?: string };
  testo?: string; // "Altro? Scrivete cosa preferite"
}

const SISTEMA = `Siete la Sentinella di un'app di viaggio: controllate il piano mentre due persone sono in giro. Tono sobrio, italiano semplice, date del "voi".
Regole fisse:
- Non cambiate mai il piano da soli: proponete 2 o 3 alternative, una sola segnata come consiglio. Una può essere "lasciare così".
- Ogni proposta ha pro e contro brevi e concreti e le azioni sul piano (sposta, togli, aggiungi un luogo del parco, durata, sblocca, trasferimento). Usate SOLO gli id ricevuti.
- Orari, minuti e distanze li calcola l'app: non inventatene. Gli orari fissi (prenotazioni) non si spostano.
- Se mancano dati per decidere, ditelo nel ragionamento invece di indovinare.`;

const AZ = { type: 'object', additionalProperties: false, required: ['tipo', 'voce', 'data', 'dopo', 'luogo', 'minuti', 'verso', 'scelta'], properties: {
  tipo: { type: 'string', enum: ['sposta', 'togli', 'aggiungi', 'durata', 'sblocca', 'trasferimento'] },
  voce: { type: ['string', 'null'] }, data: { type: ['string', 'null'] }, dopo: { type: ['string', 'null'], description: 'id della voce dopo cui mettere (null = in testa al giorno)' },
  luogo: { type: ['string', 'null'] }, minuti: { type: ['number', 'null'] }, verso: { type: ['string', 'null'], enum: ['andata', 'ritorno', null] }, scelta: { type: ['string', 'null'] } } };
const SCHEMA = { type: 'object', additionalProperties: false, required: ['ragionamento', 'proposte'], properties: {
  ragionamento: { type: 'string', description: 'due-tre frasi: perché il problema conta e cosa lo risolve' },
  proposte: { type: 'array', minItems: 2, maxItems: 3, items: { type: 'object', additionalProperties: false, required: ['titolo', 'descrizione', 'consiglio', 'pro', 'contro', 'azioni', 'esito'], properties: {
    titolo: { type: 'string' }, descrizione: { type: 'string' }, consiglio: { type: 'boolean' },
    pro: { type: 'array', items: { type: 'string' } }, contro: { type: 'array', items: { type: 'string' } },
    azioni: { type: 'array', items: AZ }, esito: { type: 'string', description: 'frase breve da mostrare dopo la conferma' } } } } } };

type AzGrezza = { tipo: Azione['tipo']; voce: string | null; data: string | null; dopo: string | null; luogo: string | null; minuti: number | null; verso: 'andata' | 'ritorno' | null; scelta: string | null };

/** Converte le azioni della risposta nel formato del motore; un'azione incompleta si scarta (e la proposta lo dice). */
export function azioniDa(g: AzGrezza[]): Azione[] {
  const out: Azione[] = [];
  for (const a of g) {
    if (a.tipo === 'sposta' && a.voce && a.data) out.push({ tipo: 'sposta', voce: a.voce, data: a.data, dopo: a.dopo });
    else if (a.tipo === 'togli' && a.voce) out.push({ tipo: 'togli', voce: a.voce });
    else if (a.tipo === 'aggiungi' && a.luogo && a.data) out.push({ tipo: 'aggiungi', luogo: a.luogo, data: a.data, dopo: a.dopo, durata: a.minuti ?? 60 });
    else if (a.tipo === 'durata' && a.voce && a.minuti) out.push({ tipo: 'durata', voce: a.voce, minuti: a.minuti });
    else if (a.tipo === 'sblocca' && a.voce) out.push({ tipo: 'sblocca', voce: a.voce });
    else if (a.tipo === 'trasferimento' && a.verso && a.scelta) out.push({ tipo: 'trasferimento', verso: a.verso, scelta: a.scelta });
  }
  return out;
}

export async function proposteSentinella(o: { chiave: string; livello: Livello; citta: string; quadro: Quadro }): Promise<RispostaSentinella> {
  if (!navigator.onLine) throw new ErroreAI('rete', 'Senza rete la Sentinella non può proporre: l\'avviso resta qui e ci riprovo quando torna la connessione.');
  const q = o.quadro;
  const p = (t: string) => mascheraTesto(t).testo;
  const testo = [
    `Città: ${o.citta}.`,
    `Avviso (${q.avviso.tipo}, fonte ${q.avviso.fonte}): ${p(q.avviso.titolo)}. ${p(q.avviso.testo)} Tappe toccate: ${q.avviso.tocca.join(', ') || 'nessuna'}.`,
    ...q.giorni.map((g) => `${g.data} · ${p(g.titolo)}${g.sintesi ? ` · meteo ${g.sintesi}` : ''}${g.pioggia.length ? ` · pioggia probabile alle ore ${g.pioggia.join(',')}` : ''}\n${g.voci.map((v) => `  [${v.id}] ${v.ora}-${v.fine} ${p(v.nome)}${v.allAperto ? ' (all\'aperto)' : ''}${v.fisso ? ' (orario fisso)' : ''}`).join('\n') || '  (giorno libero)'}`),
    `Luoghi del parco non nel piano: ${q.parco.map((l) => `[${l.id}] ${p(l.nome)} (${l.tipo}${l.allAperto ? ', all\'aperto' : ', al chiuso'}, ${l.durata} min)`).join('; ') || 'nessuno'}.`,
    q.trasferimento ? `Aeroporto-città: andata ${q.trasferimento.andata ?? '?'}, ritorno ${q.trasferimento.ritorno ?? '?'}.` : '',
    q.testo ? `Hanno scritto: "${p(q.testo)}". Tenetene conto.` : '',
  ].filter(Boolean).join('\n');
  const r = await chiediJSON<{ ragionamento: string; proposte: (Omit<Proposta, 'azioni'> & { azioni: AzGrezza[] })[] }>({
    chiave: o.chiave, livello: o.livello, compito: 'sentinella', schema: SCHEMA, maxToken: 2500, sistema: SISTEMA,
    simulazione: { chiave: 'sentinella.proposte', dati: q }, contenuto: [{ type: 'text', text: testo }],
  });
  const proposte = r.proposte.slice(0, 3).map((x) => ({ ...x, azioni: azioniDa(x.azioni) }));
  if (proposte.filter((x) => x.consiglio).length !== 1) proposte.forEach((x, i) => { x.consiglio = i === 0; });
  return { ragionamento: r.ragionamento, proposte };
}
