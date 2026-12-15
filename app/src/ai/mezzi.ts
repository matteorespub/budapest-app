// Verifica online delle alternative coi mezzi: Google dà le corse con gli orari, ma a volte non mostra una
// linea utile (per esempio un bus diretto per l'aeroporto). Su richiesta dell'utente, UNA chiamata con la
// ricerca web controlla sui siti delle aziende dei trasporti se ci sono altre linee, con fonte e data.
// Privacy: all'AI vanno solo nomi di fermate, aeroporto, città e zona. Mai l'indirizzo dell'alloggio.

import { chiediJSON } from './claude';
import { mascheraTesto } from '../motore/privacy';
import type { Livello } from '../motore/modelli';

export interface Alternativa { linee: string; descrizione: string; minuti: number | null; biglietto: string }
export interface Verifica { risposta: string; alternative: Alternativa[]; fonti: { titolo: string; url: string; data: string }[] }

const FONTE = { type: 'object', additionalProperties: false, required: ['titolo', 'url', 'data'], properties: { titolo: { type: 'string' }, url: { type: 'string' }, data: { type: 'string', description: 'AAAA-MM-GG' } } };
const SCHEMA = { type: 'object', additionalProperties: false, required: ['risposta', 'alternative', 'fonti'], properties: {
  risposta: { type: 'string', description: 'due-quattro frasi: le corse trovate dall\'app vanno bene? C\'è di meglio?' },
  alternative: { type: 'array', description: 'linee o combinazioni che l\'elenco dell\'app NON mostra, solo se confermate da una fonte', items: { type: 'object', additionalProperties: false,
    required: ['linee', 'descrizione', 'minuti', 'biglietto'], properties: {
      linee: { type: 'string', description: 'es. "Bus 100E"' }, descrizione: { type: 'string', description: 'da dove a dove, fermate, frequenza' },
      minuti: { type: ['integer', 'null'], description: 'durata tipica, se la fonte la dice' }, biglietto: { type: 'string', description: 'quale biglietto serve, come dice la fonte' } } } },
  fonti: { type: 'array', items: FONTE } } };

const pulito = (t: string) => mascheraTesto(t).testo;

export async function verificaMezzi(o: { chiave: string; livello: Livello; citta: string; da: string; a: string; quando: string; trovate: string[] }): Promise<Verifica> {
  const testo = `Città: ${pulito(o.citta)}. Da: ${pulito(o.da)}. A: ${pulito(o.a)}. Quando: ${o.quando}.
Corse che l'app ha già trovato con Google:
${o.trovate.map((t) => `- ${pulito(t)}`).join('\n') || '- nessuna'}`;
  return chiediJSON<Verifica>({ chiave: o.chiave, livello: o.livello, compito: 'cercatore', schema: SCHEMA, maxToken: 1500, ricercaWeb: { maxUsi: 3 },
    simulazione: { chiave: 'mezzi.verifica', dati: { citta: o.citta, da: o.da, a: o.a, trovate: o.trovate } },
    sistema: `Siete l'esperto di trasporti di un'app di viaggio. Italiano semplice, date del "voi", frasi brevi.
Controllate sul web, prima di tutto sul sito ufficiale dell'azienda dei trasporti della città, se tra i due punti ci sono linee migliori di quelle trovate (dirette, più veloci, con meno cambi o meno strada a piedi), compresi bus espressi per l'aeroporto e treni. Controllate anche se in quella data ci sono lavori, linee sostitutive o scioperi annunciati sulle linee in elenco: se sì, ditelo per primo.
Regole: non inventate orari precisi, l'app li prende da Google; mettete in "alternative" solo ciò che una fonte conferma; dite quale biglietto serve se la fonte lo dice; ogni fatto ha fonte e data. Se le corse trovate sono già le migliori, ditelo e lasciate "alternative" vuoto.`,
    contenuto: [{ type: 'text', text: testo }] });
}
