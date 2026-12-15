// Avvisi della Sentinella (fetta 6), dal prototipo approvato percorsi/avvisi: lista (da decidere, per informazione,
// risolti = storico con "Ripensaci"), dettaglio (cosa è successo, fonte e ora, tappe toccate, 2-3 proposte con pro e
// contro, testo libero, "Vedi cosa cambia", "Decido dopo"), impostazioni degli avvisi con le notifiche.
// Claude (compito 'sentinella') propone SOLO quando aprite un avviso o scrivete "Altro?".
import { Prova } from '../ui/sistema';
import './giornata.css';
import './avvisi.css';
import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCtx, toast, type CtxPrepara } from './prepara';
import { GI } from './giornata';
import { Icone } from '../ui/icone';
import { simulatoAttivo, claudeDisponibile } from '../ai/simulato';
import { proposteSentinella, type RispostaSentinella, type Quadro } from '../ai/sentinella';
import { ErroreAI } from '../ai/errore';
import { classifica } from '../ai/classifica';
import { useTurno, VistaTurno, anteprimaPiano, annotaCriterio, tappeDi, parcoDi, preferenzeDi, meteoFasce } from '../ui/turno';
import { salvaPiano, salvaViaggio, ricorda, memorizza, type Impostazioni as Imp } from '../dati/db';
import { applicaAzioni, perDaSapere, daDecidere, giornoLungo, nomeGiorno, cap, IMPOSTAZIONI_AVVISI, type Avviso, type Azione, type Impostazioni, type TipoAvviso } from '../motore/sentinella';
import { calcolaGiorno, cosaCambia, hm, type Piano, type RigaCambio } from '../motore/piano';
import { leggiAvvisi, salvaAvvisi, aggiornaAvviso, leggiImpostazioniAvvisi, salvaImpostazioniAvvisi, ultimoControllo, controlla, registraPerSentinella, avvisoDiProva, PROVE, type UltimoControllo } from '../servizi/avvisi';
import { collegamento, questoTelefono } from '../servizi/insieme';
import { supportoNotifiche, attivaNotifiche, notificaDiProva } from '../servizi/rete';
import { registraEvento } from '../servizi/diario';
import type { Dati, Salva } from '../main';

const sv = (d: ComponentChildren, w = 2) => () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={w} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{d}</svg>;
export const SI = {
  rain: sv(<><path d="M7 15a4 4 0 01-.5-8A6 6 0 0118 8a3.5 3.5 0 01-.5 7z" /><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3" /></>),
  lock: sv(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>),
  tram: sv(<><rect x="5" y="5" width="14" height="13" rx="3" /><path d="M5 12h14M8 21l1.5-3M16 21l-1.5-3M9 2h6" /></>),
  clock: sv(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  plane: sv(<><path d="M3 13l18-7-5 16-4-6z" /><path d="M12 16l9-10" /></>),
  shield: sv(<><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></>),
  gear: sv(<><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></>),
  chk: sv(<path d="M5 12l5 5 9-10" />, 3),
  cold: sv(<path d="M12 2v20M4.9 7l14.2 10M4.9 17L19.1 7" />),
};
const COLORE: Record<TipoAvviso, [string, () => preact.JSX.Element]> = {
  meteo: ['var(--c-meteo)', SI.rain], freddo: ['var(--c-meteo)', SI.cold], caldo: ['var(--c-chiusura)', SI.clock], chiusura: ['var(--c-chiusura)', SI.lock],
  mezzi: ['var(--c-mezzi)', SI.tram], trasferimento: ['var(--c-mezzi)', SI.tram], volo: ['var(--c-volo)', SI.plane], riepilogo: ['var(--c-ok)', SI.shield],
};
const Ic = (p: { a: Pick<Avviso, 'tipo'> }) => { const [c, I] = COLORE[p.a.tipo]; return <span class="ic t" style={{ background: c }}><I /></span>; };
const Sn = (p: { t?: string }) => <span class="sent"><i aria-hidden="true"><Icone.sentinella /></i>{p.t ?? 'Sentinella'}</span>;
const ora = (iso: string) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Budapest' });
const quando = (iso: string) => `${new Date(iso).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', timeZone: 'Europe/Budapest' })} · ${ora(iso)}`;
const corto = (d: string) => `${['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'][new Date(d + 'T12:00:00Z').getUTCDay()]} ${Number(d.slice(8))}`;
const NOME_TRASF: Record<string, string> = { bus100e: 'bus 100E', taxi: 'taxi', transfer: 'transfer' };

function useAvvisi(): Avviso[] | null {
  const [l, setL] = useState<Avviso[] | null>(null);
  useEffect(() => {
    const f = () => leggiAvvisi().then(setL).catch(() => setL([]));
    f();
    addEventListener('avvisi-aggiornati', f); addEventListener('viaggio-aggiornato', f);
    return () => { removeEventListener('avvisi-aggiornati', f); removeEventListener('viaggio-aggiornato', f); };
  }, []);
  return l;
}

// ---------- in Adesso: "Da sapere", al massimo due ----------

/** La sezione "Da sapere" di Adesso: prima gli avvisi della Sentinella da decidere, poi gli altri; mai più di due. */
export function DaSapere(p: { oggi: string; altri: { tipo: 'warn' | 'info'; titolo: string; testo: string; az?: string; href?: string }[]; Ic: { warn: () => preact.JSX.Element; info: () => preact.JSX.Element } }) {
  const l = useAvvisi() ?? [];
  const sent = perDaSapere(l, p.oggi);
  const resto = p.altri.slice(0, Math.max(0, 2 - sent.length));
  if (!sent.length && !resto.length) return null;
  return <>
    <div class="sec"><h3>Da sapere</h3>{sent.length > 0 && <a class="lnk" style="font-size:14px;font-weight:600;color:var(--sent)" href="#/adesso/avvisi">Tutti gli avvisi</a>}</div>
    {sent.map((a) => <a class={`avv sv-da ${a.dec ? '' : 'info'}`} href={`#/adesso/avvisi/${a.id}`}>
      <span class="ic">{a.dec ? <p.Ic.warn /> : <p.Ic.info />}</span>
      <span><b>{a.breve}</b>{a.dec ? 'La Sentinella vi propone cosa fare.' : a.testo}<span class="lnk" style="display:block;margin-top:4px;color:var(--warn);font-weight:600">{a.dec ? 'Decidi' : 'Apri'} ›</span></span>
    </a>)}
    {resto.map((a) => a.href
      ? <a class={`avv ${a.tipo === 'info' ? 'info' : ''}`} href={a.href}><span class="ic">{a.tipo === 'info' ? <p.Ic.info /> : <p.Ic.warn />}</span><span><b>{a.titolo}</b>{a.testo}{a.az && <span class="lnk" style="display:block;margin-top:4px">{a.az} ›</span>}</span></a>
      : <div class={`avv ${a.tipo === 'info' ? 'info' : ''}`}><span class="ic">{a.tipo === 'info' ? <p.Ic.info /> : <p.Ic.warn />}</span><div><b>{a.titolo}</b>{a.testo}</div></div>)}
  </>;
}

/** Montata una volta nell'app: controlli all'apertura (e ogni 30 minuti), dati al servizio dopo ogni cambio del piano. */
export function SentinellaDiFondo(p: { dati: Dati; imp: Imp }) {
  const ctx = useCtx(p.dati, p.imp);
  const pronto = !!ctx && ctx.meteo !== undefined;
  useEffect(() => {
    if (!ctx) return;
    const f = () => controlla(ctx).catch(() => {});
    const t0 = setTimeout(f, 1500);
    const t = setInterval(f, 30 * 60_000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [pronto, ctx?.piano?.aggiornato, !!ctx?.meteo]);
  useEffect(() => { if (ctx) registraPerSentinella(ctx).catch(() => {}); }, [ctx?.piano?.aggiornato, ctx?.dati.tratte.length, ctx?.dati.prenotazioni.length]);
  return null;
}

// ---------- schermate ----------

export function Avvisi(p: { dati: Dati; imp: Imp; salva: Salva; hash: string }) {
  const ctx = useCtx(p.dati, p.imp);
  const l = useAvvisi();
  salvaTema = p.salva;
  const parte = p.hash.split('/')[3];
  useEffect(() => { registraEvento('schermata', parte === 'impostazioni' ? 'avvisi/impostazioni' : parte ? 'avvisi/dettaglio' : 'avvisi'); }, [parte]);
  if (!ctx || !l) return <div class="gd sv"><div class="pg"><p class="mu">Carico gli avvisi…</p></div></div>;
  if (parte === 'impostazioni') return <ImpostazioniAvvisi imp={p.imp} />;
  const a = parte ? l.find((x) => x.id === parte) : null;
  if (parte && !a) return <div class="gd sv"><Barra t="Avviso" indietro="#/adesso/avvisi" /><div class="pg"><div class="vuoto">Questo avviso non c'è più.</div></div></div>;
  if (a) return <Dettaglio a={a} ctx={ctx} imp={p.imp} />;
  return <Lista l={l} ctx={ctx} imp={p.imp} />;
}

let salvaTema: Salva | null = null;
function Barra(p: { t: string; sub?: string; indietro?: string; altro?: ComponentChildren }) {
  const notte = document.documentElement.classList.contains('B');
  return <div class="top">
    {p.indietro && <a class="ib" href={p.indietro} aria-label="Indietro"><GI.back /></a>}
    <div class="tt"><h1>{p.t}</h1>{p.sub && <div class="sub">{p.sub}</div>}</div>
    {p.altro}
    {salvaTema && <button class="ib" aria-label={notte ? 'Tema chiaro' : 'Tema notte'} onClick={() => salvaTema!((i) => ({ ...i, tema: notte ? 'chiaro' : 'notte' }))}>{notte ? <GI.sun /> : <GI.moon />}</button>}
  </div>;
}

function Lista(p: { l: Avviso[]; ctx: CtxPrepara; imp: Imp }) {
  const [uc, setUc] = useState<UltimoControllo | null>(null);
  useEffect(() => { ultimoControllo().then(setUc); }, [p.l]);
  const dec = daDecidere(p.l);
  const info = p.l.filter((a) => !a.dec && a.stato === 'nuovo');
  const ris = p.l.filter((a) => a.stato === 'deciso' || a.stato === 'letto');
  const card = (a: Avviso) => <a class={`av ${a.dec && !a.esito ? 'dec' : ''} ${a.esito || a.stato === 'letto' ? 'ris' : ''}`} href={`#/adesso/avvisi/${a.id}`}>
    <Ic a={a} /><span class="c"><b>{a.breve}</b><small>{a.esito ? `Deciso: ${a.esito.scelta}` : a.stato === 'letto' ? 'Letto' : cap(giornoLungo(a.data))}{a.stato === 'rimandato' ? ' · rimandato' : ''}</small>{a.dec && !a.esito && <span class="tag">Da decidere</span>}</span>
    <span class="q num">{ora(a.creato)}</span></a>;
  async function prova(t: typeof PROVE[number]['id']) {
    const a = avvisoDiProva(t, p.ctx);
    if (!a) { toast(t === 'pioggia' ? 'Nel piano non c\'è un luogo all\'aperto: la pioggia non toccherebbe niente.' : 'Nel piano non trovo una tappa adatta per questa prova.'); return; }
    await salvaAvvisi([a, ...(await leggiAvvisi())]);
    registraEvento('azione', `avviso di prova: ${t}`);
    toast(`Avviso arrivato: ${a.breve}`);
  }
  const col = collegamento();
  return <div class="gd sv">
    <Barra t="Avvisi" sub="La Sentinella controlla il piano per voi" indietro="#/adesso" altro={<a class="ib" href="#/adesso/avvisi/impostazioni" aria-label="Impostazioni degli avvisi"><SI.gear /></a>} />
    {simulatoAttivo(p.imp) && <Prova riassunto="fai arrivare un avviso"><div class="dsim"><div class="ch">{PROVE.map((x) => <a href="javascript:void 0" role="button" onClick={(e) => { e.preventDefault(); prova(x.id); }}>{x.nome}</a>)}</div></div></Prova>}
    <div class="pg">
      <div class="stato2"><span class={`pul ${dec.length ? 'w' : ''}`}><SI.shield /></span><div>
        <b>{dec.length ? `${dec.length} ${dec.length === 1 ? 'decisione vi aspetta' : 'decisioni vi aspettano'}` : 'Tutto sotto controllo'}</b>
        <small>{uc ? `Ultimo controllo alle ${ora(uc.quando)}` : 'Primo controllo in corso'}{col ? ' · il servizio controlla ogni 30 minuti' : ' · controlli solo con l\'app aperta'}</small>
        {uc?.errore && <small style="color:var(--warn)">{uc.errore}</small>}
      </div></div>
      <div class="sec"><h3>Da decidere</h3><span>{dec.length}</span></div>
      {dec.length ? dec.map(card) : <div class="vuoto">Niente da decidere. Il piano cambia solo se lo decidete voi.</div>}
      {info.length > 0 && <><div class="sec"><h3>Per vostra informazione</h3></div>{info.map(card)}</>}
      {ris.length > 0 && <><div class="sec"><h3>Risolti</h3><span>storico</span></div>{ris.slice(0, 12).map(card)}</>}
      <p class="dnota">{col ? 'Avvisi da Open-Meteo, dagli orari dei luoghi e dal servizio in rete.' : 'Senza servizio in rete i controlli si fanno solo quando aprite l\'app: meteo da Open-Meteo e orari dei luoghi.'} Le decisioni restano nello storico, così si vede sempre perché il piano è cambiato.</p>
      <div class="spacer2" />
    </div>
  </div>;
}

// ---------- dettaglio ----------

/** Il quadro per Claude: il giorno toccato con gli orari calcolati, gli altri giorni in breve, il parco non usato. */
function quadroDi(a: Avviso, ctx: CtxPrepara, testo?: string): Quadro {
  const nelPiano = new Set((ctx.piano?.giorni ?? []).flatMap((g) => g.voci.map((v) => v.luogoId)));
  return {
    avviso: { tipo: a.tipo, titolo: a.titolo, testo: a.testo, data: a.data, tocca: a.tocca, fonte: a.fonte, verso: a.verso },
    giorni: (ctx.piano?.giorni ?? []).map((g) => {
      const calc = calcolaGiorno(g.voci, ctx.contesto(g.data));
      const met = ctx.meteo?.giorni.find((m) => m.data === g.data);
      return { data: g.data, titolo: g.titolo, pioggia: (a.tipo === 'meteo' && g.data === a.data && !met?.pioggia.length ? [11, 12, 13, 14, 15, 16] : met?.pioggia ?? []), sintesi: met?.sintesi,
        voci: calc.righe.flatMap((r) => (r.t === 'voce' ? [{ id: r.voce.id, ora: hm(r.ora), fine: hm(r.fine), nome: r.luogo?.nome ?? r.voce.testo ?? 'Tempo libero', luogoId: r.voce.luogoId, allAperto: !!r.luogo?.allAperto, fisso: r.voce.bloccata !== undefined, lat: r.luogo?.lat, lng: r.luogo?.lng }] : [])) };
    }),
    parco: ctx.luoghi.filter((l) => l.stato === 'parco' && !nelPiano.has(l.id) && l.tipo !== 'locale').slice(0, 25).map((l) => ({ id: l.id, nome: l.nome, tipo: l.tipo, allAperto: l.allAperto, durata: l.durata, lat: l.lat, lng: l.lng })),
    trasferimento: ctx.v.trasferimento ? { andata: ctx.v.trasferimento.andata, ritorno: ctx.v.trasferimento.ritorno } : undefined,
    testo,
  };
}

function Dettaglio(p: { a: Avviso; ctx: CtxPrepara; imp: Imp }) {
  const { a, ctx } = p;
  const [r, setR] = useState<RispostaSentinella | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sc, setSc] = useState<number | null>(null);
  const [foglio, setFoglio] = useState<null | { k: 'cambia' } | { k: 'altro'; q: string } | { k: 'turno' }>(null);
  const [q, setQ] = useState('');
  // la Sentinella a parole (turno comune): spiega, consiglia una proposta o ne propone un'altra, sempre con "cosa cambia"
  const ts = useTurno({ imp: p.imp, memoria: `avviso:${a.id}`, contesto: () => {
    const g = ctx.piano?.giorni.find((x) => x.data === a.data);
    const tappe = tappeDi(ctx, [a.data]);
    return { assistente: 'sentinella', citta: ctx.dest.nome, dove: 'Avvisi · dettaglio di un avviso', memoria: `avviso:${a.id}`, data: a.data, giorni: ctx.giorni, tappe,
      meteo: meteoFasce(ctx.meteo?.giorni.find((m) => m.data === a.data) as Parameters<typeof meteoFasce>[0]), parco: parcoDi(ctx, undefined, a.data).filter((l) => !l.nelPiano).slice(0, 8), preferenze: preferenzeDi(ctx),
      evento: { titolo: a.titolo, testo: a.testo, tappe: g ? tappe.filter((t) => a.tocca.includes(t.id)).map((t) => t.nome) : [], proposte: (r?.proposte ?? []).map((x, i) => ({ id: `p${i}`, titolo: x.titolo })) } };
  } });
  const [inCorso, setInCorso] = useState(false);
  const chiave = `proposte:${a.id}`;
  async function chiedi(testo?: string) {
    setErr(null); setInCorso(true);
    if (!claudeDisponibile(p.imp)) { setErr('Serve la chiave di Claude per le proposte: la trovate in Impostazioni.'); return; }
    try {
      const x = await proposteSentinella({ chiave: p.imp.chiave ?? '', livello: p.imp.livello, citta: ctx.dest.nome, quadro: quadroDi(a, ctx, testo) });
      setR(x); setSc(null);
      await memorizza(chiave, x);
      registraEvento('azione', testo ? 'avviso: proposta su misura' : 'avviso: proposte');
    } catch (e) { setErr(e instanceof ErroreAI ? e.message : 'La Sentinella non ha risposto. Riprovate tra poco.'); registraEvento('errore', 'proposte della Sentinella'); }
    finally { setInCorso(false); }
  }
  // aprire un avviso non chiama Claude: si mostrano le proposte già ricevute, altrimenti il pulsante "Proponete cosa fare"
  useEffect(() => {
    if (!a.dec || a.esito) return;
    ricorda<RispostaSentinella>(chiave).then((m) => { if (m) setR(m.valore); });
  }, [a.id, !!a.esito]);
  const giorno = ctx.piano?.giorni.find((g) => g.data === a.data);
  const tocca = giorno ? calcolaGiorno(giorno.voci, ctx.contesto(a.data)).righe.filter((x) => x.t === 'voce' || x.t === 'pasto') : [];
  const notaTocca = a.tipo === 'meteo' ? 'all\'aperto, sotto la pioggia' : a.tipo === 'chiusura' ? 'chiude prima' : 'toccata';
  const scelta = r ? r.proposte[sc ?? Math.max(0, r.proposte.findIndex((x) => x.consiglio))] : null;

  if (!a.dec) return <div class="gd sv">
    <Barra t="Avviso" indietro="#/adesso/avvisi" />
    <div class="pg">
      <div class="hd2"><Ic a={a} /><div><Sn /><div class="mu" style="font-size:13px">{quando(a.creato)}</div></div></div>
      <div class="tit">{a.titolo}</div><div style="font-size:16px;margin-top:8px">{a.testo}</div>
      <div class="fonte2"><GI.doc />{a.fonte} · letto alle {ora(a.letto)}</div>
      <div class="row2"><button class="db tx" onClick={async () => { await aggiornaAvviso(a.id, (x) => ({ ...x, stato: 'letto' })); location.hash = '#/adesso/avvisi'; }}>Ok, grazie</button></div>
      <div class="spacer2" />
    </div>
  </div>;

  return <div class="gd sv">
    <Barra t="Avviso" indietro="#/adesso/avvisi" />
    <div class="pg">
      <div class="hd2"><Ic a={a} /><div><Sn /><div class="mu" style="font-size:13px">{quando(a.creato)} · {cap(nomeGiorno(a.data))}{giorno ? ` · ${giorno.titolo}` : ''}</div></div></div>
      <div class="tit">{a.titolo}</div><div style="font-size:16px;margin-top:8px">{a.testo}</div>
      <div class="fonte2"><GI.doc />{a.fonte} · letto alle {ora(a.letto)}</div>
      {tocca.length > 0 && <><div class="sec"><h3>Cosa tocca del piano</h3></div>
        <div class="tocca">{tocca.map((x) => { const hit = x.t === 'voce' && a.tocca.includes(x.voce.id); return <div class={`tc ${hit ? 'hit' : ''}`}><span class="h num">{hm(x.ora)}</span><span>{x.t === 'voce' ? x.luogo?.nome ?? x.voce.testo ?? 'Tempo libero' : x.tipo === 'pranzo' ? 'Pranzo libero' : 'Cena libera'}{hit && <small>{notaTocca}</small>}</span></div>; })}</div></>}
      {a.esito ? <><div class="esito2"><span class="ic"><SI.chk /></span><span><b>Deciso da voi:</b> {a.esito.scelta}.{a.esito.da ? ` (${a.esito.da}, ${quando(a.esito.quando)})` : ''} <button class="lnk" onClick={async () => { await aggiornaAvviso(a.id, ({ esito: _e, ...x }) => ({ ...x, stato: 'nuovo' })); registraEvento('azione', 'avviso: ripensaci'); }}>Ripensaci</button></span></div>
        <p class="dnota">Ripensandoci, le proposte partono dal piano di adesso: vedrete di nuovo cosa cambia prima di confermare.</p><div class="spacer2" /></> : <>
        {!r && inCorso && <div class="ragion" role="status"><Sn /><p style="margin-top:6px" class="mu">Guardo il piano e preparo due o tre proposte…</p></div>}
        {err && <div class="avv" role="alert"><span class="ic"><GI.warn /></span><div>{err}<button class="lnk" style="display:flex" onClick={() => chiedi()}>Riprova</button></div></div>}
        {r && <><div class="ragion"><Sn /><p style="margin-top:6px">{r.ragionamento}</p></div>
          <div class="sec"><h3>Cosa propongo</h3><span>scegliete voi</span></div>
          <div class="opz2" role="radiogroup" aria-label="Proposte">{r.proposte.map((o) => { const on = o === scelta; return <button class={`op ${on ? 'on' : ''}`} role="radio" aria-checked={on} onClick={() => setSc(r.proposte.indexOf(o))}>
            <div class="r1"><span class="rad" /><div>{o.consiglio && <span class="rec">Consiglio</span>}<b>{o.titolo}</b><small>{o.descrizione}</small></div></div>
            {on && <div class="eff">{o.pro.map((x) => <div class="p"><span>+</span><span>{x}</span></div>)}{o.contro.map((x) => <div class="m"><span>–</span><span>{x}</span></div>)}</div>}
          </button>; })}</div></>}
        <div class="spacer3" />
      </>}
    </div>
    {!a.esito && <div class="cta">
      <form class="comp" onSubmit={(e) => { e.preventDefault(); if (!q.trim()) return; const t = q.trim(); setQ('');
        // una preferenza sulla soluzione ("preferiamo restare nello stesso giorno") rifà le proposte su misura; domande e altro passano dal turno
        if (classifica(t).intento === 'criterio') { setFoglio({ k: 'altro', q: t }); setR(null); chiedi(t).then(() => setFoglio(null)); } else { setFoglio({ k: 'turno' }); ts.invia(t); } }}>
        <span class="ci" style="background:var(--sent)"><Icone.sentinella /></span>
        <input name="q" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} placeholder="Altro? Scrivete cosa preferite" autoComplete="off" aria-label="Altro? Scrivete cosa preferite" />
        <button aria-label="Invia"><GI.send /></button>
      </form>
      <div class="row2">{r ? <button class="db tx" disabled={!scelta} onClick={() => setFoglio({ k: 'cambia' })}>Vedi cosa cambia</button>
        : <button class="db tx" disabled={inCorso} onClick={() => chiedi()}>{inCorso ? 'Preparo le proposte…' : 'Proponete cosa fare'}</button>}
        <button class="db ln" onClick={async () => { await aggiornaAvviso(a.id, (x) => ({ ...x, stato: 'rimandato' })); registraEvento('azione', 'avviso: decido dopo'); location.hash = '#/adesso/avvisi'; toast('Resta tra le decisioni, e in Adesso tra le cose da sapere.'); }}>Decido dopo</button></div>
    </div>}
    {foglio && <><div class="vel" onClick={() => setFoglio(null)} /><div class="sheet" role="dialog" aria-modal="true" aria-label="Cosa cambia">
      {foglio.k === 'turno' && <VistaTurno ruolo="sentinella" t={ts} anteprima={(ops, x) => anteprimaPiano(ctx, ops, x, a.data)} onCriterio={(c) => annotaCriterio(ctx, c)} onScelta={(id) => { const i = Number(id.slice(1)); if (r && r.proposte[i]) { setSc(i); setFoglio({ k: 'cambia' }); } }} />}
      {foglio.k === 'altro' && <><div class="me" style="margin-top:6px">{foglio.q}</div><div class="say" style="margin-top:10px"><Sn /><p style="margin-top:6px" class="mu">Ricevuto. Preparo una proposta su misura e vi mostro cosa cambia prima di applicarla…</p></div></>}
      {foglio.k === 'cambia' && scelta && <FoglioCambia a={a} ctx={ctx} titolo={scelta.titolo} azioni={scelta.azioni} esito={scelta.esito} chiudi={() => setFoglio(null)} />}
    </div></>}
  </div>;
}

function FoglioCambia(p: { a: Avviso; ctx: CtxPrepara; titolo: string; azioni: Azione[]; esito: string; chiudi: () => void }) {
  const { ctx } = p;
  let nuovo: Piano | null = null, errore: string | null = null;
  try { nuovo = ctx.piano ? applicaAzioni(ctx.piano, p.azioni) : null; } catch (e) { errore = (e as Error).message; }
  const c = nuovo && ctx.piano ? cosaCambia(ctx.piano.giorni, nuovo.giorni, (d) => ctx.contesto(d)) : null;
  const trasf = p.azioni.filter((x): x is Extract<Azione, { tipo: 'trasferimento' }> => x.tipo === 'trasferimento');
  const righe = (c?.righe ?? []).filter((x) => x.tipo !== 'rientro' || true);
  const vuoto = !righe.length && !trasf.length;
  async function conferma() {
    if (nuovo && righe.length) await salvaPiano(nuovo, { testo: `Avviso della Sentinella: ${p.esito}`, da: 'voi' });
    for (const t of trasf) await salvaViaggio({ ...ctx.v, trasferimento: { ...ctx.v.trasferimento, [t.verso]: t.scelta } });
    const chi = questoTelefono()?.nome;
    await aggiornaAvviso(p.a.id, (x) => ({ ...x, stato: 'deciso', esito: { scelta: p.titolo, quando: new Date().toISOString(), da: chi } }));
    registraEvento('azione', vuoto ? 'avviso: lasciato così' : 'avviso: proposta applicata');
    await ctx.ricarica(); await ctx.dati.ricarica();
    location.hash = '#/adesso/avvisi';
    toast(p.esito);
  }
  return <>
    <Sn /><h3 style="margin-top:8px">{p.titolo}?</h3>
    {errore ? <div class="avv" role="alert"><span class="ic"><GI.warn /></span><div>{errore} Riaprite l'avviso: le proposte ripartono dal piano di adesso.</div></div> : <>
      <div class="mu" style="font-size:14px">{vuoto ? 'Il piano resta com\'è.' : 'Ecco cosa cambia nel piano.'}</div>
      {vuoto ? <div class="avv info"><span class="ic"><SI.chk /></span><span>Nessuna modifica. L'avviso resta nello storico.</span></div>
        : <div class="diff">{righe.map((x) => <RigaDiff r={x} />)}{trasf.map((t) => <div class="dr"><span class="g">{corto(t.verso === 'andata' ? ctx.v.dal : ctx.v.al)}</span><div><s>Aeroporto: {NOME_TRASF[ctx.v.trasferimento?.[t.verso] ?? ''] ?? 'da scegliere'}</s><div class="nv">Aeroporto: {NOME_TRASF[t.scelta] ?? t.scelta}</div></div></div>)}
          {(c?.nuoviAvvisi ?? []).map((x) => <div class="dr"><span class="g">{corto(x.data)}</span><div class="w">{x.testo}</div></div>)}</div>}
    </>}
    <div class="row2"><button class="db tx" disabled={!!errore} onClick={conferma}>Conferma</button><button class="db ln" onClick={p.chiudi}>Annulla</button></div>
  </>;
}

function RigaDiff(p: { r: RigaCambio }) {
  const r = p.r;
  const g = r.data ? corto(r.data) : '';
  if (r.tipo === 'tolta') return <div class="dr"><span class="g">{g}</span><div><s>{hm(r.prima!)} {r.nome}</s><div class="w">{/^(Pranzo|Cena)$/.test(r.nome) ? 'non c\'è più' : 'torna nel parco'}</div></div></div>;
  if (r.tipo === 'aggiunta') return <div class="dr"><span class="g">{g}</span><div><div class="nv">{hm(r.dopo!)} {r.nome}</div></div></div>;
  if (r.tipo === 'ora' || r.tipo === 'rientro') return <div class="dr"><span class="g">{g}</span><div><s>{r.prima !== undefined ? hm(r.prima) : ''} {r.nome}</s><div class="nv">{r.dopo !== undefined ? hm(r.dopo) : ''} {r.nome}</div></div></div>;
  return <div class="dr"><span class="g">{g}</span><div><b style="font-weight:600">{r.nome}</b><div class="mu" style="font-size:13px">{r.testo}</div></div></div>;
}

// ---------- impostazioni degli avvisi ----------

function ImpostazioniAvvisi(p: { imp: Imp }) {
  const [s, setS] = useState<Impostazioni>(IMPOSTAZIONI_AVVISI);
  const [msg, setMsg] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  useEffect(() => { leggiImpostazioniAvvisi().then(setS); }, []);
  const cambia = (x: Partial<Impostazioni>) => { const n = { ...s, ...x }; setS(n); salvaImpostazioniAvvisi(n); };
  const t = (k: keyof Impostazioni, n: string, d: string) => <button class="tog" role="switch" aria-checked={!!s[k]} onClick={() => cambia({ [k]: !s[k] } as Partial<Impostazioni>)}><span><b>{n}</b><small>{d}</small></span><i /></button>;
  const sup = supportoNotifiche();
  const col = collegamento();
  const permesso = typeof Notification !== 'undefined' ? Notification.permission : 'default';
  async function attiva() {
    if (!col) { setMsg('Per le notifiche ad app chiusa serve il servizio in rete: indirizzo in Impostazioni › Servizi.'); return; }
    setInCorso(true);
    try { const r = await attivaNotifiche(col, questoTelefono()!.id); setMsg(r.messaggio); registraEvento('azione', `notifiche: ${r.esito}`); }
    catch (e) { setMsg((e as Error).message); } finally { setInCorso(false); }
  }
  async function prova() {
    if (!col) return;
    setInCorso(true);
    try { const r = await notificaDiProva(col, questoTelefono()!.id); setMsg(r === 'inviata' ? 'Notifica di prova inviata: dovrebbe arrivare tra pochi secondi.' : r === 'scaduta' ? 'Iscrizione scaduta: toccate di nuovo "Attiva le notifiche".' : 'Il servizio non è riuscito a mandarla. Riprovate tra poco.'); }
    catch (e) { setMsg((e as Error).message); } finally { setInCorso(false); }
  }
  return <div class="gd sv">
    <Barra t="La Sentinella" sub="Cosa controlla e quando vi avvisa" indietro="#/adesso/avvisi" />
    <div class="pg">
      <div class="ragion" style="margin-top:4px"><Sn /><p style="margin-top:6px">Controllo il piano mentre siete in giro. Non cambio mai niente da sola: vi avviso, vi propongo, e decidete voi.</p></div>
      <div class="sec"><h3>Cosa controllo</h3></div>
      <div class="set">
        {t('meteo', 'Meteo', 'ogni 30 minuti con il servizio, e all\'apertura dell\'app')}
        {t('aperture', 'Aperture e chiusure', 'orari dei luoghi del giorno, ogni mattina')}
        {t('mezzi', 'Mezzi pubblici', 'guasti e lavori sulle linee che usate (quando c\'è una fonte)')}
        {t('voli', 'Voli e trasferimenti', 'dal giorno prima di ogni volo')}
        {t('ritmo', 'Ritmo della giornata', 'se siete molto indietro rispetto al piano')}
      </div>
      <div class="sec"><h3>Quando avvisarvi</h3></div>
      <div class="seg2" role="group" aria-label="Quando avvisarvi">{([['subito', 'Subito, se serve decidere'], ['sera', 'Un riassunto la sera']] as const).map(([k, n]) => <button aria-pressed={s.quando === k} onClick={() => cambia({ quando: k })}>{n}</button>)}</div>
      <div class="set" style="margin-top:8px">{t('notte', 'Silenzio di notte', 'dalle 23 alle 7, salvo voli e trasferimenti')}</div>
      <div class="sec"><h3>Notifiche</h3><span>{permesso === 'granted' ? 'permesse' : permesso === 'denied' ? 'negate' : 'non attive'}</span></div>
      <div class="card" style="font-size:14px;display:grid;gap:8px">
        <div>Con le notifiche gli avvisi arrivano anche ad app chiusa. Il permesso lo chiede il telefono quando toccate il tasto, non prima.</div>
        <div class="mu">Su iPhone funzionano solo con l'app aggiunta alla schermata Home (Condividi › Aggiungi a Home) e iOS 16.4 o successivo.{!col ? ' Servono anche il servizio in rete e i telefoni collegati (Impostazioni).' : ''}</div>
        {!sup.ok && <div style="color:var(--warn)">{sup.motivo}</div>}
        <div class="row2" style="margin-top:4px"><button class="db tx" disabled={inCorso || !sup.ok} onClick={attiva}>{inCorso ? 'Un momento…' : 'Attiva le notifiche'}</button>
          {col && permesso === 'granted' && <button class="db ln" disabled={inCorso} onClick={prova}>Notifica di prova</button>}</div>
        {msg && <div role="status" style="font-weight:600">{msg}</div>}
      </div>
      <div class="sec"><h3>Come funziona</h3></div>
      <div class="card" style="font-size:14px;display:grid;gap:8px">
        <div>Quando l'app è chiusa, i controlli li fa un piccolo servizio in rete. Riceve solo orari, luoghi e numeri di volo: mai documenti, codici di prenotazione o la vostra chiave.</div>
        <div class="mu">Il servizio non usa l'intelligenza artificiale: confronta dati. Claude entra in gioco solo quando aprite l'avviso, per proporvi le soluzioni.</div>
      </div>
      <div class="spacer2" />
    </div>
  </div>;
}
