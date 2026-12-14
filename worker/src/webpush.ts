// Notifiche Web Push fatte a mano con WebCrypto, senza librerie:
// - VAPID (RFC 8292): il servizio si presenta al server push di Apple/Google/Mozilla con una firma ES256;
// - cifratura del contenuto (RFC 8291, "aes128gcm"): solo il telefono può leggere la notifica.
import { b64url, daB64url } from './utili';

export interface Iscrizione { endpoint: string; p256dh: string; auth: string }
export interface ChiaviVapid { pubblica: string; privata: string; soggetto: string }

const testo = (s: string) => new TextEncoder().encode(s);

function unisci(...parti: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parti.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parti) { out.set(p, i); i += p.length; }
  return out;
}

async function hkdf(sale: Uint8Array<ArrayBuffer>, materiale: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, byte: number): Promise<Uint8Array<ArrayBuffer>> {
  const k = await crypto.subtle.importKey('raw', materiale, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sale, info }, k, byte * 8));
}

/** Server push ammessi: evita che il servizio venga usato per chiamare indirizzi qualsiasi. */
export function endpointAmmesso(endpoint: string): boolean {
  let u: URL;
  try { u = new URL(endpoint); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  const h = u.hostname;
  return h === 'fcm.googleapis.com' || h === 'updates.push.services.mozilla.com' || h === 'web.push.apple.com'
    || h.endsWith('.push.apple.com') || h.endsWith('.notify.windows.com') || h.endsWith('.push.services.mozilla.com');
}

/**
 * Cifra il messaggio per un telefono (RFC 8291). `prova` serve solo ai test, per fissare sale e chiavi.
 * Restituisce il corpo già pronto: intestazione (sale, dimensione record, chiave pubblica) + testo cifrato.
 */
export async function cifraPush(
  messaggio: Uint8Array<ArrayBuffer>,
  iscr: Pick<Iscrizione, 'p256dh' | 'auth'>,
  prova?: { sale: Uint8Array<ArrayBuffer>; coppia: CryptoKeyPair },
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPubblica = daB64url(iscr.p256dh);
  const segretoAuth = daB64url(iscr.auth);
  if (uaPubblica.length !== 65 || segretoAuth.length < 16) throw new Error('Iscrizione push non valida.');
  const coppia = prova?.coppia ?? ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair);
  const asPubblica = new Uint8Array((await crypto.subtle.exportKey('raw', coppia.publicKey)) as ArrayBuffer);
  const uaChiave = await crypto.subtle.importKey('raw', uaPubblica, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const condiviso = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaChiave } as unknown as SubtleCryptoDeriveKeyAlgorithm, coppia.privateKey, 256));

  const ikm = await hkdf(segretoAuth, condiviso, unisci(testo('WebPush: info'), new Uint8Array([0]), uaPubblica, asPubblica), 32);
  const sale = prova?.sale ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sale, ikm, unisci(testo('Content-Encoding: aes128gcm'), new Uint8Array([0])), 16);
  const nonce = await hkdf(sale, ikm, unisci(testo('Content-Encoding: nonce'), new Uint8Array([0])), 12);

  const chiave = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cifrato = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, chiave, unisci(messaggio, new Uint8Array([2]))));

  const rs = 4096;
  const intestazione = unisci(sale, new Uint8Array([(rs >>> 24) & 255, (rs >>> 16) & 255, (rs >>> 8) & 255, rs & 255, asPubblica.length]), asPubblica);
  return unisci(intestazione, cifrato);
}

/** Firma VAPID (JWT ES256) per l'origine del server push. Vale 12 ore. */
export async function firmaVapid(endpoint: string, vapid: ChiaviVapid, adesso = Date.now()): Promise<string> {
  const pub = daB64url(vapid.pubblica);
  if (pub.length !== 65) throw new Error('Chiave VAPID pubblica non valida.');
  const jwk: JsonWebKey = { kty: 'EC', crv: 'P-256', x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33, 65)), d: vapid.privata, ext: true };
  const chiave = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const intest = b64url(testo(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const dati = b64url(testo(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(adesso / 1000) + 12 * 3600, sub: vapid.soggetto })));
  const firma = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, chiave, testo(`${intest}.${dati}`));
  return `${intest}.${dati}.${b64url(firma)}`;
}

export type EsitoPush = 'inviata' | 'scaduta' | 'errore';

/** Invia una notifica. "scaduta" vuol dire che il telefono non è più iscritto: l'iscrizione va tolta. */
export async function inviaPush(iscr: Iscrizione, contenuto: unknown, vapid: ChiaviVapid, urgenza: 'normal' | 'high' = 'normal'): Promise<EsitoPush> {
  if (!endpointAmmesso(iscr.endpoint)) return 'scaduta';
  const corpo = await cifraPush(testo(JSON.stringify(contenuto)), iscr);
  const jwt = await firmaVapid(iscr.endpoint, vapid);
  const r = await fetch(iscr.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${jwt}, k=${vapid.pubblica}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(12 * 3600),
      Urgency: urgenza,
    },
    body: corpo,
  });
  if (r.status === 404 || r.status === 410) return 'scaduta';
  return r.ok ? 'inviata' : 'errore';
}
