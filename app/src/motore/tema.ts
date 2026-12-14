import { eNotte, type Luogo } from './tramonto';

export type SceltaTema = 'auto' | 'chiaro' | 'notte';
export type Tema = 'A' | 'B'; // A = chiaro, B = notte (come nella guida di stile)

export function temaDa(scelta: SceltaTema, adesso: Date, luogo: Luogo): Tema {
  if (scelta === 'chiaro') return 'A';
  if (scelta === 'notte') return 'B';
  return eNotte(adesso, luogo) ? 'B' : 'A';
}
