// Cerca (fetta 4): una barra sola per trovare posti o fare domande, la proposta legata al momento, i criteri per tipo,
// i risultati con la mappa sopra e le schede sotto, il confronto, la scelta che entra nel piano con "cosa cambia".
// Nasce dal markup e dal CSS del prototipo approvato percorsi/cerca (tutto sotto .cr, vedi cerca.css).
// Il codice filtra e ordina (motore/cerca.ts); il Cercatore scrive il parere: una chiamata per ricerca.
import './cerca.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Map as MLMap, Marker } from 'maplibre-gl';
import { useCtx, toast, type CtxPrepara } from './prepara';
import { GI, minutiIn, dataIn, dataLunga, iconaMeteo, tramontoMin } from './giornata';
import { Icone } from '../ui/icone';
import { stileBase, ricolora } from '../ui/mappa';
import { calcolaGiorno, cosaCambia, hm, nomeVoce, type Riga, type Giorno, type Cambio, type Luogo, type Punto } from '../motore/piano';
import { conAnticipo, statoAdesso, prossimaVoce, ultimaVoce, fineRiga } from '../motore/giornata';
import { CAT, criteriBase, valuta, ordina, allargamento, migliore, capisci, affina, etichetta, fasciaTesto, prezzoDoppio, proposta, momentoPer, conIlPosto, cucinaDa,
  type TipoCerca, type Criteri, type Posto, type Risultato, type Escluso, type Ordine, type Momento } from '../motore/cerca';
import { fiorini, euro, inEuro } from '../motore/valuta';
import { cercaPosti, type Fonte } from '../servizi/posti';
import { parere as chiediParere, leggiFoto, chiediInfo, type Parere, type LetturaFoto, type RispostaInfo } from '../ai/cercatore';
import { ErroreAI } from '../ai/errore';
import { simulatoAttivo, modoSimulato } from '../ai/simulato';
import { salvaPiano, salvaLuogo, ricorda, memorizza } from '../dati/db';
import type { Dati, Salva } from '../main';
import type { Impostazioni } from '../dati/db';

type RigaV = Extract<Riga, { t: 'voce' }>;
// "al Parlamento", "alla Basilica", "alle Terme" (come in Adesso)
const alA = (nome: string) => (/^(Parlamento|Mercato|Museo|Castello|Bastione|Ponte|Teatro)/.test(nome) ? `al ${nome}` : /^(Opera|Isola|Basilica|Grande|Chiesa|Casa|Cittadella|Piazza|Crociera|Funicolare|Pasticceria|Sinagoga)/.test(nome) ? `alla ${nome}` : /^(Terme|Scarpe)/.test(nome) ? `alle ${nome}` : `a ${nome}`);
const CK = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10" /></svg>;
const EDIT = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>;
const FLAG = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 21V4h11l-2 4 2 4H5" /></svg>;
const BIG = () => <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 12l5 5 9-10" /></svg>;

export function FirmaC(p: { t?: string }) {
  return <span class="firma"><i aria-hidden="true"><Icone.cercatore /></i>{p.t ?? 'Cercatore'}{modoSimulato() && p.t !== '' && <span class="sim-tag" title="Claude simulato: risposte registrate, nessuna spesa">simulato</span>}</span>;
}

/** "#/cerca/2026-12-16/1240": giorno e ora di prova (solo in anteprima, come in Adesso). */
function leggiProva(hash: string): { data: string; min: number } | null {
  const m = hash.match(/^#\/cerca\/(\d{4}-\d\d-\d\d)(?:\/(\d\d):?(\d\d))?/);
  return m ? { data: m[1], min: m[2] ? Number(m[2]) * 60 + Number(m[3]) : 12 * 60 + 40 } : null;
}
const iniziali = (n: string) => n.split(' ').filter((w) => /^[A-ZÁÉÍÓÖŐÚÜŰ]/.test(w)).slice(0, 2).map((w) => w[0]).join('') || n[0];
const voto = (x: Posto) => (x.voto ? <><span class="stelle">★ {String(x.voto).replace('.', ',')}</span>{x.recensioni ? <span class="mu"> ({x.recensioni.toLocaleString('it-IT')})</span> : null}</> : null);
const comeArrivo = (x: Risultato) => `${x.min} min ${x.modo === 'mezzi' ? 'coi mezzi' : 'a piedi'}`;
const portami = (x: Punto, modo: 'piedi' | 'mezzi' = 'piedi') => `https://www.google.com/maps/dir/?api=1&destination=${x.lat},${x.lng}&travelmode=${modo === 'mezzi' ? 'transit' : 'walking'}`;

type Scr = 'home' | 'criteri' | 'ris' | 'info' | 'foto' | 'fatto';
type Sh = { k: 'scheda'; id: string } | { k: 'confronto' } | { k: 'cambia'; x: Risultato; nuovo: Giorno[]; luogo: Luogo; c: Cambio; tit: string } | { k: 'pref' } | { k: 'citta' };
interface Fatto { tit: string; sub: string; x: Risultato; luogoId: string; giorno: Giorno | null }
interface Pref { noTur: boolean; max: number }

export function CercaSchermata(p: { dati: Dati; imp: Impostazioni; salva: Salva; hash: string }) {
  const ctx = useCtx(p.dati, p.imp);
  const anteprima = simulatoAttivo(p.imp);
  const prova = anteprima ? leggiProva(p.hash) : null;
  const [scr, setScr] = useState<Scr>('home');
  // senza rete Cerca non può trovare posti né rispondere: lo dice subito (fetta 7, offline completo)
  const [inRete, setInRete] = useState(navigator.onLine);
  useEffect(() => { const f = () => setInRete(navigator.onLine); addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f); }; }, []);
  const [cat, setCat] = useState<TipoCerca>('mangiare');
  const [cr, setCr] = useState<Criteri>(criteriBase('mangiare'));
  const [fonte, setFonte] = useState<Fonte | null>(null);
  const [web, setWeb] = useState<Posto[]>([]);
  const [par, setPar] = useState<Parere | null>(null);
  const [parErr, setParErr] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  const [ord, setOrd] = useState<Ordine>('voi');
  const [att, setAtt] = useState<string | null>(null);
  const [cmp, setCmp] = useState<string[]>([]);
  const [sh, setSh] = useState<Sh | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [aperti, setAperti] = useState(false);
  const [info, setInfo] = useState<{ q: string; r?: RispostaInfo; err?: string }[]>([]);
  const [foto, setFoto] = useState<{ url: string; r?: LetturaFoto; err?: string } | null>(null);
  const [fatto, setFatto] = useState<Fatto | null>(null);
  const [pref, setPref] = useState<Pref>({ noTur: true, max: 10 });
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { ricorda<Pref>('cerca-pref').then((r) => r && setPref(r.valore)); }, []);
  useEffect(() => { scrollTo(0, 0); }, [scr]);

  const v = p.dati.viaggio;
  const fuso = ctx?.dest.fuso ?? 'Europe/Budapest';
  const ora = new Date();
  const data = prova?.data ?? dataIn(ora, fuso);
  const t = prova?.min ?? minutiIn(ora, fuso);
  const g = ctx?.piano?.giorni.find((x) => x.data === data) ?? null;
  const calc = useMemo(() => (ctx && g ? conAnticipo(calcolaGiorno(g.voci, ctx.contesto(data))) : null), [ctx, g, data]);
  const nomeR = (r: RigaV) => (ctx ? nomeVoce(r.voce, ctx.mappa) : '');
  const casa = ctx?.alloggio ?? { lat: 47.4979, lng: 19.0402, nome: 'Centro' };
  const m: Momento = useMemo(() => momentoPer(cat, data, t, calc, casa, nomeR), [cat, data, t, calc, ctx]);
  const tutti = useMemo(() => [...(fonte?.posti ?? []), ...web], [fonte, web]);
  const ris = useMemo(() => valuta(tutti, cat, cr, m, ord), [tutti, cat, cr, m, ord]);

  if (!v) return <div class="cr"><div class="pg"><div class="cstato">Prima il viaggio<small>Create il viaggio da Adesso: Cerca usa il piano e l'alloggio per proporvi i posti giusti.</small></div></div></div>;
  if (!ctx) return <div class="cr"><p class="cnota" role="status" style="padding:16px">Carico…</p></div>;

  const st = calc ? statoAdesso(calc, t) : { tipo: 'vuoto' as const };
  const dove = descriviDove(calc, st, t, nomeR);
  const pr = proposta(calc, t, nomeR);
  const conWeb = fonte?.fonte !== 'google';

  // ---------- azioni ----------
  async function apriCat(k: TipoCerca, parziali?: Partial<Criteri>, testoMsg?: string) {
    const base = { ...criteriBase(k), noTur: k === 'servizi' ? false : pref.noTur, ...(k === 'mangiare' || k === 'caffe' ? { max: pref.max } : {}) };
    const c = { ...base, ...parziali };
    setCat(k); setCr(c); setWeb([]); setPar(null); setParErr(null); setCmp([]); setAtt(null); setAperti(false); setOrd('voi'); setMsg(testoMsg ?? null);
    setScr('criteri');
    const mo = momentoPer(k, data, t, calc, casa, nomeR);
    setFonte(null);
    setFonte(await cercaPosti({ chiaveGoogle: ctx!.imp.chiaveGoogle, cat: k, criteri: c, qui: mo.qui }));
  }
  /** Mostra i risultati e chiede il parere al Cercatore: UNA chiamata, dopo il gesto dell'utente. */
  async function mostra(c: Criteri = cr, nota?: string) {
    setScr('ris'); setSh(null); setAtt(null);
    let f = fonte;
    // con Google una cucina scritta a mano si cerca davvero (una richiesta)
    if (ctx!.imp.chiaveGoogle && cucinaDa(c.testo) && f?.fonte === 'google') { f = await cercaPosti({ chiaveGoogle: ctx!.imp.chiaveGoogle, cat, criteri: c, qui: m.qui }); setFonte(f); }
    const r = valuta([...(f?.posti ?? []), ...web], cat, c, m, ord);
    setPar(null); setParErr(null); setInCorso(true);
    try {
      const pa = await chiediParere({ chiave: ctx!.imp.chiave ?? '', livello: ctx!.imp.livello, citta: ctx!.dest.nome, cat, criteri: c, momento: { ...m, dove: dove.breve }, risultati: r.out, esclusi: r.esc,
        preferenze: preferenze(pref, ctx!), conWeb: f?.fonte !== 'google' });
      const oggi = new Date().toISOString().slice(0, 10);
      const nuovi: Posto[] = pa.nuovi.map((n, i) => ({ id: `w-${i}-${n.nome.toLowerCase().replace(/[^a-z]+/g, '').slice(0, 12)}`, nome: n.nome, cat, genere: n.genere, lat: n.lat, lng: n.lng,
        tag: cat === 'mangiare' ? ['mondo'] : [], cucina: cucinaDa(c.testo) ? [cucinaDa(c.testo)!] : [], fascia: n.fascia, ft: n.ft ?? undefined, orari: null, piatti: n.piatti.map((x) => [x.nome, x.ft] as [string, number]),
        pro: [n.perche], fonte: 'web', fonteWeb: n.fonte, controllato: oggi }));
      setWeb(nuovi);
      setPar({ ...pa, pareri: [...pa.pareri, ...nuovi.map((n) => ({ id: n.id, perche: n.pro![0] }))] });
      if (nota) setMsg(nota);
    } catch (e) { setParErr(e instanceof ErroreAI ? e.message : 'Il Cercatore non ha risposto: i posti qui sotto li ha scelti e ordinati l\'app.'); }
    finally { setInCorso(false); }
  }
  function barra(q: string) {
    const r = capisci(q);
    if (r.info) { chiedi(q); return; }
    const parti = Object.entries(r.criteri).filter(([, x]) => (Array.isArray(x) ? x.length : x !== undefined && x !== '')).length;
    apriCat(r.cat, r.criteri, parti ? 'Ho capito questo dalla vostra frase: controllate e cambiate quello che non va.' : undefined);
  }
  async function chiedi(q: string) {
    setScr('info');
    setInfo((x) => [...x, { q }]);
    try { const r = await chiediInfo({ chiave: ctx!.imp.chiave ?? '', livello: ctx!.imp.livello, citta: ctx!.dest.nome, domanda: q, dove: dove.breve }); setInfo((x) => x.map((y) => (y.q === q && !y.r ? { q, r } : y))); }
    catch (e) { const err = e instanceof ErroreAI ? e.message : 'Il Cercatore non ha risposto. Riprovate tra poco.'; setInfo((x) => x.map((y) => (y.q === q && !y.r ? { q, err } : y))); }
  }
  async function fotografa(f: File) {
    const url = URL.createObjectURL(f);
    setFoto({ url }); setScr('foto');
    try {
      const dati = await new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = ko; r.readAsDataURL(f); });
      const tipo = (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(f.type) ? f.type : 'image/jpeg') as 'image/jpeg';
      const r = await leggiFoto({ chiave: ctx!.imp.chiave ?? '', livello: ctx!.imp.livello, citta: ctx!.dest.nome, immagine: { dati, tipo } });
      setFoto({ url, r });
    } catch (e) { setFoto({ url, err: e instanceof ErroreAI ? e.message : 'Non sono riuscito a leggere la foto. Riprovate con più luce.' }); }
  }
  function voce() {
    const SR = (window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition;
    if (!SR) { toast('La voce non è disponibile in questo browser: usate il microfono della tastiera.'); return; }
    const r = new SR(); r.lang = 'it-IT'; r.interimResults = false;
    r.onresult = (e) => { const q = e.results[0]?.[0]?.transcript; if (q) barra(q); };
    r.onerror = () => toast('Non ho sentito bene: riprovate.');
    r.start(); toast('Vi ascolto…');
  }
  function scegli(x: Risultato) {
    const piano = ctx!.piano;
    const luogo: Luogo = { id: 'cerca-' + x.id, nome: x.nome, lat: x.lat, lng: x.lng, tipo: cat === 'servizi' ? 'altro' : 'locale', zona: undefined, durata: 60, orari: x.orari, allAperto: false,
      prenotare: /prenot/.test(x.attesa ?? ''), nota: x.nota, fonte: x.fonte === 'google' ? 'google' : 'ai', verificato: x.fonte === 'google', controllato: x.controllato, googleId: x.googleId,
      fonteWeb: x.fonteWeb, stato: 'parco', aggiunto: new Date().toISOString() };
    if (!piano || !g || !calc) { setSh({ k: 'cambia', x, nuovo: [], luogo, c: { righe: [], nuoviAvvisi: [], avvisiRisolti: [] }, tit: `${x.nome} tra le idee?` }); return; }
    const nuovoG = conIlPosto(g, calc, cat, luogo.id, t, m.slot);
    const nuovo = piano.giorni.map((d) => (d.data === data ? nuovoG : d));
    const cx = (d: string) => { const c = ctx!.contesto(d); return { ...c, luoghi: { ...c.luoghi, [luogo.id]: luogo } }; };
    const tit = cat === 'mangiare' ? `${m.slot?.tipo === 'cena' ? 'Cena' : 'Pranzo'} da ${x.nome}?` : cat === 'bere' ? `${x.nome}, stasera?` : `${x.nome}, adesso?`;
    setSh({ k: 'cambia', x, nuovo, luogo, c: cosaCambia(piano.giorni, nuovo, cx), tit });
  }
  async function conferma(s: Extract<Sh, { k: 'cambia' }>) {
    await salvaLuogo(s.luogo);
    let giorno: Giorno | null = null;
    if (s.nuovo.length) {
      await salvaPiano({ ...ctx!.piano!, giorni: s.nuovo }, { testo: `${s.x.nome} scelto in Cerca`, da: 'voi' });
      giorno = s.nuovo.find((d) => d.data === data) ?? null;
    }
    await ctx!.ricarica();
    const cx = (d: string) => { const c = ctx!.contesto(d); return { ...c, luoghi: { ...c.luoghi, [s.luogo.id]: s.luogo } }; };
    const cg = giorno ? calcolaGiorno(giorno.voci, cx(data)) : null;
    const r = cg?.righe.find((y): y is RigaV => y.t === 'voce' && y.voce.luogoId === s.luogo.id);
    const sub = !r ? 'Aggiunto alle idee del viaggio: lo trovate in Prepara.' : cat === 'mangiare' ? `${comeArrivo(s.x)} · a tavola dalle ${hm(r.ora)} alle ${hm(r.fine)}` : cat === 'bere' ? `stasera dalle ${hm(r.ora)}, dopo la cena` : `${comeArrivo(s.x)} · dalle ${hm(r.ora)} alle ${hm(r.fine)}`;
    setFatto({ tit: cat === 'mangiare' ? `${m.slot?.tipo === 'cena' ? 'Cena' : 'Pranzo'} da ${s.x.nome}` : s.x.nome, sub, x: s.x, luogoId: s.luogo.id, giorno });
    setSh(null); setScr('fatto'); toast('Fatto. Da qui cambia solo se lo decidete voi.');
  }
  const tema = () => p.salva((i) => ({ ...i, tema: document.documentElement.classList.contains('B') ? 'chiaro' : 'notte' }));
  const notte = typeof document !== 'undefined' && document.documentElement.classList.contains('B');

  // ---------- barra in alto ----------
  const meteoG = ctx.meteo?.giorni.find((x) => x.data === data);
  const oraMeteo = meteoG?.ore?.find((o) => o.ora === Math.floor(t / 60));
  const tram = tramontoMin(data, casa, fuso);
  const Top = (q: { t: string; sub?: string; back?: () => void }) => (
    <div class="top">
      {q.back && <button class="ib" aria-label="Indietro" onClick={q.back}><GI.back /></button>}
      <div class="tt"><h1>{q.t}</h1>{q.sub && <div class="sub">{q.sub}</div>}</div>
      {!q.back && (oraMeteo || meteoG) && (() => { const I = iconaMeteo(oraMeteo?.c ?? 0, tram !== undefined && t >= tram); return <a class="wx num" href="#/strumenti/meteo" aria-label="Meteo"><I />{oraMeteo ? oraMeteo.t : meteoG!.max}°</a>; })()}
      <button class="ib" aria-label={notte ? 'Tema chiaro' : 'Tema notte'} onClick={tema}>{notte ? <GI.sun /> : <GI.moon />}</button>
    </div>
  );

  // ---------- schermate ----------
  let corpo: ComponentChildren;
  if (scr === 'home') {
    corpo = <>
      <Top t="Cerca" sub={`${dataLunga(data)} · ${hm(t)}`} />
      {anteprima && <ProvaMomento data={data} t={t} v={v} />}
      <div class="pg">
        {!inRete && <div class="avv" role="alert"><span class="ic"><GI.warn /></span><div><b>Senza rete Cerca non funziona</b> Per trovare posti e rispondere serve internet. Il piano, i documenti e la scheda sicurezza si aprono lo stesso.</div></div>}
        <div class="ctx"><span class="ic"><GI.pin /></span><div><b>{dove.titolo}</b><span class="mu">{dove.piano}</span></div></div>
        <form class="big" onSubmit={(e) => { e.preventDefault(); const q = String(new FormData(e.currentTarget).get('q') ?? '').trim(); if (q) barra(q); }}>
          <input name="q" aria-label="Cosa cercate" placeholder="Cosa cercate?" autocomplete="off" enterkeyhint="search" />
          <button type="button" class="ic2" aria-label="Fotografate un menu, un monumento o un cartello" onClick={() => fileRef.current?.click()}><Icone.fotocamera /></button>
          <button type="button" class="ic2" aria-label="Dite cosa cercate" onClick={voce}><Icone.voce /></button>
          <button type="submit" aria-label="Cerca"><GI.srch /></button>
        </form>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden aria-label="Foto da spiegare" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) fotografa(f); (e.target as HTMLInputElement).value = ''; }} />
        <div class="hint">Per esempio: «gulasch buono e non caro», «farmacia aperta», «si lascia la mancia?». Con la fotocamera vi spiego un menu o un cartello.</div>
        <div class="now"><FirmaC /><h2>{pr.titolo}</h2><p>{pr.testo}</p><button class="cb as full" onClick={() => apriCat(pr.cat)}>{pr.bottone}</button></div>
        <div class="sec"><h3>Cosa cercate</h3></div>
        <div class="tipi">
          {(['mangiare', 'caffe', 'bere', 'servizi'] as TipoCerca[]).map((k) => <button class="tipo" onClick={() => apriCat(k)}><span class="ic" style={{ background: CAT[k].col }} aria-hidden="true">{CAT[k].em}</span><span><b>{CAT[k].n}</b><small>{CAT[k].d}</small></span></button>)}
          <button class="tipo wide" onClick={() => setScr('info')}><span class="ic" style="background:var(--as)" aria-hidden="true">?</span><span><b>Informazioni e curiosità</b><small>mance, biglietti, cosa c'è dietro un palazzo</small></span></button>
        </div>
        <div class="sec"><h3>Cosa so di voi</h3><button class="lnk" onClick={() => setSh({ k: 'pref' })}>Modifica</button></div>
        <div class="pref">{preferenze(pref, ctx).map((x) => <span>{x}</span>)}</div>
        <div class="cnota">L'ho imparato in Prepara e dalle vostre scelte. È il punto di partenza di ogni ricerca: nelle domande potete sempre cambiarlo.</div>
        <div class="cnota">{ctx.imp.chiaveGoogle ? 'I posti arrivano da Google Places, con voti e orari aggiornati.' : 'Senza la chiave di Google uso il catalogo dell\'app (orari e prezzi stimati, da verificare) e, se non basta, la ricerca web del Cercatore, sempre con la fonte.'} Distanze e tempi sono stime in linea retta.</div>
        <div class="spacer" />
      </div>
    </>;
  } else if (scr === 'criteri') {
    const c = CAT[cat];
    const n = fonte ? ris.out.length : null;
    const gia = cat === 'bere' ? [`Per stasera: dopo la cena, verso le ${hm(m.ora)}`, `Partite da ${dove.zona(m.qui)}`] : cat === 'mangiare' && m.slot ? [`${dove.titolo}`, `Tempo: dalle ${hm(m.slot.da)} alle ${hm(m.slot.a)}${m.dopo ? `, poi ${m.dopo.nome} alle ${hm(m.dopo.ora)}` : ''}`, 'Solo posti aperti quando arrivate'] : [dove.titolo, 'Solo posti aperti quando arrivate'];
    corpo = <>
      <Top t={titoloCat(cat, m)} back={() => setScr('home')} />
      <div class="pg">
        <FirmaC /><div style="font-size:15px;margin-top:6px">{msg ?? 'Vi chiedo solo quello che non so già. Potete scegliere più risposte, o scrivermi in fondo.'}</div>
        <div class="ccard" style="margin-top:12px"><div class="lbl">Già so</div><div class="gia">{gia.map((x) => <div><span><CK /></span><span>{x}</span></div>)}</div></div>
        {c.gruppi.map((gr) => <div class="grp"><h4>{gr.n}<small>{gr.multi ? 'anche più di una' : 'una sola'}</small></h4>
          <div class="copz">{gr.opz.map(([id, nome, sotto]) => {
            const on = cr[gr.id].includes(id);
            const s2 = gr.id === 'prezzo' ? fasciaTesto(cat, id, ctx.imp.cambio) : sotto;
            return <button aria-pressed={on} class={on ? 'on' : ''} onClick={() => setCr({ ...cr, sorpresa: false, [gr.id]: gr.multi ? (on ? cr[gr.id].filter((x) => x !== id) : [...cr[gr.id], id]) : [id] })}>{nome}{s2 && <small>{s2}</small>}</button>;
          })}</div>
          {gr.id === 'cosa' && cat !== 'servizi' && <div class="apri2">
            <button onClick={() => setSh({ k: 'citta' })}>Cosa offre la città</button>
            <button onClick={() => { const c2 = { ...cr, cosa: [], testo: '', sorpresa: true }; setCr(c2); mostra(c2); }}>Sorprendimi</button>
          </div>}
          {gr.id === 'cosa' && cat !== 'servizi' && <input class="ctxt" aria-label="Dettagli" value={cr.testo} placeholder={cat === 'mangiare' ? 'Dettagli: per esempio «cucina georgiana»' : 'Dettagli: per esempio «con musica dal vivo»'} onInput={(e) => setCr({ ...cr, sorpresa: false, testo: (e.target as HTMLInputElement).value })} />}
        </div>)}
        <div class="grp"><h4>Come arrivarci<small>tempo totale massimo</small></h4>
          <div class="copz">{([['piedi', 'A piedi'], ['mezzi', 'Anche con i mezzi', 'tram, metro, bus']] as [Criteri['arrivo'], string, string?][]).map(([id, nome, sotto]) => <button aria-pressed={cr.arrivo === id} class={cr.arrivo === id ? 'on' : ''} onClick={() => setCr({ ...cr, arrivo: id })}>{nome}{sotto && <small>{sotto}</small>}</button>)}</div>
          <div class="copz mini">{[5, 10, 15, 20, 30].map((x) => <button aria-pressed={cr.max === x} class={cr.max === x ? 'on' : ''} onClick={() => setCr({ ...cr, max: x })}>{x} min</button>)}</div>
        </div>
        {cat !== 'servizi' && <button class={`tog ${cr.noTur ? 'on' : ''}`} role="switch" aria-checked={cr.noTur} onClick={() => setCr({ ...cr, noTur: !cr.noTur })}><span>Evita i posti per turisti<small>li metto in fondo, non li nascondo</small></span><i /></button>}
        <div class="spacer" style="height:120px" />
      </div>
      <div class="cta"><button class="cb tx full" disabled={!n} onClick={() => mostra()}>{n === null ? 'Cerco i posti…' : n ? `Mostra ${n} ${n === 1 ? 'posto' : 'posti'} sulla mappa` : cucinaDa(cr.testo) && conWeb ? 'Cerca sul web' : 'Nessun posto: allargate i criteri'}</button>
        {n === 0 && cucinaDa(cr.testo) && conWeb ? null : <small>Il numero si aggiorna mentre scegliete</small>}
        {n === 0 && cucinaDa(cr.testo) && conWeb && <button class="cb as full" style="margin-top:8px" onClick={() => mostra()}>Il Cercatore la cerca sul web</button>}
      </div>
    </>;
  } else if (scr === 'ris') {
    corpo = <Risultati {...{ cat, cr, setCr, m, ris, par, parErr, inCorso, ord, setOrd, att, setAtt, cmp, setCmp, setSh, msg, setMsg, aperti, setAperti, fonte, posti: tutti, mostra, ctx, dove }} indietro={() => setScr('criteri')} />;
  } else if (scr === 'info') {
    corpo = <>
      <Top t="Informazioni e curiosità" back={() => setScr('home')} />
      <div class="pg">
        <FirmaC /><div style="font-size:15px;margin-top:6px">Chiedetemi qualcosa di pratico o una curiosità su quello che avete davanti. Rispondo con la fonte e la data in cui l'ho controllata.</div>
        <form class="big" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; const q = String(new FormData(f).get('q') ?? '').trim(); if (q) { chiedi(q); f.reset(); } }}>
          <input name="q" aria-label="Fate una domanda" placeholder="Fate una domanda" autocomplete="off" enterkeyhint="send" />
          <button type="submit" aria-label="Chiedi"><GI.send /></button>
        </form>
        <div class="qk">{['Si lascia la mancia?', 'Possiamo pagare in euro?', 'Perché si chiama Santo Stefano?', 'Il nostro abbonamento vale sul tram?'].map((q) => <button onClick={() => chiedi(q)}>{q}</button>)}</div>
        <div class="qa">{info.map((a) => <><div class="me">{a.q}</div>
          {!a.r && !a.err && <div class="say"><FirmaC /><p class="mu">Controllo le fonti…</p></div>}
          {a.err && <div class="avv"><span class="ic"><GI.warn /></span><div>{a.err}</div></div>}
          {a.r && <div class="say"><FirmaC /><p>{a.r.risposta}</p><div class="src"><GI.doc />{a.r.fonti.length ? <span>Fonte: {a.r.fonti.map((f, i) => <>{i ? ', ' : ''}<a href={f.url} target="_blank" rel="noopener">{f.titolo}</a></>)} · controllata il {new Date(a.r.fonti[0].data + 'T12:00:00').toLocaleDateString('it-IT')}</span> : <span>Senza fonte sicura: prendetela con cautela</span>}</div></div>}
        </>)}</div>
        <div class="spacer" />
      </div>
    </>;
  } else if (scr === 'foto') {
    corpo = <>
      <Top t={foto?.r?.titolo ?? 'Cosa c\'è nella foto'} back={() => setScr('home')} />
      <div class="pg">
        {foto && <div class="fotoimg"><img src={foto.url} alt="La foto scattata" /></div>}
        {foto && !foto.r && !foto.err && <p class="attesa" role="status">Il Cercatore sta leggendo la foto…</p>}
        {foto?.err && <div class="avv"><span class="ic"><GI.warn /></span><div>{foto.err}</div></div>}
        {foto?.r && <>
          <div class="say" style="margin-top:12px"><FirmaC /><p>{foto.r.spiegazione}</p>{foto.r.consiglio && <p>{foto.r.consiglio}</p>}</div>
          {foto.r.piatti.length > 0 && <div class="piatti"><div class="lbl" style="border:0">Piatti e prezzi</div>{foto.r.piatti.map((x) => <div><span><b>{x.originale}</b> · {x.italiano}<small>{x.descrizione}</small></span><b class="num">{x.ft !== null ? <>{fiorini(x.ft)}<span class="eu">{euro(inEuro(x.ft, ctx.imp.cambio))}</span></> : 'prezzo non letto'}</b></div>)}</div>}
          {foto.r.dubbi.map((d) => <div class="avv"><span class="ic"><GI.warn /></span><div>{d}</div></div>)}
          <div class="cnota">Prezzi letti dalla foto: controllateli sul menu. Gli euro li calcola l'app con il cambio {String(ctx.imp.cambio.ftPerEuro).replace('.', ',')} Ft per euro ({ctx.imp.cambio.fonte}, {new Date(ctx.imp.cambio.data + 'T12:00:00').toLocaleDateString('it-IT')}).</div>
        </>}
        <div class="row2"><button class="cb ln" onClick={() => fileRef.current?.click()}><Icone.fotocamera />Un'altra foto</button><button class="cb ln" onClick={() => setScr('home')}>Torna a Cerca</button></div>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden aria-label="Foto da spiegare" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) fotografa(f); (e.target as HTMLInputElement).value = ''; }} />
        <div class="spacer" />
      </div>
    </>;
  } else if (scr === 'fatto' && fatto) {
    const cx = (d: string) => { const c = ctx.contesto(d); const l = ctx.mappa[fatto.luogoId]; return l ? c : { ...c, luoghi: { ...c.luoghi } }; };
    const cg = fatto.giorno ? calcolaGiorno(fatto.giorno.voci, cx(data)) : null;
    const righe = cg ? cg.righe.filter((r) => (r.t === 'voce' || r.t === 'pasto' || (r.t === 'casa' && r.ora > 0)) && fineRiga(r) >= t) : [];
    corpo = <>
      <Top t="Nel piano" back={() => setScr('home')} />
      <div class="pg"><div class="okbig"><BIG /></div>
        <div class="cstato" style="font-size:28px;margin-top:12px">{fatto.tit}</div>
        <div class="mu" style="font-size:16px">{fatto.sub}</div>
        {fatto.x.nota && <div class="cambio"><FirmaC t="" /><span>{fatto.x.nota}</span></div>}
        {/prenot/.test(fatto.x.attesa ?? '') && <div class="cambio"><FirmaC t="" /><span>Qui conviene telefonare o prenotare online: la Sentinella vi ricorda l'orario.</span></div>}
        {cg && <><div class="sec"><h3>{cat === 'bere' ? 'Stasera' : 'Il resto di oggi'}</h3></div>
          <div class="oggi">{righe.map((r) => { const nuovo = r.t === 'voce' && r.voce.luogoId === fatto.luogoId; const n = r.t === 'voce' ? (nuovo ? fatto.x.nome : nomeR(r)) : r.t === 'pasto' ? (r.tipo === 'pranzo' ? 'Pranzo libero' : 'Cena libera') : 'Rientro in alloggio';
            return <div class={`og ${nuovo ? 'nw' : ''}`}><span class="h num">{hm(r.ora)}</span><span class="b" /><span>{n}{nuovo && <small>appena scelto</small>}</span></div>; })}</div></>}
        <div class="row2"><a class="cb tx" href={portami(fatto.x, fatto.x.modo)} target="_blank" rel="noopener"><GI.wk />Portami lì</a><button class="cb ln" onClick={() => setScr('home')}>Torna a Cerca</button></div>
        <div class="cnota">La scelta resta salvata anche se chiudete l'app. Ora è un luogo del piano: lo vedete in Adesso e in Prepara.</div>
        <div class="spacer" />
      </div>
    </>;
  }

  return (
    <div class="cr">
      {corpo}
      {sh && <Foglio chiudi={() => setSh(null)} etichetta={sh.k === 'cambia' ? 'Cosa cambia' : sh.k === 'confronto' ? 'Confronto' : 'Scheda'}>
        {sh.k === 'scheda' && (() => { const x = ris.out.find((y) => y.id === sh.id); return x ? <Scheda x={x} cat={cat} par={par} ctx={ctx} cmp={cmp} setCmp={setCmp} scegli={scegli} chiudi={() => setSh(null)} m={m} /> : null; })()}
        {sh.k === 'confronto' && <Confronto xs={cmp.map((id) => ris.out.find((y) => y.id === id)).filter((y): y is Risultato => !!y)} cat={cat} ctx={ctx} scegli={scegli} chiudi={() => setSh(null)} />}
        {sh.k === 'cambia' && <Cambia s={sh} cat={cat} conferma={() => conferma(sh)} chiudi={() => setSh(null)} />}
        {sh.k === 'pref' && <Preferenze pref={pref} salva={(x) => { setPref(x); memorizza('cerca-pref', x); setSh(null); }} />}
        {sh.k === 'citta' && <><FirmaC /><h3 style="margin-top:8px">Cosa offre la città qui intorno</h3><div class="mu" style="font-size:14px">I generi che trovo vicino a voi. Toccatene uno per cercarlo.</div>
          <div class="qk">{[...new Set((fonte?.posti ?? []).filter((x) => x.cat === cat).map((x) => x.genere))].map((gn) => <button onClick={() => { setSh(null); const c2 = { ...cr, cosa: [], sorpresa: false, testo: gn }; setCr(c2); }}>{gn}</button>)}</div>
          <div class="cnota">Non trovate quello che volete? Scrivetelo nei dettagli: se qui non c'è, il Cercatore lo cerca sul web.</div>
          <button class="cb gh full" onClick={() => setSh(null)}>Chiudi</button></>}
      </Foglio>}
    </div>
  );
}

interface SpeechRec { lang: string; interimResults: boolean; start: () => void; onresult: (e: { results: { 0?: { transcript: string } }[] }) => void; onerror: () => void }

function titoloCat(cat: TipoCerca, m: Momento) {
  if (cat === 'mangiare') return m.slot?.tipo === 'cena' ? 'Cena qui vicino' : m.slot ? 'Pranzo qui vicino' : 'Mangiare qui vicino';
  return CAT[cat].titolo;
}

function preferenze(p: Pref, ctx: CtxPrepara): string[] {
  const out = [p.noTur ? 'Niente posti turistici' : 'Anche posti turistici', 'Budget medio', `A piedi fino a ${p.max} min`];
  for (const c of ctx.criteri ?? []) if (out.length < 5 && c.titolo.length < 32) out.push(c.titolo);
  return out;
}

/** Dove siete, in parole, dal piano (come in Adesso). Mai l'indirizzo: solo nomi di luoghi pubblici o "in alloggio". */
function descriviDove(calc: ReturnType<typeof calcolaGiorno> | null, st: ReturnType<typeof statoAdesso>, t: number, nomeR: (r: RigaV) => string) {
  const ultima = calc ? ultimaVoce(calc, t) : undefined;
  const nx = calc ? prossimaVoce(calc, t) : undefined;
  const pasto = calc?.righe.find((r): r is Extract<Riga, { t: 'pasto' }> => r.t === 'pasto' && t >= r.ora - 60 && t < r.fine);
  let titolo = 'Siete in alloggio', breve = 'in alloggio (zona del centro)';
  if (st.tipo === 'voce' && st.riga?.t === 'voce') { titolo = `Siete ${alA(nomeR(st.riga))}`; breve = alA(nomeR(st.riga)); }
  else if ((st.tipo === 'spost') && st.riga?.t === 'spost') { titolo = `In viaggio verso ${st.riga.verso}`; breve = `in viaggio verso ${st.riga.verso}`; }
  else if (ultima && st.tipo !== 'sera' && st.tipo !== 'prima') { titolo = `Siete vicino ${alA(nomeR(ultima)).replace(/^a /, 'a ')}`; breve = `vicino ${alA(nomeR(ultima))}`; }
  else if (!calc) { titolo = 'Oggi non c\'è un piano'; breve = 'in centro'; }
  let piano = calc ? (nx ? `Nel piano: poi ${nomeR(nx)} alle ${hm(nx.ora)}` : 'Nel piano non c\'è altro per oggi') : 'Cerco vicino all\'alloggio';
  if (pasto) piano = `Nel piano: ${pasto.tipo === 'pranzo' ? 'pranzo libero' : 'cena libera'} ${hm(pasto.ora)}–${hm(pasto.fine)}${nx && nx.ora >= pasto.fine ? `, poi ${nomeR(nx)} alle ${hm(nx.ora)}` : ''}`;
  return { titolo, breve, piano, zona: (_q: Punto) => (ultima && st.tipo !== 'prima' ? `vicino a ${nomeR(ultima)}` : 'dall\'alloggio') };
}

function ProvaMomento(p: { data: string; t: number; v: { dal: string; al: string } }) {
  const giorni: string[] = [];
  for (let d = new Date(p.v.dal + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= p.v.al; d.setUTCDate(d.getUTCDate() + 1)) giorni.push(d.toISOString().slice(0, 10));
  const d = giorni.includes(p.data) ? p.data : giorni[1] ?? giorni[0];
  const MOM: [number, string][] = [[10 * 60 + 30, 'Mattina'], [12 * 60 + 40, 'Pranzo'], [16 * 60, 'Pomeriggio'], [19 * 60 + 15, 'Cena'], [21 * 60 + 30, 'Sera']];
  const hh = (x: number) => hm(x).replace(':', '');
  return <div class="csim" aria-label="Prova: scegli giorno e ora"><div class="h"><span>Prova · giorno e ora</span><span>solo in anteprima</span></div>
    <div class="ch">{giorni.map((x) => <a class={x === p.data ? 'on' : ''} href={`#/cerca/${x}/${hh(p.t)}`}>{dataLunga(x)}</a>)}</div>
    <div class="ch" style="margin-top:6px">{MOM.map(([x, n]) => <a class={x === p.t && d === p.data ? 'on' : ''} href={`#/cerca/${d}/${hh(x)}`}>{hm(x)} {n}</a>)}</div></div>;
}

function Foglio(p: { chiudi: () => void; children: ComponentChildren; etichetta: string }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') p.chiudi(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return <><div class="vel" onClick={p.chiudi} /><div class="sheet" role="dialog" aria-modal="true" aria-label={p.etichetta}><button class="ib xch" aria-label="Chiudi" onClick={p.chiudi}><GI.x /></button>{p.children}</div></>;
}

function Ph(p: { x: Posto; cls?: string; n?: number; grande?: boolean }) {
  const col = CAT[p.x.cat].col;
  return <div class={`ph ${p.cls ?? ''}`} style={{ background: `linear-gradient(135deg,${col},${col}99)` }} aria-hidden="true">{p.grande ? CAT[p.x.cat].em : iniziali(p.x.nome)}{p.n !== undefined && <em>{p.n}</em>}{p.grande && <small>{p.x.fonte === 'google' ? 'foto non scaricata' : 'senza foto'}</small>}</div>;
}

// ---------- risultati: mappa sopra, schede sotto ----------
function Risultati(p: {
  cat: TipoCerca; cr: Criteri; setCr: (c: Criteri) => void; m: Momento; ris: { out: Risultato[]; esc: Escluso[] }; par: Parere | null; parErr: string | null; inCorso: boolean;
  ord: Ordine; setOrd: (o: Ordine) => void; att: string | null; setAtt: (s: string | null) => void; cmp: string[]; setCmp: (x: string[]) => void; setSh: (s: Sh) => void;
  msg: string | null; setMsg: (s: string | null) => void; aperti: boolean; setAperti: (b: boolean) => void; fonte: Fonte | null; posti: Posto[]; mostra: (c?: Criteri, nota?: string) => void;
  ctx: CtxPrepara; dove: ReturnType<typeof descriviDove>; indietro: () => void;
}) {
  const { cat, cr, ris, par, m } = p;
  const listaRef = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  const chips: string[] = [];
  if (cr.cosa.length) chips.push(etichetta(cat, 'cosa', cr.cosa));
  if (cr.prezzo.length) chips.push(cr.prezzo.map((x) => '€'.repeat(Number(x))).join(' '));
  if (cr.atm.length) chips.push(etichetta(cat, 'atm', cr.atm));
  chips.push(`${cr.arrivo === 'mezzi' ? 'anche coi mezzi' : 'a piedi'}, entro ${cr.max} min`);
  if (cr.noTur && cat !== 'servizi') chips.push('niente turistici');
  if (cr.testo) chips.push(`«${cr.testo}»`);
  if (cr.sorpresa) chips.push('Sorprendimi');
  const alla = ris.out.length < 3 && cat !== 'servizi' ? allargamento(p.posti, cat, cr, m) : null;
  const perVoi = (id: string) => par?.pareri.find((x) => x.id === id)?.perche;
  const seleziona = (id: string, scorri: boolean) => {
    p.setAtt(id);
    if (scorri) listaRef.current?.querySelector(`[data-card="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  const sub = `${ris.out.length} ${ris.out.length === 1 ? 'posto aperto' : 'posti aperti'}${cat === 'bere' ? ` alle ${hm(m.ora)}` : ''} · ordinati per voi`;
  return <div class="res">
    <div class="top"><button class="ib" aria-label="Indietro" onClick={p.indietro}><GI.back /></button><div class="tt"><h1>{titoloCat(cat, m)}</h1><div class="sub">{sub}</div></div></div>
    <div class="rmap"><MappaRis lista={ris.out} m={m} att={p.att} onTocca={(id) => seleziona(id, true)} />
      <div class="leg"><span><i class="io" style="width:12px;height:12px;border-width:2px;box-shadow:none;display:inline-block" />voi</span>{m.dopo && cat === 'mangiare' && <span><FLAG /> {m.dopo.nome.replace(/ (di|del|della|dei|sul|sulla|ungherese)( .*)?$/, '')}, {hm(m.dopo.ora)}</span>}</div></div>
    <div class="fil"><button class="ed" onClick={p.indietro}><EDIT /> Criteri</button>{chips.map((x) => <button onClick={p.indietro}>{x}</button>)}</div>
    <div class="lista" ref={listaRef}>
      {p.msg && <div class="cambio"><FirmaC t="" /><span>{p.msg}</span></div>}
      {p.inCorso && <div class="cambio" role="status"><FirmaC t="" /><span>Il Cercatore sta leggendo i posti trovati…</span></div>}
      {par && !p.inCorso && <div class="cambio"><FirmaC t="" /><span>{par.intro}</span></div>}
      {p.parErr && <div class="avv"><span class="ic"><GI.warn /></span><div>{p.parErr}</div></div>}
      {p.fonte?.avviso && <div class="avv info"><span class="ic"><GI.info /></span><div>{p.fonte.avviso}</div></div>}
      {alla && <div class="cambio"><FirmaC t="" /><span>Pochi risultati. Con {alla.testo} ne trovo {alla.n}. <button class="lnk" onClick={() => { p.setCr(alla.criteri); p.setMsg(`Ho allargato: ${alla.testo}. Restano ${alla.n} posti.`); p.mostra(alla.criteri); }}>Allarga</button></span></div>}
      <div class="ord"><span class="mu">Ordina</span><div class="sg" role="group" aria-label="Ordina">{([['voi', 'Per voi'], ['vicini', 'Più vicini'], ['prezzo', 'Prezzo']] as [Ordine, string][]).map(([k, n]) => <button aria-pressed={p.ord === k} class={p.ord === k ? 'on' : ''} onClick={() => p.setOrd(k)}>{n}</button>)}</div></div>
      {ordina(ris.out, p.ord).map((x) => <div class={`rc ${p.att === x.id ? 'on' : ''}`} data-card={x.id} role="button" tabindex={0} onClick={() => { seleziona(x.id, false); p.setSh({ k: 'scheda', id: x.id }); }}>
        <Ph x={x} n={x.rk} />
        <div class="c"><div class="t">{x.nome}{x.fonte === 'web' && <span class="web">dal web</span>}</div>
          <div class="d">{x.genere}{x.fascia ? ` · ${'€'.repeat(x.fascia)}` : ''} · {comeArrivo(x)}</div>
          <div class="d">{voto(x)}{x.voto ? ' · ' : ''}{x.ft ? <span class="num">{prezzoDoppio(x.ft, p.ctx.imp.cambio)} · </span> : null}{x.orariIgnoti ? 'orari da verificare' : x.chiude !== undefined ? `fino alle ${hm(x.chiude)}` : ''}{cat === 'mangiare' && x.aTavola !== undefined && <> · <span class={x.aTavola >= 45 ? 'ok' : 'no'}>{x.aTavola} min a tavola</span></>}</div>
          {perVoi(x.id) && <div class="pv"><i aria-hidden="true">C</i><span>{perVoi(x.id)}</span></div>}
        </div>
        {cat !== 'servizi' && <button class={`cf ${p.cmp.includes(x.id) ? 'on' : ''}`} aria-label={`Confronta ${x.nome}`} aria-pressed={p.cmp.includes(x.id)} onClick={(e) => { e.stopPropagation(); p.setCmp(p.cmp.includes(x.id) ? p.cmp.filter((y) => y !== x.id) : [...p.cmp, x.id].slice(-3)); }}><span><CK /></span></button>}
      </div>)}
      {ris.esc.length > 0 && <div class="escl">{ris.esc.length} esclusi dai criteri. <button onClick={() => p.setAperti(!p.aperti)}>{p.aperti ? 'Nascondi' : 'Vedi perché'}</button>
        {p.aperti && <ul>{ris.esc.map((e) => <li><span>{e.posto.nome}</span><span>{e.motivo}</span></li>)}</ul>}</div>}
      <div class="cnota">{p.fonte?.fonte === 'google' ? `Dati di Google Places, letti oggi alle ${hm(m.ora)}.` : 'Catalogo dell\'app (orari, prezzi e voti stimati, da verificare); i posti "dal web" li ha trovati il Cercatore, con la fonte.'} Tempi in linea retta, stimati.</div>
    </div>
    <div class="rfoot">
      {p.cmp.length > 0 && <div class="cmpbar"><span>{p.cmp.length} da confrontare{p.cmp.length < 2 ? ': sceglietene un altro' : ''}</span>{p.cmp.length >= 2 && <button class="cb as sm" onClick={() => p.setSh({ k: 'confronto' })}>Confronta</button>}<button class="cb gh sm" onClick={() => p.setCmp([])}>Togli</button></div>}
      <form class="comp" onSubmit={(e) => { e.preventDefault(); const x = q.trim(); if (!x) return; setQ(''); const a = affina(x, cat, cr); const n = valuta(p.posti, cat, a.criteri, m).out.length;
        if (!n && !(cucinaDa(a.criteri.testo) && p.fonte?.fonte !== 'google')) { p.setMsg('Con questa richiesta non resta nessun posto, quindi ho lasciato i criteri com\'erano. Scrivete «allarga» per vedere tutto.'); return; }
        p.setCr(a.criteri); p.setMsg(`${a.msg} ${n === 1 ? 'Resta 1 posto' : `Restano ${n} posti`}.`); p.mostra(a.criteri, `${a.msg} ${n === 1 ? 'Resta 1 posto' : `Restano ${n} posti`}.`); }}>
        <span class="ci" aria-hidden="true"><Icone.cercatore /></span>
        <input aria-label="Affinate la ricerca" placeholder="Affinate: più economico, anche coi mezzi…" value={q} autocomplete="off" enterkeyhint="send" onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        <button type="submit" aria-label="Invia" disabled={!q.trim()}><GI.send /></button>
      </form>
    </div>
  </div>;
}

/** Mappa dei risultati: segnaposti numerati come le schede; toccare l'uno seleziona l'altra. */
function MappaRis(p: { lista: Risultato[]; m: Momento; att: string | null; onTocca: (id: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const mappa = useRef<MLMap | null>(null);
  const mk = useRef<Record<string, HTMLElement>>({});
  const [err, setErr] = useState(false);
  const chiave = JSON.stringify([p.lista.map((x) => [x.id, x.rk]), p.m.qui]);
  useEffect(() => {
    let vivo = true; let mm: MLMap | null = null;
    (async () => {
      try {
        const [ml, s, w] = await Promise.all([import('maplibre-gl'), stileBase(), import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'), import('maplibre-gl/dist/maplibre-gl.css')]);
        ml.setWorkerUrl(w.default);
        if (!vivo || !el.current) return;
        const b = new ml.LngLatBounds(); b.extend([p.m.qui.lng, p.m.qui.lat]); p.lista.forEach((x) => b.extend([x.lng, x.lat]));
        mm = new ml.Map({ container: el.current, style: ricolora(s, document.documentElement.classList.contains('B')), bounds: b, fitBoundsOptions: { padding: { top: 40, bottom: 46, left: 36, right: 36 }, maxZoom: 16.5 }, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
        mm.touchZoomRotate.disableRotation(); mappa.current = mm; mk.current = {};
        const add = (e: HTMLElement, ll: [number, number]): Marker => new ml.Marker({ element: e }).setLngLat(ll).addTo(mm!);
        const io = document.createElement('div'); io.className = 'io'; io.setAttribute('aria-label', 'Voi'); add(io, [p.m.qui.lng, p.m.qui.lat]);
        if (p.m.dopo?.punto) { const e = document.createElement('div'); e.className = 'mk tp'; e.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 21V4h11l-2 4 2 4H5"/></svg>'; add(e, [p.m.dopo.punto.lng, p.m.dopo.punto.lat]); }
        for (const x of p.lista) {
          const e = document.createElement('button'); e.className = 'mk'; e.textContent = String(x.rk); e.style.background = CAT[x.cat].col; e.setAttribute('aria-label', `${x.rk}. ${x.nome}`);
          e.addEventListener('click', (ev) => { ev.stopPropagation(); p.onTocca(x.id); });
          add(e, [x.lng, x.lat]); mk.current[x.id] = e;
        }
        mm.on('load', () => el.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
      } catch { if (vivo) setErr(true); }
    })();
    return () => { vivo = false; mm?.remove(); mappa.current = null; };
  }, [chiave]);
  useEffect(() => {
    Object.entries(mk.current).forEach(([k, e]) => e.classList.toggle('on', k === p.att));
    const x = p.lista.find((y) => y.id === p.att);
    if (x && mappa.current) mappa.current.easeTo({ center: [x.lng, x.lat], duration: 400 });
  }, [p.att]);
  return <div class="mappa" role="region" aria-label="Mappa dei posti trovati"><div id="rm" ref={el} style="position:absolute;inset:0" />{err && <div class="mappa-err">La mappa non si carica senza rete.</div>}</div>;
}

// ---------- scheda di un posto ----------
function Scheda(p: { x: Risultato; cat: TipoCerca; par: Parere | null; ctx: CtxPrepara; cmp: string[]; setCmp: (x: string[]) => void; scegli: (x: Risultato) => void; chiudi: () => void; m: Momento }) {
  const { x, cat } = p;
  const serv = cat === 'servizi';
  const cambio = p.ctx.imp.cambio;
  const perche = p.par?.pareri.find((y) => y.id === x.id)?.perche;
  const g = new Date(p.m.data + 'T12:00:00Z').getUTCDay();
  const oggi = x.orari?.filter((o) => o.giorno === g) ?? null;
  return <>
    <Ph x={x} cls="hph" grande />
    <h3>{x.nome}</h3><div class="mu" style="font-size:14px">{x.genere}{x.fascia ? ` · ${'€'.repeat(x.fascia)}` : ''}{x.voto ? ' · ' : ''}{voto(x)}</div>
    <div class="kv">
      <div><small>Come arrivarci</small><b>{comeArrivo(x)}</b>{x.modo === 'mezzi' && <small>a piedi {x.piedi} min</small>}</div>
      <div><small>Oggi</small><b class="num">{oggi === null ? 'da verificare' : oggi.length ? oggi.map((o) => `${hm(o.apre)}–${hm(o.chiude)}`).join(', ') : 'chiuso'}</b></div>
      {x.ft !== undefined && <div><small>A testa, circa</small><b class="num">{fiorini(x.ft)}</b><small>{euro(inEuro(x.ft, cambio))}</small></div>}
      {x.attesa && <div><small>Attesa</small><b>{x.attesa}</b></div>}
      {cat === 'mangiare' && x.aTavola !== undefined && <div><small>A tavola</small><b>{x.aTavola} min</b></div>}
    </div>
    {!serv && (perche || x.nota) && <div class="say" style="margin-top:12px"><FirmaC t="Perché ve lo propongo" />{perche && <p>{perche}</p>}{x.nota && <p>{x.nota}</p>}</div>}
    {serv && x.nota && <div class="say" style="margin-top:12px"><FirmaC t="Da sapere" /><p>{x.nota}</p></div>}
    {((x.pro?.length ?? 0) + (x.contro?.length ?? 0)) > 0 && <div class="rec"><div class="lbl">{x.fonte === 'web' ? 'Cosa dice il web' : 'Cosa dicono le recensioni'}</div><ul>{x.pro?.map((y) => <li class="p"><span>+</span>{y}</li>)}{x.contro?.map((y) => <li class="m"><span>–</span>{y}</li>)}</ul>
      <div class="src"><GI.doc />{x.fonte === 'google' ? <span>Google Places{x.recensioni ? `, ${x.recensioni.toLocaleString('it-IT')} recensioni` : ''} · controllato il {new Date((x.controllato ?? p.m.data) + 'T12:00:00').toLocaleDateString('it-IT')}</span>
        : x.fonteWeb ? <span>Ricerca web del Cercatore: <a href={x.fonteWeb.url} target="_blank" rel="noopener">{x.fonteWeb.titolo}</a> · {new Date(x.fonteWeb.data + 'T12:00:00').toLocaleDateString('it-IT')} · posizione da verificare</span>
        : <span>Catalogo dell'app, simulato: voti e recensioni di esempio, da verificare</span>}</div></div>}
    {(x.piatti?.length ?? 0) > 0 && <div class="piatti"><div class="lbl" style="border:0">Piatti e prezzi</div>{x.piatti!.map(([n, f]) => <div><span>{n}</span><b class="num">{fiorini(f)}<span class="eu">{euro(inEuro(f, cambio))}</span></b></div>)}</div>}
    {serv ? <div class="row2"><a class="cb tx" href={portami(x, x.modo)} target="_blank" rel="noopener"><GI.wk />Portami lì</a><button class="cb ln" onClick={p.chiudi}>Chiudi</button></div> : <>
      <button class="cb as full" style="margin-top:16px" onClick={() => p.scegli(x)}>{cat === 'mangiare' ? `Scegliamo questo per ${p.m.slot?.tipo === 'cena' ? 'la cena' : 'il pranzo'}` : 'Aggiungilo al piano'}</button>
      <div class="row2" style="margin-top:8px"><button class="cb ln" onClick={() => p.setCmp(p.cmp.includes(x.id) ? p.cmp.filter((y) => y !== x.id) : [...p.cmp, x.id].slice(-3))}>{p.cmp.includes(x.id) ? 'Togli dal confronto' : 'Confronta'}</button><a class="cb ln" href={portami(x, x.modo)} target="_blank" rel="noopener"><GI.wk />Portami lì</a></div></>}
  </>;
}

// ---------- confronto fino a tre ----------
function Confronto(p: { xs: Risultato[]; cat: TipoCerca; ctx: CtxPrepara; scegli: (x: Risultato) => void; chiudi: () => void }) {
  const { xs, cat } = p;
  const best = migliore(xs, cat);
  const b = xs.find((x) => x.id === best?.id);
  const minM = Math.min(...xs.map((x) => x.min)), minE = Math.min(...xs.map((x) => x.ft ?? 1e9)), maxV = Math.max(...xs.map((x) => x.voto ?? 0));
  const row = (n: string, f: (x: Risultato) => ComponentChildren, ok?: (x: Risultato) => boolean) => <div class="r"><div>{n}</div>{xs.map((x) => <div class={ok?.(x) ? 'best' : ''}>{f(x)}</div>)}</div>;
  return <>
    <h3>Confronto</h3><div class="mu" style="font-size:14px">In verde il migliore per ogni voce.</div>
    <div class="cmp" style={{ '--n': xs.length } as Record<string, number>}>
      <div class="r hd"><div /> {xs.map((x) => <div>{x.nome}</div>)}</div>
      {row('Arrivare', (x) => comeArrivo(x), (x) => x.min === minM)}
      {row('A testa', (x) => (x.ft ? <span class="num">{fiorini(x.ft)}<br /><span class="mu">{euro(inEuro(x.ft, p.ctx.imp.cambio))}</span></span> : '–'), (x) => x.ft === minE)}
      {cat === 'mangiare' && xs.some((x) => x.aTavola !== undefined) && row('A tavola', (x) => (x.aTavola !== undefined ? `${x.aTavola} min` : '–'), (x) => (x.aTavola ?? 0) >= 45)}
      {row('Voto', (x) => (x.voto ? `★ ${String(x.voto).replace('.', ',')}` : '–'), (x) => !!x.voto && x.voto === maxV)}
      {row('Aperto', (x) => (x.orariIgnoti ? 'da verificare' : x.chiude !== undefined ? `fino alle ${hm(x.chiude)}` : '–'))}
      {row('Attesa', (x) => x.attesa || '–')}
      {row('Turistico', (x) => (x.turistico ? 'sì' : 'no'), (x) => !x.turistico)}
      {row('Da provare', (x) => x.piatti?.[0]?.[0] ?? '–')}
    </div>
    {b && best && <div class="say" style="margin-top:12px"><FirmaC /><p>Per voi oggi sceglierei <b>{b.nome}</b>: {best.motivo}</p></div>}
    <div style="display:grid;gap:8px;margin-top:12px">{xs.map((x) => <button class={`cb ${x === b ? 'as' : 'ln'} full`} onClick={() => p.scegli(x)}>Scegliamo {x.nome}</button>)}</div>
    <button class="cb gh full" onClick={p.chiudi}>Torna ai risultati</button>
  </>;
}

// ---------- cosa cambia, poi conferma ----------
function Cambia(p: { s: Extract<Sh, { k: 'cambia' }>; cat: TipoCerca; conferma: () => void; chiudi: () => void }) {
  const { c, x } = p.s;
  const g = p.cat === 'bere' ? 'stasera' : 'oggi';
  return <div role="region" aria-label="Cosa cambia">
    <FirmaC /><h3 style="margin-top:8px">{p.s.tit}</h3>
    <div class="mu" style="font-size:14px">{p.s.nuovo.length ? 'Ecco cosa cambia nel piano di oggi.' : 'Oggi non c\'è un piano: lo aggiungo alle idee del viaggio, lo ritrovate in Prepara.'}</div>
    {p.s.nuovo.length > 0 && <div class="diff">
      {c.righe.map((r) => <div class="dr"><span class="g">{g}</span><div>
        {r.tipo === 'tolta' ? <><s>{r.prima !== undefined ? hm(r.prima) : ''} {/Pranzo|Cena/.test(r.nome) ? `${r.nome} libero` : r.nome}</s><div class="okk">{/Pranzo|Cena/.test(r.nome) ? `al suo posto: ${x.nome}` : 'torna nel parco'}</div></>
          : r.tipo === 'aggiunta' ? <><div class="nv">{r.dopo !== undefined ? hm(r.dopo) : ''} {r.nome}</div><div class="mu" style="font-size:13px">{comeArrivo(x)}{x.orariIgnoti ? ' · orari da verificare' : ''}</div></>
          : (r.tipo === 'ora' || r.tipo === 'rientro') && r.prima !== undefined && r.dopo !== undefined ? <><s>{hm(r.prima)} {r.nome}</s><div class="nv">{hm(r.dopo)} {r.nome}</div><div class="w">{r.dopo > r.prima ? `${r.dopo - r.prima} min più tardi` : `${r.prima - r.dopo} min prima`}</div></>
          : <><div class="nv">{r.nome}</div><div class="mu" style="font-size:13px">{r.testo}</div></>}
      </div></div>)}
      {c.nuoviAvvisi.filter((a) => !/va prenotato\.$/.test(a.testo)).map((a) => <div class="dr"><span class="g" style="color:var(--warn)">Nota</span><div class="w">{a.testo}</div></div>)}
      {c.avvisiRisolti.map((a) => <div class="dr"><span class="g" style="color:var(--ok)">Risolto</span><div class="okk">{a.testo}</div></div>)}
      {!c.righe.some((r) => r.tipo === 'ora') && <div class="dr"><span class="g">{g}</span><div class="okk">Il resto della giornata non cambia.</div></div>}
    </div>}
    {/prenot/.test(x.attesa ?? '') && <div class="avv"><span class="ic"><GI.warn /></span><span><b>Meglio prenotare</b>Telefonate o prenotate online prima di andare.</span></div>}
    <div class="row2"><button class="cb tx" onClick={p.conferma}>Conferma</button><button class="cb ln" onClick={p.chiudi}>Annulla</button></div>
  </div>;
}

function Preferenze(p: { pref: Pref; salva: (x: Pref) => void }) {
  const [x, setX] = useState(p.pref);
  return <>
    <FirmaC /><h3 style="margin-top:8px">Cosa so di voi</h3><div class="mu" style="font-size:14px">Il punto di partenza di ogni ricerca. Valgono finché non le cambiate.</div>
    <button class={`tog ${x.noTur ? 'on' : ''}`} role="switch" aria-checked={x.noTur} onClick={() => setX({ ...x, noTur: !x.noTur })}><span>Evita i posti per turisti<small>li metto in fondo, non li nascondo</small></span><i /></button>
    <div class="grp"><h4>A piedi, di solito, fino a</h4><div class="copz mini">{[5, 10, 15, 20].map((n) => <button class={x.max === n ? 'on' : ''} aria-pressed={x.max === n} onClick={() => setX({ ...x, max: n })}>{n} min</button>)}</div></div>
    <button class="cb tx full" style="margin-top:16px" onClick={() => p.salva(x)}>Salva</button>
  </>;
}

