// Il piano del viaggio e il motore del giorno.
// Il codice calcola orari, spostamenti, pasti e controlli; l'AI propone soltanto l'ordine delle cose.
// Nessuna funzione qui modifica il piano salvato: si calcola un piano nuovo, si mostra cosa cambia, poi si decide.

import type { CambioSulPosto } from './sul-posto';
import { distanzaKm } from './mappe';

export type TipoLuogo = 'monumento' | 'vista' | 'museo' | 'chiesa' | 'terme' | 'mercato' | 'passeggiata' | 'spettacolo' | 'locale' | 'altro';

/** Orario di apertura in minuti dalla mezzanotte; "chiude" può superare 1440 (dopo mezzanotte). giorno: 0 = domenica. */
export interface Orario { giorno: number; apre: number; chiude: number }

export interface Punto { lat: number; lng: number }

export interface Luogo extends Punto {
  id: string;
  nome: string;
  tipo: TipoLuogo;
  indirizzo?: string;
  zona?: string;
  durata: number; // minuti consigliati
  orari: Orario[] | null; // null = non si sa
  allAperto: boolean;
  prenotare: boolean;
  nota?: string;
  fonte: 'google' | 'maps' | 'ai' | 'mano';
  verificato: boolean; // posizione e orari da una fonte di luoghi (Google) e non da una stima
  controllato?: string; // data del controllo
  googleId?: string;
  foto?: { id: string; autore?: string };
  stato: 'parco' | 'scartato';
  aggiunto: string;
  /** già prenotato: giorno e ora fissi, letti dal codice ("prenotato giovedì alle 15") */
  fisso?: { data: string; ora: number };
  /** trovato con la ricerca web del Consulente: da dove viene il dato */
  fonteWeb?: { titolo: string; url: string; data: string };
  /** proposto dal Consulente (es. un locale per la sera), non scelto da voi */
  proposto?: boolean;
}

export interface Idea { id: string; testo: string; aggiunta: string; /** come la legge il Consulente */ nota?: string }

export interface Voce {
  id: string;
  luogoId?: string; // assente = voce libera ("passeggiata in zona", "riposo")
  testo?: string;
  durata: number;
  bloccata?: number; // orario fisso in minuti
  nonPrima?: number; // limite inferiore per una nuova tappa decisa sul posto, non è un orario fisso
  sera?: boolean; // va dopo cena (locali, spettacoli, passeggiate serali)
  /** è il pranzo o la cena (un locale scelto in Cerca): il motore non aggiunge il pasto libero */
  pasto?: 'pranzo' | 'cena';
}

export interface Giorno { data: string; titolo: string; tema?: string; voci: Voce[]; cambiSulPosto?: CambioSulPosto[] }

/** Compatibilità con i pasti liberi creati dal consulente nelle versioni precedenti. */
export function tipoPasto(v: Voce): 'pranzo' | 'cena' | undefined {
  if (v.pasto) return v.pasto;
  if (v.luogoId) return undefined;
  return /^(?:pausa\s+)?pranzo\b/i.test(v.testo?.trim() ?? '') ? 'pranzo'
    : /^(?:pausa\s+)?cena\b/i.test(v.testo?.trim() ?? '') ? 'cena' : undefined;
}

export interface Risposta { scelte: string[]; testo?: string; decidiTu?: boolean }

export interface Criteri {
  inizio: number; // a che ora si esce la mattina (minuti)
  limitePiedi: number; // oltre questi minuti a piedi si prendono i mezzi
  pranzo: boolean;
  cena: boolean;
}

/** Feste in cui molti luoghi in Europa cambiano orario (mese-giorno). */
export const FESTIVI = ['12-24', '12-25', '12-26', '12-31', '01-01'];

export const CRITERI_BASE: Criteri = { inizio: 9 * 60 + 30, limitePiedi: 20, pranzo: true, cena: true };

export interface Piano {
  giorni: Giorno[];
  criteri: Criteri;
  confermati: string[]; // date dei giorni che avete confermato
  note: string[]; // cosa ha detto il Consulente quando ha proposto
  aggiornato: string;
}

// ---------- spostamenti ----------

export interface Linea { nome: string; colore?: string; testo?: string; fermata?: string }
export interface Percorso { minuti: number; metri?: number; poly?: string; linee?: Linea[] }
/** Ciò che il servizio dei percorsi sa di un tratto (se lo sa). */
export interface PercorsiNoti { piedi?: Percorso; mezzi?: Percorso }

export interface Spostamento {
  modo: 'piedi' | 'mezzi';
  minuti: number;
  fonte: 'google' | 'stima';
  linee?: Linea[];
  poly?: string;
  km: number;
}

const r5 = (m: number) => Math.ceil(m / 5) * 5;

/** Stima senza servizi: percorso reale circa 1,3 volte la linea d'aria, 4,5 km/h a piedi, 20 km/h con i mezzi più 10 minuti di attesa. */
export function stima(a: Punto, b: Punto): { piedi: number; mezzi: number; km: number } {
  const km = distanzaKm(a, b) * 1.3;
  return { piedi: Math.max(2, Math.round((km / 4.5) * 60)), mezzi: Math.round(10 + (km / 20) * 60), km };
}

/** Sceglie il mezzo: a piedi fino al limite (10 minuti se piove), altrimenti i mezzi se fanno risparmiare tempo. */
export function scegliSpostamento(a: Punto, b: Punto, limite: number, piove: boolean, noti?: PercorsiNoti): Spostamento | null {
  const s = stima(a, b);
  if (s.km < 0.08) return null; // stesso posto
  const lim = piove ? Math.min(limite, 10) : limite;
  const piedi = noti?.piedi ? { m: noti.piedi.minuti, f: 'google' as const, p: noti.piedi } : { m: s.piedi, f: 'stima' as const, p: undefined };
  const mezzi = noti?.mezzi ? { m: noti.mezzi.minuti, f: 'google' as const, p: noti.mezzi } : { m: s.mezzi, f: 'stima' as const, p: undefined };
  if (piedi.m <= lim || mezzi.m >= piedi.m) return { modo: 'piedi', minuti: piedi.m, fonte: piedi.f, poly: piedi.p?.poly, km: s.km };
  return { modo: 'mezzi', minuti: mezzi.m, fonte: mezzi.f, poly: mezzi.p?.poly, linee: mezzi.p?.linee, km: s.km };
}

// ---------- il giorno ----------

export interface ContestoGiorno {
  data: string;
  alloggio: Punto & { nome: string };
  luoghi: Record<string, Luogo>;
  criteri: Criteri;
  /** Giorno d'arrivo: da quando si è in alloggio. Giorno di partenza: quando si lascia l'alloggio. Minuti. */
  finestra?: { da?: number; a?: number };
  /** Ore con pioggia probabile (0-23), dal meteo. */
  pioggia?: number[];
  riparti?: { ora: number; punto?: Punto; pranzoFatto?: boolean };
  percorsi?: (a: Punto, b: Punto) => PercorsiNoti | undefined;
}

export type Riga =
  | { t: 'casa'; ora: number; testo: string }
  | { t: 'spost'; ora: number; s: Spostamento; da: Punto; a: Punto; verso: string }
  | { t: 'voce'; ora: number; fine: number; voce: Voce; luogo?: Luogo; n: number }
  | { t: 'pasto'; ora: number; fine: number; tipo: 'pranzo' | 'cena'; veloce: boolean }
  | { t: 'libero'; ora: number; minuti: number };

export interface Avviso { voceId?: string; testo: string; grave: boolean }

export interface Calcolo {
  righe: Riga[];
  avvisi: Avviso[];
  rientro: number | null;
  minutiPiedi: number;
  minutiMezzi: number;
  /** orario di ogni voce e di ogni pasto, per il confronto "cosa cambia" */
  orari: Record<string, number>;
}

export const NOMI_GIORNO = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
export const giornoSettimana = (data: string) => new Date(data + 'T12:00:00Z').getUTCDay();
export const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const durataTesto = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}\u00a0h${m % 60 ? '\u00a0' + (m % 60) : ''}` : `${m}\u00a0min`);

/** Orari di un luogo in quel giorno della settimana; null se non si sa; [] se è chiuso. */
export function orariDel(l: Luogo, giorno: number): Orario[] | null {
  if (!l.orari) return null;
  return l.orari.filter((o) => o.giorno === giorno);
}

export function nomeVoce(v: Voce, luoghi: Record<string, Luogo>): string {
  return v.luogoId ? luoghi[v.luogoId]?.nome ?? 'Luogo tolto dal parco' : v.testo || 'Voce libera';
}

export function calcolaGiorno(voci: Voce[], c: ContestoGiorno): Calcolo {
  const righe: Riga[] = [];
  const avvisi: Avviso[] = [];
  const orari: Record<string, number> = {};
  const gs = giornoSettimana(c.data);
  const piove = (t: number) => !!c.pioggia?.includes(Math.floor(t / 60) % 24);
  let minutiPiedi = 0, minutiMezzi = 0;
  const fine = c.finestra?.a;
  let cur = Math.max(c.criteri.inizio, c.finestra?.da ?? 0, c.riparti?.ora ?? 0);
  let pos: Punto = c.riparti?.punto ?? c.alloggio;
  let partenzaIgnota = !!c.riparti && !c.riparti.punto;
  let pranzo = c.riparti?.pranzoFatto || !c.criteri.pranzo || cur >= 15 * 60 || voci.some(v => tipoPasto(v) === 'pranzo');
  let cena = !c.criteri.cena || voci.some(v => tipoPasto(v) === 'cena');

  if (fine !== undefined && voci.length && fine <= cur) {
    avvisi.push({ testo: 'In questo giorno non c\'è tempo libero prima della partenza.', grave: true });
  }
  righe.push({ t: 'casa', ora: cur, testo: c.riparti ? (c.riparti.punto ? 'Ripartenza dalla posizione attuale' : 'Ripartenza: posizione non indicata') : c.finestra?.da !== undefined && c.finestra.da > c.criteri.inizio ? 'Dopo l\'arrivo in alloggio' : 'Partenza dall\'alloggio' });

  const pasto = (tipo: 'pranzo' | 'cena') => {
    const inizio = Math.max(r5(cur), tipo === 'pranzo' ? 12 * 60 : 19 * 60);
    const veloce = tipo === 'pranzo' && inizio > 14 * 60 + 15;
    const durata = tipo === 'cena' ? 75 : veloce ? 30 : 60;
    if (tipo === 'pranzo' && inizio > 14 * 60 + 30) avvisi.push({ testo: 'Pranzo dopo le 14:30: anticipate la pausa o spostate una visita.', grave: true });
    if (inizio - cur >= 45) righe.push({ t: 'libero', ora: cur, minuti: inizio - cur });
    righe.push({ t: 'pasto', ora: inizio, fine: inizio + durata, tipo, veloce });
    orari[tipo] = inizio;
    cur = inizio + durata;
  };
  const vai = (a: Punto, verso: string, t0: number): number => {
    const s = scegliSpostamento(pos, a, c.criteri.limitePiedi, piove(t0), c.percorsi?.(pos, a));
    if (!s) return 0;
    righe.push({ t: 'spost', ora: t0, s, da: pos, a, verso });
    if (s.modo === 'piedi') minutiPiedi += s.minuti; else minutiMezzi += s.minuti;
    if (s.modo === 'piedi' && s.minuti > 10 && piove(t0)) avvisi.push({ testo: `${s.minuti} minuti a piedi verso ${verso} con pioggia prevista.`, grave: false });
    return s.minuti;
  };

  voci.forEach((v, i) => {
    const l = v.luogoId ? c.luoghi[v.luogoId] : undefined;
    const dove: Punto = l ?? pos;
    const nome = nomeVoce(v, c.luoghi);
    // Un impegno fisso già trascorso resta nello storico, non viene spostato né marcato come fatto.
    if (c.riparti && v.bloccata !== undefined && v.bloccata + v.durata <= c.riparti.ora) {
      righe.push({ t: 'voce', ora: v.bloccata, fine: v.bloccata + v.durata, voce: v, luogo: l, n: i + 1 });
      orari[v.id] = v.bloccata; return;
    }
    if (v.luogoId && !l) avvisi.push({ voceId: v.id, testo: `Una voce del giorno punta a un luogo tolto dal parco.`, grave: true });
    // i pasti cadono tra una cosa e l'altra, dove vi trovate
    if (v.pasto === 'pranzo') pranzo = true;
    if (v.pasto === 'cena') cena = true;
    const durataStimata = cur + 15 + v.durata;
    const tragitto = scegliSpostamento(pos, dove, c.criteri.limitePiedi, piove(cur), c.percorsi?.(pos, dove))?.minuti ?? 0;
    const spazioPrima = v.bloccata === undefined || Math.max(r5(cur), 720) + 60 + tragitto <= v.bloccata;
    if (!pranzo && spazioPrima && ((cur >= 675 && (cur >= 735 || durataStimata > 825)) || (v.bloccata !== undefined && v.bloccata >= 780))) { pasto('pranzo'); pranzo = true; }
    // una voce serale viene dopo cena: la sera vera comincia quando si è mangiato
    if (!cena && (cur >= 18 * 60 + 45 || v.sera) && v.bloccata === undefined) { pasto('cena'); cena = true; }

    const partenza = cur;
    const viaggio = partenzaIgnota ? 0 : vai(dove, nome, partenza);
    if (partenzaIgnota && l) {
      avvisi.push({ voceId: v.id, testo: `Il tempo per raggiungere ${nome} non è incluso: indica la posizione o controlla Moovit.`, grave: false });
      partenzaIgnota = false;
    }
    const arrivo = r5(cur + viaggio);
    let t = Math.max(arrivo, v.nonPrima ?? 0);
    const oggi = l ? orariDel(l, gs) : null;
    if (oggi && oggi.length && !oggi.some((o) => t >= o.apre && t < o.chiude)) {
      // con orari spezzati (10-13, 15-18) si aspetta la prossima apertura, non solo la prima del giorno
      const prossime = oggi.filter((o) => o.apre >= t).map((o) => o.apre);
      if (prossime.length) t = Math.min(...prossime);
    }
    if (v.bloccata !== undefined) {
      if (arrivo > v.bloccata) avvisi.push({ voceId: v.id, testo: `${nome}: arrivereste alle ${hm(arrivo)}, dopo l'orario fissato delle ${hm(v.bloccata)}.`, grave: true });
      t = Math.max(arrivo, v.bloccata);
    }
    // l'attesa va prima dello spostamento, così si parte giusti
    if (t - arrivo >= 45) righe.splice(righe.length - (viaggio ? 1 : 0), 0, { t: 'libero', ora: partenza, minuti: t - arrivo });
    if (viaggio && t > arrivo) { const sp = righe[righe.length - 1]; if (sp.t === 'spost') sp.ora = t - sp.s.minuti; }
    righe.push({ t: 'voce', ora: t, fine: t + v.durata, voce: v, luogo: l, n: i + 1 });
    orari[v.id] = t;
    if (tipoPasto(v) === 'pranzo' && t > 870) avvisi.push({ voceId: v.id, testo: 'Pranzo dopo le 14:30: anticipate la pausa o spostate una visita.', grave: true });

    if (l) {
      if (oggi && oggi.length === 0) avvisi.push({ voceId: v.id, testo: `${l.nome} è chiuso di ${NOMI_GIORNO[gs]}.`, grave: true });
      else if (oggi) {
        const ok = oggi.some((o) => t >= o.apre && t + v.durata <= o.chiude);
        if (!ok) {
          const chiude = Math.max(...oggi.map((o) => o.chiude));
          avvisi.push({ voceId: v.id, testo: t + v.durata > chiude ? `${l.nome} chiude alle ${hm(chiude)}: finireste alle ${hm(t + v.durata)}.` : `${l.nome} a quell'ora è chiuso.`, grave: true });
        }
      }
      if (l.allAperto && (piove(t) || piove(t + v.durata - 1))) avvisi.push({ voceId: v.id, testo: `${l.nome} è all'aperto e a quell'ora è prevista pioggia.`, grave: false });
      if (l.prenotare) avvisi.push({ voceId: v.id, testo: `${l.nome} va prenotato.`, grave: false });
    }
    cur = t + v.durata;
    pos = dove;
  });

  // gli orari che abbiamo sono quelli abituali: nei giorni di festa possono cambiare
  if (FESTIVI.includes(c.data.slice(5)) && voci.some((v) => v.luogoId && c.luoghi[v.luogoId]?.orari)) {
    avvisi.push({ testo: 'È un giorno di festa: gli orari dei luoghi possono essere diversi dal solito. Verificateli prima.', grave: false });
  }
  if (voci.length && !pranzo && cur <= 15 * 60) { pasto('pranzo'); pranzo = true; }
  if (voci.length && !pranzo) avvisi.push({ testo: 'Non c’è spazio per il pranzo: spostate una visita o inserite una pausa.', grave: true });
  if (!cena && cur <= 21 * 60 + 30 && (fine === undefined || fine >= 20 * 60 + 30)) { pasto('cena'); cena = true; }
  let rientro: number | null = null;
  if (voci.length || righe.some((r) => r.t === 'pasto')) {
    const ritorno = partenzaIgnota ? 0 : vai(c.alloggio, c.alloggio.nome, cur);
    rientro = r5(cur + ritorno);
    righe.push({ t: 'casa', ora: rientro, testo: 'Rientro in alloggio' });
    if (fine !== undefined && rientro > fine) avvisi.push({ testo: `Rientrereste alle ${hm(rientro)}, ma dovete lasciare l'alloggio alle ${hm(fine)}.`, grave: true });
    else if (rientro > (voci.some((v) => v.sera) ? 25 * 60 : 23 * 60 + 30)) avvisi.push({ testo: `Rientro tardi, alle ${hm(rientro)}.`, grave: false });
  }
  return { righe, avvisi, rientro, minutiPiedi, minutiMezzi, orari };
}

// ---------- cosa cambia ----------

export interface RigaCambio {
  data: string;
  tipo: 'tolta' | 'aggiunta' | 'ora' | 'durata' | 'fisso' | 'rientro' | 'titolo' | 'criteri' | 'conferma';
  nome: string;
  prima?: number;
  dopo?: number;
  /** Per le righe che non sono orari: com'era e come diventa, già in parole. */
  testo?: string;
}
export interface Cambio { righe: RigaCambio[]; nuoviAvvisi: { data: string; testo: string; grave: boolean }[]; avvisiRisolti: { data: string; testo: string }[] }

function testoCriteri(c: Criteri): string {
  return `uscita ${hm(c.inizio)}, a piedi fino a ${c.limitePiedi} min${c.pranzo ? '' : ', senza pranzo'}${c.cena ? '' : ', senza cena'}`;
}

/**
 * Confronta due versioni del piano giorno per giorno: è ciò che si mostra prima di confermare.
 * "prima" si calcola con il contesto (e i criteri) del piano attuale, "dopo" con quello della versione nuova:
 * così anche un cambio di criteri mostra tutti gli orari che si spostano.
 */
export function cosaCambia(
  prima: Giorno[], dopo: Giorno[],
  contestoPrima: (data: string) => ContestoGiorno,
  contestoDopo: (data: string) => ContestoGiorno = contestoPrima,
  confermati?: { prima: string[]; dopo: string[] },
): Cambio {
  const righe: RigaCambio[] = [];
  const nuoviAvvisi: Cambio['nuoviAvvisi'] = [];
  const avvisiRisolti: Cambio['avvisiRisolti'] = [];
  const date = [...new Set([...prima.map((g) => g.data), ...dopo.map((g) => g.data)])].sort();
  if (date.length) {
    const cp = contestoPrima(date[0]).criteri, cd = contestoDopo(date[0]).criteri;
    if (JSON.stringify(cp) !== JSON.stringify(cd)) righe.push({ data: '', tipo: 'criteri', nome: 'Regole della giornata', testo: `${testoCriteri(cp)} → ${testoCriteri(cd)}` });
  }
  for (const data of date) {
    const a = prima.find((g) => g.data === data), b = dopo.find((g) => g.data === data);
    const xa = contestoPrima(data), xb = contestoDopo(data);
    if ((a?.titolo ?? '') !== (b?.titolo ?? '') || (a?.tema ?? '') !== (b?.tema ?? '')) {
      if (a && b) righe.push({ data, tipo: 'titolo', nome: 'Titolo del giorno', testo: `${a.titolo} → ${b.titolo}` });
    }
    if (JSON.stringify(a?.cambiSulPosto) !== JSON.stringify(b?.cambiSulPosto) && b?.cambiSulPosto?.length) {
      const ultimo = b.cambiSulPosto[b.cambiSulPosto.length - 1];
      righe.push({ data, tipo: 'titolo', nome: 'Cambio di programma', testo: [ultimo.fatto && `Già fatto: ${ultimo.fatto}`, ultimo.rinviata && `Non svolta: ${ultimo.rinviata.nome}`, ultimo.pranzoFatto && 'Pranzo già fatto', `Ripartenza alle ${hm(ultimo.ora)}`].filter(Boolean).join(' · ') });
    }
    if (JSON.stringify(a?.cambiSulPosto) === JSON.stringify(b?.cambiSulPosto) && JSON.stringify(xa.riparti) === JSON.stringify(xb.riparti) && JSON.stringify(a?.voci) === JSON.stringify(b?.voci) && JSON.stringify(xa.criteri) === JSON.stringify(xb.criteri)) continue;
    const ca = calcolaGiorno(a?.voci ?? [], xa), cb = calcolaGiorno(b?.voci ?? [], xb);
    const voceDi = (k: string, g?: Giorno) => g?.voci.find((v) => v.id === k);
    const nome = (k: string, g?: Giorno) => (k === 'pranzo' ? 'Pranzo' : k === 'cena' ? 'Cena' : nomeVoce(voceDi(k, g)!, xb.luoghi));
    const chiavi = [...new Set([...Object.keys(ca.orari), ...Object.keys(cb.orari)])];
    for (const k of chiavi) {
      const x = ca.orari[k], y = cb.orari[k];
      if (x !== undefined && y === undefined) { righe.push({ data, tipo: 'tolta', nome: nome(k, a), prima: x }); continue; }
      if (x === undefined && y !== undefined) { righe.push({ data, tipo: 'aggiunta', nome: nome(k, b), dopo: y }); continue; }
      if (x !== y) righe.push({ data, tipo: 'ora', nome: nome(k, b), prima: x, dopo: y });
      const va = voceDi(k, a), vb = voceDi(k, b);
      if (va && vb) {
        if (va.durata !== vb.durata) righe.push({ data, tipo: 'durata', nome: nome(k, b), prima: x, testo: `${durataTesto(va.durata)} → ${durataTesto(vb.durata)}` });
        if (va.bloccata !== vb.bloccata) righe.push({ data, tipo: 'fisso', nome: nome(k, b), prima: x, testo: vb.bloccata !== undefined ? `orario fisso alle ${hm(vb.bloccata)}` : 'orario non più fisso' });
      }
    }
    if (ca.rientro !== cb.rientro && b?.voci.length && a?.voci.length) righe.push({ data, tipo: 'rientro', nome: 'Rientro in alloggio', prima: ca.rientro ?? undefined, dopo: cb.rientro ?? undefined });
    const vecchi = new Set(ca.avvisi.map((x) => x.testo)), nuovi = new Set(cb.avvisi.map((x) => x.testo));
    cb.avvisi.filter((x) => !vecchi.has(x.testo)).forEach((x) => nuoviAvvisi.push({ data, testo: x.testo, grave: x.grave }));
    ca.avvisi.filter((x) => !nuovi.has(x.testo)).forEach((x) => avvisiRisolti.push({ data, testo: x.testo }));
  }
  if (confermati) {
    for (const d of confermati.prima) if (!confermati.dopo.includes(d)) righe.push({ data: d, tipo: 'conferma', nome: 'Giorno confermato', testo: 'torna da rivedere' });
  }
  // un luogo spostato da un giorno all'altro compare una volta tolto e una volta aggiunto: è giusto così, si vede dove va
  const ordine = (r: RigaCambio) => (r.tipo === 'criteri' ? -2 : r.tipo === 'titolo' ? -1 : r.tipo === 'rientro' || r.tipo === 'conferma' ? 2000 : r.prima ?? r.dopo ?? 0);
  righe.sort((x, y) => x.data.localeCompare(y.data) || ordine(x) - ordine(y));
  return { righe, nuoviAvvisi, avvisiRisolti };
}

// ---------- controlli sul piano intero ----------

/** Regole fisse che ogni piano deve rispettare, qualunque cosa proponga l'AI. */
export function controllaPiano(p: Piano, luoghi: Record<string, Luogo>, giorniViaggio: string[]): string[] {
  const errori: string[] = [];
  const visti = new Set<string>();
  const idVoci = new Set<string>();
  for (const g of p.giorni) {
    for (const pasto of ['pranzo', 'cena'] as const) if (g.voci.filter(v => tipoPasto(v) === pasto).length > 1) errori.push(`Il ${pasto} compare due volte nel giorno ${g.data}.`);
    if (!giorniViaggio.includes(g.data)) errori.push(`Il giorno ${g.data} non è nel viaggio.`);
    for (const v of g.voci) {
      if (!v.id || idVoci.has(v.id)) errori.push(`Due voci del piano hanno lo stesso codice.`);
      idVoci.add(v.id);
      if (v.luogoId) {
        if (!luoghi[v.luogoId]) errori.push(`Un luogo del ${g.data} non è nel parco.`);
        else if (luoghi[v.luogoId].stato === 'scartato') errori.push(`${luoghi[v.luogoId].nome} era stato scartato.`);
        if (visti.has(v.luogoId)) errori.push(`${luoghi[v.luogoId]?.nome ?? 'Un luogo'} compare due volte.`);
        visti.add(v.luogoId);
      } else if (!v.testo?.trim()) errori.push(`Una voce del ${g.data} non ha né luogo né testo.`);
      if (!(v.durata >= 10 && v.durata <= 600)) errori.push(`Durata non valida per una voce del ${g.data}.`);
      if (v.bloccata !== undefined && !(v.bloccata >= 0 && v.bloccata < 24 * 60)) errori.push(`Orario non valido per una voce del ${g.data}.`);
    }
  }
  if (new Set(p.giorni.map((g) => g.data)).size !== p.giorni.length) errori.push('Un giorno compare due volte.');
  return errori;
}

/** Tutti i giorni del viaggio, dal primo all'ultimo compreso. */
export function giorniDelViaggio(dal: string, al: string): string[] {
  const out: string[] = [];
  const d = new Date(dal + 'T12:00:00Z');
  const fine = new Date(al + 'T12:00:00Z');
  while (d <= fine) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
}
