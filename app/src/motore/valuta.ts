// Conversione fiorini -> euro: la fa sempre il codice, mai l'AI.

/** Cambio: quanti fiorini per un euro, con la data in cui è stato preso. */
export interface Cambio { ftPerEuro: number; data: string; fonte: string }

export function fiorini(n: number): string {
  return new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' } as Intl.NumberFormatOptions).format(Math.round(n)) + ' Ft';
}

/** Euro con due decimali, ma senza ",00" sugli importi tondi (10 €, 7,40 €). */
export function euro(n: number): string {
  const c = Math.round(n * 100) / 100;
  const intero = Number.isInteger(c);
  return (
    new Intl.NumberFormat('it-IT', { minimumFractionDigits: intero ? 0 : 2, maximumFractionDigits: 2 }).format(c) + ' €'
  );
}

export function inEuro(ft: number, cambio: Cambio): number {
  if (!(cambio.ftPerEuro > 0)) throw new Error('Cambio non valido');
  return ft / cambio.ftPerEuro;
}

export function inFiorini(eur: number, cambio: Cambio): number {
  if (!(cambio.ftPerEuro > 0)) throw new Error('Cambio non valido');
  return eur * cambio.ftPerEuro;
}
