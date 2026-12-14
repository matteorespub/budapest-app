// Servizio in rete del Viaggio (Cloudflare Workers, piano gratuito).
// Fa due cose: (a) passa i cambi CIFRATI del viaggio tra i telefoni, (b) la Sentinella:
// controlli programmati del meteo e notifiche push. Non chiama mai l'AI e non vede il viaggio in chiaro.
import { Errore, casuale, corpo, impronta, intestazioniCors, json, limita, uguali } from './utili';
import { endpointAmmesso, inviaPush, type ChiaviVapid } from './webpush';
import {
  controllaVoli, giorniDaControllare, oreDaOpenMeteo, riepilogoMattina, urlOpenMeteo, validaSentinella, valutaMeteo,
  type DatiSentinella, type Evento, type RispostaOpenMeteo,
} from './regole';

export interface Env {
  DB: D1Database;
  VAPID_PUBBLICA?: string;
  VAPID_PRIVATA?: string;
  VAPID_SOGGETTO?: string;
}

// Limiti (piano gratuito: 100.000 richieste e 100.000 righe scritte al giorno, 5 GB in tutto).
export const LIMITI = {
  blobCaratteri: 700_000, // un cambio cifrato: circa 500 KB
  byteViaggio: 100_000_000, // 100 MB per viaggio
  paginaByte: 4_000_000, // una lettura restituisce al massimo ~4 MB
  paginaCambi: 100,
  cambiAlMinuto: 120,
  viaggiAllOra: 10, // nuovi viaggi per indirizzo
  sentinellaAllOra: 60,
  iscrizioniAllOra: 20,
  proveAllOra: 5,
  giorniInattivi: 90, // dopo 90 giorni senza cambi il viaggio condiviso si cancella (resta sui telefoni)
};

const ID = /^[A-Za-z0-9_-]{8,64}$/;
const B64URL = /^[A-Za-z0-9_-]+$/;

interface RigaViaggio { id: string; impronta: string; usato: string; byte: number }

async function autorizza(req: Request, env: Env, viaggio: string): Promise<RigaViaggio> {
  if (!ID.test(viaggio)) throw new Errore(404, 'Viaggio non trovato.');
  const segreto = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const riga = await env.DB.prepare('SELECT id, impronta, usato, byte FROM viaggi WHERE id = ?').bind(viaggio).first<RigaViaggio>();
  if (!riga) throw new Errore(404, 'Viaggio non trovato.');
  if (!segreto || !uguali(await impronta(segreto), riga.impronta)) throw new Errore(401, 'Segreto del viaggio non valido.');
  return riga;
}

async function segnaUso(env: Env, v: RigaViaggio, adesso: string): Promise<void> {
  // al massimo una scrittura al giorno per le sole letture
  if (v.usato.slice(0, 10) !== adesso.slice(0, 10)) await env.DB.prepare('UPDATE viaggi SET usato = ? WHERE id = ?').bind(adesso, v.id).run();
}

function vapid(env: Env): ChiaviVapid | null {
  if (!env.VAPID_PUBBLICA || !env.VAPID_PRIVATA) return null;
  return { pubblica: env.VAPID_PUBBLICA, privata: env.VAPID_PRIVATA, soggetto: env.VAPID_SOGGETTO || 'https://matteorespub.github.io/budapest-app/' };
}

// ---------- viaggio condiviso e cambi ----------

async function creaViaggio(req: Request, env: Env): Promise<Response> {
  const ip = req.headers.get('CF-Connecting-IP') ?? 'locale';
  await limita(env.DB, `crea:${(await impronta(ip)).slice(0, 16)}`, LIMITI.viaggiAllOra, 3600);
  const id = casuale(16);
  const segreto = casuale(32);
  const adesso = new Date().toISOString();
  await env.DB.prepare('INSERT INTO viaggi (id, impronta, creato, usato, byte) VALUES (?, ?, ?, ?, 0)').bind(id, await impronta(segreto), adesso, adesso).run();
  return json({ viaggio: id, segreto }, 201);
}

async function eliminaViaggio(env: Env, id: string): Promise<Response> {
  await env.DB.batch(['cambi', 'sentinella', 'iscrizioni', 'eventi'].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE viaggio = ?`).bind(id)).concat(env.DB.prepare('DELETE FROM viaggi WHERE id = ?').bind(id)));
  return json({ eliminato: true });
}

interface CambioInArrivo { ora?: unknown; telefono?: unknown; blob?: unknown }

async function scriviCambio(req: Request, env: Env, v: RigaViaggio, idCambio: string): Promise<Response> {
  if (!ID.test(idCambio)) throw new Errore(400, 'Identificativo del cambio non valido.');
  await limita(env.DB, `cambi:${v.id}`, LIMITI.cambiAlMinuto, 60);
  const c = await corpo<CambioInArrivo>(req, LIMITI.blobCaratteri + 2000);
  if (typeof c.ora !== 'string' || c.ora.length > 40 || Number.isNaN(Date.parse(c.ora))) throw new Errore(400, 'Ora del cambio non valida.');
  if (typeof c.telefono !== 'string' || !ID.test(c.telefono)) throw new Errore(400, 'Telefono non valido.');
  if (typeof c.blob !== 'string' || !B64URL.test(c.blob) || c.blob.length < 24) throw new Errore(400, 'Il cambio deve essere cifrato (base64url).');
  if (c.blob.length > LIMITI.blobCaratteri) throw new Errore(413, 'Cambio troppo grande.');
  if (v.byte + c.blob.length > LIMITI.byteViaggio) throw new Errore(507, 'Spazio del viaggio esaurito.');
  const adesso = new Date().toISOString();
  const r = await env.DB.prepare('INSERT INTO cambi (viaggio, id, ora, telefono, blob, ricevuto) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (viaggio, id) DO NOTHING RETURNING seq')
    .bind(v.id, idCambio, c.ora, c.telefono, c.blob, adesso)
    .first<{ seq: number }>();
  if (!r) {
    // già ricevuto (il telefono ha ritentato): stessa risposta, niente doppioni
    const gia = await env.DB.prepare('SELECT seq FROM cambi WHERE viaggio = ? AND id = ?').bind(v.id, idCambio).first<{ seq: number }>();
    return json({ seq: gia?.seq, gia: true });
  }
  await env.DB.prepare('UPDATE viaggi SET byte = byte + ?, usato = ? WHERE id = ?').bind(c.blob.length, adesso, v.id).run();
  return json({ seq: r.seq }, 201);
}

async function leggiCambi(url: URL, env: Env, v: RigaViaggio): Promise<Response> {
  const dopo = Math.max(0, Math.floor(Number(url.searchParams.get('dopo') ?? '0')) || 0);
  const limite = Math.min(LIMITI.paginaCambi, Math.max(1, Math.floor(Number(url.searchParams.get('limite') ?? LIMITI.paginaCambi)) || LIMITI.paginaCambi));
  // prima le sole dimensioni, per non caricare più di ~4 MB in una volta
  const dim = await env.DB.prepare('SELECT seq, LENGTH(blob) AS n FROM cambi WHERE viaggio = ? AND seq > ? ORDER BY seq LIMIT ?').bind(v.id, dopo, limite + 1).all<{ seq: number; n: number }>();
  let fino = dopo, tot = 0, quanti = 0;
  for (const r of dim.results.slice(0, limite)) {
    if (quanti > 0 && tot + r.n > LIMITI.paginaByte) break;
    tot += r.n; fino = r.seq; quanti++;
  }
  const altri = dim.results.length > quanti;
  const cambi = quanti
    ? (await env.DB.prepare('SELECT seq, id, ora, telefono, blob FROM cambi WHERE viaggio = ? AND seq > ? AND seq <= ? ORDER BY seq').bind(v.id, dopo, fino).all()).results
    : [];
  await segnaUso(env, v, new Date().toISOString());
  return json({ cambi, ultimo: fino, altri });
}

// ---------- Sentinella ----------

async function registraSentinella(req: Request, env: Env, v: RigaViaggio): Promise<Response> {
  await limita(env.DB, `sentinella:${v.id}`, LIMITI.sentinellaAllOra, 3600);
  let dati: DatiSentinella;
  try { dati = validaSentinella(await corpo(req, 64_000)); } catch (e) {
    if (e instanceof Errore) throw e;
    throw new Errore(400, (e as Error).message);
  }
  const adesso = new Date().toISOString();
  await env.DB.prepare('INSERT INTO sentinella (viaggio, dati, aggiornato) VALUES (?, ?, ?) ON CONFLICT (viaggio) DO UPDATE SET dati = excluded.dati, aggiornato = excluded.aggiornato')
    .bind(v.id, JSON.stringify(dati), adesso).run();
  await segnaUso(env, v, adesso);
  return json({ registrato: true, luoghi: dati.luoghi.length, trasferimenti: dati.trasferimenti.length, voli: dati.voli.length });
}

interface IscrizioneInArrivo { telefono?: unknown; iscrizione?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } }

async function registraPush(req: Request, env: Env, v: RigaViaggio): Promise<Response> {
  await limita(env.DB, `push:${v.id}`, LIMITI.iscrizioniAllOra, 3600);
  const c = await corpo<IscrizioneInArrivo>(req, 4000);
  const ep = c.iscrizione?.endpoint, p = c.iscrizione?.keys?.p256dh, a = c.iscrizione?.keys?.auth;
  if (typeof c.telefono !== 'string' || !ID.test(c.telefono)) throw new Errore(400, 'Telefono non valido.');
  if (typeof ep !== 'string' || ep.length > 1000 || !endpointAmmesso(ep)) throw new Errore(400, 'Indirizzo push non ammesso.');
  if (typeof p !== 'string' || !B64URL.test(p) || typeof a !== 'string' || !B64URL.test(a)) throw new Errore(400, 'Chiavi push non valide.');
  await env.DB.prepare('INSERT INTO iscrizioni (viaggio, telefono, endpoint, p256dh, auth, creato) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (viaggio, telefono) DO UPDATE SET endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth, creato = excluded.creato')
    .bind(v.id, c.telefono, ep, p, a, new Date().toISOString()).run();
  return json({ registrato: true });
}

async function notificaDiProva(env: Env, v: RigaViaggio, telefono: string): Promise<Response> {
  await limita(env.DB, `prova:${v.id}`, LIMITI.proveAllOra, 3600);
  const chiavi = vapid(env);
  if (!chiavi) throw new Errore(503, 'Notifiche non configurate sul servizio (mancano le chiavi VAPID).');
  const i = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM iscrizioni WHERE viaggio = ? AND telefono = ?').bind(v.id, telefono).first<{ endpoint: string; p256dh: string; auth: string }>();
  if (!i) throw new Errore(404, 'Questo telefono non è iscritto alle notifiche.');
  const esito = await inviaPush(i, { titolo: 'Prova della Sentinella', testo: 'Le notifiche funzionano.', tipo: 'prova' }, chiavi);
  if (esito === 'scaduta') await env.DB.prepare('DELETE FROM iscrizioni WHERE viaggio = ? AND telefono = ?').bind(v.id, telefono).run();
  return json({ esito });
}

async function leggiEventi(url: URL, env: Env, v: RigaViaggio): Promise<Response> {
  const dopo = Math.max(0, Math.floor(Number(url.searchParams.get('dopo') ?? '0')) || 0);
  const r = await env.DB.prepare('SELECT seq, dati, creato FROM eventi WHERE viaggio = ? AND seq > ? ORDER BY seq LIMIT 50').bind(v.id, dopo).all<{ seq: number; dati: string; creato: string }>();
  const eventi = r.results.map((e) => ({ seq: e.seq, creato: e.creato, ...(JSON.parse(e.dati) as Evento) }));
  return json({ eventi, ultimo: eventi.length ? eventi[eventi.length - 1].seq : dopo });
}

/** Il giro della Sentinella: per ogni viaggio con dati, meteo di oggi e domani, eventi nuovi, notifiche. */
export async function giroSentinella(env: Env, t: Date): Promise<{ viaggi: number; eventi: number; notifiche: number }> {
  const righe = await env.DB.prepare('SELECT viaggio, dati FROM sentinella ORDER BY aggiornato DESC LIMIT 20').all<{ viaggio: string; dati: string }>();
  const chiavi = vapid(env);
  const memoria = new Map<string, ReturnType<typeof oreDaOpenMeteo>>();
  let nuovi = 0, notifiche = 0;
  for (const riga of righe.results) {
    const d = JSON.parse(riga.dati) as DatiSentinella;
    const giorni = giorniDaControllare(d, t);
    if (!giorni.length) continue;
    const url = urlOpenMeteo(d.citta, giorni[0], giorni[giorni.length - 1]);
    let ore = memoria.get(url);
    if (!ore) {
      try {
        const r = await fetch(url);
        if (!r.ok) continue;
        ore = oreDaOpenMeteo((await r.json()) as RispostaOpenMeteo);
        memoria.set(url, ore);
      } catch { continue; }
    }
    const eventi = [...valutaMeteo(d, ore, giorni, t), ...(await controllaVoli(d.voli, t))];
    const mattina = riepilogoMattina(d, ore, t);
    if (mattina) eventi.unshift(mattina);
    const daInviare: Evento[] = [];
    for (const e of eventi) {
      const r = await env.DB.prepare('INSERT INTO eventi (viaggio, chiave, dati, creato) VALUES (?, ?, ?, ?) ON CONFLICT (viaggio, chiave) DO NOTHING RETURNING seq')
        .bind(riga.viaggio, e.chiave, JSON.stringify(e), t.toISOString()).first();
      if (r) { daInviare.push(e); nuovi++; }
    }
    if (!daInviare.length || !chiavi) continue;
    const iscritti = await env.DB.prepare('SELECT telefono, endpoint, p256dh, auth FROM iscrizioni WHERE viaggio = ?').bind(riga.viaggio).all<{ telefono: string; endpoint: string; p256dh: string; auth: string }>();
    // una sola notifica per giro: il primo avviso, più il numero degli altri
    const primo = daInviare[0];
    const messaggio = { titolo: primo.titolo, testo: daInviare.length > 1 ? `${primo.testo} (e altri ${daInviare.length - 1} avvisi)` : primo.testo, tipo: primo.tipo, viaggio: riga.viaggio };
    for (const i of iscritti.results) {
      if (notifiche >= 25) break; // piano gratuito: massimo 50 chiamate esterne per giro
      try {
        const esito = await inviaPush(i, messaggio, chiavi, primo.tipo === 'riepilogo' ? 'normal' : 'high');
        if (esito === 'inviata') notifiche++;
        if (esito === 'scaduta') await env.DB.prepare('DELETE FROM iscrizioni WHERE viaggio = ? AND telefono = ?').bind(riga.viaggio, i.telefono).run();
      } catch { /* un telefono che non risponde non ferma gli altri */ }
    }
  }
  return { viaggi: righe.results.length, eventi: nuovi, notifiche };
}

/** Pulizia: contatori vecchi e viaggi condivisi fermi da troppo tempo (restano comunque sui telefoni). */
export async function pulizia(env: Env, t: Date): Promise<void> {
  await env.DB.prepare('DELETE FROM limiti WHERE finestra < ?').bind(Math.floor(t.getTime() / 1000) - 86400).run();
  const soglia = new Date(t.getTime() - LIMITI.giorniInattivi * 86400000).toISOString();
  const vecchi = await env.DB.prepare('SELECT id FROM viaggi WHERE usato < ? LIMIT 20').bind(soglia).all<{ id: string }>();
  for (const v of vecchi.results) await eliminaViaggio(env, v.id);
}

// ---------- smistamento ----------

async function smista(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const p = url.pathname.split('/').filter(Boolean);
  const m = req.method;
  if (p.length === 0 && m === 'GET') return json({ servizio: 'viaggio', versione: 1, notifiche: vapid(env) ? 'attive' : 'non configurate' });
  if (p[0] !== 'v1') throw new Errore(404, 'Indirizzo sconosciuto.');
  if (p[1] === 'vapid' && p.length === 2 && m === 'GET') {
    const chiavi = vapid(env);
    if (!chiavi) throw new Errore(503, 'Notifiche non configurate sul servizio (mancano le chiavi VAPID).');
    return json({ chiavePubblica: chiavi.pubblica });
  }
  if (p[1] !== 'viaggi') throw new Errore(404, 'Indirizzo sconosciuto.');
  if (p.length === 2 && m === 'POST') return creaViaggio(req, env);
  if (p.length < 3) throw new Errore(405, 'Metodo non ammesso.');
  const v = await autorizza(req, env, p[2]);
  const sotto = p.slice(3).join('/');
  if (sotto === '' && m === 'DELETE') return eliminaViaggio(env, v.id);
  if (sotto === 'cambi' && m === 'GET') return leggiCambi(url, env, v);
  if (p[3] === 'cambi' && p.length === 5 && m === 'PUT') return scriviCambio(req, env, v, p[4]);
  if (sotto === 'sentinella' && m === 'POST') return registraSentinella(req, env, v);
  if (sotto === 'sentinella' && m === 'DELETE') {
    await env.DB.prepare('DELETE FROM sentinella WHERE viaggio = ?').bind(v.id).run();
    return json({ eliminato: true });
  }
  if (sotto === 'eventi' && m === 'GET') return leggiEventi(url, env, v);
  if (sotto === 'push' && m === 'POST') return registraPush(req, env, v);
  if (p[3] === 'push' && p.length === 5 && ID.test(p[4]) && m === 'DELETE') {
    await env.DB.prepare('DELETE FROM iscrizioni WHERE viaggio = ? AND telefono = ?').bind(v.id, p[4]).run();
    return json({ eliminato: true });
  }
  if (p[3] === 'push' && p[5] === 'prova' && p.length === 6 && ID.test(p[4]) && m === 'POST') return notificaDiProva(env, v, p[4]);
  throw new Errore(404, 'Indirizzo sconosciuto.');
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = intestazioniCors(req.headers.get('Origin'));
    if (req.method === 'OPTIONS') return new Response(null, { status: cors['Access-Control-Allow-Origin'] ? 204 : 403, headers: cors });
    let r: Response;
    try {
      r = await smista(req, env);
    } catch (e) {
      r = e instanceof Errore ? json({ errore: e.message }, e.stato, e.extra) : json({ errore: 'Errore interno del servizio.' }, 500);
      if (!(e instanceof Errore)) console.error(e);
    }
    for (const [k, val] of Object.entries(cors)) r.headers.set(k, val);
    return r;
  },
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const t = new Date(controller.scheduledTime);
    ctx.waitUntil((async () => {
      const esito = await giroSentinella(env, t);
      console.log('Sentinella', JSON.stringify(esito));
      await pulizia(env, t);
    })());
  },
} satisfies ExportedHandler<Env>;
