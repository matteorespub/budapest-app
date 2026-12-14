// Filtro privacy: all'AI va solo ciò che il compito dichiara di poter ricevere.
// Tre classi di dati (guida allo sviluppo):
//   libero   - piano, luoghi, orari, meteo, gusti generali
//   seServe  - zona dell'alloggio, posizione approssimata, nomi: solo se il compito li chiede
//   mai      - chiave, documenti, codici di prenotazione, contatti: non partono mai

export type Classe = 'libero' | 'seServe' | 'mai';

export interface Campo { classe: Classe; valore: unknown }

export interface EsitoFiltro {
  dati: Record<string, unknown>;
  tolti: string[]; // campi non inviati, per mostrarlo nel diario e nei test
}

/**
 * Tiene i campi "libero", i campi "seServe" solo se il compito li ha chiesti,
 * e toglie sempre i campi "mai", anche se qualcuno li chiede per errore.
 */
export function filtra(campi: Record<string, Campo>, chiesti: string[]): EsitoFiltro {
  const dati: Record<string, unknown> = {};
  const tolti: string[] = [];
  for (const [nome, c] of Object.entries(campi)) {
    const ok = c.classe === 'libero' || (c.classe === 'seServe' && chiesti.includes(nome));
    if (ok) dati[nome] = typeof c.valore === 'string' ? mascheraTesto(c.valore).testo : c.valore;
    else tolti.push(nome);
  }
  return { dati, tolti };
}

const SCHEMI: { tipo: string; re: RegExp }[] = [
  { tipo: 'chiave', re: /sk-ant-[A-Za-z0-9_-]{8,}/g },
  { tipo: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  { tipo: 'iban', re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g },
  { tipo: 'telefono', re: /(?<![\w-])\+?\d[\d ]{7,}\d(?![\w-])/g },
];

/**
 * Cerca nel testo libero dati da non inviare (chiavi, email, IBAN, telefoni)
 * e li sostituisce con un segnaposto. Restituisce anche cosa ha trovato,
 * così l'app può dirlo invece di nasconderlo.
 */
export function mascheraTesto(testo: string): { testo: string; trovati: string[] } {
  const trovati: string[] = [];
  let t = testo;
  for (const s of SCHEMI) {
    t = t.replace(s.re, () => {
      trovati.push(s.tipo);
      return `[${s.tipo} non inviato]`;
    });
  }
  return { testo: t, trovati };
}
