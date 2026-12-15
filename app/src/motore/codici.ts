// I codici di prenotazione non vanno mai all'AI (classe "mai").
// Prima di mandare il testo di una conferma, il codice li sostituisce con segnaposto
// [CODICE_1], [CODICE_2]...; quando torna la risposta li rimette al loro posto, sul telefono.

const PAROLE = /\b(?:pnr|codice(?: di)?(?: prenotazione| conferma)?|prenotazione n\.?|prenotazione|numero (?:di )?(?:prenotazione|conferma)|booking(?: reference| number| code| ref\.?)?|confirmation(?: number| code)?|reservation(?: number| code)?|reference|ref\.?|riferimento|conferma n\.?|n\. conferma|buchungsnummer|pin)\s*[:#.]?\s*/i;

export interface Nascosti { testo: string; mappa: Record<string, string> }

export function nascondiCodici(testo: string): Nascosti {
  const mappa: Record<string, string> = {};
  const inversa = new Map<string, string>();
  let n = 0;
  const segnaposto = (codice: string) => {
    if (!inversa.has(codice)) { n++; const s = `[CODICE_${n}]`; inversa.set(codice, s); mappa[s] = codice; }
    return inversa.get(codice)!;
  };
  // 1. un codice scritto dopo una parola chiave: lettere e/o cifre, anche a gruppi con punti,
  //    trattini o spazi tra cifre (es. 4123.456.789). Una parola normale (minuscola, senza cifre) non è un codice.
  let t = testo.replace(new RegExp(PAROLE.source + '(\\d{2,}(?: \\d{2,})+|[A-Z0-9]+(?:[.\\-][A-Z0-9]+)*)\\b', 'gi'), (m, codice: string) => {
    const pulito = codice.replace(/[^A-Z0-9]/gi, '');
    if (pulito.length < 4 || pulito.length > 20) return m;
    if (!/\d/.test(codice) && codice !== codice.toUpperCase()) return m;
    if (/^\d{4}-\d{2}-\d{2}$|^\d{1,2}[.\-]\d{1,2}[.\-]\d{2,4}$/.test(codice)) return m; // è una data
    return m.slice(0, m.length - codice.length) + segnaposto(codice);
  });
  // 2. codici isolati tipo PNR: 5-8 caratteri maiuscoli con almeno una lettera e una cifra (es. K7QX2M)
  t = t.replace(/\b(?=[A-Z0-9]{5,8}\b)(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{5,8}\b/g, (codice, pos: number, tutto: string) => {
    // non toccare numeri di volo (2 lettere + 1-4 cifre, es. FR1234, W62287) né orari o date
    if (/^[A-Z]{2}\d{1,4}$|^[A-Z]\d\d{1,4}$|^\d[A-Z]\d{1,4}$/.test(codice)) return codice;
    if (/^\[CODICE_\d+\]$/.test(tutto.slice(pos - 1, pos + codice.length + 1))) return codice;
    return segnaposto(codice);
  });
  return { testo: t, mappa };
}

/** Rimette i codici veri al posto dei segnaposto, anche dentro oggetti e liste. */
export function rimettiCodici<T>(v: T, mappa: Record<string, string>): T {
  if (typeof v === 'string') return v.replace(/\[CODICE_\d+\]/g, (s) => mappa[s] ?? s) as T;
  if (Array.isArray(v)) return v.map((x) => rimettiCodici(x, mappa)) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rimettiCodici(x, mappa)])) as T;
  return v;
}

/** Toglie i segnaposto rimasti in campi dove non devono stare (il codice vero va solo nel campo "codice"). */
export function togliSegnaposto<T>(v: T): T {
  if (typeof v === 'string') return v.replace(/\s*\[CODICE_\d+\]/g, '').trim() as T;
  if (Array.isArray(v)) return v.map(togliSegnaposto) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, togliSegnaposto(x)])) as T;
  return v;
}

/** Toglie i possibili codici da tutti i testi di un oggetto (serve per le foto, dove l'AI vede il codice vero). */
export function ripulisciCodici<T>(v: T): T {
  if (typeof v === 'string') return togliSegnaposto(nascondiCodici(v).testo) as T;
  if (Array.isArray(v)) return v.map(ripulisciCodici) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ripulisciCodici(x)])) as T;
  return v;
}

// Gli indirizzi esatti (classe "mai") non vanno all'AI: nel testo di una conferma si sostituiscono con [INDIRIZZO_n]
// e si rimettono sul telefono. Riconosce le forme ungheresi (Dob utca 61, Király u. 12) e italiane (Via Roma 3).
const INDIRIZZO = /\b(?:(?:via|viale|piazza|corso|largo|vicolo)\s+[A-ZÀ-Ü][^\n,]{1,40}?\s+\d+[A-Za-z]?|[A-ZÁÉÍÓÖŐÚÜŰ][a-záéíóöőúüű]+(?:\s+[A-ZÁÉÍÓÖŐÚÜŰa-záéíóöőúüű][a-záéíóöőúüű]+)?\s+(?:utca|u\.|út|útja|tér|körút|krt\.?|sor|köz|fasor|rakpart)\s*\d+[^\n]{0,40})/gi;
export function nascondiIndirizzi(testo: string): Nascosti {
  const mappa: Record<string, string> = {};
  let n = 0;
  const t = testo.replace(INDIRIZZO, (m) => {
    // un'etichetta prima dell'indirizzo ("Indirizzo Dob utca 61") resta fuori
    const et = m.match(/^(?:indirizzo|address|cím|cim|via:)\s+/i)?.[0] ?? '';
    n++; const s = `[INDIRIZZO_${n}]`; mappa[s] = m.slice(et.length).trim(); return et + s;
  });
  return { testo: t, mappa };
}

// I nomi completi (classe "mai") non vanno all'AI: nei testi incollati si sostituiscono con [NOME_n] i nomi dei
// viaggiatori già noti e i nomi scritti dopo "Passeggero/Passenger/Nome/Name" (con i due punti o a capo).
// Sul telefono si rimettono al loro posto (soprattutto nel campo "passeggeri").
const ETICHETTA_NOME = /\b((?:[Pp]assegger[oi]|PASSEGGER[OI]|[Pp]assengers?|PASSENGERS?|[Nn]ome|NOME|[Nn]ame|NAME)(?:\s+(?:del|dei|of the|passeggero|passenger))?(?:\s*\([^)\n]{1,12}\))?(?:\s*:\s*|[ \t]*\n\s*))((?:(?:MR|MRS|MS|MISS|MSTR|Sig\.?|Sig\.ra|SIG\.?|SIG\.RA)\.?\s+)?[A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-/]+(?:[ \t]+[A-ZÀ-Ý][A-Za-zÀ-ÿ'’\-/]+){0,3})/g;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function nascondiNomi(testo: string, noti: string[] = []): Nascosti {
  const mappa: Record<string, string> = {};
  const inversa = new Map<string, string>();
  let n = 0;
  const segnaposto = (nome: string) => {
    const k = nome.toLowerCase();
    if (!inversa.has(k)) { n++; const s = `[NOME_${n}]`; inversa.set(k, s); mappa[s] = nome; }
    return inversa.get(k)!;
  };
  let t = testo.replace(ETICHETTA_NOME, (_m, et: string, nome: string) => et + segnaposto(nome.trim()));
  // i viaggiatori noti: prima il nome intero, poi le singole parti (cognome sulla carta d'imbarco: ROSSINI/MARTA)
  const interi = noti.map((x) => x.trim()).filter((x) => x.length >= 3);
  const parti = interi.flatMap((x) => x.split(/\s+/)).filter((x) => x.length >= 3);
  for (const nome of [...new Set([...interi.sort((a, b) => b.length - a.length), ...parti])]) {
    t = t.replace(new RegExp(`(?<![\\p{L}\\[_])${esc(nome)}(?![\\p{L}\\]])`, 'giu'), (m) => segnaposto(m));
  }
  return { testo: t, mappa };
}

/** Rimette i nomi veri al posto dei segnaposto [NOME_n] (solo sul telefono). */
export function rimettiNomi<T>(v: T, mappa: Record<string, string>): T {
  if (typeof v === 'string') return v.replace(/\[NOME_\d+\]/g, (s) => mappa[s] ?? '').replace(/\s{2,}/g, ' ').trim() as T;
  if (Array.isArray(v)) return v.map((x) => rimettiNomi(x, mappa)) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rimettiNomi(x, mappa)])) as T;
  return v;
}
