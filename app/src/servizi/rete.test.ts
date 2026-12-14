import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  generaChiave, cifra, decifra, codificaQR, leggiQR, normalizzaUrl, statoRete, cifraCambio, riceviCambi, inviaCambio,
  creaViaggioCondiviso, supportoNotifiche, chiaveVapidInByte, ascoltaCambi, ErroreRete, MESSAGGIO_SOLO_LOCALE, b64url, daB64url, nuovoId,
  type Collegamento,
} from './rete';

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

async function collegamento(): Promise<Collegamento> {
  return { url: 'https://viaggio-servizio.esempio.workers.dev', viaggio: 'Vg3kQ1x9bT7mPz2LqR8sYw', segreto: 'S'.repeat(43), chiave: await generaChiave() };
}

describe('cifratura del viaggio', () => {
  it('andata e ritorno: stesso dato, blob illeggibile e ogni volta diverso', async () => {
    const k = await generaChiave();
    expect(daB64url(k)).toHaveLength(32);
    const dati = { tipo: 'tappa', luogo: 'Zoo Café', giorno: '2026-12-17', ora: '15:00', note: 'prenotato · €' };
    const a = await cifra(k, dati, 'viaggio:x/cambio:1');
    const b = await cifra(k, dati, 'viaggio:x/cambio:1');
    expect(a).not.toBe(b); // iv casuale
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(a).not.toContain('Zoo');
    expect(await decifra(k, a, 'viaggio:x/cambio:1')).toEqual(dati);
  });

  it('chiave sbagliata, contesto diverso o blob alterato: errore, mai dati sbagliati', async () => {
    const k = await generaChiave();
    const blob = await cifra(k, { a: 1 }, 'viaggio:x/cambio:1');
    await expect(decifra(await generaChiave(), blob, 'viaggio:x/cambio:1')).rejects.toThrow(/illeggibile/);
    await expect(decifra(k, blob, 'viaggio:x/cambio:2')).rejects.toThrow(/illeggibile/);
    const b = daB64url(blob); b[20] ^= 1;
    await expect(decifra(k, b64url(b), 'viaggio:x/cambio:1')).rejects.toThrow(/illeggibile/);
    await expect(decifra(k, 'corto', 'viaggio:x/cambio:1')).rejects.toThrow(/illeggibile/);
    await expect(cifra('chiave-corta', {}, 'x')).rejects.toThrow(/Chiave del viaggio/);
  });

  it('identificativi casuali', () => {
    expect(nuovoId()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(nuovoId()).not.toBe(nuovoId());
  });
});

describe('QR per il secondo telefono', () => {
  it('andata e ritorno, anche dentro un link #unisciti=', async () => {
    const c = await collegamento();
    const qr = codificaQR(c);
    expect(qr.startsWith('VIAGGIO1:')).toBe(true);
    expect(qr.length).toBeLessThan(400); // sta comodo in un QR
    expect(leggiQR(qr)).toEqual(c);
    expect(leggiQR(`https://matteorespub.github.io/budapest-app/app/#unisciti=${qr}`)).toEqual(c);
    expect(leggiQR(`  ${qr}\n`)).toEqual(c);
  });

  it('QR estranei, rovinati o incompleti: messaggio chiaro', async () => {
    const c = await collegamento();
    expect(() => leggiQR('https://esempio.com')).toThrow('Questo QR non è quello di un viaggio.');
    expect(() => leggiQR('VIAGGIO1:@@@')).toThrow(/rovinato/);
    const senza = 'VIAGGIO1:' + b64url(new TextEncoder().encode(JSON.stringify({ u: c.url, v: c.viaggio, s: c.segreto })));
    expect(() => leggiQR(senza)).toThrow(/incompleto/);
    const chiaveCorta = 'VIAGGIO1:' + b64url(new TextEncoder().encode(JSON.stringify({ u: c.url, v: c.viaggio, s: c.segreto, k: 'abc' })));
    expect(() => leggiQR(chiaveCorta)).toThrow(/chiave/);
    expect(() => leggiQR(codificaQR({ ...c, url: 'http://esempio.com' }))).toThrow(/https/);
  });
});

describe('indirizzo del servizio', () => {
  it('senza indirizzo tutto resta locale, e lo dice', async () => {
    expect(statoRete(undefined)).toEqual({ attivo: false, messaggio: MESSAGGIO_SOLO_LOCALE });
    expect(statoRete('  ')).toEqual({ attivo: false, messaggio: MESSAGGIO_SOLO_LOCALE });
    const f = vi.spyOn(globalThis, 'fetch');
    await expect(creaViaggioCondiviso(undefined)).rejects.toMatchObject({ tipo: 'non-configurato', message: MESSAGGIO_SOLO_LOCALE });
    expect(f).not.toHaveBeenCalled();
  });
  it('pulisce e controlla', () => {
    expect(normalizzaUrl(' https://viaggio-servizio.matteo.workers.dev/ ')).toBe('https://viaggio-servizio.matteo.workers.dev');
    expect(normalizzaUrl('http://localhost:8787')).toBe('http://localhost:8787');
    expect(() => normalizzaUrl('http://viaggio.esempio.com')).toThrow(/https/);
    expect(() => normalizzaUrl('non un indirizzo')).toThrow(/non valido/);
    expect(statoRete('https://viaggio-servizio.matteo.workers.dev').attivo).toBe(true);
  });
});

describe('cambi con il servizio (simulato)', () => {
  it('invia solo il blob cifrato; ricevendo, decifra e scarta ciò che non si legge', async () => {
    const c = await collegamento();
    const inviati: { url: string; corpo: { blob: string; telefono: string } }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (u: RequestInfo | URL, init?: RequestInit) => {
      inviati.push({ url: String(u), corpo: JSON.parse(String(init?.body)) });
      return Response.json({ seq: 7 }, { status: 201 });
    });
    const cambio = { id: 'cambio-zoo-cafe', telefono: 'telefono-A', ora: '2026-12-14T20:00:00.000Z', dati: { luogo: 'Zoo Café', giorno: 'giovedì', ora: '15:00' } };
    expect(await inviaCambio(c, cambio)).toEqual({ seq: 7, gia: false });
    expect(inviati[0].url).toBe(`${c.url}/v1/viaggi/${c.viaggio}/cambi/cambio-zoo-cafe`);
    expect(JSON.stringify(inviati[0].corpo)).not.toContain('Zoo');
    expect(JSON.stringify(inviati[0].corpo)).not.toContain(c.chiave);

    const buono = await cifraCambio(c, cambio);
    const spostato = await cifraCambio(c, { ...cambio, id: 'altro' }); // blob spostato sotto un altro id
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ cambi: [
      { seq: 1, id: 'cambio-zoo-cafe', ora: cambio.ora, telefono: 'finto', blob: buono },
      { seq: 2, id: 'cambio-zoo-cafe-2', ora: cambio.ora, telefono: 'telefono-A', blob: spostato },
    ], ultimo: 2, altri: false }));
    const r = await riceviCambi(c, 0);
    expect(r.cambi).toEqual([{ seq: 1, ...cambio }]); // il telefono vero è quello cifrato, non quello in chiaro
    expect(r.illeggibili).toBe(1);
    expect(r.ultimo).toBe(2);
  });

  it('errori del servizio in italiano', async () => {
    const c = await collegamento();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ errore: 'Segreto del viaggio non valido.' }, { status: 401 }));
    await expect(riceviCambi(c, 0)).rejects.toMatchObject({ tipo: 'non-autorizzato' });
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(riceviCambi(c, 0)).rejects.toMatchObject({ tipo: 'senza-rete' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ errore: 'x' }, { status: 429, headers: { 'Retry-After': '12' } }));
    await expect(riceviCambi(c, 0)).rejects.toMatchObject({ tipo: 'troppe-richieste', attesaSecondi: 12 });
  });

  it('ascolto ogni pochi secondi: salta i propri cambi, si ferma se il viaggio non c\'è più', async () => {
    vi.useFakeTimers();
    const c = await collegamento();
    const mio = await cifraCambio(c, { id: 'c1', telefono: 'telefono-A', ora: 'x', dati: 1 });
    const suo = await cifraCambio(c, { id: 'c2', telefono: 'telefono-B', ora: 'y', dati: 2 });
    const risposte = [
      Response.json({ cambi: [{ seq: 1, id: 'c1', ora: 'x', telefono: 'telefono-A', blob: mio }, { seq: 2, id: 'c2', ora: 'y', telefono: 'telefono-B', blob: suo }], ultimo: 2, altri: false }),
      Response.json({ errore: 'Viaggio non trovato.' }, { status: 404 }),
    ];
    const chiamate: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (u: RequestInfo | URL) => { chiamate.push(String(u)); return risposte.shift()!; });
    const arrivati: unknown[] = [], errori: string[] = [];
    ascoltaCambi(c, { dopo: 0, telefono: 'telefono-A', ogniMs: 5000, quandoArrivano: (cc, ultimo) => { arrivati.push({ dati: cc.map((x) => x.dati), ultimo }); }, quandoErrore: (e) => errori.push(e.tipo) });
    await vi.waitFor(() => expect(arrivati).toEqual([{ dati: [2], ultimo: 2 }]));
    await vi.advanceTimersByTimeAsync(5000);
    await vi.waitFor(() => expect(errori).toEqual(['non-trovato']));
    expect(chiamate[1]).toContain('dopo=2');
    await vi.advanceTimersByTimeAsync(60000);
    expect(chiamate).toHaveLength(2); // fermo
  });
});

describe('notifiche', () => {
  const nav = (ua: string, extra: object = {}) => ({ userAgent: ua, serviceWorker: {}, ...extra });
  it('su iPhone servono l\'app nella Home; altrove PushManager', () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X)';
    expect(supportoNotifiche({ navigator: nav(iphone), PushManager: {}, Notification: {} })).toMatchObject({ ok: false, motivo: expect.stringContaining('schermata Home') });
    expect(supportoNotifiche({ navigator: nav(iphone, { standalone: true }), PushManager: {}, Notification: {} })).toEqual({ ok: true });
    expect(supportoNotifiche({ navigator: nav('Mozilla/5.0 (Linux; Android 15; Pixel 7)'), PushManager: {}, Notification: {} })).toEqual({ ok: true });
    expect(supportoNotifiche({ navigator: nav('Mozilla/5.0 (Linux; Android 15)') })).toMatchObject({ ok: false });
  });
  it('chiave VAPID: 65 byte che iniziano con 4', () => {
    const k = new Uint8Array(65); k[0] = 4;
    expect(chiaveVapidInByte(b64url(k))).toEqual(k);
    expect(() => chiaveVapidInByte(b64url(new Uint8Array(10)))).toThrow(ErroreRete);
  });
});
