// La Sentinella sul telefono (fetta 6): avvisi salvati (comuni ai due telefoni), controlli all'apertura,
// eventi del servizio, registrazione dei dati "quando serve", avvisi di prova.
import { ricorda, memorizza, leggiLocale, salvaLocale } from '../dati/db';
import { leggiEventi, registraSentinella, ErroreRete } from './rete';
import { collegamento } from './insieme';
import { registraEvento } from './diario';
import {
  controlliLocali, daEvento, unisciAvvisi, datiSentinella, daNotificare, nomeGiorno, cap, giornoSett, giornoLungo,
  IMPOSTAZIONI_AVVISI, type Avviso, type Impostazioni,
} from '../motore/sentinella';
import { calcolaGiorno, hm, orariDel } from '../motore/piano';
import type { CtxPrepara } from '../schermate/prepara';

export async function leggiAvvisi(): Promise<Avviso[]> { return (await ricorda<Avviso[]>('avvisi'))?.valore ?? []; }
export async function salvaAvvisi(l: Avviso[]): Promise<void> {
  await memorizza('avvisi', l);
  dispatchEvent(new CustomEvent('avvisi-aggiornati'));
}
export async function aggiornaAvviso(id: string, cambia: (a: Avviso) => Avviso): Promise<void> {
  await salvaAvvisi((await leggiAvvisi()).map((a) => (a.id === id ? cambia(a) : a)));
}
export async function leggiImpostazioniAvvisi(): Promise<Impostazioni> { return { ...IMPOSTAZIONI_AVVISI, ...(await leggiLocale<Impostazioni>('avvisi-impostazioni')) }; }
export async function salvaImpostazioniAvvisi(i: Impostazioni): Promise<void> { await salvaLocale('avvisi-impostazioni', i); }

export interface UltimoControllo { quando: string; servizio: boolean; errore?: string }
export async function ultimoControllo(): Promise<UltimoControllo | null> { return leggiLocale<UltimoControllo>('avvisi-controllo'); }

const giornoA = (fuso: string, t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(new Date(t));

/** Controlli all'apertura dell'app (e ogni tanto mentre è aperta): meteo e chiusure qui, eventi dal servizio se c'è. */
export async function controlla(ctx: CtxPrepara): Promise<Avviso[]> {
  const imp = await leggiImpostazioniAvvisi();
  const adesso = new Date().toISOString();
  const oggi = giornoA(ctx.dest.fuso), domani = giornoA(ctx.dest.fuso, Date.now() + 86400000);
  const giorni = [oggi, domani].filter((d) => ctx.giorni.includes(d));
  const nuovi = controlliLocali({ piano: ctx.piano, contesto: (d) => ctx.contesto(d), meteo: ctx.meteo?.giorni ?? null, giorni, adesso, impostazioni: imp });
  const c = collegamento();
  let errore: string | undefined;
  if (c) {
    try {
      const dopo = (await leggiLocale<number>('eventi-ultimo')) ?? 0;
      const r = await leggiEventi(c, dopo);
      nuovi.push(...r.eventi.map((e) => daEvento(e, ctx.piano)));
      await salvaLocale('eventi-ultimo', r.ultimo);
    } catch (e) { errore = e instanceof ErroreRete ? e.message : 'Servizio non raggiungibile.'; }
  }
  await salvaLocale<UltimoControllo>('avvisi-controllo', { quando: adesso, servizio: !!c, errore });
  const vecchi = await leggiAvvisi();
  const tutti = unisciAvvisi(vecchi, nuovi);
  const arrivati = tutti.filter((a) => !vecchi.some((v) => v.chiave === a.chiave));
  if (arrivati.length) {
    await salvaAvvisi(tutti);
    registraEvento('azione', `avvisi nuovi: ${arrivati.length}`);
    notificaQui(arrivati, imp, ctx.dest.fuso);
  }
  return tutti;
}

/** Con il permesso già dato, un avviso trovato a app aperta compare anche come notifica (Android). */
function notificaQui(l: Avviso[], imp: Impostazioni, fuso: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || !document.hidden) return;
  const ora = Number(new Intl.DateTimeFormat('en-GB', { timeZone: fuso, hour: '2-digit', hour12: false }).format(new Date()));
  for (const a of l.filter((x) => daNotificare(x, ora, imp)).slice(0, 2)) {
    navigator.serviceWorker?.ready.then((r) => r.showNotification(a.titolo, { body: a.testo, tag: a.chiave, data: { avviso: a.id } })).catch(() => {});
  }
}

/** Manda al servizio i dati dei controlli. Si richiama dopo ogni conferma del piano; non ripete se nulla è cambiato. */
export async function registraPerSentinella(ctx: CtxPrepara): Promise<'fatto' | 'uguale' | 'locale' | string> {
  const c = collegamento();
  if (!c) return 'locale';
  const voli = ctx.dati.prenotazioni.filter((p) => p.confermata && p.tipo === 'volo' && p.numero && p.partenza?.data)
    .map((p) => ({ numero: p.numero!, data: p.partenza!.data!, ora: p.partenza!.ora ?? undefined }));
  const dati = datiSentinella({ citta: { nome: ctx.dest.nome, lat: ctx.dest.lat, lng: ctx.dest.lng, fuso: ctx.dest.fuso }, piano: ctx.piano, luoghi: ctx.mappa,
    contesto: (d) => ctx.contesto(d), tratte: ctx.dati.tratte, voli, alloggio: ctx.v.alloggio?.nome });
  const impronta = JSON.stringify(dati);
  if ((await leggiLocale<string>('sentinella-impronta')) === impronta) return 'uguale';
  try {
    await registraSentinella(c, dati);
    await salvaLocale('sentinella-impronta', impronta);
    registraEvento('azione', 'dati della Sentinella aggiornati');
    return 'fatto';
  } catch (e) { return (e as Error).message; }
}

// ---------- avvisi di prova (solo in anteprima, come nel prototipo) ----------

export type Prova = 'pioggia' | 'chiusura' | 'bus';
export const PROVE: { id: Prova; nome: string }[] = [
  { id: 'pioggia', nome: 'Pioggia giovedì' }, { id: 'chiusura', nome: 'Chiusura anticipata' }, { id: 'bus', nome: 'Bus 100E deviato' },
];

/** Un avviso verosimile costruito sul VOSTRO piano: pioggia giovedì pomeriggio sul luogo all'aperto, una chiusura anticipata, il 100E deviato. */
export function avvisoDiProva(tipo: Prova, ctx: CtxPrepara): Avviso | null {
  const adesso = new Date().toISOString();
  const base = { creato: adesso, letto: adesso, stato: 'nuovo' as const, origine: 'prova' as const, dec: true };
  const piano = ctx.piano;
  if (tipo === 'bus') {
    const verso = ctx.v.trasferimento?.ritorno === 'bus100e' || !ctx.v.trasferimento?.andata ? 'ritorno' : 'andata';
    const data = verso === 'ritorno' ? ctx.v.al : ctx.v.dal;
    return { ...base, id: `p-bus-${Date.now()}`, chiave: `prova:bus:${Date.now()}`, tipo: 'mezzi', data, tocca: [], verso,
      breve: 'Bus 100E deviato per lavori', titolo: 'Il 100E fa un altro giro', fonte: 'Info traffico BKK (simulato)',
      testo: `Per lavori in Kálvin tér il bus 100E per l'aeroporto è deviato e la fermata di Deák Ferenc tér è spostata in Erzsébet tér, a 3 minuti a piedi. Il viaggio dura circa 15 minuti in più. ${cap(giornoLungo(data))} lo usate per ${verso === 'ritorno' ? 'tornare in aeroporto' : 'arrivare in città'}.` };
  }
  if (!piano) return null;
  const tutti = piano.giorni.flatMap((g) => calcolaGiorno(g.voci, ctx.contesto(g.data)).righe.map((r) => ({ g, r })));
  if (tipo === 'pioggia') {
    const fuori = tutti.filter((x) => x.r.t === 'voce' && x.r.luogo?.allAperto);
    const x = fuori.find((y) => giornoSett(y.g.data) === 4) ?? fuori[0];
    if (!x || x.r.t !== 'voce') return null;
    const da = Math.max(11, Math.floor(x.r.ora / 60) - 1), a = Math.max(da + 4, 17);
    return { ...base, id: `p-meteo-${Date.now()}`, chiave: `prova:meteo:${Date.now()}`, tipo: 'meteo', data: x.g.data, tocca: [x.r.voce.id],
      breve: `${cap(nomeGiorno(x.g.data))}: pioggia dalle ${da} alle ${a}`, titolo: `${cap(nomeGiorno(x.g.data))} piove proprio durante ${x.r.luogo!.nome}`, fonte: 'Open-Meteo (simulato)',
      testo: `${cap(giornoLungo(x.g.data))} la probabilità di pioggia è dell'80% tra le ${da} e le ${a}. Nel piano, alle ${hm(x.r.ora)}, c'è ${x.r.luogo!.nome}, che è all'aperto.` };
  }
  const conOrari = tutti.filter((x) => x.r.t === 'voce' && x.r.luogo && x.r.voce.bloccata === undefined && (orariDel(x.r.luogo, giornoSett(x.g.data))?.length ?? 0) > 0 && x.r.ora >= 11 * 60);
  const x = conOrari[0];
  if (!x || x.r.t !== 'voce') return null;
  const chiude = Math.max(x.r.ora - 60, 10 * 60);
  return { ...base, id: `p-chiusura-${Date.now()}`, chiave: `prova:chiusura:${Date.now()}`, tipo: 'chiusura', data: x.g.data, tocca: [x.r.voce.id],
    breve: `${x.r.luogo!.nome}: chiude alle ${hm(chiude)}`, titolo: `${cap(nomeGiorno(x.g.data))} ${x.r.luogo!.nome} chiude alle ${hm(chiude)}`, fonte: 'Sito del luogo (simulato)',
    testo: `${x.r.luogo!.nome} ha comunicato che ${giornoLungo(x.g.data)} chiude alle ${hm(chiude)} per un evento privato. Nel piano la vostra visita è alle ${hm(x.r.ora)}.` };
}
