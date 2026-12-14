import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { env } from 'cloudflare:test';
import { chiama, nuovoViaggio, chiaviVapid } from './aiuti';
import { DATI } from './dati';
import { giroSentinella, pulizia, type Env } from '../src/index';
import { b64url, daB64url } from '../src/utili';
import { cifraPush, firmaVapid, endpointAmmesso } from '../src/webpush';

afterEach(() => vi.restoreAllMocks());
// l'archivio locale è condiviso tra i test dello stesso file: ogni prova parte pulita
beforeEach(async () => { await env.DB.batch(['sentinella', 'iscrizioni', 'eventi'].map((t) => env.DB.prepare(`DELETE FROM ${t}`))); });

/** Un "telefono" finto: chiavi push come le crea il browser. */
async function telefonoPush() {
  const coppia = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const p256dh = b64url((await crypto.subtle.exportKey('raw', coppia.publicKey)) as ArrayBuffer);
  const auth = b64url(crypto.getRandomValues(new Uint8Array(16)));
  return { coppia, p256dh, auth };
}

/** Decifra come farebbe il telefono (RFC 8291), per controllare cosa arriva davvero. */
async function decifraComeTelefono(corpo: Uint8Array<ArrayBuffer>, tel: Awaited<ReturnType<typeof telefonoPush>>): Promise<string> {
  const sale = corpo.slice(0, 16);
  const idlen = corpo[20];
  const asPub = corpo.slice(21, 21 + idlen);
  const cifrato = corpo.slice(21 + idlen);
  const asKey = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const condiviso = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey } as unknown as SubtleCryptoDeriveKeyAlgorithm, tel.coppia.privateKey, 256));
  const enc = (s: string) => new TextEncoder().encode(s);
  const unisci = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
  const hkdf = async (s: Uint8Array, m: Uint8Array, info: Uint8Array, n: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', m, 'HKDF', false, ['deriveBits']), n * 8));
  const ikm = await hkdf(daB64url(tel.auth), condiviso, unisci(enc('WebPush: info'), new Uint8Array([0]), daB64url(tel.p256dh), asPub), 32);
  const cek = await hkdf(sale, ikm, unisci(enc('Content-Encoding: aes128gcm'), new Uint8Array([0])), 16);
  const nonce = await hkdf(sale, ikm, unisci(enc('Content-Encoding: nonce'), new Uint8Array([0])), 12);
  const chiaro = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), cifrato));
  expect(chiaro[chiaro.length - 1]).toBe(2); // delimitatore dell'ultimo record
  return new TextDecoder().decode(chiaro.slice(0, -1));
}

function meteoFinto(pioggiaAlle10 = 0) {
  const time: string[] = [], temperature_2m: number[] = [], precipitation: number[] = [], weather_code: number[] = [];
  for (const g of ['2026-12-16', '2026-12-17']) for (let h = 0; h < 24; h++) {
    time.push(`${g}T${String(h).padStart(2, '0')}:00`);
    temperature_2m.push(1);
    precipitation.push(g === '2026-12-16' && (h === 10 || h === 11) ? pioggiaAlle10 : 0);
    weather_code.push(3);
  }
  return { hourly: { time, temperature_2m, precipitation, weather_code } };
}

describe('Web Push fatto con WebCrypto', () => {
  it('il telefono decifra il messaggio (RFC 8291)', async () => {
    const tel = await telefonoPush();
    const corpo = await cifraPush(new TextEncoder().encode('{"titolo":"Pioggia"}'), tel);
    expect(corpo.length).toBe(16 + 4 + 1 + 65 + 20 + 1 + 16);
    expect(await decifraComeTelefono(corpo, tel)).toBe('{"titolo":"Pioggia"}');
  });

  it('firma VAPID valida, per l\'origine del server push', async () => {
    const v = await chiaviVapid();
    const jwt = await firmaVapid('https://web.push.apple.com/QWERTY', { pubblica: v.pubblica, privata: v.privata, soggetto: 'https://matteorespub.github.io/budapest-app/' }, Date.parse('2026-12-16T06:30:00Z'));
    const [h, d, f] = jwt.split('.');
    expect(JSON.parse(new TextDecoder().decode(daB64url(h)))).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(JSON.parse(new TextDecoder().decode(daB64url(d)))).toEqual({ aud: 'https://web.push.apple.com', exp: Date.parse('2026-12-16T18:30:00Z') / 1000, sub: 'https://matteorespub.github.io/budapest-app/' });
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, v.chiave, daB64url(f), new TextEncoder().encode(`${h}.${d}`))).toBe(true);
  });

  it('solo server push conosciuti', () => {
    expect(endpointAmmesso('https://web.push.apple.com/abc')).toBe(true);
    expect(endpointAmmesso('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(endpointAmmesso('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
    expect(endpointAmmesso('http://web.push.apple.com/abc')).toBe(false);
    expect(endpointAmmesso('https://esempio.com/push')).toBe(false);
    expect(endpointAmmesso('https://web.push.apple.com.esempio.com/x')).toBe(false);
  });
});

describe('Sentinella dal servizio', () => {
  it('registra i dati dei controlli e rifiuta quelli sbagliati', async () => {
    const v = await nuovoViaggio();
    const ok = await chiama('POST', `/v1/viaggi/${v.viaggio}/sentinella`, { segreto: v.segreto, corpo: DATI });
    expect(ok.dati).toEqual({ registrato: true, luoghi: 4, trasferimenti: 1, voli: 1 });
    const male = await chiama('POST', `/v1/viaggi/${v.viaggio}/sentinella`, { segreto: v.segreto, corpo: { ...DATI, citta: {} } });
    expect(male.stato).toBe(400);
    expect(male.dati.errore).toMatch(/citta/);
    expect((await chiama('POST', `/v1/viaggi/${v.viaggio}/sentinella`, { corpo: DATI })).stato).toBe(401);
  });

  it('iscrizione push: solo indirizzi dei server push veri', async () => {
    const v = await nuovoViaggio();
    const tel = await telefonoPush();
    const iscr = (endpoint: string) => chiama('POST', `/v1/viaggi/${v.viaggio}/push`, { segreto: v.segreto, corpo: { telefono: 'telefono-A', iscrizione: { endpoint, keys: { p256dh: tel.p256dh, auth: tel.auth } } } });
    expect((await iscr('https://web.push.apple.com/abc')).stato).toBe(200);
    expect((await iscr('https://esempio.com/raccogli')).stato).toBe(400);
    expect((await chiama('DELETE', `/v1/viaggi/${v.viaggio}/push/telefono-A`, { segreto: v.segreto })).stato).toBe(200);
  });

  it('giro completo: meteo, evento, notifica cifrata, niente doppioni; iscrizione scaduta tolta', async () => {
    const vap = await chiaviVapid();
    const e: Env = { ...(env as Env), VAPID_PUBBLICA: vap.pubblica, VAPID_PRIVATA: vap.privata };
    const v = await nuovoViaggio(e);
    await chiama('POST', `/v1/viaggi/${v.viaggio}/sentinella`, { segreto: v.segreto, corpo: DATI, e });
    const telA = await telefonoPush(), telB = await telefonoPush();
    for (const [nome, tel, ep] of [['telefono-A', telA, 'https://web.push.apple.com/A'], ['telefono-B', telB, 'https://fcm.googleapis.com/fcm/send/B']] as const)
      await chiama('POST', `/v1/viaggi/${v.viaggio}/push`, { segreto: v.segreto, corpo: { telefono: nome, iscrizione: { endpoint: ep, keys: { p256dh: tel.p256dh, auth: tel.auth } } }, e });

    const arrivate: { url: string; h: Headers; corpo: Uint8Array<ArrayBuffer> }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.startsWith('https://api.open-meteo.com/')) {
        expect(url).toContain('timezone=Europe%2FBudapest');
        expect(url).toContain('start_date=2026-12-16&end_date=2026-12-17');
        return Response.json(meteoFinto(4));
      }
      arrivate.push({ url, h: new Headers(init?.headers), corpo: new Uint8Array(init?.body as Uint8Array<ArrayBuffer>) });
      return new Response(null, { status: url.includes('fcm') ? 410 : 201 });
    });

    const esito = await giroSentinella(e, new Date('2026-12-16T06:30:00Z')); // 7:30 a Budapest
    expect(esito).toEqual({ viaggi: 1, eventi: 2, notifiche: 1 }); // riepilogo + pioggia; B è scaduto
    expect(arrivate.map((a) => a.url).sort()).toEqual(['https://fcm.googleapis.com/fcm/send/B', 'https://web.push.apple.com/A']);
    const perA = arrivate.find((a) => a.url.endsWith('/A'))!;
    expect(perA.h.get('Content-Encoding')).toBe('aes128gcm');
    expect(perA.h.get('Authorization')).toMatch(new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${vap.pubblica}$`));
    const msg = JSON.parse(await decifraComeTelefono(perA.corpo, telA));
    expect(msg).toMatchObject({ titolo: 'Buongiorno: oggi a Budapest', tipo: 'riepilogo', viaggio: v.viaggio });
    expect(msg.testo).toContain('(e altri 1 avvisi)');
    expect(new TextDecoder().decode(perA.corpo)).not.toContain('Budapest'); // in viaggio è illeggibile

    const eventi = await chiama('GET', `/v1/viaggi/${v.viaggio}/eventi?dopo=0`, { segreto: v.segreto, e });
    expect(eventi.dati.eventi.map((x: { chiave: string }) => x.chiave)).toEqual(['riepilogo:2026-12-16', 'pioggia:bastione:2026-12-16']);
    expect(eventi.dati.eventi[1]).toMatchObject({ tipo: 'pioggia', tocca: ['bastione'], fonte: 'Open-Meteo', creato: '2026-12-16T06:30:00.000Z' });
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM iscrizioni WHERE viaggio = ?').bind(v.viaggio).first('n')).toBe(1);

    // mezz'ora dopo: stesso meteo, nessun avviso nuovo, nessuna notifica
    arrivate.length = 0;
    expect(await giroSentinella(e, new Date('2026-12-16T07:00:00Z'))).toEqual({ viaggi: 1, eventi: 0, notifiche: 0 });
    expect(arrivate).toEqual([]);
    const dopo = await chiama('GET', `/v1/viaggi/${v.viaggio}/eventi?dopo=${eventi.dati.ultimo}`, { segreto: v.segreto, e });
    expect(dopo.dati).toEqual({ eventi: [], ultimo: eventi.dati.ultimo });
  });

  it('se Open-Meteo non risponde, il giro va avanti senza inventare', async () => {
    const v = await nuovoViaggio();
    await chiama('POST', `/v1/viaggi/${v.viaggio}/sentinella`, { segreto: v.segreto, corpo: DATI });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('errore', { status: 502 }));
    expect(await giroSentinella(env as Env, new Date('2026-12-16T06:30:00Z'))).toEqual({ viaggi: 1, eventi: 0, notifiche: 0 });
  });

  it('notifica di prova al proprio telefono', async () => {
    const vap = await chiaviVapid();
    const e: Env = { ...(env as Env), VAPID_PUBBLICA: vap.pubblica, VAPID_PRIVATA: vap.privata };
    const v = await nuovoViaggio(e);
    const tel = await telefonoPush();
    await chiama('POST', `/v1/viaggi/${v.viaggio}/push`, { segreto: v.segreto, corpo: { telefono: 'telefono-A', iscrizione: { endpoint: 'https://web.push.apple.com/A', keys: { p256dh: tel.p256dh, auth: tel.auth } } }, e });
    let corpo: Uint8Array<ArrayBuffer> | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_i: RequestInfo | URL, init?: RequestInit) => { corpo = new Uint8Array(init?.body as Uint8Array<ArrayBuffer>); return new Response(null, { status: 201 }); });
    const r = await chiama('POST', `/v1/viaggi/${v.viaggio}/push/telefono-A/prova`, { segreto: v.segreto, e });
    expect(r.dati).toEqual({ esito: 'inviata' });
    expect(JSON.parse(await decifraComeTelefono(corpo!, tel))).toMatchObject({ titolo: 'Prova della Sentinella' });
  });

  it('pulizia: via i viaggi fermi da più di 90 giorni', async () => {
    const v = await nuovoViaggio();
    await env.DB.prepare("UPDATE viaggi SET usato = '2026-01-01T00:00:00.000Z' WHERE id = ?").bind(v.viaggio).run();
    const w = await nuovoViaggio();
    await pulizia(env as Env, new Date('2026-12-16T06:30:00Z'));
    expect((await chiama('GET', `/v1/viaggi/${v.viaggio}/cambi`, { segreto: v.segreto })).stato).toBe(404);
    expect((await chiama('GET', `/v1/viaggi/${w.viaggio}/cambi`, { segreto: w.segreto })).stato).toBe(200);
  });
});
