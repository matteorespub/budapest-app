// Piccoli attrezzi comuni: base64url, impronte, risposte JSON, CORS, limiti di frequenza.

export function b64url(dati: ArrayBuffer | Uint8Array): string {
  const b = dati instanceof Uint8Array ? dati : new Uint8Array(dati);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function daB64url(s: string): Uint8Array<ArrayBuffer> {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function casuale(byte: number): string {
  return b64url(crypto.getRandomValues(new Uint8Array(byte)));
}

export async function impronta(testo: string): Promise<string> {
  return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(testo)));
}

/** Confronto a tempo costante, per non far indovinare il segreto misurando i tempi. */
export function uguali(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Indirizzi da cui l'app può chiamare il servizio: GitHub Pages di Matteo e le prove in locale.
export function origineAmmessa(origine: string | null): boolean {
  if (!origine) return false;
  if (origine === 'https://matteorespub.github.io') return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origine);
}

export function intestazioniCors(origine: string | null): Record<string, string> {
  if (!origineAmmessa(origine)) return {};
  return {
    'Access-Control-Allow-Origin': origine!,
    'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export class Errore extends Error {
  constructor(public stato: number, messaggio: string, public extra: Record<string, string> = {}) {
    super(messaggio);
  }
}

export function json(dati: unknown, stato = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(dati), {
    status: stato,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });
}

/** Legge il corpo JSON rispettando un limite di dimensione. */
export async function corpo<T>(req: Request, massimoByte: number): Promise<T> {
  const dichiarato = Number(req.headers.get('Content-Length') ?? '0');
  if (dichiarato > massimoByte) throw new Errore(413, `Troppo grande: massimo ${massimoByte} byte.`);
  const testo = await req.text();
  if (new TextEncoder().encode(testo).length > massimoByte) throw new Errore(413, `Troppo grande: massimo ${massimoByte} byte.`);
  try {
    return JSON.parse(testo) as T;
  } catch {
    throw new Errore(400, 'Il corpo della richiesta non è JSON valido.');
  }
}

/**
 * Limite di frequenza: al massimo `massimo` operazioni per `chiave` in una finestra di `secondi`.
 * Conta in D1 (una riga per chiave e finestra); le righe vecchie le toglie il controllo programmato.
 */
export async function limita(db: D1Database, chiave: string, massimo: number, secondi: number, adesso = Date.now()): Promise<void> {
  const finestra = Math.floor(adesso / 1000 / secondi) * secondi; // inizio della finestra, in secondi
  const r = await db
    .prepare('INSERT INTO limiti (chiave, finestra, n) VALUES (?, ?, 1) ON CONFLICT (chiave, finestra) DO UPDATE SET n = n + 1 RETURNING n')
    .bind(chiave, finestra)
    .first<{ n: number }>();
  if ((r?.n ?? 0) > massimo) {
    const attesa = finestra + secondi - Math.floor(adesso / 1000);
    throw new Errore(429, 'Troppe richieste: riprovate tra poco.', { 'Retry-After': String(Math.max(1, attesa)) });
  }
}
