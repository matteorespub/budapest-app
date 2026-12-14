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
    if (ok) dati[nome] = maschera(c.valore);
    else tolti.push(nome);
  }
  return { dati, tolti };
}

/** Applica il mascheramento a stringhe, anche dentro oggetti e liste. */
export function maschera(v: unknown): unknown {
  if (typeof v === 'string') return mascheraTesto(v).testo;
  if (Array.isArray(v)) return v.map(maschera);
  if (v && typeof v === 'object' && !(v instanceof Date) && !(v instanceof Blob)) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, maschera(x)]));
  }
  return v;
}

const SCHEMI: { tipo: string; re: RegExp; minCifre?: number }[] = [
  { tipo: 'chiave', re: /sk-ant-[A-Za-z0-9_-]{8,}/g },
  { tipo: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  { tipo: 'iban', re: /\b[A-Za-z]{2}\d{2}(?: ?[A-Za-z0-9]{4}){3,7}(?: ?[A-Za-z0-9]{1,3})?\b/g },
  // telefoni: almeno 9 cifre, con spazi, trattini o parentesi; le date (2026 12 15) hanno meno cifre
  { tipo: 'telefono', re: /(?<![\w-])\+?\(?\d[\d ()-]{7,}\d(?![\w-])/g, minCifre: 9 },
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
    t = t.replace(s.re, (m) => {
      if (s.minCifre && m.replace(/\D/g, '').length < s.minCifre) return m;
      // date scritte come 2026-12-15 (anche seguite da un orario) non sono telefoni
      if (s.tipo === 'telefono' && /\d{4}-\d{2}-\d{2}|\d{2}-\d{2}-\d{4}/.test(m)) return m;
      trovati.push(s.tipo);
      return `[${s.tipo} non inviato]`;
    });
  }
  return { testo: t, trovati };
}
