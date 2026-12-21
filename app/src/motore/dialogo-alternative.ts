import { normalizzaLuogo, type GenereAlternativa } from './alternative';

export const LABEL_ALTERNATIVE: Record<GenereAlternativa, string> = {
  pasto:'Mangiare', visita:'Una visita', passeggiata:'Fare una passeggiata', bar:'Bere qualcosa', simile:'Un posto simile',
};
const GENERI: [GenereAlternativa, string][] = [
  ['pasto','mangiare|pranz\\w*|cen\\w*|ristorant\\w*|trattori\\w*'],
  ['passeggiata','passegg\\w*|cammin\\w*|parc[oh]\\w*|belvedere|panoram\\w*'],
  ['visita','visit\\w*|muse[oi]|attrazion\\w*|mostr[ae]|monument\\w*'],
  ['bar','bere|cocktail|drink|aperitiv\\w*|pub|bar'],
];
export function criterioNelDialogo(t: string): { genere?: GenereAlternativa; max?: number; ambiguo: boolean } {
  const x = normalizzaLuogo(t);
  const frasi = t.split(/[,.!?;:]|\b(?:ma|invece|piuttosto)\b/i).map(normalizzaLuogo);
  const generi = GENERI.filter(([, r]) => {
    const re = new RegExp(`\\b(?:${r})\\b`, 'g');
    return frasi.some(f => [...f.matchAll(re)].some(m => !/(?:\bnon\b|\bniente\b|\bne\b|\bsenza\b)(?: \w+){0,3} *$/.test(f.slice(0, m.index))));
  }).map(([g]) => g);
  const limite = x.match(/\b(?:entro|massimo|max|non piu di)\s+(\d{1,2})\s*(?:min\w*)?\b/);
  const max = limite ? Math.max(5, Math.min(30, Number(limite[1]))) : undefined;
  return { genere: generi.length === 1 ? generi[0] : undefined, max, ambiguo: generi.length > 1 };
}
export function argomentoConfronto(t: string): boolean {
  return /\b(quale|quali|cos e|cos e che|cosa sono|confront\w*|differenz\w*|second[oa]|prim[oa]|miglior\w*|spieg\w*|che tipo|raccont\w*|menu|prezz\w*|cost\w*)\b/.test(normalizzaLuogo(t));
}
