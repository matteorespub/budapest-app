import { env } from 'cloudflare:test';
import worker, { type Env } from '../src/index';

export const ORIGINE = 'https://matteorespub.github.io';

export async function chiama(metodo: string, percorso: string, opz: { segreto?: string; corpo?: unknown; e?: Env; origine?: string | null; ip?: string } = {}) {
  const h: Record<string, string> = {};
  if (opz.ip) h['CF-Connecting-IP'] = opz.ip;
  if (opz.origine !== null) h.Origin = opz.origine ?? ORIGINE;
  if (opz.segreto) h.Authorization = `Bearer ${opz.segreto}`;
  if (opz.corpo !== undefined) h['Content-Type'] = 'application/json';
  const r = await worker.fetch(new Request(`https://servizio.test${percorso}`, { method: metodo, headers: h, body: opz.corpo === undefined ? undefined : JSON.stringify(opz.corpo) }), opz.e ?? (env as Env));
  const testo = await r.text();
  return { stato: r.status, h: r.headers, dati: testo ? JSON.parse(testo) : null };
}

export async function nuovoViaggio(e?: Env) {
  const r = await chiama('POST', '/v1/viaggi', { e, ip: `10.0.0.${Math.floor(Math.random() * 1e6)}` });
  return r.dati as { viaggio: string; segreto: string };
}

export async function chiaviVapid() {
  const c = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', c.privateKey)) as JsonWebKey;
  const raw = new Uint8Array((await crypto.subtle.exportKey('raw', c.publicKey)) as ArrayBuffer);
  const { b64url } = await import('../src/utili');
  return { pubblica: b64url(raw), privata: jwk.d!, chiave: c.publicKey };
}
