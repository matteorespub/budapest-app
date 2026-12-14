// La catena completa del viaggio: tratti a mano + voli prenotati + trasferimenti scelti.
import { istante } from './date';
import { trattaArrivo, trattaPartenza, TRASFERIMENTI_BUD, type Tratta, type OpzioneTrasferimento } from './logistica';
import type { Prenotazione } from './prenotazioni';
import type { Destinazione } from './destinazioni';

export interface DatiCatena {
  persone: number;
  dal?: string;
  al?: string;
  alloggio?: { nome?: string };
  trasferimento?: { andata?: string; ritorno?: string };
}

export function opzioniTrasferimento(dest: Destinazione): OpzioneTrasferimento[] {
  return dest.id === 'budapest' ? TRASFERIMENTI_BUD : [];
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
        da: p.partenza!.codice || p.partenza!.luogo || '?', a: p.arrivo!.codice || p.arrivo!.luogo || '?',
        partenza: istante(p.partenza!.data!, p.partenza!.ora!, p.partenza!.fuso!).toISOString(),
        arrivo: istante(p.arrivo!.data!, p.arrivo!.ora!, p.arrivo!.fuso!).toISOString(),
        fisso: true, note: [p.compagnia, p.numero].filter(Boolean).join(' '), fusi: [p.partenza!.fuso!, p.arrivo!.fuso!] as [string, string],
      } satisfies Tratta;
    });
}

export function catena(v: DatiCatena, dest: Destinazione, prenotazioni: Prenotazione[], manuali: Tratta[]): Tratta[] {
  const voli = tratteVoli(dest, prenotazioni, v.dal && v.al ? { dal: v.dal, al: v.al } : undefined);
  const out: Tratta[] = [...manuali, ...voli];
  const opz = opzioniTrasferimento(dest);
  const alloggio = v.alloggio?.nome || 'Alloggio';
  const volAndata = voli.filter((t) => t.verso === 'andata' && t.mezzo === 'aereo').sort((a, b) => b.arrivo.localeCompare(a.arrivo))[0];
  const volRitorno = voli.filter((t) => t.verso === 'ritorno' && t.mezzo === 'aereo').sort((a, b) => a.partenza.localeCompare(b.partenza))[0];
  const oA = opz.find((o) => o.id === v.trasferimento?.andata);
  const oR = opz.find((o) => o.id === v.trasferimento?.ritorno);
  if (volAndata && oA) out.push(trattaArrivo(new Date(volAndata.arrivo), oA, volAndata.a, alloggio, 'arrivo-trasf', dest.fuso));
  if (volRitorno && oR) out.push(trattaPartenza(new Date(volRitorno.partenza), oR, alloggio, volRitorno.da, 'ritorno-trasf', dest.fuso));
  return out.sort((a, b) => a.partenza.localeCompare(b.partenza));
}

/** Prezzo totale di un trasferimento per il gruppo. */
export function totaleTrasferimento(o: OpzioneTrasferimento, persone: number): number {
  return o.prezzo.per === 'testa' ? o.prezzo.importo * persone : o.prezzo.importo;
}
