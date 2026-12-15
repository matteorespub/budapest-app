// Adesso durante il viaggio: uno stato alla volta, calcolato dal codice da ora + piano confermato + posizione.
// Nasce dal markup e dal CSS del prototipo approvato (percorsi/giornata). La Guida parla solo quando glielo chiedete.
import './giornata.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCtx, Foto, toast, type CtxPrepara } from './prepara';
import { DaSapere } from './avvisi';
import { Mappa, type Segnaposto, type Tratto } from '../ui/mappa';
import { Icone, iconaMezzo } from '../ui/icone';
import { Prova } from '../ui/sistema';
import { calcolaGiorno, cosaCambia, hm, durataTesto, nomeVoce, NOMI_GIORNO, giornoSettimana, type Riga, type Voce, type Giorno, type Cambio, type Luogo, type PercorsiNoti, type Punto, type Linea, type Calcolo } from '../motore/piano';
import { conAnticipo, statoAdesso, prossimaVoce, spostVerso, ultimaVoce, momenti, daSapere, statoTransito, durata, fineRiga, ANTICIPO, CAMBIO_GIORNO, giornoInCorso, type StatoGiornata } from '../motore/giornata';
import { catena, nomePosto } from '../motore/catena';
import { scalo } from '../motore/aeroporti';
import { controllaCatena, type Tratta } from '../motore/logistica';
import { istante, oraIn, sposta, notti } from '../motore/date';
import { distanzaKm } from '../motore/mappe';
import { albaTramonto } from '../motore/tramonto';
import { temaDa } from '../motore/tema';
import { salvaPiano, ricorda } from '../dati/db';
import { percorsi as chiediPercorsi, chiavePercorso } from '../servizi/google';
import { simulatoAttivo, modoSimulato } from '../ai/simulato';
import { racconto as chiediRacconto, type Racconto, type RispostaGuida } from '../ai/guida';
import { ErroreAI } from '../ai/errore';
import { useTurno, VistaTurno, anteprimaPiano, annotaCriterio, tappeDi, parcoDi, preferenzeDi, meteoFasce } from '../ui/turno';
import type { ContestoTurno } from '../ai/turno';
import type { Dati, Salva } from '../main';
import type { Impostazioni } from '../dati/db';

// ---------- icone del prototipo ----------
const sv = (d: ComponentChildren, w = 2) => () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={w} stroke-linecap="round" stroke-linejoin="round">{d}</svg>;
export const GI = {
  moon: sv(<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z" />),
  sun: sv(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>),
  cloud: sv(<path d="M7 18h10a4 4 0 000-8 6 6 0 00-11.6 1.5A3.3 3.3 0 007 18z" />),
  rain: sv(<><path d="M7 15h10a4 4 0 000-8 6 6 0 00-11.6 1.5A3.3 3.3 0 007 15z" /><path d="M9 18l-1 3M13 18l-1 3M17 18l-1 3" /></>),
  snow: sv(<><path d="M7 15h10a4 4 0 000-8 6 6 0 00-11.6 1.5A3.3 3.3 0 007 15z" /><path d="M9 19h.01M13 20h.01M17 19h.01" /></>),
  x: sv(<path d="M6 6l12 12M18 6L6 18" />, 2.2),
  back: sv(<path d="M15 5l-7 7 7 7" />, 2.2),
  map: sv(<><path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2z" /><path d="M9 4v14M15 6v14" /></>),
  send: sv(<path d="M12 19V5M5 12l7-7 7 7" />, 2.4),
  wk: sv(<><circle cx="13" cy="4" r="2" /><path d="M10 21l2-6 3 3v3M9 12l2-4 4 2 2 3M11 8l-3 4" /></>, 2.2),
  mz: sv(<><rect x="5" y="3" width="14" height="15" rx="3" /><path d="M5 11h14M8 21v-3M16 21v-3" /></>),
  pin: sv(<><path d="M12 21s-7-6.2-7-12a7 7 0 0114 0c0 5.8-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></>),
  ca: sv(<path d="M4 11l8-7 8 7v9H4z" />),
  doc: sv(<><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 13h7M9 17h5" /></>, 1.8),
  eur: sv(<path d="M17 6a7 7 0 100 12M4 10h9M4 14h9" />, 1.8),
  sos: sv(<><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="M12 9v5M12 17h.01" /></>, 1.8),
  mapb: sv(<><path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2z" /><path d="M9 4v14M15 6v14" /></>, 1.8),
  warn: sv(<><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17h.01" /></>),
  info: sv(<><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7h.01" /></>),
  caffe: sv(<path d="M5 9h11v5a5 5 0 01-5 5h-1a5 5 0 01-5-5zM16 10h2a2 2 0 010 4h-2M8 3v3M12 3v3" />),
  srch: sv(<><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>),
  ck: sv(<path d="M5 12l5 5 9-10" />, 3),
  cal: sv(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>, 1.8),
  meteo: sv(<><circle cx="8" cy="8" r="3" /><path d="M8 2v1M2 8h1M3.8 3.8l.7.7M12.2 3.8l-.7.7" /><path d="M9 20h9a3.5 3.5 0 000-7 5 5 0 00-9.6 1.3A2.9 2.9 0 009 20z" /></>, 1.8),
  check: sv(<><path d="M9 11l3 3 8-8" /><path d="M20 12v7a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1h11" /></>, 1.8),
  lock: sv(<><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>, 2.2),
};

export function FirmaGuida(p: { t?: string }) {
  return <span class="firma"><i aria-hidden="true"><Icone.guida /></i>{p.t ?? 'Guida'}{modoSimulato() && <span class="sim-tag" title="Claude simulato: risposte registrate, nessuna spesa">simulato</span>}</span>;
}

// ---------- tempo ----------
export const minutiIn = (d: Date, fuso: string) => { const [h, m] = oraIn(d, fuso).split(':').map(Number); return (h % 24) * 60 + m; };
export const dataIn = (d: Date, fuso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(d);
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
export const dataLunga = (d: string) => `${NOMI_GIORNO[giornoSettimana(d)].slice(0, 3)} ${Number(d.slice(8))} ${MESI[Number(d.slice(5, 7)) - 1]}`;
const giornoNome = (d: string) => `${NOMI_GIORNO[giornoSettimana(d)]} ${Number(d.slice(8))}`;
/** "#/adesso/2026-12-16/08:30": giorno e ora di prova (solo in anteprima). */
export function leggiProva(hash: string): { data: string; min: number } | null {
  const m = hash.match(/^#\/adesso\/(\d{4}-\d\d-\d\d)(?:\/(\d\d):?(\d\d))?/);
  return m ? { data: m[1], min: m[2] ? Number(m[2]) * 60 + Number(m[3]) : 8 * 60 } : null;
}
export function tramontoMin(data: string, p: Punto, fuso: string): number | undefined {
  const t = albaTramonto(new Date(data + 'T12:00:00Z'), p);
  return t ? minutiIn(t.tramonto, fuso) : undefined;
}
export function iconaMeteo(c: number, notte: boolean) {
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return GI.snow;
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95) return GI.rain;
  if (c >= 2) return GI.cloud;
  return notte ? GI.moon : GI.sun;
}
const SINTESI: Record<string, string> = { sereno: 'sereno', nuvoloso: 'nuvoloso', pioggia: 'pioggia', neve: 'neve', nebbia: 'nebbia' };

// ---------- linee dei mezzi (colori di Budapest) ----------
const COL: Record<string, [string, string]> = { M1: ['#FFD800', '#111'], M2: ['#E41F18', '#fff'], M3: ['#005CA5', '#fff'], M4: ['#4CA22F', '#fff'], H: ['#8A4FD6', '#fff'] };
function coloreLinea(l: Linea): [string, string] {
  if (l.colore) return [l.colore, l.testo ?? '#fff'];
  const n = l.nome.toUpperCase().replace(/\s/g, '');
  if (COL[n]) return COL[n];
  if (/^\d{1,2}$/.test(n)) return ['#FFD800', '#111']; // tram
  return ['#009EE3', '#fff']; // bus
}
export function LineaTag(p: { l: Linea }) { const [bg, fg] = coloreLinea(p.l); return <span class="linea" style={{ background: bg, color: fg }}>{p.l.nome}</span>; }

// ---------- percorsi del giorno (Routes se c'è la chiave, altrimenti stime) ----------
function usePercorsiGiorno(ctx: CtxPrepara | null, voci: Voce[], data: string): Map<string, PercorsiNoti> {
  const [m, setM] = useState(new Map<string, PercorsiNoti>());
  const firma = voci.map((v) => v.luogoId ?? '').join(',');
  useEffect(() => {
    if (!ctx || !voci.length) return;
    let vivo = true;
    (async () => {
      const c = calcolaGiorno(voci, ctx.contesto(data));
      const coppie = c.righe.filter((r): r is Extract<Riga, { t: 'spost' }> => r.t === 'spost').map((r) => ({ a: r.da, b: r.a, ora: r.ora }));
      const mm = new Map<string, PercorsiNoti>();
      for (const x of coppie) { const r = await ricorda<PercorsiNoti>(chiavePercorso(x.a, x.b)); if (r) mm.set(chiavePercorso(x.a, x.b), r.valore); }
      if (vivo) setM(new Map(mm));
      const g = ctx.imp.chiaveGoogle;
      const mancano = coppie.filter((x) => !mm.has(chiavePercorso(x.a, x.b)));
      if (!g || !mancano.length || !navigator.onLine) return;
      try {
        for (const x of mancano) { if (!vivo) return; mm.set(chiavePercorso(x.a, x.b), await chiediPercorsi(g, x.a, x.b, istante(data, hm(x.ora), ctx.dest.fuso))); }
        if (vivo) setM(new Map(mm));
      } catch { /* senza Google restano le stime, dichiarate */ }
    })();
    return () => { vivo = false; };
  }, [firma, data, ctx?.imp.chiaveGoogle, !!ctx]);
  return m;
}

type RigaV = Extract<Riga, { t: 'voce' }>;
type RigaS = Extract<Riga, { t: 'spost' }>;

type Sh =
  | { k: 'luogo'; r: RigaV }
  | { k: 'racconto'; l: Luogo }
  | { k: 'resta'; r: RigaV }
  | { k: 'cambia'; nuovo: Giorno[]; c: Cambio; tit: string; msg: string }
  | { k: 'cerca'; tipo: 'pranzo' | 'cena' | 'caffe' }
  | { k: 'conv'; q: string; r?: RispostaGuida; err?: string }
  | { k: 'turno' }
  | { k: 'idea'; l: Luogo; min: number };

/** Adesso durante il viaggio. `prova`: giorno e ora scelti con il selettore (solo anteprima). */
export function Giornata(p: { dati: Dati; imp: Impostazioni; salva: Salva; hash: string }) {
  const ctx = useCtx(p.dati, p.imp);
  const anteprima = simulatoAttivo(p.imp);
  const prova = anteprima ? leggiProva(p.hash) : null;
  const [sh, setSh] = useState<Sh | null>(null);
  const [piena, setPiena] = useState<RigaS | 'giorno' | null>(null);
  const v = p.dati.viaggio!;
  const fuso = ctx?.dest.fuso ?? 'Europe/Budapest';
  const ora = new Date();
  const data0 = prova?.data ?? dataIn(ora, fuso);
  const t0 = prova?.min ?? minutiIn(ora, fuso);
  // dopo mezzanotte, ancora fuori: vale la serata del giorno prima (minuti oltre le 24:00)
  const ieri = sposta(data0, -1);
  const gIeri = t0 < CAMBIO_GIORNO && ctx ? ctx.piano?.giorni.find((x) => x.data === ieri) : undefined;
  const { data, t } = giornoInCorso(data0, t0, gIeri && ctx ? { data: ieri, calc: conAnticipo(calcolaGiorno(gIeri.voci, ctx.contesto(ieri))) } : null);
  const g = ctx?.piano?.giorni.find((x) => x.data === data);
  const perc = usePercorsiGiorno(ctx, g?.voci ?? [], data);
  const centro = ctx?.alloggio ?? { lat: 47.4979, lng: 19.0402 };
  const tram = tramontoMin(data, centro, fuso);
  // con il giorno di prova anche il tema automatico segue l'ora scelta
  useEffect(() => {
    if (!prova || p.imp.tema !== 'auto') return;
    const al = albaTramonto(new Date(data + 'T12:00:00Z'), centro);
    const notte = tram !== undefined && (t >= tram || (al ? t < minutiIn(al.alba, fuso) : false));
    document.documentElement.className = notte ? 'B' : 'A';
    return () => { document.documentElement.className = temaDa(p.imp.tema, new Date(), centro); };
  }, [prova?.data, prova?.min, p.imp.tema]);
  const calc = useMemo(() => (ctx && g ? conAnticipo(calcolaGiorno(g.voci, ctx.contesto(data, perc))) : null), [ctx, g, data, perc]);
  // la Guida a parole: turno comune con memoria per giorno; il contesto si costruisce al momento dell'invio
  const contestoGuida = useRef<() => ContestoTurno | null>(() => null);
  const tg = useTurno({ imp: p.imp, memoria: `adesso:${data}`, contesto: () => contestoGuida.current(), ricercaWeb: true });
  if (!ctx) return <div class="gd"><p class="dnota" role="status" style="padding:16px">Carico…</p></div>;

  const meteoG = ctx.meteo?.giorni.find((x) => x.data === data);
  const oraMeteo = meteoG?.ore?.find((o) => o.ora === Math.floor(t / 60));
  const notteOra = tram !== undefined && t >= tram;
  const nGiorno = notti(v.dal, data) + 1, tot = notti(v.dal, v.al) + 1;
  const nomeR = (r: RigaV) => nomeVoce(r.voce, ctx.mappa);
  const tratte = catena(v, ctx.dest, p.dati.prenotazioni, p.dati.tratte);
  const adessoAss = istante(data, hm(t), fuso);
  const andata = data === v.dal ? tratte.filter((x) => x.verso === 'andata') : [];
  const ritorno = data === v.al ? tratte.filter((x) => x.verso === 'ritorno') : [];
  const fineAndata = andata.length ? Math.max(...andata.map((x) => new Date(x.arrivo).getTime())) : 0;
  const lasciate = ctx.finestre[v.al]?.a;
  const transito = andata.length && adessoAss.getTime() < fineAndata ? andata : ritorno.length && lasciate !== undefined && t >= lasciate ? ritorno : null;

  // ---------- azioni sul piano: prima cosa cambia, poi conferma ----------
  function proponi(nuoveVoci: Voce[], tit: string, msg: string) {
    const piano = ctx!.piano!;
    const nuovo = piano.giorni.map((x) => (x.data === data ? { ...x, voci: nuoveVoci } : x));
    setSh({ k: 'cambia', nuovo, c: cosaCambia(piano.giorni, nuovo, (d) => ctx!.contesto(d, perc)), tit, msg });
  }
  const salta = (r: RigaV) => proponi(g!.voci.filter((x) => x.id !== r.voce.id), `Saltare ${nomeR(r)}?`, `${nomeR(r)} saltato: resta nel parco`);
  async function applica(s: Extract<Sh, { k: 'cambia' }>) {
    await salvaPiano({ ...ctx!.piano!, giorni: s.nuovo }, { testo: s.msg, da: 'voi' });
    await ctx!.ricarica(); setSh(null); toast(s.msg);
  }

  // ---------- chiedere alla Guida (solo su richiesta) ----------
  const stato: StatoGiornata = transito || !calc ? { tipo: 'vuoto' } : statoAdesso(calc, t);
  const qui = stato.tipo === 'voce' && stato.riga?.t === 'voce' ? stato.riga : undefined;
  const nx = calc ? prossimaVoce(calc, t) : undefined;
  contestoGuida.current = () => {
    const succ = v.al > data ? [sposta(data, 1)] : [];
    const meteoD = ctx!.meteo?.giorni.find((x) => x.data === data);
    const tappe = tappeDi(ctx!, [data, ...succ]).filter((x) => x.data !== data || !x.fine || x.fine >= hm(t));
    return { assistente: 'guida', citta: ctx!.dest.nome, dove: 'Adesso, durante il viaggio', memoria: `adesso:${data}`, data, ora: hm(t), giorni: ctx!.giorni,
      stato: ({ vuoto: 'giornata libera', prima: 'prima di uscire', spost: 'in viaggio verso una tappa', rientro: 'rientro in alloggio', voce: 'a una tappa', attesa: 'in attesa di entrare', pasto: 'pausa per mangiare', libero: 'tempo libero', sera: 'sera, in alloggio' } as const)[stato.tipo],
      qui: qui?.luogo ? { id: qui.voce.id, nome: qui.luogo.nome } : null, tappe,
      meteo: meteoFasce(meteoD as Parameters<typeof meteoFasce>[0]),
      vincoli: calc ? calc.avvisi.map((a) => a.testo).slice(0, 4) : [],
      parco: parcoDi(ctx!, qui?.luogo ?? (nx?.luogo ?? ctx!.alloggio), data).slice(0, 8), preferenze: preferenzeDi(ctx!) };
  };
  function chiedi(q: string) { setSh({ k: 'turno' }); tg.invia(q); }
  function azioneGuida(r: RispostaGuida) {
    const voce = calc?.righe.find((x): x is RigaV => x.t === 'voce' && (x.voce.id === r.luogo_id || x.luogo?.id === r.luogo_id));
    if (r.azione === 'salta' && voce) salta(voce);
    else if (r.azione === 'resta' && voce) setSh({ k: 'resta', r: voce });
    else if (r.azione === 'racconto' && voce?.luogo) setSh({ k: 'racconto', l: voce.luogo });
    else if (r.azione === 'cerca') setSh({ k: 'cerca', tipo: stato.tipo === 'pasto' && stato.riga?.t === 'pasto' ? stato.riga.tipo : 'caffe' });
    else setSh(null);
  }

  // ---------- corpo per stato ----------
  let corpo: ComponentChildren;
  const io = posizione(calc, stato, t, ctx.alloggio);
  if (data < v.dal || data > v.al) {
    corpo = <><div class="dora"><span class="dot" />{data > v.al ? 'Bentornati' : 'Prima della partenza'}</div><div class="dstato">{data > v.al ? 'Viaggio concluso' : 'Il viaggio non è ancora cominciato'}<small>{data > v.al ? 'Il piano e i documenti restano qui, se vi servono.' : 'Questa schermata si accende il giorno della partenza.'}</small></div></>;
  } else if (transito) {
    corpo = <Transito tratte={transito} adesso={adessoAss} fuso={fuso} ritorno={transito === ritorno} v={v} ctx={ctx} />;
  } else if (!g) {
    corpo = <><div class="dora"><span class="dot" />{giornoNome(data)}</div><div class="dstato">Il piano di oggi non c'è ancora<small>Preparatelo in Prepara: qui vedrete la giornata passo per passo.</small></div><a class="db as full" style="margin-top:14px" href="#/prepara">Apri Prepara</a></>;
  } else if (stato.tipo === 'vuoto') {
    corpo = <><div class="dora"><span class="dot" />{giornoNome(data)}</div><div class="dstato">Giornata libera<small>Nessuna tappa in programma oggi. Se vi va, chiedete alla Guida o cercate qualcosa qui vicino.</small></div><a class="db as full" style="margin-top:14px" href="#/cerca"><GI.srch />Cerca qui vicino</a></>;
  } else {
    corpo = <Stato {...{ ctx, calc: calc!, stato, t, data, g, nomeR, meteoG, setSh, setPiena, salta, io, perc, tram }} />;
  }
  const av = transito ? avvisiTransito(transito) : calc && stato.tipo !== 'sera' ? daSapere(calc, t, { nome: nomeR, pioggia: meteoG?.pioggia, tramonto: tram }) : [];
  const fatti = calc ? calc.righe.filter((r) => r.t === 'voce' && fineRiga(r) <= t).length : 0;
  const totV = calc ? calc.righe.filter((r) => r.t === 'voce').length : 0;

  return (
    <div class="gd">
      <div class="top">
        <div class="tt"><h1>Adesso</h1><div class="sub">{dataLunga(data)}{data >= v.dal && data <= v.al ? ` · giorno ${nGiorno} di ${tot}` : ''}</div></div>
        {(oraMeteo || meteoG) && (() => { const I = iconaMeteo(oraMeteo?.c ?? 0, notteOra); return <a class="wx num" href="#/strumenti/meteo" aria-label="Meteo"><I />{oraMeteo ? oraMeteo.t : meteoG!.max}°</a>; })()}
        <button class="ib" aria-label={document.documentElement.classList.contains('B') ? 'Tema chiaro' : 'Tema notte'} onClick={() => p.salva((i) => ({ ...i, tema: document.documentElement.classList.contains('B') ? 'chiaro' : 'notte' }))}>{document.documentElement.classList.contains('B') ? <GI.sun /> : <GI.moon />}</button>
        <a class="ib" href="#/impostazioni" aria-label="Impostazioni"><Icone.impostazioni /></a>
      </div>
      {anteprima && <Selettore v={v} ctx={ctx} data={data} t={t} prova={!!prova} />}
      <div class="pg">
        {corpo}
        <DaSapere oggi={data} altri={av} Ic={GI} />{/* avvisi della Sentinella prima, al massimo due in tutto (fetta 6) */}
        {meteoG?.ore && !transito && stato.tipo !== 'sera' && <MeteoOre ore={meteoG.ore} t={t} tram={tram} />}
        {!meteoG && !transito && stato.tipo !== 'sera' && <p class="dnota">Meteo non disponibile adesso: lo riprovo quando c'è rete.</p>}
        {calc && !transito && stato.tipo !== 'sera' && stato.tipo !== 'vuoto' && <>
          <div class="sec"><h3>Oggi</h3><span>{fatti} di {totV} fatte</span></div>
          <Oggi calc={calc} t={t} nomeR={nomeR} apri={(r) => setSh({ k: 'luogo', r })} />
        </>}
        <div class="sec"><h3>Strumenti</h3></div>
        <div class="tools">
          <a href="#/strumenti/documenti"><GI.doc />Documenti</a>
          <a href="#/strumenti/valuta"><GI.eur />Valuta</a>
          <a href="#/strumenti/sicurezza"><GI.sos />Sicurezza</a>
          <a href="#/strumenti/mappa"><GI.mapb />Mappa</a>
        </div>
        <p class="dnota">Orari, spostamenti e "cosa cambia" sono calcolati dall'app{perc.size ? '' : '; i tempi a piedi e con i mezzi sono stime in linea retta finché non c\'è la chiave di Google'}. Mappa: OpenFreeMap, © OpenStreetMap.</p>
        <div class="spacer" />
      </div>
      <Barra onInvia={chiedi} />
      {sh && <Foglio chiudi={() => setSh(null)}>
        {sh.k === 'luogo' && <FoglioLuogo r={sh.r} nomeR={nomeR} apriRacconto={(l) => setSh({ k: 'racconto', l })} indicazioni={() => { const s = calc && spostVerso(calc, sh.r); setSh(null); setPiena(s ?? 'giorno'); }} chiudi={() => setSh(null)} />}
        {sh.k === 'racconto' && <FoglioRacconto l={sh.l} imp={p.imp} citta={ctx.dest.nome} chiudi={() => setSh(null)} />}
        {sh.k === 'resta' && <><h3>Quanto tempo in più?</h3><div class="mu" style="font-size:14px">Al {nomeR(sh.r)}. Vedrete prima cosa cambia nel resto della giornata.</div>
          <div class="qk" style="margin-top:14px">{[15, 30, 45, 60].map((m) => <button onClick={() => proponi(g!.voci.map((x) => (x.id === sh.r.voce.id ? { ...x, durata: x.durata + m } : x)), `Restare ${m} minuti in più?`, `Altri ${m} minuti al ${nomeR(sh.r)}`)}>+ {m} min</button>)}</div>
          <button class="db gh full" style="margin-top:14px" onClick={() => setSh(null)}>Annulla</button></>}
        {sh.k === 'cambia' && <FoglioCambia s={sh} prova={!!prova} applica={() => applica(sh)} chiudi={() => setSh(null)} />}
        {sh.k === 'cerca' && <><FirmaGuida /><h3 style="margin-top:6px">Cerca: {sh.tipo === 'caffe' ? 'un caffè' : sh.tipo} qui vicino</h3><div class="mu" style="font-size:14px;margin-top:4px">Apro Cerca con i vostri criteri già pronti:</div>
          <div class="qk">{(sh.tipo === 'caffe' ? ['caffè storico', 'entro 10 min a piedi', 'aperto adesso'] : ['ungherese tradizionale', 'entro 10 min a piedi', 'aperto adesso', 'pochi turisti']).map((c) => <span class="pill" style="min-height:32px;padding:0 12px">{c}</span>)}</div>
          <div class="row2" style="margin-top:14px"><a class="db as" href="#/cerca">Apri Cerca</a><button class="db ln" onClick={() => setSh(null)}>Chiudi</button></div></>}
        {sh.k === 'conv' && <><div class="conv"><div class="me">{sh.q}</div>
          {!sh.r && !sh.err && <div class="say"><FirmaGuida /><p class="mu">Ci penso…</p></div>}
          {sh.err && <div class="avv"><span class="ic"><GI.warn /></span><div>{sh.err}</div></div>}
          {sh.r && <div class="say"><FirmaGuida /><p>{sh.r.risposta}</p></div>}</div>
          <div class="row2" style="margin-top:14px">{sh.r?.azione && <button class="db as" onClick={() => azioneGuida(sh.r!)}>{sh.r.bottone ?? 'Vai'}</button>}<button class="db ln" onClick={() => setSh(null)}>{sh.r?.azione ? 'Lascia così' : 'Ok'}</button></div></>}
        {sh.k === 'turno' && <VistaTurno ruolo="guida" t={tg} anteprima={(ops, q) => { const a = anteprimaPiano(ctx, ops, q, data); return a && prova ? { ...a, conferma: async () => { toast('Solo prova: il piano non cambia'); } } : a; }} onCriterio={(c) => annotaCriterio(ctx, c)} />}
        {sh.k === 'idea' && <><div class="himg"><Foto nome={sh.l.nome} fotoId={sh.l.foto?.id} /></div><h3>{sh.l.nome}</h3><div class="mu" style="font-size:14px">{sh.min} min a piedi da qui · {durataTesto(sh.l.durata)} · {sh.l.nota ?? ''}</div>
          <div class="row2"><button class="db as" onClick={() => { const dopo = calc ? ultimaVoce(calc, t) : undefined; const i = dopo ? g!.voci.findIndex((x) => x.id === dopo.voce.id) + 1 : 0; const nv = [...g!.voci]; nv.splice(i, 0, { id: Math.random().toString(36).slice(2, 10), luogoId: sh.l.id, durata: sh.l.durata }); proponi(nv, `Aggiungere ${sh.l.nome} adesso?`, `${sh.l.nome} aggiunto a oggi`); }}>Aggiungilo adesso</button><button class="db ln" onClick={() => setSh(null)}>Chiudi</button></div></>}
      </Foglio>}
      {piena && <MappaPiena ctx={ctx} calc={calc} piena={piena} io={io} t={t} nomeR={nomeR} data={data} chiudi={() => setPiena(null)} />}
    </div>
  );
}

// ---------- gli stati della giornata ----------
function Stato(p: { ctx: CtxPrepara; calc: Calcolo; stato: StatoGiornata; t: number; data: string; g: Giorno; nomeR: (r: RigaV) => string; meteoG?: { min: number; max: number; sintesi: string; pioggia: number[] }; setSh: (s: Sh) => void; setPiena: (x: RigaS | 'giorno') => void; salta: (r: RigaV) => void; io: Punto; perc: Map<string, PercorsiNoti>; tram?: number }) {
  const { ctx, calc, stato, t, nomeR, setSh } = p;
  const r = stato.riga;
  const poi = (dopo: number, lbl = 'Poi') => {
    const n = prossimaVoce(calc, dopo);
    if (!n) return null;
    const s = spostVerso(calc, n);
    return <>
      <div class="sec"><h3>{lbl}</h3>{s && <span class="num">partenza alle {hm(s.ora)}</span>}</div>
      <button class="poi" onClick={() => setSh({ k: 'luogo', r: n })}><Foto nome={nomeR(n)} fotoId={n.luogo?.foto?.id} /><div class="c"><div class="d num">{hm(n.ora)} · {durataTesto(n.fine - n.ora)}{n.voce.bloccata !== undefined ? ' · orario fisso' : ''}</div><div class="t">{nomeR(n)}</div>{s && <div class="lg"><TrattoTesto s={s} /></div>}</div></button>
      <div class="row2"><button class="db ln sm" onClick={() => p.setPiena(s ?? 'giorno')}><GI.map />Indicazioni</button><button class="db ln sm" onClick={() => p.salta(n)}>Saltiamolo</button></div>
    </>;
  };
  if (stato.tipo === 'prima') {
    const p0 = calc.righe.find((x): x is RigaV => x.t === 'voce')!;
    const m = p.meteoG;
    const fisso = p0.voce.bloccata !== undefined;
    return <>
      <div class="dora"><span class="dot" />Buongiorno · {giornoNome(p.data)}</div>
      <div class="dstato">Si parte tra {durataLunga(calc.righe[0].ora - t)}<small>Uscite alle {hm(calc.righe[0].ora)} per essere {alA(nomeR(p0))} {fisso ? `alle ${hm(p0.ora - ANTICIPO)}, un quarto d'ora prima della visita` : `alle ${hm(p0.ora)}`}.</small></div>
      <div class="say" style="margin-top:14px"><FirmaGuida /><p>{briefing(calc, m, nomeR, p.tram)}</p></div>
      {poi(t, 'La prima tappa')}
    </>;
  }
  if ((stato.tipo === 'voce' || stato.tipo === 'attesa') && r?.t === 'voce') {
    const pr = Math.max(0, Math.min(100, Math.round(((t - r.ora) / (r.fine - r.ora)) * 100)));
    const entra = stato.tipo === 'attesa';
    return <>
      <div class="dora"><span class="dot" />{entra ? 'Siete arrivati' : 'Siete qui'}</div>
      <div class="hero"><Foto nome={nomeR(r)} fotoId={r.luogo?.foto?.id} /><div class="sh" /><div class="cap"><b>{nomeR(r)}</b><span class="num">{entra ? `si entra alle ${hm(r.ora)} · tra ${r.ora - t} min` : `fino alle ${hm(r.fine)} circa · restano ${r.fine - t} min`}</span>{!entra && <div class="prog"><i style={{ width: `${pr}%` }} /></div>}</div></div>
      <div class="row2">{r.luogo && <button class="db as" onClick={() => setSh({ k: 'racconto', l: r.luogo! })}>Racconto della Guida</button>}{!entra && <button class="db ln" onClick={() => setSh({ k: 'resta', r })}>Restiamo di più</button>}</div>
      {poi(t)}
    </>;
  }
  if ((stato.tipo === 'spost' || stato.tipo === 'rientro') && r?.t === 'spost') {
    const arrivo = r.ora + r.s.minuti;
    const verso = stato.tipo === 'rientro' ? 'casa' : r.verso;
    const dest = calc.righe[calc.righe.indexOf(r) + 1];
    const partito = t >= r.ora;
    return <>
      <div class="dora"><span class="dot" />{stato.tipo === 'rientro' ? 'Rientro' : partito ? 'In viaggio' : `Si parte alle ${hm(r.ora)}`}</div>
      <div class="dstato">Verso {verso}<small>Arrivo alle {hm(arrivo)} · {r.s.modo === 'mezzi' ? (r.s.linee?.length ? `con ${r.s.linee.map((l) => l.nome).join(' e ')}` : 'con i mezzi') : 'a piedi'}{r.s.fonte === 'stima' ? ' · tempo stimato' : ''}</small></div>
      <button class="mapbox" onClick={() => p.setPiena(r)} aria-label="Mappa a schermo intero">
        <Mappa punti={puntiTratto(p.io, r, stato.tipo === 'rientro')} tratti={[trattoDi(p.io, r)]} etichetta={`Percorso verso ${verso}`} altezza="240px" />
        <span class="copri" /><span class="eta num">{partito ? `mancano ${Math.max(1, arrivo - t)} min` : `partenza tra ${r.ora - t} min`}</span><span class="apri"><GI.map />A schermo intero</span>
      </button>
      <Passi s={r} t={t} verso={verso} />
      {dest?.t === 'voce' && <><div class="sec"><h3>Arrivati</h3></div><button class="poi" onClick={() => setSh({ k: 'luogo', r: dest })}><Foto nome={nomeR(dest)} fotoId={dest.luogo?.foto?.id} /><div class="c"><div class="d">{dest.voce.bloccata !== undefined ? `orario fisso alle ${hm(dest.ora)}` : `dalle ${hm(dest.ora)}`}{dest.luogo?.zona ? ` · ${dest.luogo.zona}` : ''}</div><div class="t">{nomeR(dest)}</div></div></button></>}
    </>;
  }
  if (stato.tipo === 'pasto' && r?.t === 'pasto') {
    const pranzo = r.tipo === 'pranzo';
    const vicino = ultimaVoce(calc, t);
    return <>
      <div class="dora"><span class="dot" />{pranzo ? 'Pausa pranzo' : 'Cena'}</div>
      <div class="dstato">{pranzo ? (r.veloce ? 'Pranzo veloce' : 'Pranzo libero') : 'Cena libera'}<small>Fino alle {hm(r.fine)}.{vicino ? ` Siete vicino ${alA(nomeR(vicino))}.` : ''}</small></div>
      <button class="db as full" style="margin-top:14px" onClick={() => setSh({ k: 'cerca', tipo: r.tipo })}><GI.srch />Cerca dove mangiare qui vicino</button>
      <div class="say" style="margin-top:12px"><FirmaGuida /><p>{pranzo ? 'Per mangiare ungherese vero conviene un\'étkezde: piatti di casa, pochi turisti, si paga poco. Con Cerca vi mostro quelle aperte qui vicino.' : 'In centro trovate posti aperti fino a tardi; il venerdì e il sabato conviene prenotare.'}</p></div>
      {poi(t)}
    </>;
  }
  if (stato.tipo === 'libero' && r?.t === 'libero') {
    const fine = r.ora + r.minuti;
    const oggi = new Set(p.g.voci.map((x) => x.luogoId));
    const idee = ctx.luoghi.filter((l) => l.stato === 'parco' && !oggi.has(l.id) && !l.fisso).map((l) => ({ l, min: Math.max(2, Math.round((distanzaKm(p.io, l) * 1.3 / 4.5) * 60)) }))
      .filter((x) => x.min <= 20 && x.l.durata <= fine - t).sort((a, b) => a.min - b.min).slice(0, 1);
    const casa = Math.max(2, Math.round((distanzaKm(p.io, ctx.alloggio) * 1.3 / 4.5) * 60));
    return <>
      <div class="dora"><span class="dot" />Tempo libero</div>
      <div class="dstato">Liberi fino alle {hm(fine)}<small>{durata(fine - t)} senza programmi. Qualche idea qui vicino, se vi va.</small></div>
      <div class="didee">
        {idee.map((x) => <button class="didea" onClick={() => setSh({ k: 'idea', l: x.l, min: x.min })}><span class="ic"><GI.pin /></span><span><b>{x.l.nome}</b><small>{x.min} min a piedi · dal vostro parco</small></span></button>)}
        <a class="didea" href="#/cerca"><span class="ic"><GI.caffe /></span><span><b>Un caffè o un dolce</b><small>con Cerca, aperti adesso qui vicino</small></span></a>
        <button class="didea" onClick={() => toast(`Alloggio a circa ${casa} minuti a piedi`)}><span class="ic"><GI.ca /></span><span><b>Riposo in alloggio</b><small>{casa} min a piedi, poi si riparte</small></span></button>
      </div>
      {poi(t)}
    </>;
  }
  // sera: giornata finita, il briefing di domani
  const tutte = calc.righe.filter((x) => x.t === 'voce').length;
  return <>
    <div class="dora"><span class="dot" />Buonanotte</div>
    <div class="dstato">Giornata finita<small>{tutte === 1 ? 'Una tappa su una' : `${numero(tutte).replace(/^./, (c) => c.toUpperCase())} tappe su ${numero(tutte)}`}. Ecco cosa vi aspetta domani.</small></div>
    <Domani ctx={ctx} data={sposta(p.data, 1)} />
  </>;
}

const durataLunga = (m: number) => (m < 60 ? `${Math.max(1, m)} ${m === 1 ? 'minuto' : 'minuti'}` : durata(m));
const numero = (n: number) => ['zero', 'una', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci'][n] ?? String(n);
const alA = (nome: string) => (/^(Parlamento|Mercato|Museo|Castello|Bastione|Ponte|Teatro)/.test(nome) ? `al ${nome}` : /^(Opera|Isola|Basilica|Grande|Chiesa|Casa|Cittadella|Piazza|Crociera|Funicolare|Pasticceria|Sinagoga)/.test(nome) ? `alla ${nome}` : /^(Terme|Scarpe)/.test(nome) ? `alle ${nome}` : `a ${nome}`);

/** Il messaggio del mattino: calcolato dal codice (meteo, orari fissi, sera), non dall'AI. */
function briefing(calc: Calcolo, m: { min: number; max: number; sintesi: string; pioggia: number[] } | undefined, nomeR: (r: RigaV) => string, tram?: number): string {
  const out: string[] = [];
  if (m) out.push(`Oggi ${SINTESI[m.sintesi]}, da ${m.min} a ${m.max} gradi.${m.pioggia.length ? ` Pioggia probabile dalle ${m.pioggia[0]}: ombrello.` : m.max <= 4 ? ' Fa freddo: guanti e cappello.' : ''}`);
  const fisse = calc.righe.filter((r): r is RigaV => r.t === 'voce' && r.voce.bloccata !== undefined);
  const elenco = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}` : xs[0]);
  if (fisse.length) out.push(`${fisse.length === 1 ? 'Un orario fisso' : `${numero(fisse.length).replace(/^./, (c) => c.toUpperCase())} orari fissi`} oggi: ${elenco(fisse.map((r) => `${nomeR(r)} alle ${hm(r.ora)}`))}.`);
  const sera = calc.righe.filter((r): r is RigaV => r.t === 'voce' && tram !== undefined && r.ora >= tram && r.voce.bloccata === undefined);
  if (sera.length) out.push(`Dopo il tramonto: ${elenco(sera.map(nomeR))}.`);
  if (calc.rientro) out.push(`Rientro previsto alle ${hm(calc.rientro)}.`);
  return out.join(' ');
}

function TrattoTesto(p: { s: RigaS }) {
  const s = p.s.s;
  if (s.modo === 'mezzi') return <>{s.linee?.length ? s.linee.map((l) => <LineaTag l={l} />) : <GI.mz />}<span><b>{s.linee?.at(-1)?.fermata ? `fino a ${s.linee.at(-1)!.fermata}` : 'con i mezzi'}</b> · {s.minuti} min</span></>;
  return <><GI.wk /><span>{s.minuti} min a piedi</span></>;
}

/** Le indicazioni passo per passo: con Google le linee vere, senza una stima dichiarata. */
function Passi(p: { s: RigaS; t: number; verso: string }) {
  const s = p.s.s;
  const passi: { ic: ComponentChildren; a: string; b: string }[] = [];
  if (s.modo === 'piedi') passi.push({ ic: <GI.wk />, a: `A piedi verso ${p.verso}`, b: `${s.minuti} min${s.fonte === 'stima' ? ' · stima in linea retta' : ''}` });
  else if (s.linee?.length) {
    passi.push({ ic: <GI.wk />, a: 'A piedi fino alla fermata', b: 'segui la linea sulla mappa' });
    s.linee.forEach((l) => passi.push({ ic: <LineaTag l={l} />, a: `${l.nome}${l.fermata ? ` fino a ${l.fermata}` : ''}`, b: 'scendete lì' }));
  } else {
    passi.push({ ic: <GI.wk />, a: 'A piedi fino alla fermata più vicina', b: 'pochi minuti' });
    passi.push({ ic: <GI.mz />, a: 'Metro, tram o bus', b: `circa ${s.minuti} min in tutto · linea da verificare (senza Google)` });
  }
  passi.push({ ic: <GI.pin />, a: `Arrivo ${p.verso === 'casa' ? 'in alloggio' : `a ${p.verso}`}`, b: `alle ${hm(p.s.ora + s.minuti)}` });
  const quota = p.t >= p.s.ora ? Math.min(passi.length - 1, Math.floor(((p.t - p.s.ora) / Math.max(1, s.minuti)) * passi.length)) : -1;
  return <div class="dpassi">{passi.map((x, i) => <div class={`passo ${i === quota ? 'now' : ''}`}><span class="ic">{x.ic}</span><div>{x.a}<small>{x.b}</small></div></div>)}</div>;
}

function posizione(calc: Calcolo | null, st: StatoGiornata, t: number, casa: Punto): Punto {
  if (!calc || !st.riga) return casa;
  const r = st.riga;
  if (r.t === 'voce' && r.luogo) return r.luogo;
  if (r.t === 'spost') { const f = Math.max(0, Math.min(1, (t - r.ora) / Math.max(1, r.s.minuti))); return { lat: r.da.lat + (r.a.lat - r.da.lat) * f, lng: r.da.lng + (r.a.lng - r.da.lng) * f }; }
  return ultimaVoce(calc, t)?.luogo ?? casa;
}
const coloreGuida = () => (typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue('--guida').trim() : '') || '#0E7C6B';
function puntiTratto(io: Punto, r: RigaS, casa: boolean): Segnaposto[] {
  return [{ ...r.a, testo: '↓', casa, colore: casa ? undefined : coloreGuida(), titolo: 'Destinazione' }, { ...io, testo: '•', colore: '#2F62F5', titolo: 'Voi' }];
}
const trattoDi = (io: Punto, r: RigaS): Tratto => ({ da: [io.lat, io.lng], a: [r.a.lat, r.a.lng], modo: r.s.modo, poly: r.s.poly, colore: coloreGuida() });

function Oggi(p: { calc: Calcolo; t: number; nomeR: (r: RigaV) => string; apri: (r: RigaV) => void }) {
  const L = p.calc.righe.filter((r) => r.t === 'voce' || r.t === 'pasto' || r.t === 'casa');
  return <div class="oggi">{L.map((r, i) => {
    const fine = r.t === 'casa' ? r.ora + 1 : fineRiga(r);
    const st = p.t >= fine ? 'fatto' : p.t >= r.ora ? 'ora' : '';
    const n = r.t === 'voce' ? p.nomeR(r) : r.t === 'pasto' ? (r.tipo === 'pranzo' ? 'Pranzo libero' : 'Cena libera') : i === 0 ? 'Partenza dall\'alloggio' : 'Rientro in alloggio';
    const Tag = r.t === 'voce' ? 'button' : 'div';
    return <Tag class={`og ${st}`} onClick={r.t === 'voce' ? () => p.apri(r) : undefined}><span class="h num">{hm(r.ora)}</span><span class="b" /><span>{n}{st === 'ora' && <small>adesso</small>}</span></Tag>;
  })}</div>;
}

function MeteoOre(p: { ore: { ora: number; t: number; p: number; c: number }[]; t: number; tram?: number }) {
  const h = Math.floor(p.t / 60);
  const ore = p.ore.filter((o) => o.ora >= Math.max(7, h) && o.ora <= 23).slice(0, 10);
  if (!ore.length) return null;
  return <>
    <div class="sec"><h3>Meteo ora per ora</h3><span>Open-Meteo</span></div>
    <div class="ore" role="list" aria-label="Meteo ora per ora">{ore.map((o) => { const I = iconaMeteo(o.c, p.tram !== undefined && o.ora * 60 >= p.tram); return <div role="listitem" class={o.ora === h ? 'on' : ''}><span class="num">{o.ora === h ? 'ora' : `${o.ora}`}</span><I /><b class="num">{o.t}°</b>{o.p >= 30 ? <span class="pp2 num">{o.p}%</span> : <span class="pp2" aria-hidden="true">&nbsp;</span>}</div>; })}</div>
  </>;
}

/** La sera: il giorno dopo in breve, come nel prototipo (copertina e tre righe). */
function Domani(p: { ctx: CtxPrepara; data: string }) {
  const { ctx } = p;
  const i = ctx.piano?.giorni.findIndex((x) => x.data === p.data) ?? -1;
  const g = i >= 0 ? ctx.piano!.giorni[i] : undefined;
  if (p.data > ctx.v.al || !g) {
    const rit = catena(ctx.v, ctx.dest, ctx.dati.prenotazioni, ctx.dati.tratte).filter((x) => x.verso === 'ritorno').sort((a, b) => a.partenza.localeCompare(b.partenza))[0];
    return <><div class="sec"><h3>Domani</h3><span>{giornoNome(p.data)}</span></div>
      <div class="brief"><div><span><GI.ca /></span><span>{rit ? <>Si torna a casa: <b>{rit.da} › {rit.a}</b> alle <b class="num">{oraIn(new Date(rit.partenza), rit.fusi?.[0] ?? ctx.dest.fuso)}</b>.</> : 'Nessun piano per domani.'}</span></div>
        <div><span><GI.doc /></span><span>Documenti e carte d'imbarco sono in Strumenti, anche senza rete.</span></div></div></>;
  }
  const c = conAnticipo(calcolaGiorno(g.voci, ctx.contesto(g.data)));
  const m = ctx.meteo?.giorni.find((x) => x.data === g.data);
  const l = g.voci.map((x) => (x.luogoId ? ctx.mappa[x.luogoId] : undefined)).find((x) => x);
  const primo = c.righe.find((r): r is RigaS => r.t === 'spost');
  const daPrenotare = g.voci.map((x) => (x.luogoId ? ctx.mappa[x.luogoId] : undefined)).filter((x): x is Luogo => !!x && x.prenotare && !x.fisso);
  const fisse = c.righe.filter((r): r is RigaV => r.t === 'voce' && r.voce.bloccata !== undefined);
  const lasciate = ctx.finestre[g.data]?.a;
  return <>
    <div class="sec"><h3>Domani</h3><span>{giornoNome(g.data)}</span></div>
    <a class="dom" href={`#/prepara/giorno/${g.data}`}>{l ? <Foto nome={l.nome} fotoId={l.foto?.id} /> : <div class="ph" style={{ background: `var(--g${(i % 6) + 1}, #2F62F5)` }} />}<div class="sh" /><div class="band" style={{ background: `var(--g${(i % 6) + 1}, #2F62F5)` }} />
      <div class="tx"><span>Giorno {i + 1}{m ? ` · ${m.max}°` : ''}{m?.pioggia.length ? ` · pioggia dalle ${m.pioggia[0]}` : ''}</span><b>{g.titolo}</b></div></a>
    <div class="brief">
      {c.righe[0] && g.voci.length > 0 && <div><span><GI.ca /></span><span>Si parte alle <b class="num">{hm(c.righe[0].ora)}</b>{primo ? (primo.s.modo === 'mezzi' ? <>, con {primo.s.linee?.length ? primo.s.linee.map((x) => x.nome).join(' e ') : 'i mezzi'} verso {primo.verso}.</> : <>, a piedi verso {primo.verso}.</>) : '.'}</span></div>}
      {fisse.map((r) => <div><span><GI.cal /></span><span>{nomeVoce(r.voce, ctx.mappa)} alle <b class="num">{hm(r.ora)}</b>: orario fisso, arrivate un quarto d'ora prima.</span></div>)}
      {m?.pioggia.length ? <div><span><GI.warn /></span><span>Pioggia dalle {m.pioggia[0]}: ombrello.</span></div> : null}
      {daPrenotare.slice(0, 1).map((x) => <div><span><GI.doc /></span><span>{x.nome} va prenotato: vi conviene farlo stasera.</span></div>)}
      {lasciate !== undefined && <div><span><GI.warn /></span><span>Lasciate l'alloggio alle <b class="num">{hm(lasciate)}</b> per tornare a casa.</span></div>}
    </div>
  </>;
}

// ---------- il giorno di viaggio: la catena della logistica ----------
const NOME_MEZZO: Record<string, string> = { treno: 'In treno', aereo: 'In volo', bus: 'In bus', taxi: 'In taxi', transfer: 'In transfer', auto: 'In auto', metro: 'In metro', tram: 'In tram', piedi: 'A piedi' };
const titoloT = (x: Tratta) => (x.mezzo === 'aereo' ? `Volo ${scalo(x.da)?.citta ?? nomePosto(x.da)} → ${scalo(x.a)?.citta ?? nomePosto(x.a)}` : `${NOME_MEZZO[x.mezzo]?.replace(/^In /, '').replace(/^./, (c) => c.toUpperCase()) ?? 'Tratta'} ${nomePosto(x.da)} → ${nomePosto(x.a)}`);
function avvisiTransito(tr: Tratta[]) {
  const out: { tipo: 'warn' | 'info'; titolo: string; testo: string }[] = [];
  controllaCatena(tr).slice(0, 1).forEach((x) => out.push({ tipo: 'warn', titolo: 'Margine stretto', testo: x.testo }));
  if (tr.some((x) => x.mezzo === 'aereo')) out.push({ tipo: 'info', titolo: 'Carte d\'imbarco', testo: 'Sono nei Documenti e si aprono anche senza rete. In aeroporto almeno 2 ore prima del volo.' });
  return out.slice(0, 2);
}
function Transito(p: { tratte: Tratta[]; adesso: Date; fuso: string; ritorno: boolean; v: CtxPrepara['v']; ctx: CtxPrepara }) {
  const c = [...p.tratte].sort((a, b) => a.partenza.localeCompare(b.partenza));
  const s = statoTransito(c, p.adesso)!;
  const fz = (x: Tratta, i: 0 | 1) => x.fusi?.[i] ?? p.fuso;
  const ora = (x: Tratta, k: 'partenza' | 'arrivo') => oraIn(new Date(x[k]), fz(x, k === 'partenza' ? 0 : 1));
  const volo = c.find((x) => x.mezzo === 'aereo' && new Date(x.arrivo) > p.adesso);
  let tit: string, sub: string;
  if (s.tipo === 'prima') { tit = `Si parte tra ${durata(s.tra)}`; sub = `${titoloT(s.prossima)} alle ${ora(s.prossima, 'partenza')}.`; }
  else if (s.tipo === 'in') { tit = `${NOME_MEZZO[s.tratta.mezzo] ?? 'In viaggio'} verso ${nomePosto(s.tratta.a)}`; sub = `Arrivo alle ${ora(s.tratta, 'arrivo')} · mancano ${durata(s.mancano)}.`; }
  else if (s.tipo === 'attesa') { tit = s.prossima.mezzo === 'aereo' ? `All'${nomePosto(s.prossima.da).replace(/^Aeroporto/, 'aeroporto')}` : `A ${nomePosto(s.dopo.a)}`; sub = `${titoloT(s.prossima)} alle ${ora(s.prossima, 'partenza')}, tra ${durata(s.tra)}.`; }
  else { tit = p.ritorno ? 'Siete a casa' : 'Arrivati'; sub = p.ritorno ? 'Bentornati.' : 'Benvenuti: da qui comincia la giornata.'; }
  return <>
    <div class="dora"><span class="dot" />Giorno di viaggio · {p.ritorno ? 'ritorno' : 'andata'}</div>
    <div class="dstato">{tit}<small>{sub}</small></div>
    {volo && <a class="db as full" style="margin-top:14px" href="#/strumenti/documenti"><GI.doc />Apri le carte d'imbarco</a>}
    <div class="sec"><h3>{p.ritorno ? 'Il ritorno' : 'La catena di oggi'}</h3><span>{c.filter((x) => new Date(x.arrivo) <= p.adesso).length} di {c.length} fatte</span></div>
    <div class="oggi">
      {c.map((x) => {
        const st = new Date(x.arrivo) <= p.adesso ? 'fatto' : new Date(x.partenza) <= p.adesso ? 'ora' : '';
        const I = iconaMezzo(x.mezzo);
        return <div class={`og ${st}`}><span class="h num">{ora(x, 'partenza')}</span><span class="b" /><span><span class="ico"><I /></span>{titoloT(x)}{st === 'ora' ? <small>adesso</small> : <small>arrivo {ora(x, 'arrivo')}{x.note ? ` · ${x.note}` : ''}</small>}</span></div>;
      })}
      <div class={`og ${s.tipo === 'arrivati' ? 'fatto' : ''}`}><span class="h num">{ora(c[c.length - 1], 'arrivo')}</span><span class="b" /><span><span class="ico">{p.ritorno ? <GI.ca /> : <GI.ca />}</span>{p.ritorno ? 'Casa' : (p.v.alloggio?.nome ?? 'Alloggio')}<small>{p.ritorno ? 'fine del viaggio' : 'check-in'}</small></span></div>
    </div>
  </>;
}

// ---------- fogli ----------
function Foglio(p: { chiudi: () => void; children: ComponentChildren }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') p.chiudi(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return <><div class="vel" onClick={p.chiudi} /><div class="sheet" role="dialog" aria-modal="true">{p.children}</div></>;
}

function FoglioLuogo(p: { r: RigaV; nomeR: (r: RigaV) => string; apriRacconto: (l: Luogo) => void; indicazioni: () => void; chiudi: () => void }) {
  const l = p.r.luogo;
  return <>
    <div class="himg"><Foto nome={p.nomeR(p.r)} fotoId={l?.foto?.id} /></div>
    <h3>{p.nomeR(p.r)}</h3>
    <div class="mu num" style="font-size:14px">{hm(p.r.ora)} · {durataTesto(p.r.fine - p.r.ora)}{p.r.voce.bloccata !== undefined ? ' · orario fisso' : ''}{l?.zona ? ` · ${l.zona}` : ''}</div>
    {l?.nota && <p style="font-size:15px;margin-top:8px">{l.nota}</p>}
    <div class="row2">{l && <button class="db as" onClick={() => p.apriRacconto(l)}>Racconto della Guida</button>}<button class="db ln" onClick={p.indicazioni}><GI.map />Indicazioni</button></div>
    <button class="db gh full" style="margin-top:6px" onClick={p.chiudi}>Chiudi</button>
  </>;
}

function FoglioRacconto(p: { l: Luogo; imp: Impostazioni; citta: string; chiudi: () => void }) {
  const [r, setR] = useState<(Racconto & { quando: string }) | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    chiediRacconto({ chiave: p.imp.chiave ?? '', livello: p.imp.livello, citta: p.citta, luogoId: p.l.id, nome: p.l.nome, nota: p.l.nota })
      .then((x) => vivo && setR(x)).catch((e) => vivo && setErr(e instanceof ErroreAI ? e.message : 'La Guida non ha risposto. Riprovate tra poco.'));
    return () => { vivo = false; };
  }, [p.l.id]);
  return <>
    <div class="himg"><Foto nome={p.l.nome} fotoId={p.l.foto?.id} /></div>
    <FirmaGuida t="Guida · racconto" /><h3 style="margin-top:6px">{p.l.nome}</h3>
    {!r && !err && <p class="attesa" role="status">La Guida sta preparando il racconto…</p>}
    {err && <div class="avv"><span class="ic"><GI.warn /></span><div>{err}</div></div>}
    {r && <><div class="dfatti">{r.fatti.map((f) => <div class="dfatto"><b>{f.titolo}</b>{f.testo}</div>)}</div>
      <div class="dfonte">{r.fonti.length ? <>Fonti: {r.fonti.map((f, i) => <>{i ? ', ' : ''}<a href={f.url} target="_blank" rel="noopener">{f.titolo}</a></>)} · </> : 'Senza fonti: prendetelo con cautela · '}letto il {new Date(r.quando).toLocaleDateString('it-IT')}. Resta sul telefono anche senza rete.</div></>}
    <button class="db ln full" style="margin-top:14px" onClick={p.chiudi}>Chiudi</button>
  </>;
}

/** `prova`: giorno/ora scelti col selettore. Si vede cosa cambierebbe, ma il piano vero non si tocca. */
function FoglioCambia(p: { s: Extract<Sh, { k: 'cambia' }>; prova?: boolean; applica: () => void; chiudi: () => void }) {
  const { c } = p.s;
  if (!c.righe.length && !c.nuoviAvvisi.length) return <><h3>Non cambia niente</h3><button class="db ln full" style="margin-top:14px" onClick={p.chiudi}>Chiudi</button></>;
  return <div role="region" aria-label="Cosa cambia">
    <FirmaGuida /><h3 style="margin-top:8px">{p.s.tit}</h3>
    <div class="mu" style="font-size:14px">Ecco cosa cambia nel resto della giornata{c.nuoviAvvisi.length ? ', e una cosa da sapere' : ''}.</div>
    <div class="diff">
      {c.righe.map((r) => <div class="dr"><span class="g">oggi</span><div>
        {r.tipo === 'tolta' ? <><s>{r.prima !== undefined ? hm(r.prima) : ''} {r.nome}</s><div class="okk">{/Pranzo|Cena/.test(r.nome) ? 'non serve più' : 'torna nel parco'}</div></>
          : r.tipo === 'aggiunta' ? <><div class="nv">{r.dopo !== undefined ? hm(r.dopo) : ''} {r.nome}</div><div class="okk">aggiunto</div></>
          : (r.tipo === 'ora' || r.tipo === 'rientro') && r.prima !== undefined && r.dopo !== undefined ? <><s>{hm(r.prima)} {r.nome}</s><div class="nv">{hm(r.dopo)} {r.nome}</div></>
          : <><div class="nv">{r.nome}</div><div class="mu" style="font-size:13px">{r.testo}</div></>}
      </div></div>)}
      {c.nuoviAvvisi.map((a) => <div class="dr"><span class="g" style="color:var(--warn)">Nota</span><div class="w">{a.testo}</div></div>)}
      {c.avvisiRisolti.map((a) => <div class="dr"><span class="g" style="color:var(--ok)">Risolto</span><div class="okk">{a.testo}</div></div>)}
    </div>
    {p.prova ? <div class="row2" style="margin-top:14px"><button class="db tx" onClick={p.chiudi}>Solo prova: il piano non cambia</button></div>
      : <div class="row2" style="margin-top:14px"><button class="db tx" onClick={p.applica}>Conferma</button><button class="db ln" onClick={p.chiudi}>Annulla</button></div>}
  </div>;
}

function MappaPiena(p: { ctx: CtxPrepara; calc: Calcolo | null; piena: RigaS | 'giorno'; io: Punto; t: number; nomeR: (r: RigaV) => string; data: string; chiudi: () => void }) {
  const col = coloreGuida();
  if (p.piena === 'giorno' || !p.calc) {
    const voci = p.calc?.righe.filter((r): r is RigaV => r.t === 'voce' && !!r.luogo) ?? [];
    const punti: Segnaposto[] = [{ ...p.ctx.alloggio, testo: 'casa', casa: true, titolo: 'Alloggio' }, ...voci.map((r, i) => ({ lat: r.luogo!.lat, lng: r.luogo!.lng, testo: String(i + 1), colore: col, titolo: p.nomeR(r) }))];
    const tratti: Tratto[] = (p.calc?.righe.filter((r): r is RigaS => r.t === 'spost') ?? []).map((r) => ({ da: [r.da.lat, r.da.lng], a: [r.a.lat, r.a.lng], modo: r.s.modo, poly: r.s.poly, colore: col }));
    return <div class="mfull2"><Mappa punti={punti} tratti={tratti} interattiva etichetta="Mappa del giorno" altezza="100%" />
      <div class="bar"><button class="ib" aria-label="Chiudi" onClick={p.chiudi}><GI.x /></button><span class="t">Oggi, {giornoNome(p.data)}</span></div></div>;
  }
  const r = p.piena;
  const casa = p.calc.righe[p.calc.righe.indexOf(r) + 1]?.t === 'casa';
  const verso = casa ? 'casa' : r.verso;
  return <div class="mfull2"><Mappa punti={puntiTratto(p.io, r, casa)} tratti={[trattoDi(p.io, r)]} interattiva etichetta={`Percorso verso ${verso}`} altezza="100%" />
    <div class="bar"><button class="ib" aria-label="Chiudi" onClick={p.chiudi}><GI.x /></button><span class="t">Verso {verso}</span></div>
    <div class="pan"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px"><b style="font-size:20px;letter-spacing:-.02em">{r.s.minuti} min {r.s.modo === 'mezzi' ? (r.s.linee?.length ? `con ${r.s.linee.map((l) => l.nome).join(' e ')}` : 'con i mezzi') : 'a piedi'}</b><span class="mu num">arrivo {hm(Math.max(p.t, r.ora) + r.s.minuti)}</span></div>
      <Passi s={r} t={p.t} verso={verso} />
      <div class="mu" style="font-size:12px;margin-top:8px">{r.s.fonte === 'google' ? 'Percorso di Google.' : 'Tracciato in linea retta e tempo stimato: con la chiave di Google, percorso e linee vere.'}</div></div></div>;
}

/** La barra della Guida, sempre in fondo: testo libero. */
function Barra(p: { onInvia: (t: string) => void }) {
  const [t, setT] = useState('');
  return <div class="foot"><form class="comp" onSubmit={(e) => { e.preventDefault(); const x = t.trim(); if (!x) return; setT(''); p.onInvia(x); }}>
    <span class="ci" aria-hidden="true"><Icone.guida /></span>
    <input aria-label="Chiedete alla Guida" placeholder="Chiedete alla Guida…" value={t} autocomplete="off" enterkeyhint="send" onInput={(e) => setT((e.target as HTMLInputElement).value)} />
    <button type="submit" aria-label="Invia" disabled={!t.trim()}><GI.send /></button>
  </form></div>;
}

/** Selettore d'ora di prova: SOLO in anteprima / Claude simulato, per provare la giornata prima di partire. */
export function Selettore(p: { v: CtxPrepara['v']; ctx: CtxPrepara; data: string; t: number; prova: boolean }) {
  const giorni: string[] = [];
  for (let d = p.v.dal; d <= p.v.al; d = sposta(d, 1)) giorni.push(d);
  const g = p.ctx.piano?.giorni.find((x) => x.data === p.data);
  const ms = g ? momenti(conAnticipo(calcolaGiorno(g.voci, p.ctx.contesto(p.data))), (r) => nomeVoce(r.voce, p.ctx.mappa).replace(/ (di Santo Stefano|ungherese|di Stato ungherese|sul Danubio)$/, '')) : [];
  // nei giorni di viaggio: un momento a metà di ogni tratta e uno in ogni attesa lunga (es. in aeroporto)
  const tr = catena(p.v, p.ctx.dest, p.ctx.dati.prenotazioni, p.ctx.dati.tratte).filter((x) => (p.data === p.v.dal && x.verso === 'andata') || (p.data === p.v.al && x.verso === 'ritorno')).sort((a, b) => a.partenza.localeCompare(b.partenza));
  const mm = (iso: string) => minutiIn(new Date(iso), p.ctx.dest.fuso);
  tr.forEach((x, i) => {
    ms.push({ t: Math.round((mm(x.partenza) + mm(x.arrivo)) / 2), n: `${NOME_MEZZO[x.mezzo] ?? 'In viaggio'} verso ${nomePosto(x.a).split(' ')[0]}` });
    const nx = tr[i + 1];
    if (nx && mm(nx.partenza) - mm(x.arrivo) >= 30) ms.push({ t: mm(x.arrivo) + 15, n: `A ${nomePosto(x.a)}` });
  });
  if (tr.length && p.data === p.v.dal) ms.unshift({ t: Math.max(0, mm(tr[0].partenza) - 60), n: 'Prima di partire' });
  const hhmm = (m: number) => hm(m).replace(':', '');
  return <Prova riassunto={p.prova ? `${dataLunga(p.data).replace(/ \w+$/, '')}, ${hm(p.t)}` : 'scegli giorno e ora'}><div class="dsim" aria-label="Prova: scegli giorno e ora">
    <div class="h"><span>Prova: scegli giorno e ora · solo in anteprima</span><span class="num">{p.prova ? hm(p.t) : 'ora vera'}</span></div>
    <div class="ch">{p.prova && <a href="#/adesso">Ora vera</a>}{giorni.map((d) => <a class={d === p.data && p.prova ? 'on' : ''} href={`#/adesso/${d}/0830`}>{dataLunga(d).replace(/ \w+$/, '')}</a>)}</div>
    {p.prova && ms.length > 0 && <div class="ch">{ms.sort((a, b) => a.t - b.t).map((m) => <a class={Math.abs(m.t - p.t) < 1 ? 'on' : ''} href={`#/adesso/${p.data}/${hhmm(m.t)}`}><span class="num">{hm(m.t)}</span>&nbsp;· {m.n}</a>)}</div>}
  </div></Prova>;
}
