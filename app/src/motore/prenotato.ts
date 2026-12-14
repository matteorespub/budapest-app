// "Zoo Café, prenotato giovedì alle 15": il giorno e l'ora li legge il codice, non l'AI.
// Se manca il giorno o l'ora lo dice (non indovina).

import { giornoSettimana } from './piano';

const GIORNI: [RegExp, number][] = [
  [/\bdomenica(?!\w)/, 0], [/\bluned[iì](?!\w)/, 1], [/\bmarted[iì](?!\w)/, 2], [/\bmercoled[iì](?!\w)/, 3],
  [/\bgioved[iì](?!\w)/, 4], [/\bvenerd[iì](?!\w)/, 5], [/\bsabato(?!\w)/, 6],
];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

export interface Prenotato {
  /** il nome del posto, senza la parte sulla prenotazione */
  nome: string;
  /** giorno del viaggio (AAAA-MM-GG), null se non si capisce */
  data: string | null;
  /** minuti dalla mezzanotte, null se manca */
  ora: number | null;
}

/** Legge "prenotato il … alle …" da un testo libero. null se il testo non parla di una prenotazione. */
export function leggiPrenotato(testo: string, giorni: string[]): Prenotato | null {
  const t = testo.toLowerCase();
  const i = t.search(/\b(già\s+)?(prenotat[oaie]|prenotazione|riservat[oaie]|ho (il|i) bigliett[oi])/);
  if (i < 0) return null;
  const nome = testo.slice(0, i).replace(/[\s,;:–—-]+$/, '').replace(/\b(già|ho)\s*$/i, '').trim();
  const resto = t.slice(i);
  // giorno: per nome ("giovedì") o per numero ("il 17", "17/12", "17 dicembre")
  let data: string | null = null;
  const g = GIORNI.find(([re]) => re.test(resto));
  if (g) data = giorni.find((d) => giornoSettimana(d) === g[1]) ?? null;
  if (!data) {
    const n = resto.match(/\b(?:il|del|per il)?\s*(\d{1,2})(?:\s*\/\s*(\d{1,2})|\s+(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre))?\b(?!\s*[:.]\d)/);
    const dopoAlle = n && /\b(alle|ore|h)\s*$/.test(resto.slice(0, n.index ?? 0));
    if (n && !dopoAlle) {
      const gg = Number(n[1]);
      const mm = n[2] ? Number(n[2]) : n[3] ? MESI.indexOf(n[3]) + 1 : null;
      data = giorni.find((d) => Number(d.slice(8)) === gg && (mm === null || Number(d.slice(5, 7)) === mm)) ?? null;
    }
  }
  // ora: "alle 15", "alle 15:30", "ore 15.30", "h 15"
  const o = resto.match(/\b(?:alle|ore|h)\s*(\d{1,2})(?:[:.](\d{2}))?\b/);
  const ora = o && Number(o[1]) < 24 && Number(o[2] ?? 0) < 60 ? Number(o[1]) * 60 + Number(o[2] ?? 0) : null;
  return { nome: nome || testo.trim(), data, ora };
}
