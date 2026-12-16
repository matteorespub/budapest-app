import { indicazioniMoovit, MOOVIT_BUDAPEST } from '../motore/link-trasporti';
// Cerca (fetta 4): una barra sola per trovare posti o fare domande, la proposta legata al momento, i criteri per tipo,
// i risultati con la mappa sopra e le schede sotto, il confronto, la scelta che entra nel piano con "cosa cambia".
// Nasce dal markup e dal CSS del prototipo approvato percorsi/cerca (tutto sotto .cr, vedi cerca.css).
// Il codice filtra e ordina (motore/cerca.ts); il Cercatore scrive il parere: una chiamata per ricerca.
import './cerca.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Map as MLMap, Marker } from 'maplibre-gl';
import { useCtx, toast, type CtxPrepara } from './prepara';
import { minutiIn, dataIn, dataLunga } from './giornata';
import { Icone, Mezzi } from '../ui/icone';
import { Testata, Tasto, Firma, BarraAssistente, RigaLuogo, Vuoto, Foglio, Piede, Prova } from '../ui/sistema';
import { Segmenti } from '../ui/componenti';
import { localeDi } from '../motore/destinazioni';
import { stileBase, ricolora } from '../ui/mappa';
import { calcolaGiorno, cosaCambia, hm, nomeVoce, type Riga, type Giorno, type Cambio, type Luogo, type Punto } from '../motore/piano';
import { conAnticipo, statoAdesso, prossimaVoce, ultimaVoce, fineRiga } from '../motore/giornata';
import { CAT, catPer, criteriBase, valuta, allargamento, migliore, capisci, affina, fasciaTesto, prezzoDoppio, proposta, momentoPer, conIlPosto, cucinaDa,
  type TipoCerca, type Criteri, type Posto, type Risultato, type Escluso, type Ordine, type Momento } from '../motore/cerca';
import { fiorini, euro, inEuro } from '../motore/valuta';
import { cercaPosti, firmaRicercaGoogle, fotoSchedaGoogle, dettagliSchedaGoogle, type DettagliPostoGoogle, type Fonte } from '../servizi/posti';
import { parere as chiediParere, leggiFoto, chiediInfo, type Parere, type LetturaFoto, type RispostaInfo } from '../ai/cercatore';
import { ErroreAI } from '../ai/errore';
import { simulatoAttivo } from '../ai/simulato';
import { useTurno, VistaTurno, preferenzeDi, annotaCriterio } from '../ui/turno';
import { classifica } from '../ai/classifica';
import type { ContestoTurno, Turno } from '../ai/turno';
import { salvaPiano, salvaLuogo, ricorda, memorizza } from '../dati/db';
import type { Dati, Salva } from '../main';
import type { Impostazioni } from '../dati/db';

type RigaV = Extract<Riga, { t: 'voce' }>;
// "al Parlamento", "alla Basilica", "alle Terme" (come in Adesso)
const alA = (nome: string) => (/^(Parlamento|Mercato|Museo|Castello|Bastione|Ponte|Teatro)/.test(nome) ? `al ${nome}` : /^(Opera|Isola|Basilica|Grande|Chiesa|Casa|Cittadella|Piazza|Crociera|Funicolare|Pasticceria|Sinagoga)/.test(nome) ? `alla ${nome}` : /^(Terme|Scarpe)/.test(nome) ? `alle ${nome}` : `a ${nome}`);


/** "#/cerca/2026-12-16/1240": giorno e ora di prova (solo in anteprima, come in Adesso). */
function leggiProva(hash: string): { data: string; min: number } | null {
  const m = hash.match(/^#\/cerca\/(\d{4}-\d\d-\d\d)(?:\/(\d\d):?(\d\d))?/);
  return m ? { data: m[1], min: m[2] ? Number(m[2]) * 60 + Number(m[3]) : 12 * 60 + 40 } : null;
}
const voto = (x: Posto) => (x.voto ? <span class="stelle"><Icone.stella />{String(x.voto).replace('.', ',')}{x.recensioni ? <span class="mu"> ({x.recensioni.toLocaleString('it-IT')})</span> : null}</span> : null);
const comeArrivo = (x: Risultato) => x.senzaPartenza ? 'zona città' : `≈ ${x.min} min ${x.modo === 'mezzi' ? 'coi mezzi' : 'a piedi'}`;
const portami = (x: Punto, modo: 'piedi' | 'mezzi' = 'piedi') => `https://www.google.com/maps/dir/?api=1&destination=${x.lat},${x.lng}&travelmode=${modo === 'mezzi' ? 'transit' : 'walking'}`;

type Scr = 'home' | 'criteri' | 'ris' | 'info' | 'foto' | 'fatto';
type Sh = { k: 'scheda'; id: string } | { k: 'confronto' } | { k: 'affina' } | { k: 'cambia'; x: Risultato; nuovo: Giorno[]; luogo: Luogo; c: Cambio; tit: string } | { k: 'pref' } | { k: 'citta' } | { k: 'turno' };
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
  const [gps, setGps] = useState<Punto | null>(null);
  const [gpsStato, setGpsStato] = useState<'attesa' | 'errore' | 'imprecisa' | null>(null);
  const gpsTurno = useRef(0);
  const [sh, setSh] = useState<Sh | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [aperti, setAperti] = useState(false);
  const [info, setInfo] = useState<{ id: number; q: string; r?: RispostaInfo; err?: string }[]>([]);
  const [foto, setFoto] = useState<{ url: string; file: File; r?: LetturaFoto; err?: string; attesa?: boolean } | null>(null);
  const [domandaFoto, setDomandaFoto] = useState('');
  const turnoFoto = useRef(0);
  const ritornoInfo = useRef<Scr>('home');
  const numeroDomanda = useRef(0);
  const [fatto, setFatto] = useState<Fatto | null>(null);
  const idRicerca = useRef(0);
  const [pref, setPref] = useState<Pref>({ noTur: true, max: 10 });
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { ricorda<Pref>('cerca-pref').then((r) => r && setPref(r.valore)); }, []);
  useEffect(() => { scrollTo(0, 0); }, [scr]);
  useEffect(() => () => { if (foto?.url) URL.revokeObjectURL(foto.url); }, [foto?.url]);
  // riaprendo la scheda (o cambiando l'ora di prova) si riparte dalla pagina principale di Cerca
  useEffect(() => { idRicerca.current++; setScr('home'); setSh(null); }, [p.hash]);
  // il Cercatore a parole (turno comune): quando la frase non è un tipo chiaro, o arriva da un altro assistente
  const contestoCerca = useRef<() => ContestoTurno | null>(() => null);
  const eseguiRichiesta = useRef<(r: NonNullable<Turno['ricerca']>) => void>(() => {});
  const tc = useTurno({ imp: p.imp, memoria: `cerca:${prova?.data ?? 'oggi'}`, contesto: () => contestoCerca.current() });
  useEffect(() => {
    if (!ctx) return;
    const x = sessionStorage.getItem('cerca-richiesta');
    if (x) { sessionStorage.removeItem('cerca-richiesta'); try { eseguiRichiesta.current(JSON.parse(x)); } catch { /* richiesta illeggibile: si resta su Cerca */ } }
  }, [!!ctx, p.hash]);

  const v = p.dati.viaggio;
  const fuso = ctx?.dest.fuso ?? 'Europe/Budapest';
  const ora = new Date();
  const data = prova?.data ?? dataIn(ora, fuso);
  const t = prova?.min ?? minutiIn(ora, fuso);
  const g = ctx?.piano?.giorni.find((x) => x.data === data) ?? null;
  const calc = useMemo(() => (ctx && g ? conAnticipo(calcolaGiorno(g.voci, ctx.contesto(data))) : null), [ctx, g, data]);
  const nomeR = (r: RigaV) => (ctx ? nomeVoce(r.voce, ctx.mappa) : '');
  const casa = ctx?.alloggio ?? { lat: 47.4979, lng: 19.0402, nome: 'Centro' };
  const haAlloggio = !!ctx?.alloggio;
  function momentoDi(k: TipoCerca, c: Criteri): Momento {
    const mo = momentoPer(k, data, t, calc, casa, nomeR);
    if (c.origine === 'citta' && ctx) return { ...mo, qui: { lat: ctx.dest.lat, lng: ctx.dest.lng }, slot: undefined, dopo: undefined };
    if (c.origine === 'gps' && gps) return { ...mo, qui: gps };
    return c.origine === 'alloggio' && haAlloggio ? { ...mo, qui: casa } : mo;
  }
  const m: Momento = useMemo(() => momentoDi(cat, cr), [cat, data, t, calc, ctx, cr.origine, gps]);
  const tutti = useMemo(() => [...(fonte?.posti ?? []), ...web], [fonte, web]);
  const ris = useMemo(() => valuta(tutti, cat, cr, m, ord), [tutti, cat, cr, m, ord]);

  if (!v) return <div class="cr"><div class="pg"><div class="cstato">Prima il viaggio<small>Create il viaggio da Adesso: Cerca usa il piano e l'alloggio per proporvi i posti giusti.</small></div></div></div>;
  if (!ctx) return <div class="cr"><p class="cnota" role="status" style="padding:16px">Carico…</p></div>;

  const st = calc ? statoAdesso(calc, t) : { tipo: 'vuoto' as const };
  const dove = descriviDove(calc, st, t, nomeR);
  const pr = proposta(calc, t, nomeR);
  const conWeb = cat !== 'servizi' && fonte?.fonte !== 'google';

  // ---------- azioni ----------
  function scegliOrigine(origine: Criteri['origine']) {
    gpsTurno.current++;
    setGpsStato(null);
    setCr((c) => ({ ...c, origine }));
  }
  function usaGps() {
    const turno = ++gpsTurno.current;
    if (!navigator.geolocation) { setGpsStato('errore'); return; }
    setGpsStato('attesa');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (turno !== gpsTurno.current) return;
      setGps({ lat: coords.latitude, lng: coords.longitude });
      setGpsStato(coords.accuracy > 150 ? 'imprecisa' : null);
      setCr((c) => ({ ...c, origine: 'gps' }));
    }, () => { if (turno === gpsTurno.current) setGpsStato('errore'); },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  }
  async function apriCat(k: TipoCerca, parziali?: Partial<Criteri>, testoMsg?: string) {
    const id = ++idRicerca.current;
    gpsTurno.current++; setGpsStato(null);
    const base = { ...criteriBase(k), noTur: k === 'servizi' ? false : pref.noTur, ...(k === 'mangiare' || k === 'caffe' ? { max: pref.max } : {}) };
    const c = { ...base, ...parziali };
    setCat(k); setCr(c); setWeb([]); setPar(null); setParErr(null); setCmp([]); setAtt(null); setAperti(false); setOrd(ctx!.imp.chiaveGoogle && (k === 'mangiare' || k === 'servizi') ? 'vicini' : 'voi'); setMsg(testoMsg ?? null);
    setScr('criteri');
    const mo = momentoDi(k, c);
    setFonte(null);
    const f = await cercaPosti({ chiaveGoogle: ctx!.imp.chiaveGoogle, cat: k, criteri: c, qui: mo.qui });
    if (id === idRicerca.current) setFonte(f);
  }
  /** Mostra i risultati e chiede il parere al Cercatore: UNA chiamata, dopo il gesto dell'utente. */
  function cambiaOrari(nascondiChiusi: boolean) {
    setCr({ ...cr, nascondiChiusi });
    if (scr === 'ris' && fonte) { idRicerca.current++; setInCorso(false); }
    setPar(null); setMsg(null); setAtt(null); setCmp([]);
  }
  async function mostra(c: Criteri = cr, nota?: string) {
    const m = momentoDi(cat, c);
    const id = ++idRicerca.current;
    setScr('ris'); setSh(null); setAtt(null);
    setPar(null); setParErr(null); setInCorso(true); setWeb([]);
    let f = fonte;
    if (ctx!.imp.chiaveGoogle && (f?.ricerca !== firmaRicercaGoogle(cat, c, m.qui) || f.fonte === 'catalogo')) {
      setFonte(null);
      f = await cercaPosti({ chiaveGoogle: ctx!.imp.chiaveGoogle, cat, criteri: c, qui: m.qui });
      if (id !== idRicerca.current) return;
      setFonte(f);
    }
    const r = valuta(f?.posti ?? [], cat, c, m, ord);
    const consigliabili = r.out.filter((x) => !x.chiusoAllArrivo && !x.cucinaDaVerificare);
    if (r.out.length && !consigliabili.length) { setInCorso(false); return; }
    try {
      const pa = await chiediParere({ chiave: ctx!.imp.chiave ?? '', livello: ctx!.imp.livello, citta: ctx!.dest.nome, cat, criteri: c, momento: { ...m, qui: { lat: ctx!.dest.lat, lng: ctx!.dest.lng }, dove: c.origine === 'gps' ? 'vicino alla posizione attuale (non condivisa con la guida)' : c.origine === 'citta' ? 'ricerca in città' : dove.breve }, risultati: consigliabili, esclusi: r.esc,
        preferenze: preferenze(pref, ctx!), conWeb: cat !== 'servizi' && f?.fonte !== 'google' });
      if (id !== idRicerca.current) return;
      const oggi = new Date().toISOString().slice(0, 10);
      const nuovi: Posto[] = pa.nuovi.map((n, i) => ({ id: `w-${i}-${n.nome.toLowerCase().replace(/[^a-z]+/g, '').slice(0, 12)}`, nome: n.nome, cat, genere: n.genere, lat: n.lat, lng: n.lng,
        tag: cat === 'mangiare' ? ['mondo'] : [], cucina: cucinaDa(c.testo) ? [cucinaDa(c.testo)!] : [], fascia: n.fascia, ft: n.ft ?? undefined, orari: null, piatti: n.piatti.map((x) => [x.nome, x.ft] as [string, number]),
        pro: [n.perche], fonte: 'web', fonteWeb: n.fonte, controllato: oggi }));
      setWeb(cat === 'servizi' ? [] : nuovi);
      setPar({ ...pa, pareri: [...pa.pareri, ...(cat === 'servizi' ? [] : nuovi).map((n) => ({ id: n.id, perche: n.pro![0] }))] });
      if (nota) setMsg(nota);
    } catch (e) { if (id === idRicerca.current) setParErr(e instanceof ErroreAI ? e.message : 'Il Cercatore non ha risposto: i posti qui sotto li ha scelti e ordinati l\'app.'); }
    finally { if (id === idRicerca.current) setInCorso(false); }
  }
  contestoCerca.current = () => ({ assistente: 'cercatore', citta: ctx!.dest.nome, dove: scr === 'ris' ? `Cerca · risultati (${CAT[cat]?.n ?? cat})` : 'Cerca', memoria: `cerca:${prova?.data ?? 'oggi'}`, data, ora: hm(t),
    ...(scr === 'ris' ? { ricerca: { criteri: `${cat}${cr.cosa.length ? `, ${cr.cosa.join(', ')}` : ''}${cr.testo ? `, «${cr.testo}»` : ''}, ${cr.origine === 'citta' ? 'ricerca in città' : (cr.arrivo === 'mezzi' ? 'anche coi mezzi' : 'a piedi') + ' fino a ' + cr.max + ' min'}`,
      risultati: ris.out.slice(0, 8).m