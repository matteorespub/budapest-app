// La Guida: vi accompagna durante la giornata. Breve, pratica. Non tocca mai il piano:
// può proporre un'azione (saltare una tappa, aprire il racconto, cercare dove mangiare) che voi confermate.
// Si chiama SOLO quando lo chiedete voi (racconto, barra "Chiedete alla Guida"); il racconto si ricorda per luogo.

import { chiediJSON } from './claude';
import { ErroreAI } from './errore';
import { mascheraTesto } from '../motore/privacy';
import { ricorda, memorizza } from '../dati/db';
import type { Livello } from '../motore/modelli';

const pulito = (t: string) => mascheraTesto(t).testo;

const REGOLE = `Siete la Guida di un'app di viaggio: accompagnate due persone durante la giornata, sul posto. Italiano semplice, date del "voi", frasi brevi e pratiche, niente toni da venditore.
Regole fisse:
- Il piano lo decidono loro: potete proporre un'azione, mai cambiarlo voi.
- Orari, minuti e distanze li calcola l'app: usate quelli che ricevete, non inventatene altri.
- Se non siete sicuri di un fatto, ditelo. Ogni fatto preso dal web ha fonte e data.`;

export interface Fonte { titolo: string; url: string; data: string }
export interface Racconto { fatti: { titolo: string; testo: string }[]; fonti: Fonte[] }
const SCHEMA_RACCONTO = { type: 'object', additionalProperties: false, required: ['fatti', 'fonti'], properties: {
  fatti: { type: 'array', description: '2-3 curiosità vere e concrete, da leggere sul posto in un minuto', items: { type: 'object', additionalProperties: false, required: ['titolo', 'testo'], properties: { titolo: { type: 'string', description: 'poche parole' }, testo: { type: 'string', description: 'due o tre frasi' } } } },
  fonti: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['titolo', 'url', 'data'], properties: { titolo: { type: 'string' }, url: { type: 'string' }, data: { type: 'string', description: 'AAAA-MM-GG' } } } } } };

/** Il racconto di un luogo: chiesto una volta, poi si legge dalla memoria del telefono (anche senza rete). */
export async function racconto(o: { chiave: string; livello: Livello; citta: string; luogoId: string; nome: string; nota?: string; nuovo?: boolean }): Promise<Racconto & { quando: string }> {
  const k = `racconto:${o.luogoId}`;
  const mem = await ricorda<Racconto>(k);
  if (mem && !o.nuovo) return { ...mem.valore, quando: mem.quando };
  if (!navigator.onLine) throw new ErroreAI('rete', 'Senza rete la Guida non può raccontare: il racconto arriva quando torna la connessione.');
  const r = await chiediJSON<Racconto>({ chiave: o.chiave, livello: o.livello, compito: 'guida', schema: SCHEMA_RACCONTO, maxToken: 2500, ricercaWeb: { maxUsi: 2 },
    simulazione: { chiave: 'guida.racconto', dati: { nome: o.nome, nota: o.nota } },
    sistema: `${REGOLE}\nRaccontate un luogo a chi ci sta davanti: 2-3 curiosità vere, con le fonti consultate.`,
    contenuto: [{ type: 'text', text: `Città: ${o.citta}. Luogo: ${pulito(o.nome)}.${o.nota ? ` Nota: ${pulito(o.nota)}` : ''}` }] });
  await memorizza(k, r);
  return { ...r, quando: new Date().toISOString() };
}

/** Ciò che la Guida sa del momento: niente indirizzi, niente codici, niente nomi. */
export interface Momento {
  stato: string; ora: string; giorno: string;
  qui: { id: string; nome: string } | null;
  prossima: { id: string; nome: string; ora: string; fissa: boolean } | null;
  oggi: string[];
  meteo: string | null;
}
export interface RispostaGuida { risposta: string; azione: 'salta' | 'racconto' | 'cerca' | 'resta' | null; luogo_id: string | null; bottone: string | null }
const SCHEMA_RISPOSTA = { type: 'object', additionalProperties: false, required: ['risposta', 'azione', 'luogo_id', 'bottone'], properties: {
  risposta: { type: 'string', description: 'due-tre frasi al massimo' },
  azione: { type: ['string', 'null'], enum: ['salta', 'racconto', 'cerca', 'resta', null], description: 'un\'azione da proporre, che l\'utente conferma: saltare una tappa, il racconto di un luogo, cercare dove mangiare, restare di più' },
  luogo_id: { type: ['string', 'null'] }, bottone: { type: ['string', 'null'], description: 'testo breve del pulsante per l\'azione' } } };

export async function chiediAllaGuida(o: { chiave: string; livello: Livello; citta: string; domanda: string; momento: Momento }): Promise<RispostaGuida> {
  if (!navigator.onLine) throw new ErroreAI('rete', 'Senza rete la Guida non può rispondere. Piano, documenti e sicurezza restano disponibili in Strumenti.');
  const m = o.momento;
  return chiediJSON<RispostaGuida>({ chiave: o.chiave, livello: o.livello, compito: 'guida', schema: SCHEMA_RISPOSTA, maxToken: 1200,
    simulazione: { chiave: 'guida.chiedi', dati: { domanda: o.domanda, momento: m } },
    sistema: `${REGOLE}\nRispondete alla domanda tenendo conto di dove sono e di cosa resta della giornata.`,
    contenuto: [{ type: 'text', text: [
      `Città: ${o.citta}. ${m.giorno}, ore ${m.ora}. Momento: ${m.stato}.`,
      m.qui ? `Sono a: ${pulito(m.qui.nome)} (id ${m.qui.id}).` : '',
      m.prossima ? `Prossima tappa: ${pulito(m.prossima.nome)} alle ${m.prossima.ora}${m.prossima.fissa ? ' (orario fisso)' : ''} (id ${m.prossima.id}).` : 'Per oggi le tappe sono finite.',
      `Oggi: ${m.oggi.map(pulito).join('; ')}.`, m.meteo ? `Meteo: ${m.meteo}.` : '',
      `Domanda: "${pulito(o.domanda)}"`].filter(Boolean).join('\n') }] });
}
