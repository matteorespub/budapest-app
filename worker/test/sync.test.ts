import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { chiama, nuovoViaggio } from './aiuti';
import { LIMITI, type Env } from '../src/index';

const blob = (n = 40) => 'A'.repeat(n);

describe('viaggio condiviso', () => {
  it('crea un viaggio con identificativo e segreto casuali; il server conserva solo l\'impronta', async () => {
    const a = await nuovoViaggio(), b = await nuovoViaggio();
    expect(a.viaggio).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(a.segreto).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.viaggio).not.toBe(b.viaggio);
    const riga = await env.DB.prepare('SELECT * FROM viaggi WHERE id = ?').bind(a.viaggio).first<Record<string, string>>();
    expect(JSON.stringify(riga)).not.toContain(a.segreto);
  });

  it('senza segreto, o con quello sbagliato, non si legge e non si scrive', async () => {
    const v = await nuovoViaggio();
    expect((await chiama('GET', `/v1/viaggi/${v.viaggio}/cambi`)).stato).toBe(401);
    expect((await chiama('GET', `/v1/viaggi/${v.viaggio}/cambi`, { segreto: 'x'.repeat(43) })).stato).toBe(401);
    expect((await chiama('PUT', `/v1/viaggi/${v.viaggio}/cambi/cambio-0001`, { segreto: 'sbagliato', corpo: {} })).stato).toBe(401);
    expect((await chiama('GET', `/v1/viaggi/inesistente-123/cambi`, { segreto: v.segreto })).stato).toBe(404);
  });

  it('scrive e legge i cambi in ordine, dopo un certo punto, senza doppioni', async () => {
    const v = await nuovoViaggio();
    const s = v.segreto;
    const metti = (id: string, tel: string) => chiama('PUT', `/v1/viaggi/${v.viaggio}/cambi/${id}`, { segreto: s, corpo: { ora: '2026-12-16T10:00:00.000Z', telefono: tel, blob: blob() } });
    const r1 = await metti('cambio-0001', 'telefono-A');
    expect(r1.stato).toBe(201);
    const r2 = await metti('cambio-0002', 'telefono-B');
    expect(r2.dati.seq).toBeGreaterThan(r1.dati.seq);
    const doppio = await metti('cambio-0001', 'telefono-A');
    expect(doppio.stato).toBe(200);
    expect(doppio.dati).toEqual({ seq: r1.dati.seq, gia: true });

    const tutti = await chiama('GET', `/v1/viaggi/${v.viaggio}/cambi?dopo=0`, { segreto: s });
    expect(tutti.dati.cambi.map((c: { id: string }) => c.id)).toEqual(['cambio-0001', 'cambio-0002']);
    expect(tutti.dati.cambi[1]).toMatchObject({ telefono: 'telefono-B', ora: '2026-12-16T10:00:00.000Z', blob: blob() });
    expect(tutti.dati.ultimo).toBe(r2.dati.seq);
    expect(tutti.dati.altri).toBe(false);
    const dopo = await chiama('GET', `/v1/viaggi/${v.viaggio}/cambi?dopo=${r1.dati.seq}`, { segreto: s });
    expect(dopo.dati.cambi.map((c: { id: string }) => c.id)).toEqual(['cambio-0002']);
    const niente = await chiama('GET', `/v1/viaggi/${v.viaggio}/cambi?dopo=${r2.dati.seq}`, { segreto: s });
    expect(niente.dati).toEqual({ cambi: [], ultimo: r2.dati.seq, altri: false });
  });

  it('i cambi di un viaggio non si vedono da un altro', async () => {
    const a = await nuovoViaggio(), b = await nuovoViaggio();
    await chiama('PUT', `/v1/viaggi/${a.viaggio}/cambi/cambio-0001`, { segreto: a.segreto, corpo: { ora: '2026-12-16T10:00:00Z', telefono: 'telefono-A', blob: blob() } });
    expect((await chiama('GET', `/v1/viaggi/${b.viaggio}/cambi`, { segreto: b.segreto })).dati.cambi).toEqual([]);
    expect((await chiama('GET', `/v1/viaggi/${b.viaggio}/cambi`, { segreto: a.segreto })).stato).toBe(401);
  });

  it('la lettura va a pagine: limite di numero', async () => {
    const v = await nuovoViaggio();
    for (let i = 1; i <= 5; i++) await chiama('PUT', `/v1/viaggi/${v.viaggio}/cambi/cambio-000${i}`, { segreto: v.segreto, corpo: { ora: '2026-12-16T10:00:00Z', telefono: 'telefono-A', blob: blob() } });
    const p1 = await chiama('GET', `/v1/viaggi/${v.viaggio}/cambi?limite=2`, { segreto: v.segreto });
    expect(p1.dati.cambi).toHaveLength(2);
    expect(p1.dati.altri).toBe(true);
    const p2 = await chiama('GET', `/v1/viaggi/${v.viaggio}/cambi?limite=10&dopo=${p1.dati.ultimo}`, { segreto: v.segreto });
    expect(p2.dati.cambi).toHaveLength(3);
    expect(p2.dati.altri).toBe(false);
  });

  it('rifiuta cambi non cifrati, troppo grandi o con dati strani', async () => {
    const v = await nuovoViaggio();
    const put = (id: string, corpo: unknown) => chiama('PUT', `/v1/viaggi/${v.viaggio}/cambi/${id}`, { segreto: v.segreto, corpo });
    expect((await put('cambio-0001', { ora: '2026-12-16T10:00:00Z', telefono: 'telefono-A', blob: '{"piano":"in chiaro"}' })).stato).toBe(400);
    expect((await put('cambio-0001', { ora: 'ieri', telefono: 'telefono-A', blob: blob() })).stato).toBe(400);
    expect((await put('c', { ora: '2026-12-16T10:00:00Z', telefono: 'telefono-A', blob: blob() })).stato).toBe(400);
    expect((await put('cambio-0001', { ora: '2026-12-16T10:00:00Z', telefono: 'telefono-A', blob: blob(LIMITI.blobCaratteri + 1) })).stato).toBe(413);
  });

  it('limite di frequenza sulle scritture', async () => {
    const v = await nuovoViaggio();
    let ultimo = 0;
    for (let i = 0; i <= LIMITI.cambiAlMinuto; i++) {
      const r = await chiama('PUT', `/v1/viaggi/${v.viaggio}/cambi/cambio-${String(i).padStart(4, '0')}`, { segreto: v.segreto, corpo: { ora: '2026-12-16T10:00:00Z', telefono: 'telefono-A', blob: blob() } });
      ultimo = r.stato;
      if (r.stato === 429) { expect(Number(r.h.get('Retry-After'))).toBeGreaterThan(0); break; }
    }
    expect(ultimo).toBe(429);
  });

  it('elimina il viaggio condiviso con tutto ciò che contiene', async () => {
    const v = await nuovoViaggio();
    await chiama('PUT', `/v1/viaggi/${v.viaggio}/cambi/cambio-0001`, { segreto: v.segreto, corpo: { ora: '2026-12-16T10:00:00Z', telefono: 'telefono-A', blob: blob() } });
    expect((await chiama('DELETE', `/v1/viaggi/${v.viaggio}`, { segreto: v.segreto })).stato).toBe(200);
    expect((await chiama('GET', `/v1/viaggi/${v.viaggio}/cambi`, { segreto: v.segreto })).stato).toBe(404);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM cambi WHERE viaggio = ?').bind(v.viaggio).first('n')).toBe(0);
  });
});

describe('CORS e indirizzi', () => {
  it('risponde solo all\'app su GitHub Pages e alle prove in locale', async () => {
    for (const o of ['https://matteorespub.github.io', 'http://localhost:5173', 'http://127.0.0.1:4173']) {
      const r = await chiama('OPTIONS', '/v1/viaggi', { origine: o });
      expect(r.stato).toBe(204);
      expect(r.h.get('Access-Control-Allow-Origin')).toBe(o);
    }
    for (const o of ['https://esempio.com', 'https://matteorespub.github.io.esempio.com', 'http://localhost.esempio.com']) {
      const r = await chiama('OPTIONS', '/v1/viaggi', { origine: o });
      expect(r.stato).toBe(403);
      expect(r.h.get('Access-Control-Allow-Origin')).toBeNull();
    }
    const get = await chiama('GET', '/', { origine: 'https://esempio.com' });
    expect(get.h.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('pagina di controllo e indirizzi sconosciuti', async () => {
    const r = await chiama('GET', '/');
    expect(r.dati).toMatchObject({ servizio: 'viaggio', versione: 1, notifiche: 'non configurate' });
    expect((await chiama('GET', '/v2/qualcosa')).stato).toBe(404);
    expect((await chiama('GET', '/v1/vapid')).stato).toBe(503);
    const conChiavi = await chiama('GET', '/v1/vapid', { e: { ...(env as Env), VAPID_PUBBLICA: 'BPub', VAPID_PRIVATA: 'priv' } });
    expect(conChiavi.dati).toEqual({ chiavePubblica: 'BPub' });
  });

  it('limite sulla creazione di viaggi dallo stesso indirizzo', async () => {
    let stato = 0;
    for (let i = 0; i <= LIMITI.viaggiAllOra + 1 && stato !== 429; i++) stato = (await chiama('POST', '/v1/viaggi')).stato;
    expect(stato).toBe(429);
  });
});
