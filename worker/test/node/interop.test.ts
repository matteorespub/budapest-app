// Controllo indipendente: la cifratura delle notifiche (fatta a mano con WebCrypto) deve
// coincidere con http_ece, la libreria usata dal pacchetto "web-push" per Node.
import { describe, it, expect } from 'vitest';
import { createECDH, randomBytes } from 'node:crypto';
import * as ece from 'http_ece';
import { cifraPush } from '../../src/webpush';
import { b64url } from '../../src/utili';

function chiaviNode() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return ecdh;
}

async function coppiaWebCrypto(ecdh: ReturnType<typeof createECDH>): Promise<CryptoKeyPair> {
  const pub = ecdh.getPublicKey();
  const jwk = { kty: 'EC', crv: 'P-256', x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33, 65)), d: b64url(ecdh.getPrivateKey()), ext: true };
  const privateKey = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publicKey = await crypto.subtle.importKey('raw', pub, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
  return { privateKey, publicKey };
}

describe('Web Push: confronto con http_ece', () => {
  it('http_ece decifra ciò che cifra il servizio', async () => {
    const telefono = chiaviNode();
    const auth = randomBytes(16);
    const messaggio = JSON.stringify({ titolo: 'Pioggia forte durante Bastione dei Pescatori', testo: 'mercoledì 16: previsti circa 7,2 mm' });
    const corpo = await cifraPush(new TextEncoder().encode(messaggio), { p256dh: b64url(telefono.getPublicKey()), auth: b64url(auth) });
    const chiaro = ece.decrypt(Buffer.from(corpo), { version: 'aes128gcm', privateKey: telefono, authSecret: b64url(auth) });
    expect(chiaro.toString('utf8')).toBe(messaggio);
  });

  it('stessi sale e chiavi: byte identici a http_ece', async () => {
    const telefono = chiaviNode(), servizio = chiaviNode();
    const auth = randomBytes(16), sale = randomBytes(16);
    const messaggio = Buffer.from('Buongiorno: oggi a Budapest');
    const atteso: Buffer = ece.encrypt(messaggio, { version: 'aes128gcm', privateKey: servizio, dh: b64url(telefono.getPublicKey()), authSecret: b64url(auth), salt: b64url(sale), rs: 4096 });
    const mio = await cifraPush(new Uint8Array(messaggio), { p256dh: b64url(telefono.getPublicKey()), auth: b64url(auth) }, { sale: new Uint8Array(sale), coppia: await coppiaWebCrypto(servizio) });
    expect(Buffer.from(mio).toString('hex')).toBe(atteso.toString('hex'));
  });
});
