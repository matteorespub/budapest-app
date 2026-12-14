// Conversione fiorini -> euro: la fa sempre il codice, mai l'AI.

/** Cambio: quanti fiorini per un euro, con la data in cui è stato preso. */
export interface Cambio { ftPerEuro: number; data: string; fonte: string }

export function fiorini(n: number): string {
  return new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' } as Intl.NumberFormatOptions).format(Math.round(n)) + ' Ft';
}

/** Euro con due decimali, ma senza ",00" sugli importi tondi (10 €, 7,40 €, 1.234,50 €). */
export function euro(n: number): string {
  if (!Number.isFinite(n)) throw new Error('Importo non valido');
  const c = Math.round(n * 100) / 100 || 0; // evita "-0"
  const intero = Number.isInteger(c);
  return (
    new Intl.NumberFormat('it-IT', { minimumFractionDigits: intero ? 0 : 2, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions).format(c) + ' €'
  );
}

/**
 * Legge un numero scritto a mano: "10.000", "7,40", "390,5", "2.5".
 * Se è ambiguo o non è un numero restituisce null: l'app lo segnala invece di indovinare.
 */
export function leggiNumero(testo: string): number | null {
  const s = testo.replace(/\s/g, '');
  if (s === '') return null;
  let norm: string;
  if (s.includes(',')) {
    // virgola decimale; i punti devono essere separatori delle migliaia ben formati
    const [int, dec, ...altro] = s.split(',');
    if (altro.length || !/^\d+$/.test(dec) || !/^(\d+|\d{1,3}(\.\d{3})+)$/.test(int)) return null;
    norm = int.replace(/\./g, '') + '.' + dec;
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    norm = s.replace(/\./g, ''); // "10.000"
  } else if (/^\d+(\.\d{1,2})?$/.test(s)) {
    norm = s; // "2.5" dalla tastiera con il punto
  } else return null;
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

export function inEuro(ft: number, cambio: Cambio): number {
  if (!(cambio.ftPerEuro > 0)) throw new Error('Cambio non valido');
  return ft / cambio.ftPerEuro;
}

export function inFiorini(eur: number, cambio: Cambio): number {
  if (!(cambio.ftPerEuro > 0)) throw new Error('Cambio non valido');
  return eur * cambio.ftPerEuro;
}
