// Adesso durante il viaggio: uno stato alla volta, calcolato dal codice da ora + piano confermato + posizione.
// Nasce dal markup e dal CSS del prototipo approvato (percorsi/giornata). La Guida parla solo quando glielo chiedete.
import './giornata.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCtx, Foto, useFoto, toast, type CtxPrepara } from './prepara';
import { fotoStatica } from '../ui/foto-luoghi';
import { DaSapere } from './avvisi';
import { Mappa, type Segnaposto, type Tratto } from '../ui/mappa';
import { Icone, iconaMezzo } from '../ui/icone';
import { Prova, Testata, Tasto, Firma, RigaLuogo, Foglio, Vuoto } from '../ui/sistema';
import { calcolaGiorno, cosaCambia, hm, durataTesto, nomeVoce, NOMI_GIORNO, giornoSettimana, type Riga, type Voce, type Giorno, type Cambio, type Luogo, type PercorsiNoti, type Punto, type Linea, type Calcolo } from '../motore/piano';
import { conAnticipo, statoAdesso, prossimaVoce, spostVerso, ultimaVoce, momenti, daSapere, statoTransito, durata, fineRiga, ANTICIPO, CAMBIO_GIORNO, giornoInCorso, type StatoGiornata } from '../motore/giornata';
import { catena, nomePosto } from '../motore/catena';
import { scalo } from '../motore/aeroporti';
import { controllaCatena, type Tratta } from '../motore/logistica';
import { istante, oraIn, sposta, notti } from '../motore/date';
import { SoluzioniMezzi, IndicazioniPiedi } from '../ui/mezzi-pigro';
import { cercaDestinazione, cambiInChiaro, posizioneSulPosto } from '../motore/sul-posto';
import { indicazioniMoovit } from '../motore/link-trasporti';
import { distanzaKm } from '../motore/mappe';
import { albaTramonto } from '../motore/tramonto';
import { temaDa } from '../motore/tema';
import { salvaPiano } from '../dati/db';
import { percorsi as chiediPercorsi, chiavePercorso } from '../servizi/google';
import { simulatoAttivo } from '../ai/simulato';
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

export function FirmaGuida(p: { t?: string }) { return <Firma ruolo="guida" testo={p.t} />; }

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
  const firma = JSON.stringify([voci, ctx?.alloggio, ctx?.mappa, ctx?.piano?.criteri, ctx?.finestre]);
  useEffect(() => {
    if (!ctx || !voci.length) return;
    let vivo = true;
    (async () => {
      const c = calcolaGiorno(voci, ctx.contesto(data));
      const coppie = c.righe.filter((r): r is Extract<Riga, { t: 'spost' }> => r.t === 'spost' && r.da !== posizioneSulPosto(ctx.v.id, data)?.punto).map((r) => ({ a: r.da, b: r.a, ora: r.ora }));
      const mm = new Map<string, PercorsiNoti>();
      if (vivo) setM(new Map(mm));
      const g = ctx.imp.chiaveGoogle;
      const mancano = coppie.filter((x) => !mm.has(chiavePercorso(x.a, x.b)));
      if (!g || !mancano.length || !navigator.onLine) return;
      try {
        for (const x of mancano) {
          if (!vivo) return;
          const aggiornato = calcolaGiorno(voci, ctx.contesto(data, mm));
          const tratto = aggiornato.righe.find(r => r.t === 'spost' && chiavePercorso(r.da, r.a) === chiavePercorso(x.a, x.b));
          mm.set(chiavePercorso(x.a, x.b), await chiediPercorsi(g, x.a, x.b, istante(data, hm(tratto?.ora ?? x.ora), ctx.dest.fuso)));
        }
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
  if (!ctx) return <div class="gd ad"><p class="u-sec" role="status" style="padding:20px">Carico…</p></div>;

  const meteoG = ctx.meteo?.giorni.find((x) => x.data === data);
  const oraMeteo = meteoG?.ore?.find((o) => o.ora === Math.floor(t / 60));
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
    return { assistente: 'guida', citta: ctx!.dest.nome, dove: 'Adesso, durante il viaggio', memoria: `adesso:${data}`, data, ora: hm(t), giorni: ctx!.giorni, cambiReali: cambiInChiaro(g),
      stato: ({ vuoto: 'giornata libera', prima: 'prima di uscire', spost: 'in viaggio verso una tappa', rientro: 'rientro in alloggio', voce: 'a una tappa', attesa: 'in attesa di entrare', pasto: 'pausa per mangiare', libero: 'tempo libero', sera: 'sera, in alloggio' } as const)[stato.tipo],
      qui: qui?.luogo ? { id: qui.voce.id, nome: qui.luogo.nome } : null, tappe,
      meteo: meteoFasce(meteoD as Parameters<typeof meteoFasce>[0]),
      vincoli: calc ? calc.avvisi.map((a) => a.testo).slice(0, 4) : [],
      parco: parcoDi(ctx!, posizioneSulPosto(ctx!.v.id, data)?.punto ?? qui?.luogo ?? (nx?.luogo ?? ctx!.alloggio), data).slice(0, 8), preferenze: preferenzeDi(ctx!) };
  };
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
    corpo = <Titolo occhiello={data > v.al ? 'Bentornati' : 'Prima della partenza'} tit={data > v.al ? 'Viaggio concluso' : 'Il viaggio non è ancora cominciato'}
      frase={data > v.al ? 'Il piano e i documenti restano qui, se vi servono.' : 'Questa pagina si accende il giorno della partenza.'} />;
  } else if (transito) {
    corpo = <Transito tratte={transito} adesso={adessoAss} fuso={fuso} ritorno={transito === ritorno} v={v} ctx={ctx} />;
  } else if (!g) {
    corpo = <Vuoto titolo="Il piano di oggi non c'è ancora" testo="Preparatelo in Prepara: qui vedrete la giornata passo per passo, con gli spostamenti."><a class="u-tasto pri" href="#/prepara">Apri Prepara</a></Vuoto>;
  } else if (stato.tipo === 'vuoto') {
    corpo = <><Titolo occhiello={giornoNome(data)} tit="Giornata libera" frase="Nessuna tappa oggi. Cercate qualcosa qui vicino, o chiedete alla Guida, per esempio «un caffè tranquillo»." />
      <a class="u-tasto pri largo ad-cta" href="#/cerca"><Icone.cerca />Cerca qui vicino</a></>;
  } else {
    corpo = <Stato {...{ ctx, calc: calc!, stato, t, data, g, nomeR, meteoG, setSh, setPiena, salta, io, perc, tram }} />;
  }
  const av = transito ? avvisiTransito(transito) : calc && stato.tipo !== 'sera' ? daSapere(calc, t, { nome: nomeR, pioggia: meteoG?.pioggia, tramonto: tram }) : [];
  const fatti = calc ? calc.righe.filter((r) => r.t === 'voce' && fineRiga(r) <= t).length : 0;
  const totV = calc ? calc.righe.filter((r) => r.t === 'voce').length : 0;
  const gradi = oraMeteo ? oraMeteo.t : meteoG?.max;
  const titoloFoglio = !sh ? '' : sh.k === 'luogo' ? nomeR(sh.r) : sh.k === 'racconto' ? sh.l.nome : sh.k === 'resta' ? 'Quanto tempo in più?' : sh.k === 'cambia' ? sh.tit
    : sh.k === 'cerca' ? (sh.tipo === 'caffe' ? 'Un caffè qui vicino' : sh.tipo === 'pranzo' ? 'Pranzo qui vicino' : 'Cena qui vicino') : sh.k === 'idea' ? sh.l.nome : '';

  return (
    <div class="gd ad">
      <Testata titolo="Adesso" sotto={<>{dataLunga(data)}{data >= v.dal && data <= v.al ? ` · giorno ${nGiorno} di ${tot}` : ''}{gradi !== undefined ? ` · ${Math.round(gradi)}°` : ''}</>}
        azione={<a class="u-icona" href="#/impostazioni" aria-label="Impostazioni"><Icone.impostazioni /></a>} />
      {anteprima && <Selettore v={v} ctx={ctx} data={data} t={t} prova={!!prova} />}
      <div class="u-pagina pg">
        {corpo}
        {!!g?.cambiSulPosto?.length && <div class="detto"><h3>Cambio di programma</h3>{cambiInChiaro(g).map((c) => <p class="u-sec">{c}</p>)}
          {nx?.luogo && <a class="u-tasto sec largo" href={cercaDestinazione(data, nx.luogo.id)}>Indicazioni per {nx.luogo.nome}</a>}
        </div>}
        {g && <a class="u-tasto sec largo" href={`#/prepara/giorno/${data}`}>Modifica questa giornata in Prepara</a>}
        <DaSapere oggi={data} altri={av} Ic={GI} />{/* avvisi della Sentinella prima, al massimo due in tutto (fetta 6) */}
        {calc && !transito && stato.tipo !== 'sera' && stato.tipo !== 'vuoto' && <>
          <div class="sec"><h3>Oggi</h3><span class="num">{fatti} di {totV} fatte</span></div>
          <Oggi calc={calc} t={t} nomeR={nomeR} apri={(r) => setSh({ k: 'luogo', r })} />
        </>}
        {meteoG?.ore && !transito && stato.tipo !== 'sera' && <MeteoOre ore={meteoG.ore} t={t} tram={tram} />}
        {!meteoG && !transito && stato.tipo !== 'sera' && <p class="u-did ad-fonte">Meteo non disponibile adesso: lo riprovo quando c'è rete.</p>}
        <p class="u-did ad-fonte">{perc.size ? '' : 'Tempi a piedi e coi mezzi stimati in linea retta. '}Meteo Open-Meteo · mappa © OpenStreetMap.</p>
        <Tasto tipo="sec" largo onClick={() => setSh({ k: 'turno' })}>Chiedi della giornata</Tasto>
      </div>
      {sh && <Foglio classe="sheet ad-foglio" etichetta={sh.k === 'turno' ? 'Conversazione con la Guida' : titoloFoglio || 'Guida'} titolo={titoloFoglio || undefined} chiudi={() => { if (sh.k === 'turno') tg.chiudi(); setSh(null); }}
        piede={sh.k === 'luogo' ? <div class="u-fila">{sh.r.luogo && <a class="u-tasto sec" href={cercaDestinazione(data, sh.r.luogo.id)}>Apri in Cerca e Moovit</a>}{sh.r.luogo && <Tasto onClick={() => setSh({ k: 'racconto', l: sh.r.luogo! })}>Racconto della Guida</Tasto>}<Tasto tipo="sec" icona={Icone.mappa} onClick={() => { const s = calc && spostVerso(calc, sh.r); setSh(null); setPiena(s ?? 'giorno'); }}>Indicazioni</Tasto></div>
          : sh.k === 'cerca' ? <a class="u-tasto pri largo" href="#/cerca">Apri Cerca</a>
          : sh.k === 'idea' ? <Tasto largo onClick={() => { const dopo = calc ? ultimaVoce(calc, t) : undefined; const i = dopo ? g!.voci.findIndex((x) => x.id === dopo.voce.id) + 1 : 0; const nv = [...g!.voci]; nv.splice(i, 0, { id: Math.random().toString(36).slice(2, 10), luogoId: sh.l.id, durata: sh.l.durata }); proponi(nv, `Aggiungere ${sh.l.nome} adesso?`, `${sh.l.nome} aggiunto a oggi`); }}>Aggiungilo adesso</Tasto>
          : sh.k === 'cambia' && (sh.c.righe.length || sh.c.nuoviAvvisi.length) ? (prova ? <Tasto tipo="sec" largo onClick={() => setSh(null)}>Solo prova: il piano non cambia</Tasto>
            : <div class="u-fila"><Tasto onClick={() => applica(sh)}>Conferma</Tasto><Tasto tipo="sec" onClick={() => setSh(null)}>Annulla</Tasto></div>)
          : undefined}>
        {sh.k === 'luogo' && <FoglioLuogo r={sh.r} />}
        {sh.k === 'racconto' && <FoglioRacconto l={sh.l} imp={p.imp} citta={ctx.dest.nome} />}
        {sh.k === 'resta' && <><p class="u-sec">Al {nomeR(sh.r)}. Prima di confermare vedete cosa cambia nel resto della giornata.</p>
          <div class="qk u-filtri">{[15, 30, 45, 60].map((m) => <button class="u-filtro" onClick={() => proponi(g!.voci.map((x) => (x.id === sh.r.voce.id ? { ...x, durata: x.durata + m } : x)), `Restare ${m} minuti in più?`, `Altri ${m} minuti al ${nomeR(sh.r)}`)}>+ {m} min</button>)}</div></>}
        {sh.k === 'cambia' && <FoglioCambia s={sh} />}
        {sh.k === 'cerca' && <><Firma ruolo="guida" /><p class="u-detto">Apro Cerca con i vostri criteri già pronti: {sh.tipo === 'caffe' ? 'un caffè storico, entro 10 minuti a piedi, aperto adesso' : 'cucina del posto, entro 10 minuti a piedi, aperto adesso, pochi turisti'}.</p></>}
        {sh.k === 'conv' && <><p class="t-me">{sh.q}</p>
          {!sh.r && !sh.err && <p class="u-sec" role="status">Ci penso…</p>}
          {sh.err && <p class="u-nota warn"><Icone.avviso /><span>{sh.err}</span></p>}
          {sh.r && <><Firma ruolo="guida" /><p class="u-detto">{sh.r.risposta}</p>{sh.r.azione && <div class="u-fila" style="margin-top:16px"><Tasto onClick={() => azioneGuida(sh.r!)}>{sh.r.bottone ?? 'Vai'}</Tasto><Tasto tipo="sec" onClick={() => setSh(null)}>Lascia così</Tasto></div>}</>}</>}
        {sh.k === 'turno' && <><p class="u-sec">Per un dubbio su quello che hai in programma oggi. Per cercare un posto o chiedere della città, usa <a href="#/cerca">Cerca</a>.</p><VistaTurno ruolo="guida" segnaposto="Chiedete alla Guida" t={tg} anteprima={(ops, q) => { const a = anteprimaPiano(ctx, ops, q, data); return a && prova ? { ...a, conferma: async () => { toast('Solo prova: il piano non cambia'); } } : a; }} onCriterio={(c) => annotaCriterio(ctx, c)} /></>}
        {sh.k === 'idea' && <><div class="ad-foto"><Foto nome={sh.l.nome} fotoId={sh.l.foto?.id} /></div><p class="u-sec num">{sh.min} min a piedi da qui · {durataTesto(sh.l.durata)}</p>{sh.l.nota && <p class="u-detto">{sh.l.nota}</p>}</>}
      </Foglio>}
      {piena && <MappaPiena ctx={ctx} calc={calc} piena={piena} io={io} t={t} nomeR={nomeR} data={data} chiudi={() => setPiena(null)} />}
    </div>
  );
}

/** Il titolo dello stato: una riga piccola (quando, dove), il titolo grande, una frase. */
function Titolo(p: { occhiello: ComponentChildren; tit: ComponentChildren; frase?: ComponentChildren }) {
  return <div class="ad-stato"><div class="dora"><span class="dot" />{p.occhiello}</div><h2 class="dstato">{p.tit}</h2>{p.frase && <p class="ad-frase">{p.frase}</p>}</div>;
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
      <div class="sec"><h3>{lbl}</h3>{s && <span class="num">si parte alle {hm(s.ora)}</span>}</div>
      <div class="u-lista"><RigaFoto nome={nomeR(n)} fotoId={n.luogo?.foto?.id} onApri={() => setSh({ k: 'luogo', r: n })}
        meta={<span class="num">{hm(n.ora)} · {durataTesto(n.fine - n.ora)}{n.voce.bloccata !== undefined ? ' · orario fisso' : ''}</span>}
        nota={s && <span class="ad-tratto"><TrattoTesto s={s} /></span>} /></div>
      <div class="ad-azioni"><Tasto tipo="sec" piccolo icona={Icone.mappa} onClick={() => p.setPiena(s ?? 'giorno')}>Indicazioni</Tasto><Tasto tipo="ter" piccolo onClick={() => p.salta(n)}>Saltiamolo</Tasto></div>
    </>;
  };
  if (stato.tipo === 'prima') {
    const p0 = calc.righe.find((x): x is RigaV => x.t === 'voce')!;
    const fisso = p0.voce.bloccata !== undefined;
    return <>
      <Titolo occhiello={<>Buongiorno · {giornoNome(p.data)}</>} tit={<>Si parte tra {durataLunga(calc.righe[0].ora - t)}</>}
        frase={<>Uscite alle <b class="num">{hm(calc.righe[0].ora)}</b> per essere {alA(nomeR(p0))} {fisso ? <>alle <span class="num">{hm(p0.ora - ANTICIPO)}</span>, un quarto d'ora prima della visita</> : <>alle <span class="num">{hm(p0.ora)}</span></>}.</>} />
      <div class="ad-guida"><Firma ruolo="guida" testo="La Guida · la giornata in breve" /><p class="u-detto">{briefing(calc, p.meteoG, nomeR, p.tram)}</p></div>
      {poi(t, 'La prima tappa')}
    </>;
  }
  if ((stato.tipo === 'voce' || stato.tipo === 'attesa') && r?.t === 'voce') {
    const pr = Math.max(0, Math.min(100, Math.round(((t - r.ora) / (r.fine - r.ora)) * 100)));
    const entra = stato.tipo === 'attesa';
    return <>
      <div class="hero"><Foto nome={nomeR(r)} fotoId={r.luogo?.foto?.id} /><div class="sh" />
        <div class="cap"><div class="dora"><span class="dot" />{entra ? 'Siete arrivati' : 'Siete qui'}</div><h2 class="dstato">{nomeR(r)}</h2></div></div>
      <p class="ad-frase num">{entra ? `Si entra alle ${hm(r.ora)}, tra ${r.ora - t} min.` : `Fino alle ${hm(r.fine)} circa · restano ${r.fine - t} min`}</p>
      {!entra && <div class="prog" role="progressbar" aria-valuenow={pr} aria-valuemin={0} aria-valuemax={100} aria-label="Tempo passato alla tappa"><i style={{ width: `${pr}%` }} /></div>}
      {r.luogo && <Tasto largo class="ad-cta" onClick={() => setSh({ k: 'racconto', l: r.luogo! })}>Racconto della Guida</Tasto>}
      {!entra && <div class="ad-azioni"><Tasto tipo="sec" piccolo onClick={() => setSh({ k: 'resta', r })}>Restiamo di più</Tasto></div>}
      {poi(t)}
    </>;
  }
  if ((stato.tipo === 'spost' || stato.tipo === 'rientro') && r?.t === 'spost') {
    const arrivo = r.ora + r.s.minuti;
    const verso = stato.tipo === 'rientro' ? 'casa' : r.verso;
    const dest = calc.righe[calc.righe.indexOf(r) + 1];
    const partito = t >= r.ora;
    return <>
      <Titolo occhiello={stato.tipo === 'rientro' ? 'Rientro' : partito ? 'In viaggio' : `Si parte alle ${hm(r.ora)}`} tit={<>Verso {verso}</>}
        frase={<>Arrivo alle <b class="num">{hm(arrivo)}</b> · {r.s.modo === 'mezzi' ? (r.s.linee?.length ? `con ${r.s.linee.map((l) => l.nome).join(' e ')}` : 'con i mezzi') : 'a piedi'}{r.s.fonte === 'stima' ? ', tempo stimato' : ''}</>} />
      <button class="mapbox" onClick={() => p.setPiena(r)} aria-label="Mappa a schermo intero">
        <Mappa punti={puntiTratto(p.io, r, stato.tipo === 'rientro')} tratti={[trattoDi(p.io, r)]} etichetta={`Percorso verso ${verso}`} altezza="220px" />
        <span class="copri" /><span class="eta num">{partito ? `${Math.max(1, arrivo - t)} min` : `tra ${r.ora - t} min`}</span><span class="apri"><Icone.mappa />Apri</span>
      </button>
      <Passi s={r} t={t} verso={verso} />
      {dest?.t === 'voce' && <><div class="sec"><h3>All'arrivo</h3></div>
        <div class="u-lista"><RigaFoto nome={nomeR(dest)} fotoId={dest.luogo?.foto?.id} onApri={() => setSh({ k: 'luogo', r: dest })} meta={<span class="num">{dest.voce.bloccata !== undefined ? `orario fisso alle ${hm(dest.ora)}` : `dalle ${hm(dest.ora)}`}{dest.luogo?.zona ? ` · ${dest.luogo.zona}` : ''}</span>} /></div></>}
    </>;
  }
  if (stato.tipo === 'pasto' && r?.t === 'pasto') {
    const pranzo = r.tipo === 'pranzo';
    const vicino = ultimaVoce(calc, t);
    return <>
      <Titolo occhiello={pranzo ? 'Pausa pranzo' : 'Cena'} tit={pranzo ? (r.veloce ? 'Pranzo veloce' : 'Pranzo libero') : 'Cena libera'}
        frase={<>Fino alle <span class="num">{hm(r.fine)}</span>.{vicino ? ` Siete vicino ${alA(nomeR(vicino))}.` : ''}</>} />
      <Tasto largo class="ad-cta" icona={Icone.mangiare} onClick={() => setSh({ k: 'cerca', tipo: r.tipo })}>Cerca dove mangiare</Tasto>
      <div class="ad-guida"><Firma ruolo="guida" /><p class="u-detto">{pranzo ? 'Per mangiare come i locali conviene una trattoria di cucina di casa, lontana dalle vie turistiche: pochi piatti, si paga poco.' : 'In centro trovate posti aperti fino a tardi; il venerdì e il sabato conviene prenotare.'}</p></div>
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
      <Titolo occhiello="Tempo libero" tit={<>Liberi fino alle <span class="num">{hm(fine)}</span></>} frase={`${durata(fine - t)} senza programmi. Qualche idea qui vicino, se vi va.`} />
      <div class="u-lista ad-idee">
        {idee.map((x) => <RigaFoto nome={x.l.nome} fotoId={x.l.foto?.id} meta={`${x.min} min a piedi · dal vostro parco`} onApri={() => setSh({ k: 'idea', l: x.l, min: x.min })} />)}
        <RigaLuogo piccola icona={Icone.caffe} nome="Un caffè o un dolce" meta="con Cerca, aperti adesso qui vicino" href="#/cerca" destra={<Icone.avanti />} />
        <RigaLuogo piccola icona={GI.ca} nome="Riposo in alloggio" meta={`${casa} min a piedi, poi si riparte`} onApri={() => toast(`Alloggio a circa ${casa} minuti a piedi`)} />
      </div>
      {poi(t)}
    </>;
  }
  // sera: giornata finita, il briefing di domani
  const tutte = calc.righe.filter((x) => x.t === 'voce').length;
  return <>
    <Titolo occhiello="Buonanotte" tit="Giornata finita" frase={`${tutte === 1 ? 'Una tappa su una' : `${numero(tutte).replace(/^./, (c) => c.toUpperCase())} tappe su ${numero(tutte)}`}. Ecco cosa vi aspetta domani.`} />
    <Domani ctx={ctx} data={sposta(p.data, 1)} />
  </>;
}

/** Riga di lista con la foto vera del luogo (Google o quelle dell'app); senza foto, l'icona del luogo. */
function RigaFoto(p: { nome: string; fotoId?: string; meta?: ComponentChildren; nota?: ComponentChildren; onApri?: () => void }) {
  const url = fotoLuogo(p.nome, p.fotoId);
  return <RigaLuogo nome={p.nome} meta={p.meta} nota={p.nota} foto={url ?? undefined} icona={url ? undefined : Icone.luogo} onApri={p.onApri} destra={<Icone.avanti />} />;
}
function fotoLuogo(nome: string, fotoId?: string): string | null {
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const g = useFoto(fotoId);
  return g ?? fotoStatica(nome);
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
    return <Tag class={`og ${st}`} onClick={r.t === 'voce' ? () => p.apri(r) : undefined}><span class="h num">{hm(r.ora)}</span><span class="b" /><span class="n">{n}{st === 'ora' && <small>adesso</small>}</span></Tag>;
  })}</div>;
}

function MeteoOre(p: { ore: { ora: number; t: number; p: number; c: number }[]; t: number; tram?: number }) {
  const h = Math.floor(p.t / 60);
  const ore = p.ore.filter((o) => o.ora >= Math.max(7, h) && o.ora <= 23).slice(0, 10);
  if (!ore.length) return null;
  return <>
    <div class="sec"><h3>Meteo</h3><span>ora per ora</span></div>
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
    <a class="dom" href={`#/prepara/giorno/${g.data}`}>{l && <Foto nome={l.nome} fotoId={l.foto?.id} />}<div class="sh" />
      <div class="tx"><span><i class="pt" style={{ background: `var(--g${(i % 6) + 1}, #2F62F5)` }} />Giorno {i + 1}{m ? ` · ${m.max}°` : ''}</span><b>{g.titolo}</b></div></a>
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
    <Titolo occhiello={`Giorno di viaggio · ${p.ritorno ? 'ritorno' : 'andata'}`} tit={tit} frase={sub} />
    {volo && <a class="u-tasto pri largo ad-cta" href="#/strumenti/documenti"><GI.doc />Apri le carte d'imbarco</a>}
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

// ---------- fogli (il Foglio è quello del sistema) ----------
function FoglioLuogo(p: { r: RigaV }) {
  const l = p.r.luogo;
  return <>
    <div class="ad-foto"><Foto nome={l?.nome ?? ''} fotoId={l?.foto?.id} /></div>
    <p class="u-sec num">{hm(p.r.ora)} · {durataTesto(p.r.fine - p.r.ora)}{p.r.voce.bloccata !== undefined ? ' · orario fisso' : ''}{l?.zona ? ` · ${l.zona}` : ''}</p>
    {l?.nota && <p class="u-detto">{l.nota.charAt(0).toUpperCase() + l.nota.slice(1)}</p>}
  </>;
}

function FoglioRacconto(p: { l: Luogo; imp: Impostazioni; citta: string }) {
  const [r, setR] = useState<(Racconto & { quando: string }) | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    chiediRacconto({ chiave: p.imp.chiave ?? '', livello: p.imp.livello, citta: p.citta, luogoId: p.l.id, nome: p.l.nome, nota: p.l.nota })
      .then((x) => vivo && setR(x)).catch((e) => vivo && setErr(e instanceof ErroreAI ? e.message : 'La Guida non ha risposto. Riprovate tra poco.'));
    return () => { vivo = false; };
  }, [p.l.id]);
  return <>
    <div class="ad-foto"><Foto nome={p.l.nome} fotoId={p.l.foto?.id} /></div>
    <Firma ruolo="guida" testo="Il racconto della Guida" />
    {!r && !err && <p class="u-sec" role="status" style="margin-top:8px">La Guida sta preparando il racconto…</p>}
    {err && <p class="u-nota warn"><Icone.avviso /><span>{err}</span></p>}
    {r && <><div class="dfatti">{r.fatti.map((f, i) => <div class="dfatto"><span class="n num">{i + 1}</span><div><b>{f.titolo}</b><p>{f.testo}</p></div></div>)}</div>
      <p class="u-did dfonte">{r.fonti.length ? <>Fonti: {r.fonti.map((f, i) => <>{i ? ', ' : ''}<a href={f.url} target="_blank" rel="noopener">{f.titolo}</a></>)} · </> : 'Senza fonti: prendetelo con cautela · '}letto il {new Date(r.quando).toLocaleDateString('it-IT')}. Resta sul telefono anche senza rete.</p></>}
  </>;
}

/** Cosa cambia nel resto della giornata: prima barrato, dopo in evidenza. I tasti stanno nel piede del foglio. */
function FoglioCambia(p: { s: Extract<Sh, { k: 'cambia' }> }) {
  const { c } = p.s;
  if (!c.righe.length && !c.nuoviAvvisi.length) return <p class="u-sec">Non cambia niente nel resto della giornata.</p>;
  return <div role="region" aria-label="Cosa cambia">
    <p class="u-sec">Ecco cosa cambia nel resto della giornata{c.nuoviAvvisi.length ? ', e una cosa da sapere' : ''}.</p>
    <div class="diff">
      {c.righe.map((r) => <div class="dr">
        {r.tipo === 'tolta' ? <><s class="num">{r.prima !== undefined ? hm(r.prima) : ''} {r.nome}</s><span class="okk">{/Pranzo|Cena/.test(r.nome) ? 'non serve più' : 'torna nel parco'}</span></>
          : r.tipo === 'aggiunta' ? <><span class="nv num">{r.dopo !== undefined ? hm(r.dopo) : ''} {r.nome}</span><span class="okk">aggiunto</span></>
          : (r.tipo === 'ora' || r.tipo === 'rientro') && r.prima !== undefined && r.dopo !== undefined ? <><span class="nv"><s class="num">{hm(r.prima)}</s> <span class="num">{hm(r.dopo)}</span> {r.nome}</span></>
          : <><span class="nv">{r.nome}</span><span class="u-sec">{r.testo}</span></>}
      </div>)}
      {c.nuoviAvvisi.map((a) => <p class="u-nota warn"><Icone.avviso /><span>{a.testo}</span></p>)}
      {c.avvisiRisolti.map((a) => <p class="u-nota"><Icone.ok /><span>{a.testo}</span></p>)}
    </div>
  </div>;
}

function MappaPiena(p: { ctx: CtxPrepara; calc: Calcolo | null; piena: RigaS | 'giorno'; io: Punto; t: number; nomeR: (r: RigaV) => string; data: string; chiudi: () => void }) {
  const col = coloreGuida();
  const [corse, setCorse] = useState<false | 'mezzi' | 'piedi'>(false);
  if (p.piena === 'giorno' || !p.calc) {
    const voci = p.calc?.righe.filter((r): r is RigaV => r.t === 'voce' && !!r.luogo) ?? [];
    const punti: Segnaposto[] = [{ ...p.ctx.alloggio, testo: 'casa', casa: true, titolo: 'Alloggio' }, ...voci.map((r, i) => ({ lat: r.luogo!.lat, lng: r.luogo!.lng, testo: String(i + 1), colore: col, titolo: p.nomeR(r) }))];
    const tratti: Tratto[] = (p.calc?.righe.filter((r): r is RigaS => r.t === 'spost') ?? []).map((r) => ({ da: [r.da.lat, r.da.lng], a: [r.a.lat, r.a.lng], modo: r.s.modo, poly: r.s.poly, colore: col }));
    return <div class="mfull2"><Mappa punti={punti} tratti={tratti} interattiva etichetta="Mappa del giorno" altezza="100%" />
      <div class="bar"><button class="u-icona piena" aria-label="Chiudi" onClick={p.chiudi}><Icone.chiudi /></button><span class="t">Oggi, {giornoNome(p.data)}</span></div></div>;
  }
  const r = p.piena;
  const casa = p.calc.righe[p.calc.righe.indexOf(r) + 1]?.t === 'casa';
  const verso = casa ? 'casa' : r.verso;
  const gps = posizioneSulPosto(p.ctx.v.id, p.data);
  const moovit = indicazioniMoovit(p.ctx.dest.id, r.a, verso);
  return <div class="mfull2"><Mappa punti={puntiTratto(p.io, r, casa)} tratti={[trattoDi(p.io, r)]} interattiva etichetta={`Percorso verso ${verso}`} altezza="100%" />
    <div class="bar"><button class="u-icona piena" aria-label="Chiudi" onClick={p.chiudi}><Icone.chiudi /></button><span class="t">Verso {verso}</span></div>
    <div class="pan"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px"><b class="pt2">{r.s.minuti} min {r.s.modo === 'mezzi' ? (r.s.linee?.length ? `con ${r.s.linee.map((l) => l.nome).join(' e ')}` : 'con i mezzi') : 'a piedi'}</b><span class="u-sec num">arrivo {hm(Math.max(p.t, r.ora) + r.s.minuti)}</span></div>
      <Passi s={r} t={p.t} verso={verso} />
      {moovit && <a class="u-tasto pri largo" href={moovit}>Indicazioni con Moovit</a>}
      {!gps && r.s.modo === 'piedi' && <button class="u-tasto sec largo" style="margin-top:10px" onClick={() => setCorse('piedi')}>Indicazioni a piedi, passo passo</button>}
      {!gps && <button class="u-tasto sec largo" style="margin-top:10px" onClick={() => setCorse('mezzi')}>Tutte le corse dei mezzi, con gli orari</button>}
      <div class="u-did" style="margin-top:8px">{r.s.fonte === 'google' ? 'Percorso di Google.' : 'Tracciato in linea retta e tempo stimato: con la chiave di Google, percorso e linee vere.'}</div></div>
    {!gps && corse === 'piedi' && <Foglio etichetta="Percorso a piedi" chiudi={() => setCorse(false)}><IndicazioniPiedi chiave={p.ctx.imp.chiaveGoogle} da={p.io} a={r.a} daNome="Dove siete" aNome={verso} /></Foglio>}
    {!gps && corse === 'mezzi' && <Foglio etichetta="Corse dei mezzi" chiudi={() => setCorse(false)}><SoluzioniMezzi chiave={p.ctx.imp.chiaveGoogle} da={p.io} a={r.a} daNome="Dove siete" aNome={verso} fuso={p.ctx.dest.fuso} quando={{ parti: istante(p.data, hm(Math.max(p.t, r.ora) % (24 * 60)), p.ctx.dest.fuso) }} citta={p.ctx.dest} imp={p.ctx.imp} /></Foglio>}</div>;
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
