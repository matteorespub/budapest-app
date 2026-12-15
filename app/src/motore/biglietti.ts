// Quale biglietto serve per una soluzione coi mezzi, e dove si compra. Regole e prezzi scritti a mano dalle
// pagine ufficiali dell'azienda dei trasporti, con la data del controllo: il codice decide, l'AI non entra.
// Per ora solo Budapest (BKK). Altre città: nessuna scheda, si rimanda al sito dell'azienda.

import type { Soluzione, Passo } from './mezzi';
import { fiorini } from './valuta';

export interface VoceBiglietto { nome: string; ft: number; nota: string }
export interface Biglietti { voci: VoceBiglietto[]; come: string[]; link: { testo: string; url: string }[]; fonte: string }

type Mezzo = Extract<Passo, { tipo: 'mezzo' }>;

/** Prezzi BKK a testa, in fiorini. Controllati su bkk.hu il 15 dic 2026. */
export const BKK = { singolo: 500, singoloABordo: 700, min30: 600, min90: 850, aeroporto: 2500, supplementoAeroporto: 1000, ore24: 2750, ore72: 5750 };
const CONTROLLO = 'BKK, prezzi controllati il 15 dic 2026';
const LINK = [
  { testo: 'App BudapestGO', url: 'https://bkk.hu/en/tickets-and-passes/budapestgo/' },
  { testo: 'Prezzi dei biglietti (BKK)', url: 'https://bkk.hu/en/tickets-and-passes/prices/' },
];
const LINK_100E = { testo: 'Bus 100E per l\'aeroporto (BKK)', url: 'https://bkk.hu/en/travel-information/airport-express/' };

const e100 = (p: Mezzo) => p.linea.toUpperCase().replace(/\s/g, '') === '100E';
const minuti = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000);

/** I biglietti per una soluzione. null se la città non è tra quelle conosciute. */
export function bigliettiPer(s: Soluzione, citta: string | undefined): Biglietti | null {
  if (citta !== 'budapest') return null;
  const mezzi = s.passi.filter((p): p is Mezzo => p.tipo === 'mezzo');
  if (!mezzi.length) return null;
  const voci: VoceBiglietto[] = [], come: string[] = [];
  const conAeroporto = mezzi.some(e100);
  const altri = mezzi.filter((p) => !e100(p));
  if (conAeroporto) {
    voci.push({ nome: 'Biglietto del bus 100E', ft: BKK.aeroporto, nota: 'solo per il 100E, niente cambi, vale 80 minuti' });
    come.push('Il 100E si paga a bordo con la carta (Pay&GO) o nell\'app BudapestGO, e si convalida salendo.');
    come.push(`Chi ha già un abbonamento (24 o 72 ore) paga solo il supplemento di ${fiorini(BKK.supplementoAeroporto)}, nell'app BudapestGO: l'abbonamento da solo sul 100E non vale.`);
  }
  if (altri.length) {
    // tratto con i mezzi normali: dal primo all'ultimo mezzo che non è il 100E
    const durata = minuti(altri[0].parte, altri.at(-1)!.arriva);
    const soloMetro = altri.every((p) => p.veicolo === 'metro');
    if (altri.length === 1 || soloMetro) voci.push({ nome: 'Biglietto singolo', ft: BKK.singolo, nota: altri.length > 1 ? 'tra metro e metro il cambio è compreso' : 'una corsa senza cambi' });
    else if (durata <= 30) voci.push({ nome: 'Biglietto 30 minuti', ft: BKK.min30, nota: 'cambi liberi per 30 minuti' });
    else if (durata <= 90) voci.push({ nome: 'Biglietto 90 minuti', ft: BKK.min90, nota: 'cambi liberi per 90 minuti' });
    else voci.push({ nome: `${altri.length} biglietti singoli`, ft: BKK.singolo * altri.length, nota: 'uno per ogni mezzo' });
    come.push('Biglietti e abbonamenti si comprano nell\'app BudapestGO (si attivano prima di salire), alle macchinette viola o con la carta (Pay&GO) dove c\'è il lettore.');
    come.push(`A bordo dall'autista il singolo costa ${fiorini(BKK.singoloABordo)}, quando lo vendono.`);
  }
  come.push(`Se prendete i mezzi spesso: abbonamento 24 ore ${fiorini(BKK.ore24)}, 72 ore ${fiorini(BKK.ore72)}, con tutte le linee normali.`);
  return { voci, come, link: conAeroporto ? [LINK_100E, ...LINK] : LINK, fonte: CONTROLLO };
}
