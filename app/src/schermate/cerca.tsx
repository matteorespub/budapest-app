import { ConfrontoMenu, type MemoriaMenu } from '../ui/menu-cerca';
import { domandaMenu } from '../ai/menu';
import { cambiInChiaro, cercaDestinazione, posizioneSulPosto } from '../motore/sul-posto';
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
import { calcolaGiorno, cosaCambia, controllaPiano, stima, hm, nomeVoce, type Riga, type Giorno, type Cambio, type Luogo, type Punto, type Piano } from '../motore/piano';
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
type Sh = { k: 'scheda'; id: string } | { k: 'confronto' } | { k: 'affina' } | { k: 'cambia'; x: Risultato; nuovo: Giorno[]; luogo: Luogo; c: Cambio; tit: string; base?: Piano } | { k: 'pref' } | { k: 'citta' } | { k: 'turno' };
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
  const [salvando, setSalvando] = useState(false);
  const [erroreSalva, setErroreSalva] = useState('');
  const [sh, setSh] = useState<Sh | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [aperti, setAperti] = useState(false);
  const [info, setInfo] = useState<{ id: number; q: string; originale?: string; menu?: MemoriaMenu; r?: RispostaInfo; err?: string }[]>([]);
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
  const oggi = dataIn(ora, fuso);
  const cambio = p.hash.match(/^#\/cerca\/cambio\/(\d{4}-\d\d-\d\d)$/)?.[1];
  const daCambio = !!cambio && cambio === oggi && !!ctx?.piano?.giorni.some((g) => g.data === cambio);
  const rotta = p.hash.match(/^#\/cerca\/destinazione\/(\d{4}-\d\d-\d\d)\/([^/]+)$/);
  const data = daCambio ? cambio! : prova?.data ?? oggi;
  const t = prova?.min ?? minutiIn(ora, fuso);
  const g = ctx?.piano?.giorni.find((x) => x.data === data) ?? null;
  const calc = useMemo(() => (ctx && g ? conAnticipo(calcolaGiorno(g.voci, ctx.contesto(data))) : null), [ctx, g, data]);
  const nomeR = (r: RigaV) => (ctx ? nomeVoce(r.voce, ctx.mappa) : '');
  const casa = ctx?.alloggio ?? { lat: 47.4979, lng: 19.0402, nome: 'Centro' };
  const haAlloggio = !!ctx?.alloggio;
  const gpsCondiviso = daCambio && v ? posizioneSulPosto(v.id, data)?.punto : undefined;
  const origineServizio = (punto: Punto) => !(daCambio && (punto === gpsCondiviso || punto === gps)) ? punto : { lat: Math.round(punto.lat * 100) / 100, lng: Math.round(punto.lng * 100) / 100 };
  function momentoDi(k: TipoCerca, c: Criteri): Momento {
    const mo = momentoPer(k, data, t, calc, casa, nomeR);
    if (c.origine === 'citta' && ctx) return { ...mo, qui: { lat: ctx.dest.lat, lng: ctx.dest.lng }, slot: undefined, dopo: undefined };
    if (c.origine === 'gps' && (gps ?? gpsCondiviso)) return { ...mo, qui: (gps ?? gpsCondiviso)! };
    return c.origine === 'alloggio' && haAlloggio ? { ...mo, qui: casa } : mo;
  }
  const m: Momento = useMemo(() => momentoDi(cat, cr), [cat, data, t, calc, ctx, cr.origine, gps, gpsCondiviso]);
  const tutti = useMemo(() => [...(fonte?.posti ?? []), ...web], [fonte, web]);
  const ris = useMemo(() => valuta(tutti, cat, cr, m, ord), [tutti, cat, cr, m, ord]);

  if (!v) return <div class="cr"><div class="pg"><div class="cstato">Prima il viaggio<small>Create il viaggio da Adesso: Cerca usa il piano e l'alloggio per proporvi i posti giusti.</small><a class="u-tasto pri" href="#/adesso">Vai ad Adesso</a></div></div></div>;
  if (!ctx) return <div class="cr"><p class="cnota" role="status" style="padding:16px">Carico…</p></div>;

  if (rotta) {
    let l: Luogo | undefined;
    try {
      const id = decodeURIComponent(rotta[2]);
      if (ctx.piano?.giorni.find((d) => d.data === rotta[1])?.voci.some((x) => x.luogoId === id)) l = ctx.luoghi.find((x) => x.id === id);
    } catch { /* link non valido */ }
    const punto = posizioneSulPosto(ctx.v.id, rotta[1])?.punto;
    return <div class="cr"><Testata titolo={l?.nome ?? 'Destinazione non trovata'} sotto="Indicazioni per una tappa del piano" indietro={() => { location.hash = `#/prepara/giorno/${rotta[1]}`; }} />
      <div class="u-pagina">{l ? <><p class="u-sec">{[l.zona, l.indirizzo].filter(Boolean).join(' · ')}</p>
        {l.nota && <p class="u-detto">{l.nota}</p>}
        {punto && <p class="u-sec">Da qui, circa {stima(punto, l).piedi} min a piedi. È una stima, non un percorso.</p>}
        <p class="u-did">Nessun cambio al piano. Alle app di navigazione passo solo la destinazione.</p>
        <div class="u-fila">
          {indicazioniMoovit(ctx.dest.id, l, l.nome) && <a class="u-tasto pri" href={indicazioniMoovit(ctx.dest.id, l, l.nome)}>Indicazioni con Moovit</a>}
          <a class="u-tasto sec" href={portami(l, 'piedi')} target="_blank" rel="noopener">Google Maps a piedi</a>
        </div>
        {indicazioniMoovit(ctx.dest.id, l, l.nome) && <p class="u-did"><a href={MOOVIT_BUDAPEST} target="_blank" rel="noopener">Moovit sul web</a>: inserisci la destinazione a mano se non hai l’app.</p>}
      </> : <p class="u-sec">La tappa non è più nel piano o il collegamento non è valido.</p>}
      <div class="u-fila"><a class="u-tasto sec" href={`#/prepara/giorno/${rotta[1]}`}>Torna a Prepara</a><a class="u-tasto sec" href="#/adesso">Vai ad Adesso</a></div></div></div>;
  }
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
    const c: Criteri = { ...base, ...(gpsCondiviso ? { origine: 'gps' as const } : {}), ...parziali };
    setCat(k); setCr(c); setWeb([]); setPar(null); setParErr(null); setCmp([]); setAtt(null); setAperti(false); setOrd(ctx!.imp.chiaveGoogle && (k === 'mangiare' || k === 'servizi') ? 'vicini' : 'voi'); setMsg(testoMsg ?? null);
    setScr('criteri');
    const mo = momentoDi(k, c);
    setFonte(null);
    const f = await cercaPosti({ chiaveGoogle: ctx!.imp.chiaveGoogle, cat: k, criteri: c, qui: origineServizio(mo.qui) });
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
    if (ctx!.imp.chiaveGoogle && (f?.ricerca !== firmaRicercaGoogle(cat, c, origineServizio(m.qui)) || f.fonte === 'catalogo')) {
      setFonte(null);
      f = await cercaPosti({ chiaveGoogle: ctx!.imp.chiaveGoogle, cat, criteri: c, qui: origineServizio(m.qui) });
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
  contestoCerca.current = () => ({ assistente: 'cercatore', citta: ctx!.dest.nome, cambiReali: cambiInChiaro(g), dove: scr === 'ris' ? `Cerca · risultati (${CAT[cat]?.n ?? cat})` : 'Cerca', memoria: `cerca:${prova?.data ?? 'oggi'}`, data, ora: hm(t),
    ...(scr === 'ris' ? { ricerca: { criteri: `${cat}${cr.cosa.length ? `, ${cr.cosa.join(', ')}` : ''}${cr.testo ? `, «${cr.testo}»` : ''}, ${cr.origine === 'citta' ? 'ricerca in città' : (cr.arrivo === 'mezzi' ? 'anche coi mezzi' : 'a piedi') + ' fino a ' + cr.max + ' min'}`,
      risultati: ris.out.slice(0, 8).map((x) => ({ nome: x.nome, ...(x.senzaPartenza ? {} : { minuti: x.min }), ...(x.ft ? { prezzo: `${x.ft} Ft` } : {}), ...(x.chiude ? { aperto: `chiude ${hm(x.chiude)}` } : {}) })), posizione: dove.breve } } : {}),
    preferenze: preferenzeDi(ctx!) });
  eseguiRichiesta.current = (r) => {
    setSh(null);
    if (r.tipo === 'info') { chiedi(r.testo); return; }
    const c = capisci(r.testo);
    apriCat(r.tipo, c.info ? {} : c.criteri, 'Ho capito questo dalla vostra frase: controllate e cambiate quello che non va.');
  };
  function barra(q: string) {
    if (domandaMenu(q)) { void chiedi(q); return; }
    if (/^\s*nome:\s*\S/i.test(q)) {
      const n = q.replace(/^\s*nome:\s*/i, '');
      const tipo = capisci(n);
      if (!tipo.info && tipo.cat === 'servizi' && tipo.criteri.cosa?.includes('spesa')) apriCat('servizi', { ...tipo.criteri, testo: q, nascondiChiusi: false });
      else apriCat('mangiare', { testo: q, nascondiChiusi: false });
      return;
    }
    const r = capisci(q);
    // il codice capisce i tipi chiari; correzioni, preferenze, modifiche, frasi vaghe o senza senso le legge il Cercatore (turno comune)
    const k = classifica(q);
    if (r.info && /\b(?:monumento|quartiere|basilica|museo|castello|ponte|edificio|palazzo|storia|architettura|visitare|vedere|sorge|costruito|costruita|strada|piazza)\b/i.test(q)) { chiedi(q); return; }
    const cercaEsplicito = !r.info && !!r.criteri.testo && /^(?:(?:cerca(?:mi)?|trova(?:mi)?|un|una)\s+)*(?:ristoran|pizzer|caffett|caff[eè]|bar\b|supermerc|alimentari)/i.test(q.trim());
    const daTurno = k.correzione || (k.intento === 'criterio' && !cercaEsplicito) || ['terme', 'togli', 'sposta', 'sostituisci', 'durata', 'aggiungi', 'stanchi', 'senza_senso'].includes(k.intento);
    if (daTurno && !r.info) { setSh({ k: 'turno' }); tc.invia(q); return; }
    if (r.info) { chiedi(q); return; }
    const parti = Object.entries(r.criteri).filter(([, x]) => (Array.isArray(x) ? x.length : x !== undefined && x !== '')).length;
    apriCat(r.cat, r.criteri, parti ? 'Ho capito questo dalla vostra frase: controllate e cambiate quello che non va.' : undefined);
  }
  async function chiedi(q: string, titolo?: string) {
    if (scr !== 'info') ritornoInfo.current = scr;
    setScr('info');
    if (!domandaMenu(q) && info.some((x) => !x.menu && !x.r && !x.err)) return;
    const id = ++numeroDomanda.current;
    const menu = !titolo && domandaMenu(q);
    setInfo((x) => [...x, { id, q: titolo ?? q, originale: titolo ? q : undefined, menu: menu ? {} : undefined }]);
    if (menu) return;
    try {
      const r = await chiediInfo({ chiave: ctx!.imp.chiave ?? '', livello: ctx!.imp.livello, citta: ctx!.dest.nome, domanda: q, dove: 'in città', precedenti: info.flatMap((x) => x.r ? [{ domanda: x.q, risposta: x.r.risposta }] : []).slice(-3) });
      setInfo((x) => x.map((y) => y.id === id ? { ...y, r } : y));
    } catch (e) {
      const err = e instanceof ErroreAI ? e.message : 'La guida non ha risposto. Riprovate tra poco.';
      setInfo((x) => x.map((y) => y.id === id ? { ...y, err } : y));
    }
  }
  function cercaNelWeb() {
    const descrizione = cr.testo.trim() || CAT[cat].n;
    chiedi('Verifica sul web fino a quattro posti pertinenti a «' + descrizione + '» a ' + ctx!.dest.nome +
      '. Cerca prima siti e menu ufficiali, indica il quartiere o indirizzo pubblico. Non sostituire la cucina con altre e non inventare orari, tempi di viaggio o posti. Se non trovi corrispondenze verificate, dillo.',
      'Ricerca sul web: ' + descrizione);
  }
  function fotografa(file: File) {
    turnoFoto.current++;
    setDomandaFoto('');
    setFoto({ url: URL.createObjectURL(file), file });
    setScr('foto');
  }
  function esciFoto() { turnoFoto.current++; setFoto(null); setScr('home'); }
  async function analizzaFoto() {
    if (!foto || foto.attesa) return;
    const id = ++turnoFoto.current;
    const selezionata = foto;
    setFoto({ ...selezionata, attesa: true, r: undefined, err: undefined });
    try {
      const bmp = await createImageBitmap(selezionata.file);
      const scala = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(bmp.width * scala)); cv.height = Math.max(1, Math.round(bmp.height * scala));
      const canvas = cv.getContext('2d');
      if (!canvas) { bmp.close(); throw new Error('Foto non leggibile'); }
      canvas.fillStyle = '#fff'; canvas.fillRect(0, 0, cv.width, cv.height);
      canvas.drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close();
      const dati = cv.toDataURL('image/jpeg', 0.88).split(',')[1] ?? '';
      if (id !== turnoFoto.current) return;
      const r = await leggiFoto({ chiave: ctx!.imp.chiave ?? '', livello: ctx!.imp.livello, citta: ctx!.dest.nome,
        domanda: domandaFoto, immagine: { dati, tipo: 'image/jpeg' } });
      if (id === turnoFoto.current) setFoto({ ...selezionata, r });
    } catch (e) {
      if (id === turnoFoto.current) setFoto({ ...selezionata, err: e instanceof ErroreAI ? e.message : 'Non sono riuscito a leggere la foto. Prova con un JPG o PNG più nitido.' });
    }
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
    setErroreSalva('');
    const piano = ctx!.piano;
    const esistente = ctx!.luoghi.find((l) => l.stato === 'parco' && (l.id === 'cerca-' + x.id || (!!x.googleId && l.googleId === x.googleId)));
    if (daCambio && esistente && piano?.giorni.some((d) => d.voci.some((v) => v.luogoId === esistente.id))) {
      const inGiorno = piano.giorni.find((d) => d.voci.some((v) => v.luogoId === esistente.id))!;
      location.hash = cercaDestinazione(inGiorno.data, esistente.id); return;
    }
    const luogo: Luogo = esistente ?? { id: 'cerca-' + x.id, nome: x.nome, lat: x.lat, lng: x.lng, tipo: cat === 'servizi' ? 'altro' : 'locale', zona: undefined, durata: 60, orari: x.orari, allAperto: false,
      prenotare: /prenot/.test(x.attesa ?? ''), nota: x.nota, fonte: x.fonte === 'google' ? 'google' : 'ai', verificato: x.fonte === 'google', controllato: x.controllato, googleId: x.googleId,
      fonteWeb: x.fonteWeb, stato: 'parco', aggiunto: new Date().toISOString() };
    if (!piano || !g || !calc) { setSh({ k: 'cambia', x, nuovo: [], luogo, c: { righe: [], nuoviAvvisi: [], avvisiRisolti: [] }, tit: `${x.nome} tra le idee?` }); return; }
    const nuovoG = conIlPosto(g, calc, cat, luogo.id, t, m.slot);
    const nuovo = piano.giorni.map((d) => (d.data === data ? nuovoG : d));
    const cx = (d: string) => { const c = ctx!.contesto(d); return { ...c, luoghi: { ...c.luoghi, [luogo.id]: luogo } }; };
    const tit = cat === 'mangiare' ? `${m.slot?.tipo === 'cena' ? 'Cena' : 'Pranzo'} da ${x.nome}?` : cat === 'bere' ? `${x.nome}, stasera?` : `${x.nome}, adesso?`;
    setSh({ k: 'cambia', x, nuovo, luogo, c: cosaCambia(piano.giorni, nuovo, cx), tit, base: piano });
  }
  async function conferma(s: Extract<Sh, { k: 'cambia' }>) {
    if (salvando) return;
    setSalvando(true); setErroreSalva('');
    try {
    let giorno: Giorno | null = null;
    if (s.nuovo.length) {
      const base = s.base!;
      const proposta = { ...base, giorni: s.nuovo };
      const preesistenti = new Set(controllaPiano(base, ctx!.mappa, ctx!.giorni));
      const errori = controllaPiano(proposta, { ...ctx!.mappa, [s.luogo.id]: s.luogo }, ctx!.giorni).filter((e) => !preesistenti.has(e));
      if (errori.length) throw new Error(errori.join(' '));
      await salvaPiano(proposta, { testo: `${s.x.nome} scelto in Cerca`, da: 'voi' }, base, s.luogo);
      giorno = s.nuovo.find((d) => d.data === data) ?? null;
    } else await salvaLuogo(s.luogo);
    await ctx!.ricarica();
    const cx = (d: string) => { const c = ctx!.contesto(d); return { ...c, luoghi: { ...c.luoghi, [s.luogo.id]: s.luogo } }; };
    const cg = giorno ? calcolaGiorno(giorno.voci, cx(data)) : null;
    const r = cg?.righe.find((y): y is RigaV => y.t === 'voce' && y.voce.luogoId === s.luogo.id);
    const sub = !r ? 'Aggiunto alle idee del viaggio: lo trovate in Prepara.' : cat === 'mangiare' ? `${comeArrivo(s.x)} · a tavola dalle ${hm(r.ora)} alle ${hm(r.fine)}` : cat === 'bere' ? `stasera dalle ${hm(r.ora)}, dopo la cena` : `${comeArrivo(s.x)} · dalle ${hm(r.ora)} alle ${hm(r.fine)}`;
    setFatto({ tit: cat === 'mangiare' ? `${m.slot?.tipo === 'cena' ? 'Cena' : 'Pranzo'} da ${s.x.nome}` : s.x.nome, sub, x: s.x, luogoId: s.luogo.id, giorno });
    setSh(null); setScr('fatto'); toast('Fatto. Da qui cambia solo se lo decidete voi.');
    } catch (e) { setErroreSalva(e instanceof Error ? e.message : 'Non sono riuscito a salvare il piano.'); }
    finally { setSalvando(false); }
  }

  // ---------- schermate ----------
  const CATd = catPer(localeDi(ctx.dest));
  const val = ctx.dest.valuta;
  const esempi = [ctx.dest.id === 'budapest' ? 'gulasch buono e non caro' : 'cucina tipica non cara', 'farmacia aperta', 'si lascia la mancia?'];
  let corpo: ComponentChildren;
  if (scr === 'home') {
    corpo = <>
      <Testata titolo="Cerca" sotto="Trova posti o chiedi alla guida di viaggio" />
      {daCambio && <div class="u-pagina"><p class="u-sec">Stai cercando una tappa per il piano di oggi. {gpsCondiviso ? 'Stime dalla posizione attuale.' : 'Puoi scegliere Vicino a me per usare il GPS.'} Le aggiunte passano da un’anteprima.</p>
        {cambiInChiaro(g).map((r) => <p class="u-did">{r}</p>)}
        <a class="u-tasto sec" href={`#/prepara/giorno/${data}`}>Torna a Prepara</a> <a class="u-tasto sec" href="#/prepara/raccogli">Trova una visita o un monumento</a>
      </div>}
      {anteprima && !daCambio && <details class="u-pagina"><summary>Prova Cerca in un altro momento</summary><ProvaMomento data={data} t={t} v={v} /></details>}
      <div class="u-pagina">
        {!inRete && <p class="u-nota warn" role="alert"><Icone.avviso /><span><b>Senza rete Cerca non funziona.</b> Piano, documenti e sicurezza si aprono lo stesso.</span></p>}
        <form class="big" onSubmit={(e) => { e.preventDefault(); const q = String(new FormData(e.currentTarget).get('q') ?? '').trim(); if (q) barra(q); }}>
          <span class="lente" aria-hidden="true"><Icone.cerca /></span>
          <input name="q" aria-label="Cosa cercate" placeholder="Posto, monumento o domanda" autocomplete="off" enterkeyhint="search" />
          <button type="button" class="u-icona" aria-label="Fotografate un menu, un monumento o un cartello" onClick={() => fileRef.current?.click()}><Icone.fotocamera /></button>
          <button type="button" class="u-icona" aria-label="Dite cosa cercate" onClick={voce}><Icone.voce /></button>
          <button type="submit" class="invio" aria-label="Cerca"><Icone.invia /></button>
        </form>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden aria-label="Foto da spiegare" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) fotografa(f); (e.target as HTMLInputElement).value = ''; }} />
        <div class="u-suggerimenti">{esempi.map((q) => <button type="button" onClick={() => barra(q)}>{q}</button>)}</div>
        <section class="ora">
          <details><summary>Un’idea per questo momento</summary><p class="dove u-sec"><Icone.luogo /><span><b>{dove.titolo}</b> · {dove.piano}</span></p>
          <h2>{pr.titolo}</h2>
          <p class="u-detto">{pr.testo}</p>
          <Tasto largo onClick={() => apriCat(pr.cat)}>{pr.bottone}</Tasto></details>
        </section>
        <h2 class="u-sezione">Cosa cercate</h2>
        <div class="u-lista">
          {(['mangiare', 'caffe', 'bere', 'servizi'] as TipoCerca[]).map((k) => <RigaLuogo piccola icona={ICONA[k]} nome={CATd[k].n} meta={CATd[k].d} etichetta={`${CATd[k].n} ${CATd[k].d}`} onApri={() => apriCat(k)} destra={<Icone.avanti />} />)}
          <RigaLuogo piccola icona={Icone.info} nome="Informazioni e curiosità" meta="Guida turistica: monumenti, quartieri e consigli pratici" etichetta="Informazioni e curiosità" onApri={() => { ritornoInfo.current = 'home'; setScr('info'); }} destra={<Icone.avanti />} />
        </div>
        <p class="u-did piede-nota">{ctx.imp.chiaveGoogle ? 'Posti da Google Places.' : 'Senza Google: catalogo dell\'app e ricerca web del Cercatore, con la fonte.'} Tempi stimati in linea retta. <button type="button" class="u-tasto ter piccolo" onClick={() => setSh({ k: 'pref' })}>Preferenze</button></p>
      </div>
    </>;
  } else if (scr === 'criteri') {
    const c = CATd[cat];
    const servizioMancante = cat === 'servizi' && !cr.cosa.length;
    const daAggiornare = !!ctx.imp.chiaveGoogle && !!fonte && (fonte.ricerca !== firmaRicercaGoogle(cat, cr, origineServizio(m.qui)) || fonte.fonte === 'catalogo');
    const n = fonte && !daAggiornare ? ris.out.length : null;
    const alla0 = n === 0 && fonte ? allargamento(fonte.posti, cat, cr, m) : null;
    const gia = cr.origine === 'citta' ? ['Area della città, senza limite di viaggio'] : cr.origine === 'gps' ? ['Partenza: posizione del telefono'] : cat === 'bere' ? [`Per stasera: dopo la cena, verso le ${hm(m.ora)}`, `Partite da ${dove.zona(m.qui)}`] : cat === 'mangiare' && m.slot ? [cr.origine === 'alloggio' ? 'Punto di partenza: alloggio' : dove.titolo, `Tempo: dalle ${hm(m.slot.da)} alle ${hm(m.slot.a)}${m.dopo ? `, poi ${m.dopo.nome} alle ${hm(m.dopo.ora)}` : ''}`] : [cr.origine === 'alloggio' ? 'Punto di partenza: alloggio' : dove.titolo];
    const filtro = (on: boolean, nome: string, sotto: string | undefined, f: () => void) => <button type="button" class="u-filtro" aria-pressed={on} onClick={f}>{nome}{sotto && <small>{sotto}</small>}</button>;
    corpo = <>
      <Testata titolo={titoloCat(cat, m)} sotto="Due scelte e vi mostro i posti" indietro={() => setScr('home')} />
      <div class="u-pagina">
        {msg && <div class="detto"><Firma ruolo="cercatore" /><p class="u-detto">{msg}</p></div>}
        <div class="gia"><div class="u-etichetta">Già so</div>{gia.map((x) => <p class="u-sec"><Icone.ok />{x}</p>)}</div>
        {c.gruppi.map((gr) => <div class="grp"><h3>{gr.n}<small>{gr.multi ? 'anche più di una' : 'una sola'}</small></h3>
          <div class="u-filtri">{gr.opz.map(([id, nome, sotto]) => {
            const on = cr[gr.id].includes(id);
            return filtro(on, nome, gr.id === 'prezzo' ? fasciaTesto(cat, id, ctx.imp.cambio, val) : sotto, () => setCr({ ...cr, sorpresa: false, ...(cat === 'servizi' ? { testo: '' } : {}), [gr.id]: gr.multi ? (on ? cr[gr.id].filter((x) => x !== id) : [...cr[gr.id], id]) : [id] }));
          })}</div>
          {gr.id === 'cosa' && cat === 'servizi' && cr.cosa.includes('spesa') && <input class="u-campo ctxt" aria-label="Nome del supermercato"
            value={cr.testo.replace(/^nome:\s*/i, '')} placeholder="Nome facoltativo, es. SPAR"
            onInput={(e) => { const valore = (e.target as HTMLInputElement).value; setCr({ ...cr, testo: valore.trim() ? 'nome: ' + valore : '' }); }} />}
          {gr.id === 'cosa' && cat !== 'servizi' && <>
            <input class="u-campo ctxt" aria-label="Dettagli" value={cr.testo} placeholder={cat === 'mangiare' ? 'Es. «cucina georgiana» o «nome: Stex»' : 'Altro? Per esempio «con musica dal vivo»'} onInput={(e) => setCr({ ...cr, sorpresa: false, testo: (e.target as HTMLInputElement).value })} />
            <div class="u-fila sotto-campo"><Tasto tipo="sec" piccolo onClick={() => setSh({ k: 'citta' })}>Cosa offre la città</Tasto><Tasto tipo="sec" piccolo onClick={() => { const c2 = { ...cr, cosa: [], testo: '', sorpresa: true }; setCr(c2); mostra(c2); }}>Sorprendimi</Tasto></div>
          </>}
        </div>)}
        {cr.origine !== 'citta' && <div class="grp"><h3>Come arrivarci<small>tempo totale massimo</small></h3>
          <div class="u-filtri">{([['piedi', 'A piedi'], ['mezzi', 'Anche con i mezzi', 'tram, metro, bus']] as [Criteri['arrivo'], string, string?][]).map(([id, nome, sotto]) => filtro(cr.arrivo === id, nome, sotto, () => setCr({ ...cr, arrivo: id })))}</div>
          <div class="u-filtri" style="margin-top:8px">{[5, 10, 15, 20, 30, 45, 60].map((x) => filtro(cr.max === x, `${x} min`, undefined, () => setCr({ ...cr, max: x })))}</div>
        </div>}
        <div class="grp"><h3>Zona di ricerca</h3>
          <div class="u-filtri">
            {filtro(!cr.origine, 'Dal piano', 'posizione stimata', () => scegliOrigine(undefined))}
            {haAlloggio && filtro(cr.origine === 'alloggio', 'Dall’alloggio', undefined, () => scegliOrigine('alloggio'))}
            {filtro(cr.origine === 'gps', 'Vicino a me', gpsStato === 'attesa' ? 'Cerco la posizione…' : 'GPS su richiesta', usaGps)}
            {filtro(cr.origine === 'citta', 'Tutta la città', 'senza limite di tempo', () => scegliOrigine('citta'))}
          </div>
          {gpsStato === 'errore' && <p class="u-nota warn" role="status">Posizione non disponibile. Consenti l’accesso alla posizione nel browser oppure scegli un’altra partenza.</p>}
          {gpsStato === 'imprecisa' && <p class="u-nota" role="status">Il telefono ha fornito una posizione approssimativa. Riprova all’aperto se serve più precisione.</p>}
        </div>
        <FiltroOrari attivo={cr.nascondiChiusi !== false} cambia={cambiaOrari} />
        {cat !== 'servizi' && <label class="interruttore riga tog"><span class="cresce">Evita i posti per turisti<small class="u-did">li metto in fondo, non li nascondo</small></span><input type="checkbox" checked={cr.noTur} onChange={() => setCr({ ...cr, noTur: !cr.noTur })} /></label>}
        <Piede>
          {servizioMancante ? <Tasto largo disabled>Scegli cosa cercare</Tasto>
            : daAggiornare ? <Tasto largo onClick={() => mostra()}>Cerca con questi criteri</Tasto>
            : n === null ? <Tasto largo disabled>Cerco i posti…</Tasto>
            : n > 0 ? <Tasto largo onClick={() => mostra()}>{`Mostra ${n} ${n === 1 ? 'posto' : 'posti'}`}</Tasto>
            : <div class="u-fila">
                {alla0 && <Tasto tipo={conWeb ? 'sec' : 'pri'} onClick={() => { setCr(alla0.criteri); setMsg(`Ho allargato: ${alla0.testo}. Ci sono ${alla0.n} posti.`); }}>Allarga</Tasto>}
                {conWeb && <Tasto onClick={() => mostra()}>{cucinaDa(cr.testo) ? 'Il Cercatore la cerca sul web' : 'Cerca sul web'}</Tasto>}
                {!alla0 && !conWeb && (cat !== 'servizi' ? <Tasto largo onClick={cercaNelWeb}>Chiedi alla guida altri posti in città</Tasto> : <Tasto largo disabled>Nessun posto</Tasto>)}
              </div>}
          {n === 0 && <p class="u-did">{alla0 ? `Con ${alla0.testo} ne trovo ${alla0.n}.` : 'Nessun posto con questi criteri.'}{conWeb ? ' Oppure il Cercatore cerca sul web.' : ''}</p>}
        </Piede>
      </div>
    </>;
  } else if (scr === 'ris') {
    corpo = <Risultati {...{ cat, cr, setCr, m, ris, par, parErr, inCorso, cambiaOrari, ord, setOrd, att, setAtt, cmp, setCmp, setSh, msg, setMsg, aperti, setAperti, fonte, posti: tutti, mostra, ctx, dove, CATd, val, conWeb }} cercaNelWeb={cercaNelWeb} indietro={() => setScr('criteri')} />;
  } else if (scr === 'info') {
    corpo = <>
      <Testata titolo="Guida turistica" sotto="Storia, luoghi e risposte pratiche con le fonti" indietro={() => setScr(ritornoInfo.current)} />
      <div class="u-pagina">
        <StatoGuida simulata={anteprima} />
        <BarraAssistente ruolo="cercatore" segnaposto="Chiedi alla guida" occupato={info.some((x) => !x.menu && !x.r && !x.err)} onInvia={chiedi} suggerimenti={info.length ? undefined : ['Si lascia la mancia?', 'Possiamo pagare in euro?', 'Il nostro abbonamento vale sul tram?']} />
        <div class="qa">{info.map((a) => <div class="scambio" key={a.id}><p class="dom">{a.q}</p>
          {a.menu && <ConfrontoMenu ctx={ctx} simulata={anteprima} domanda={a.q} memoria={a.menu} />}
          {!a.menu && !a.r && !a.err && <p class="u-sec" role="status">Controllo le fonti…</p>}
          {a.err && <div><p class="u-nota warn" role="alert"><Icone.avviso /><span>{a.err}</span></p><Tasto tipo="sec" piccolo onClick={() => chiedi(a.originale ?? a.q, a.originale ? a.q : undefined)}>Riprova la domanda</Tasto></div>}
          {a.r && <div class="detto"><Firma ruolo="cercatore" /><p class="u-detto">{a.r.risposta}</p><p class="u-did src"><Icone.fonte />{a.r.fonti.length ? <span>Fonte: {a.r.fonti.map((f, i) => <>{i ? ', ' : ''}<a href={f.url} target="_blank" rel="noopener">{f.titolo}</a></>)} · controllata il {new Date(a.r.fonti[0].data + 'T12:00:00').toLocaleDateString('it-IT')}</span> : <span>Senza fonte: prendetela con cautela</span>}</p></div>}
        </div>)}</div>
      </div>
    </>;
  } else if (scr === 'foto') {
    corpo = <>
      <Testata titolo={foto?.r?.titolo ?? 'Cosa c\'è nella foto'} sotto="La guida legge e spiega" indietro={esciFoto} />
      <div class="u-pagina">
        {foto && <div class="fotoimg"><img src={foto.url} alt="La foto scattata" /></div>}
        <StatoGuida simulata={anteprima} />
        {foto && !foto.r && !foto.attesa && <>
          <label class="u-sec" for="domanda-foto">Domanda o indizio (facoltativo)</label>
          <input id="domanda-foto" class="u-campo ctxt" placeholder="Es. Che palazzo è? Sono in piazza…" value={domandaFoto}
              onInput={(e) => setDomandaFoto((e.target as HTMLInputElement).value)} />
          {!anteprima && <p class="u-did">La foto viene inviata a Claude senza i metadati del telefono, solo quando premi Analizza.</p>}
          <Tasto onClick={analizzaFoto}>Analizza la foto</Tasto>
        </>}
        {foto?.attesa && <p class="u-sec" role="status">La guida sta leggendo la foto…</p>}
        {foto?.err && <p class="u-nota warn"><Icone.avviso /><span>{foto.err}</span></p>}
        {foto?.r && <>
          <div class="detto"><Firma ruolo="cercatore" /><p class="u-detto">{foto.r.spiegazione}</p>{foto.r.consiglio && <p class="u-detto">{foto.r.consiglio}</p>}</div>
          {foto.r.piatti.length > 0 && <><h2 class="u-sezione">Piatti e prezzi</h2><div class="piatti">{foto.r.piatti.map((x) => <div><span><b>{x.originale}</b> · {x.italiano}<small>{x.descrizione}</small></span><b class="num">{x.ft !== null ? <>{fiorini(x.ft)}<span class="eu">{euro(inEuro(x.ft, ctx.imp.cambio))}</span></> : 'prezzo non letto'}</b></div>)}</div></>}
          {foto.r.dubbi.map((d) => <p class="u-nota warn"><Icone.avviso /><span>{d}</span></p>)}
          {foto.r.fonti.length > 0 && <p class="u-did src">Fonti: {foto.r.fonti.map((f, i) => <span key={f.url}>{i ? ', ' : ''}<a href={f.url} target="_blank" rel="noopener">{f.titolo}</a></span>)}</p>}
          {foto.r.tipo === 'menu' && <p class="u-did piede-nota">Prezzi letti dalla foto: controllateli sul menu. Euro calcolati dall'app ({String(ctx.imp.cambio.ftPerEuro).replace('.', ',')} Ft per euro, {new Date(ctx.imp.cambio.data + 'T12:00:00').toLocaleDateString('it-IT')}).</p>}
        </>}
        <div class="u-fila" style="margin-top:16px"><Tasto tipo="sec" icona={Icone.fotocamera} onClick={() => fileRef.current?.click()}>Un'altra foto</Tasto><Tasto tipo="sec" onClick={esciFoto}>Torna a Cerca</Tasto></div>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden aria-label="Foto da spiegare" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) fotografa(f); (e.target as HTMLInputElement).value = ''; }} />
      </div>
    </>;
  } else if (scr === 'fatto' && fatto) {
    const cx = (d: string) => { const c = ctx.contesto(d); const l = ctx.mappa[fatto.luogoId]; return l ? c : { ...c, luoghi: { ...c.luoghi } }; };
    const cg = fatto.giorno ? calcolaGiorno(fatto.giorno.voci, cx(data)) : null;
    const righe = cg ? cg.righe.filter((r) => (r.t === 'voce' || r.t === 'pasto' || (r.t === 'casa' && r.ora > 0)) && fineRiga(r) >= t) : [];
    corpo = <>
      <Testata titolo="Nel piano" sotto="Cambia solo se lo decidete voi" indietro={() => setScr('home')} />
      <div class="u-pagina">
        <div class="okbig" aria-hidden="true"><Icone.ok /></div>
        <p class="u-display" style="margin-top:12px">{fatto.tit}</p>
        <p class="u-sec" style="margin-top:4px">{fatto.sub}</p>
        {fatto.x.nota && <div class="detto"><Firma ruolo="cercatore" /><p class="u-detto">{fatto.x.nota}</p></div>}
        {/prenot/.test(fatto.x.attesa ?? '') && <p class="u-nota warn"><Icone.avviso /><span>Qui conviene telefonare o prenotare online: la Sentinella vi ricorda l'orario.</span></p>}
        {cg && <><h2 class="u-sezione">{cat === 'bere' ? 'Stasera' : 'Il resto di oggi'}</h2>
          <div class="oggi">{righe.map((r) => { const nuovo = r.t === 'voce' && r.voce.luogoId === fatto.luogoId; const n = r.t === 'voce' ? (nuovo ? fatto.x.nome : nomeR(r)) : r.t === 'pasto' ? (r.tipo === 'pranzo' ? 'Pranzo libero' : 'Cena libera') : 'Rientro in alloggio';
            return <div class={`og ${nuovo ? 'nw' : ''}`}><span class="h num">{hm(r.ora)}</span><span class="b" /><span>{n}{nuovo && <small>appena scelto</small>}</span></div>; })}</div></>}
        {!!fatto.giorno && <div class="u-fila" style="margin-top:12px">
          <a class="u-tasto pri" href={cercaDestinazione(data, fatto.luogoId)}>Indicazioni per {fatto.x.nome}</a>
          <a class="u-tasto sec" href={`#/prepara/giorno/${data}`}>Vedi in Prepara</a><a class="u-tasto sec" href="#/adesso">Vai ad Adesso</a>
        </div>}
        <Piede><div class="u-fila"><a class="u-tasto pri" href={portami(fatto.x, fatto.x.modo)} target="_blank" rel="noopener"><Mezzi.piedi />Portami lì</a><Tasto tipo="sec" onClick={esciFoto}>Torna a Cerca</Tasto></div></Piede>
      </div>
    </>;
  }

  const chiudi = () => setSh(null);
  return (
    <div class="cr">
      {corpo}
      {sh?.k === 'scheda' && (() => { const x = ris.out.find((y) => y.id === sh.id); return x ? <Scheda key={x.id} x={x} cat={cat} par={par} ctx={ctx} cmp={cmp} setCmp={setCmp} scegli={scegli} chiudi={chiudi} m={m} val={val} /> : null; })()}
      {sh?.k === 'confronto' && <Confronto xs={cmp.map((id) => ris.out.find((y) => y.id === id)).filter((y): y is Risultato => !!y)} cat={cat} ctx={ctx} scegli={scegli} chiudi={chiudi} val={val} />}
      {sh?.k === 'cambia' && <Cambia s={sh} cat={cat} conferma={() => conferma(sh)} chiudi={chiudi} occupato={salvando} errore={erroreSalva} blocca={daCambio && sh.c.nuoviAvvisi.some((a) => a.grave)} />}
      {sh?.k === 'pref' && <Preferenze pref={pref} chiudi={chiudi} salva={(x) => { setPref(x); memorizza('cerca-pref', x); setSh(null); }} />}
      {sh?.k === 'citta' && <Foglio chiudi={chiudi} etichetta="Cosa offre la città" titolo="Cosa offre la città qui intorno">
        <p class="u-sec">I generi che trovo vicino a voi. Toccatene uno per cercarlo.</p>
        <div class="u-filtri" style="margin-top:12px">{[...new Set((fonte?.posti ?? []).filter((x) => x.cat === cat).map((x) => x.genere))].map((gn) => <button type="button" class="u-filtro" onClick={() => { setSh(null); setCr({ ...cr, cosa: [], sorpresa: false, testo: gn }); }}>{gn}</button>)}</div>
        {!(fonte?.posti ?? []).some((x) => x.cat === cat) && <p class="u-sec">Qui non ho un catalogo: scrivete cosa vi va nei dettagli e il Cercatore lo cerca sul web.</p>}
      </Foglio>}
      {sh?.k === 'affina' && <Affina origineServizio={origineServizio} {...{ cat, cr, m, ord, setOrd, posti: tutti, fonte, setCr, setMsg, mostra }} chiudi={chiudi} criteri={() => { setSh(null); setScr('criteri'); }} chiedi={(x) => { setSh(null); void chiedi(x); }} />}
      {sh?.k === 'turno' && <Foglio chiudi={chiudi} etichetta="Conversazione con il Cercatore" titolo="Cercatore"><VistaTurno ruolo="cercatore" t={tc} onRicerca={(r) => eseguiRichiesta.current(r)} onCriterio={(c) => annotaCriterio(ctx, c)} /></Foglio>}
    </div>
  );
}

const ICONA: Record<TipoCerca, () => preact.JSX.Element> = { mangiare: Icone.mangiare, caffe: Icone.caffe, bere: Icone.bere, servizi: Icone.servizi };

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
  return <Prova riassunto={`${dataLunga(p.data)}, ${hm(p.t)}`}><div class="csim" aria-label="Prova: scegli giorno e ora">
    <div class="ch">{giorni.map((x) => <a class={x === p.data ? 'on' : ''} href={`#/cerca/${x}/${hh(p.t)}`}>{dataLunga(x)}</a>)}</div>
    <div class="ch" style="margin-top:6px">{MOM.map(([x, n]) => <a class={x === p.t && d === p.data ? 'on' : ''} href={`#/cerca/${d}/${hh(x)}`}>{hm(x)} {n}</a>)}</div></div></Prova>;
}

// ---------- risultati: una pagina che scorre, la mappa in alto si comprime ----------
function Risultati(p: {
  cat: TipoCerca; cr: Criteri; setCr: (c: Criteri) => void; cambiaOrari: (v: boolean) => void; m: Momento; ris: { out: Risultato[]; esc: Escluso[] }; par: Parere | null; parErr: string | null; inCorso: boolean;
  ord: Ordine; setOrd: (o: Ordine) => void; att: string | null; setAtt: (s: string | null) => void; cmp: string[]; setCmp: (x: string[]) => void; setSh: (s: Sh) => void;
  msg: string | null; setMsg: (s: string | null) => void; aperti: boolean; setAperti: (b: boolean) => void; fonte: Fonte | null; posti: Posto[]; mostra: (c?: Criteri, nota?: string) => void;
  ctx: CtxPrepara; dove: ReturnType<typeof descriviDove>; indietro: () => void; CATd: Record<TipoCerca, { gruppi: { id: string; opz: [string, string, string?][] }[] }>; val: string; conWeb: boolean; cercaNelWeb: () => void;
}) {
  const { cat, cr, ris, par, m } = p;
  const [mappaAperta, setMappaAperta] = useState(false);
  const et = (g: string, vals: string[]) => vals.map((v) => p.CATd[cat].gruppi.find((x) => x.id === g)?.opz.find((o) => o[0] === v)?.[1] ?? v).join(', ');
  const crit: string[] = [];
  if (cr.cosa.length) crit.push(et('cosa', cr.cosa));
  if (cr.prezzo.length) crit.push(cr.prezzo.map((x) => '€'.repeat(Number(x))).join(' '));
  if (cr.origine === 'alloggio') crit.push('dall’alloggio');
  if (cr.atm.length) crit.push(et('atm', cr.atm));
  if (cr.origine === 'citta') crit.push('Tutta la città');
  else crit.push(`${cr.arrivo === 'mezzi' ? 'anche coi mezzi' : 'a piedi'}, entro ${cr.max} min`);
  if (cr.noTur && cat !== 'servizi') crit.push('niente turistici');
  if (cr.testo) crit.push(`«${cr.testo}»`);
  if (cr.sorpresa) crit.push('Sorprendimi');
  const alla = ris.out.length < 3 && cat !== 'servizi' ? allargamento(p.posti, cat, cr, m) : null;
  const perVoi = (id: string) => par?.pareri.find((x) => x.id === id)?.perche;
  const seleziona = (id: string, scorri: boolean) => {
    p.setAtt(id);
    if (scorri) document.querySelector(`[data-card="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const allarga = (a: NonNullable<typeof alla>) => { p.setCr(a.criteri); p.setMsg(`Ho allargato: ${a.testo}. Restano ${a.n} posti.`); p.mostra(a.criteri); };
  const n = ris.out.length;
  const ignoti = ris.out.filter((x) => x.orariIgnoti).length;
  const ordine = { voi: 'per voi', vicini: 'per distanza', prezzo: 'per prezzo' }[cr.origine === 'citta' && p.ord === 'vicini' ? 'voi' : p.ord];
  const sub = !p.fonte && p.inCorso ? 'Ricerca in corso…' : `${n} ${n === 1 ? 'posto' : 'posti'}${ignoti ? ` · ${ignoti} con orari da verificare` : ''} · ${ordine}`;
  const detto = p.inCorso ? 'Il Cercatore sta leggendo i posti trovati…' : p.msg && par ? `${p.msg} ${par.intro}` : p.msg ?? par?.intro;
  return <div class={`res ${mappaAperta ? 'con-mappa' : ''}`}>
    <Testata titolo={titoloCat(cat, m)} sotto={sub} indietro={p.indietro} ombra
      azione={<Tasto tipo="sec" piccolo icona={Icone.affina} aria-label="Filtri e ordine" class="affina" onClick={() => p.setSh({ k: 'affina' })}><span>Filtri</span></Tasto>} />
    <div class="rmap"><MappaRis citta={cr.origine === 'citta'} lista={ris.out} m={m} att={p.att} onTocca={(id) => seleziona(id, true)} />
      {m.dopo && cat === 'mangiare' && <div class="leg"><span>poi {m.dopo.nome.replace(/ (di|del|della|dei|sul|sulla|ungherese)( .*)?$/, '')} alle {hm(m.dopo.ora)}</span></div>}</div>
    <div class="u-pagina">
      <div class="ris-testa">
        <button type="button" class="criteri u-sec" onClick={() => p.setSh({ k: 'affina' })}>{crit.join(' · ')}</button>
        <Tasto tipo="ter" piccolo class="solo-basso" onClick={() => setMappaAperta(!mappaAperta)}>{mappaAperta ? 'Nascondi mappa' : 'Mappa'}</Tasto>
      </div>
      <FiltroOrari attivo={cr.nascondiChiusi !== false} cambia={p.cambiaOrari} />
      {detto && <div class="detto ris-parere" role={p.inCorso ? 'status' : undefined}><Firma ruolo="cercatore" /><p class="u-detto">{detto}</p></div>}
      {p.parErr && <p class="u-nota warn"><Icone.avviso /><span>{p.parErr}</span></p>}
      {p.fonte?.avviso && <p class="u-nota"><Icone.info /><span>{p.fonte.avviso}</span></p>}
      {!p.fonte && p.inCorso ? <p class="u-sec" role="status">Aggiorno i posti…</p> : n === 0 ? <Vuoto icona={Icone.cerca} titolo="Nessun posto con questi filtri" testo={alla ? `Con ${alla.testo} ne trovo ${alla.n}.` : 'Con questi criteri non resta niente qui vicino.'}>
          {alla && <Tasto onClick={() => allarga(alla)}>Allarga</Tasto>}
          {p.conWeb && <Tasto tipo={alla ? 'sec' : 'pri'} onClick={() => p.mostra()}>Cerca sul web</Tasto>}
          <Tasto tipo="sec" onClick={p.indietro}>Cambia criteri</Tasto>
        </Vuoto>
        : alla && <p class="u-nota"><Icone.info /><span>Pochi risultati: con {alla.testo} ne trovo {alla.n}. <Tasto tipo="ter" piccolo onClick={() => allarga(alla)}>Allarga</Tasto></span></p>}
      <div class="u-lista">
        {ris.out.map((x) => <RigaLuogo dati={{ 'data-card': x.id }} attiva={p.att === x.id} icona={ICONA[x.cat]} numero={x.rk} etichetta={x.nome}
          onApri={() => { seleziona(x.id, false); p.setSh({ k: 'scheda', id: x.id }); }}
          nome={<>{x.nome}{x.fonte === 'web' && <span class="web"> · dal web</span>}</>}
          meta={<>{x.genere}{x.senzaPartenza ? '' : ' · ' + comeArrivo(x)}{statoOrari(x)}{x.cucinaDaVerificare ? ' · cucina da verificare' : ''}<br />
            {x.ft ? <span class="num">{prezzoDoppio(x.ft, p.ctx.imp.cambio, p.val)}</span> : x.fascia ? '€'.repeat(x.fascia) : null}{x.voto ? <> · {voto(x)}</> : null}{cat === 'mangiare' && x.aTavola !== undefined && <> · <span class={x.aTavola >= 45 ? 'ok' : 'no'}>{x.aTavola} min a tavola</span></>}</>}
          nota={perVoi(x.id) && <span class="pv">{perVoi(x.id)}</span>}
          destra={cat !== 'servizi' && <button type="button" class={`cf ${p.cmp.includes(x.id) ? 'on' : ''}`} aria-label={`Confronta ${x.nome}`} aria-pressed={p.cmp.includes(x.id)} onClick={(e) => { e.stopPropagation(); p.setCmp(p.cmp.includes(x.id) ? p.cmp.filter((y) => y !== x.id) : [...p.cmp, x.id].slice(-3)); }}><span><Icone.ok /></span></button>} />)}
      </div>
      {ris.esc.length > 0 && <div class="escl"><span class="u-sec">{ris.esc.length} esclusi dai criteri.</span> <Tasto tipo="ter" piccolo onClick={() => p.setAperti(!p.aperti)}>{p.aperti ? 'Nascondi' : 'Vedi perché'}</Tasto>
        {p.aperti && <ul>{ris.esc.map((e) => <li><span>{e.posto.nome}</span><span class="u-sec">{e.motivo}</span></li>)}</ul>}</div>}
      {cat !== 'servizi' && <Tasto tipo="sec" piccolo onClick={p.cercaNelWeb}>Chiedi alla guida altri posti in città</Tasto>}
      {p.fonte?.limite && <p class="u-nota"><Icone.info /><span>Google ha raggiunto il limite per una parte della zona. Se manca un posto, prova a cercarlo per nome o cambia punto di partenza.</span></p>}
      <p class="u-did piede-nota">{p.fonte?.fonte === 'google' ? `Dati di Google Places, letti alle ${hm(m.ora)}.` : 'Catalogo dell\'app (orari, prezzi e voti stimati); i posti «dal web» li ha trovati il Cercatore, con la fonte.'} Tempi stimati in linea retta.</p>
      {p.cmp.length > 0 && <Piede><div class="cmpbar"><span>{p.cmp.length} da confrontare{p.cmp.length < 2 ? ': sceglietene un altro' : ''}</span>{p.cmp.length >= 2 && <Tasto piccolo onClick={() => p.setSh({ k: 'confronto' })}>Confronta</Tasto>}<Tasto tipo="sec" piccolo onClick={() => p.setCmp([])}>Togli</Tasto></div></Piede>}
    </div>
  </div>;
}

/** Affina: ordine, richieste rapide e una frase libera. In un foglio, così il campo non sta mai fisso sulla pagina. */
function StatoGuida({ simulata }: { simulata: boolean }) {
  return simulata ? <p class="u-nota"><Icone.info /><span>Guida in modalità prova: le risposte sono esempi, non una verifica reale. <a href="#/impostazioni">Attiva Claude nelle Impostazioni</a>.</span></p> : null;
}

function FiltroOrari(p: { attivo: boolean; cambia: (v: boolean) => void }) {
  return <label class="interruttore riga tog"><span class="cresce">Nascondi i chiusi
    <small class="u-did">All’arrivo. Se l’orario non è noto, il posto resta visibile.</small></span>
    <input type="checkbox" checked={p.attivo} onChange={(e) => p.cambia((e.target as HTMLInputElement).checked)} />
  </label>;
}

function statoOrari(x: Risultato): string {
  if (x.orariIgnoti) return ' · orari da verificare';
  if (x.chiusoAllArrivo) return ' · chiuso ' + (x.senzaPartenza ? 'a quest’ora' : 'all’arrivo') + (x.apre !== undefined ? ', apre alle ' + hm(x.apre) : '');
  if (x.chiude !== undefined) return x.chiudePresto ? ` · chiude presto (${hm(x.chiude)})` : ` · fino alle ${hm(x.chiude)}`;
  return '';
}

function Affina(p: { cat: TipoCerca; cr: Criteri; m: Momento; ord: Ordine; setOrd: (o: Ordine) => void; posti: Posto[]; fonte: Fonte | null; setCr: (c: Criteri) => void; setMsg: (s: string | null) => void;
  origineServizio: (p: Punto) => Punto; mostra: (c?: Criteri, nota?: string) => void; chiudi: () => void; criteri: () => void; chiedi: (x: string) => void }) {
  const [avviso, setAvviso] = useState<string | null>(null);
  const [domanda, setDomanda] = useState('');
  const invia = (x: string) => {
    if (p.cr.origine === 'citta' && /vicin|tram|mezzi|piedi/.test(x.toLowerCase())) { p.criteri(); return; }
    const a = affina(x, p.cat, p.cr);
    // frase che il codice non sa tradurre in criteri: la legge il Cercatore (turno comune), senza azzerare i risultati
    if (a.nota && !cucinaDa(x)) { setDomanda(x); setAvviso('Non riconosco questo filtro. La lista è invariata.'); return; } const n = valuta(p.posti, p.cat, a.criteri, p.m).out.length;
    const coperturaDiversa = p.fonte?.fonte === 'google' && p.fonte.ricerca !== firmaRicercaGoogle(p.cat, a.criteri, p.origineServizio(p.m.qui));
    if (!n && !coperturaDiversa && a.criteri.nascondiChiusi === p.cr.nascondiChiusi && !(cucinaDa(a.criteri.testo) && p.fonte?.fonte !== 'google')) { setAvviso('Con questa richiesta non resta nessun posto: ho lasciato i criteri com\'erano. Usate «Allarga» per vedere più risultati.'); return; }
    const t = coperturaDiversa ? a.msg : `${a.msg} ${n === 1 ? 'Resta 1 posto' : `Restano ${n} posti`}.`;
    p.setCr(a.criteri); p.setMsg(t); p.chiudi(); p.mostra(a.criteri, t);
  };
  return <Foglio chiudi={p.chiudi} etichetta="Filtri e ordine" titolo="Filtri e ordine">
    <div class="u-etichetta">Ordina</div>
    <div style="margin-top:8px"><Segmenti etichetta="Ordina" valore={p.ord} onScegli={p.setOrd} opzioni={[{ id: 'voi', nome: 'Per voi' }, ...(p.cr.origine === 'citta' ? [] : [{ id: 'vicini' as const, nome: 'Più vicini' }]), { id: 'prezzo', nome: 'Prezzo' }]} /></div>
    <div class="u-etichetta" style="margin-top:20px">Richieste rapide</div>
    <div class="u-filtri" style="margin-top:8px">{(p.cat === 'servizi' ? ['Più vicino', 'Anche coi mezzi', 'Allarga'] : ['Più economico', 'Più vicino', 'Anche coi mezzi', 'Tranquillo', 'Allarga']).filter((x) => p.cr.origine !== 'citta' || !/vicino|mezzi/i.test(x)).map((x) => <button type="button" class="u-filtro" onClick={() => invia(x)}>{x}</button>)}</div>
    {avviso && <p class="u-nota warn"><Icone.avviso /><span>{avviso}</span></p>}
    {domanda && <Tasto tipo="sec" piccolo onClick={() => p.chiedi(domanda)}>Chiedi alla guida</Tasto>}
    <details style="margin-top:12px"><summary>Scrivi un filtro</summary>
      <form class="u-fila" onSubmit={(e) => { e.preventDefault(); const q = String(new FormData(e.currentTarget).get('filtro') ?? '').trim(); if (q) invia(q); }}>
        <input name="filtro" class="u-campo ctxt" aria-label="Affinate la ricerca" placeholder="Es. più economico" />
        <button class="u-tasto sec" type="submit">Applica</button>
      </form>
      <p class="u-did">Agisce sulla lista. Se la richiesta non è un filtro, puoi aprire la guida per fare una domanda.</p>
    </details>
    <Tasto tipo="ter" piccolo onClick={p.criteri}>Cambia tutti i criteri</Tasto>
  </Foglio>;
}

/** Mappa dei risultati: segnaposti numerati come le schede; toccare l'uno seleziona l'altra. */
function MappaRis(p: { citta: boolean; lista: Risultato[]; m: Momento; att: string | null; onTocca: (id: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const mappa = useRef<MLMap | null>(null);
  const mk = useRef<Record<string, HTMLElement>>({});
  const [err, setErr] = useState(false);
  const chiave = JSON.stringify([p.lista.map((x) => [x.id, x.rk]), p.m.qui, p.citta]);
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
        if (!p.citta) { const io = document.createElement('div'); io.className = 'io'; io.setAttribute('aria-label', 'Punto di partenza'); add(io, [p.m.qui.lng, p.m.qui.lat]); }
        if (!p.citta && p.m.dopo?.punto) { const e = document.createElement('div'); e.className = 'mk tp'; e.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 21V4h11l-2 4 2 4H5"/></svg>'; add(e, [p.m.dopo.punto.lng, p.m.dopo.punto.lat]); }
        for (const x of p.lista) {
          const e = document.createElement('button'); e.className = 'mk'; e.textContent = String(x.rk); e.setAttribute('aria-label', `${x.rk}. ${x.nome}`);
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
  return <div class="mappa" role="region" aria-label="Mappa dei posti trovati"><div id="rm" ref={el} style="position:absolute;inset:0" />{err && <div class="mappa-err">Mappa non disponibile. La lista dei risultati resta accessibile.</div>}</div>;
}

// ---------- scheda di un posto ----------
function Scheda(p: { x: Risultato; cat: TipoCerca; par: Parere | null; ctx: CtxPrepara; cmp: string[]; setCmp: (x: string[]) => void; scegli: (x: Risultato) => void; chiudi: () => void; m: Momento; val: string }) {
  const { x, cat } = p;
  const [dettagliAperti, setDettagliAperti] = useState(false);
  const [dettagli, setDettagli] = useState<DettagliPostoGoogle | null>();
  const inCaricamento = useRef(false);
  async function apriDettagli() {
    setDettagliAperti(true);
    if (!x.googleId || !p.ctx.imp.chiaveGoogle || inCaricamento.current || dettagli) return;
    inCaricamento.current = true;
    setDettagli(undefined);
    try { setDettagli(await dettagliSchedaGoogle(x.googleId, p.ctx.imp.chiaveGoogle)); }
    catch { setDettagli(null); }
    finally { inCaricamento.current = false; }
  }
  const [fotoGoogle, setFotoGoogle] = useState<Awaited<ReturnType<typeof fotoSchedaGoogle>> | null | undefined>();
  const [fotoInCorso, setFotoInCorso] = useState(false);
  async function caricaFoto() {
    if (!x.googleId || !p.ctx.imp.chiaveGoogle) return;
    setFotoInCorso(true);
    try { setFotoGoogle(await fotoSchedaGoogle(x.googleId, p.ctx.imp.chiaveGoogle)); }
    catch { setFotoGoogle(null); }
    finally { setFotoInCorso(false); }
  }
  const serv = cat === 'servizi';
  const ricco = (cat === 'mangiare' || cat === 'bere' || cat === 'caffe') && !!x.googleId && !!p.ctx.imp.chiaveGoogle;
  const nPrezzo = (n: number) => new Intl.NumberFormat('it', { style: 'currency', currency: dettagli?.prezzo?.valuta ?? 'EUR' }).format(n);
  const prezzo = dettagli?.prezzo;
  const fascia = prezzo ? prezzo.da !== undefined && prezzo.a !== undefined
    ? nPrezzo(prezzo.da) + ' – ' + nPrezzo(prezzo.a)
    : prezzo.da !== undefined ? 'Da ' + nPrezzo(prezzo.da) : prezzo.a !== undefined ? 'Fino a ' + nPrezzo(prezzo.a) : null : null;
  const cambio = p.ctx.imp.cambio;
  const perche = p.par?.pareri.find((y) => y.id === x.id)?.perche;
  const g = new Date(p.m.data + 'T12:00:00Z').getUTCDay();
  const oggi = x.orari?.filter((o) => o.giorno === g) ?? null;
  const soldi = (ft: number) => (p.val === 'HUF' ? <>{fiorini(ft)}<span class="eu">{euro(inEuro(ft, cambio))}</span></> : euro(inEuro(ft, cambio)));
  const piede = serv ? <a class="u-tasto pri largo" href={portami(x, x.modo)} target="_blank" rel="noopener"><Mezzi.piedi />Portami lì</a>
    : <><Tasto largo onClick={() => p.scegli(x)}>{cat === 'mangiare' ? `Scegli per ${p.m.slot?.tipo === 'cena' ? 'la cena' : 'il pranzo'}` : 'Aggiungi al piano'}</Tasto>
      <div class="u-fila" style="margin-top:8px"><Tasto tipo="sec" piccolo onClick={() => p.setCmp(p.cmp.includes(x.id) ? p.cmp.filter((y) => y !== x.id) : [...p.cmp, x.id].slice(-3))}>{p.cmp.includes(x.id) ? 'Togli dal confronto' : 'Confronta'}</Tasto>
        <a class="u-tasto sec piccolo" href={portami(x, x.modo)} target="_blank" rel="noopener">Portami lì</a></div></>;
  return <Foglio chiudi={p.chiudi} etichetta="Scheda" titolo={x.nome} piede={piede}>
    <p class="u-sec">{x.genere}{x.voto ? <> · {voto(x)}</> : null}{x.fonte === 'web' ? ' · dal web' : ''}</p>
    {fotoGoogle ? <figure style="margin:12px 0">
      <img src={fotoGoogle.url} alt={`Foto di ${x.nome}`} referrerPolicy="no-referrer" onError={() => setFotoGoogle(null)} style="display:block;width:100%;max-height:240px;object-fit:cover;border-radius:12px" />
      {fotoGoogle.autori.length > 0 && <figcaption class="u-did">Foto: {fotoGoogle.autori.map((a, i) => <span key={i}>{i > 0 ? ', ' : ''}{a.uri ? <a href={a.uri} target="_blank" rel="noopener">{a.displayName}</a> : a.displayName}</span>)}</figcaption>}
    </figure> : fotoGoogle === null ? <p class="u-did">Foto non disponibile qui.</p> : x.googleId && p.ctx.imp.chiaveGoogle && <Tasto tipo="ter" piccolo disabled={fotoInCorso} onClick={caricaFoto}>{fotoInCorso ? 'Carico la foto…' : 'Mostra foto'}</Tasto>}
    {x && (() => { const moovit = indicazioniMoovit(p.ctx.dest.id, x, x.nome); return moovit && <p class="u-did"><a href={moovit}>Indicazioni con Moovit</a> · <a href={MOOVIT_BUDAPEST} target="_blank" rel="noopener">Moovit sul web</a></p>; })()}
    {x.mapsUrl && <p class="u-did"><a href={x.mapsUrl} target="_blank" rel="noopener">Foto, recensioni e dettagli su Google Maps</a></p>}
    <dl class="kv">
      {x.indirizzo && <div><dt>Indirizzo</dt><dd>{x.indirizzo}</dd></div>}
      {!x.senzaPartenza && <div><dt>Come arrivarci</dt><dd>{comeArrivo(x)}{x.modo === 'mezzi' && <small>a piedi {x.piedi} min</small>}</dd></div>}
      <div><dt>Oggi</dt><dd class="num">{oggi === null ? 'da verificare' : oggi.length ? oggi.map((o) => `${hm(o.apre)}–${hm(o.chiude)}`).join(', ') : 'chiuso'}</dd></div>
      {x.ft !== undefined ? <div><dt>A testa, circa</dt><dd class="num">{soldi(x.ft)}</dd></div> : x.fascia > 0 && <div><dt>Fascia indicativa</dt><dd>{'€'.repeat(x.fascia)}</dd></div>}
      {x.attesa && <div><dt>Attesa</dt><dd>{x.attesa}</dd></div>}
      {cat === 'mangiare' && x.aTavola !== undefined && <div><dt>A tavola</dt><dd>{x.aTavola} min</dd></div>}
    </dl>
    {x.cucinaDaVerificare && <p class="u-did">Trovato con la ricerca per parole. Il tipo di cucina va verificato.</p>}
    {ricco && <div style="margin:12px 0">
      <Tasto tipo="sec" piccolo onClick={() => dettagliAperti ? setDettagliAperti(false) : apriDettagli()}>
        {dettagliAperti ? 'Nascondi dettagli' : 'Dettagli e menu'}
      </Tasto>
      {dettagliAperti && <section aria-label="Dettagli e menu">
        {dettagli === undefined ? <p class="u-did" role="status">Carico i dettagli…</p> : dettagli === null ? <>
          <p class="u-did" role="status">Non riesco a caricare i dettagli. Puoi usare il link di Google Maps.</p>
          <Tasto tipo="ter" piccolo onClick={apriDettagli}>Riprova dettagli</Tasto>
        </> : <>
          <dl class="kv">
            {dettagli.sito && <div><dt>Menu e informazioni</dt><dd><a href={dettagli.menu ?? dettagli.sito} target="_blank" rel="noopener">{dettagli.menu ? 'Apri il menu del locale' : 'Apri il sito del locale'}</a></dd></div>}
            {dettagli.telefono && <div><dt>Telefono</dt><dd><a href={'tel:' + dettagli.telefono.replace(/[^+\d]/g, '')}>{dettagli.telefono}</a></dd></div>}
            {fascia && <div><dt>Fascia indicativa</dt><dd>{fascia}</dd></div>}
          </dl>
          {dettagli.orari.length > 0 && <details><summary>Orari della settimana</summary><ul class="u-did">{dettagli.orari.map((o) => <li key={o}>{o}</li>)}</ul></details>}
          {!dettagli.menu && <p class="u-did">{dettagli.sito ? 'Non ho un link diretto al menu: controlla sul sito del locale.' : 'Non è disponibile un link al menu.'}</p>}
          <p class="u-did">Dati di Google Maps.</p>
        </>}
      </section>}
    </div>}
    {!serv && (!ricco || dettagliAperti) && <ConfrontoMenu key={x.id} ctx={p.ctx} simulata={simulatoAttivo(p.ctx.imp)} locali={[x]} />}
    {(perche || x.nota) && <div class="detto"><Firma ruolo="cercatore" testo={serv ? 'Da sapere' : 'Perché ve lo propongo'} />{!serv && perche && <p class="u-detto">{perche}</p>}{x.nota && <p class="u-detto">{x.nota}</p>}</div>}
    {((x.pro?.length ?? 0) + (x.contro?.length ?? 0)) > 0 && <><h3 class="sottotitolo">{x.fonte === 'web' ? 'Cosa dice il web' : 'Cosa dicono le recensioni'}</h3><ul class="rec">{x.pro?.map((y) => <li class="p"><span>+</span>{y}</li>)}{x.contro?.map((y) => <li class="m"><span>–</span>{y}</li>)}</ul>
      <p class="u-did src"><Icone.fonte />{x.fonte === 'google' ? <span>Google Places{x.recensioni ? `, ${x.recensioni.toLocaleString('it-IT')} recensioni` : ''} · controllato il {new Date((x.controllato ?? p.m.data) + 'T12:00:00').toLocaleDateString('it-IT')}</span>
        : x.fonteWeb ? <span>Ricerca web del Cercatore: <a href={x.fonteWeb.url} target="_blank" rel="noopener">{x.fonteWeb.titolo}</a> · {new Date(x.fonteWeb.data + 'T12:00:00').toLocaleDateString('it-IT')} · posizione da verificare</span>
        : <span>Catalogo dell'app, simulato: voti e recensioni di esempio, da verificare</span>}</p></>}
    {(x.piatti?.length ?? 0) > 0 && <><h3 class="sottotitolo">Piatti e prezzi</h3><div class="piatti">{x.piatti!.map(([n, f]) => <div><span>{n}</span><b class="num">{soldi(f)}</b></div>)}</div></>}
  </Foglio>;
}

// ---------- confronto fino a tre ----------
function Confronto(p: { xs: Risultato[]; cat: TipoCerca; ctx: CtxPrepara; scegli: (x: Risultato) => void; chiudi: () => void; val: string }) {
  const { xs, cat } = p;
  const conMenu = cat !== 'servizi';
  const best = migliore(xs, cat);
  const b = conMenu ? null : xs.find((x) => x.id === best?.id);
  const minM = Math.min(...xs.map((x) => x.min)), minE = Math.min(...xs.map((x) => x.ft ?? 1e9)), maxV = Math.max(...xs.map((x) => x.voto ?? 0));
  const row = (n: string, f: (x: Risultato) => ComponentChildren, ok?: (x: Risultato) => boolean) => <div class="r"><div>{n}</div>{xs.map((x) => <div class={ok?.(x) ? 'best' : ''}>{f(x)}</div>)}</div>;
  return <Foglio chiudi={p.chiudi} etichetta="Confronto" titolo="Confronto"
    piede={<div class="scelte">{xs.map((x) => <Tasto tipo={x === b ? 'pri' : 'sec'} largo class={x === b ? 'as' : ''} onClick={() => p.scegli(x)}>Scegli {x.nome}</Tasto>)}</div>}>
    {conMenu && xs.length > 1 && <ConfrontoMenu key={JSON.stringify(xs.map((x) => x.id))} ctx={p.ctx} simulata={simulatoAttivo(p.ctx.imp)} locali={xs} />}
    <h3>Confronto rapido</h3>
    <p class="u-sec">In grassetto il migliore per ogni voce. La stima a testa non è un prezzo del menù.</p>
    <div class="cmp" style={{ '--n': xs.length } as Record<string, number>}>
      <div class="r hd"><div /> {xs.map((x) => <div>{x.nome}</div>)}</div>
      {row('Arrivare', (x) => comeArrivo(x), (x) => x.min === minM)}
      {row('Stima a testa', (x) => (x.ft ? <span class="num">{p.val === 'HUF' ? <>{fiorini(x.ft)}<br /><span class="mu">{euro(inEuro(x.ft, p.ctx.imp.cambio))}</span></> : euro(inEuro(x.ft, p.ctx.imp.cambio))}</span> : '–'), (x) => x.ft === minE)}
      {cat === 'mangiare' && xs.some((x) => x.aTavola !== undefined) && row('A tavola', (x) => (x.aTavola !== undefined ? `${x.aTavola} min` : '–'), (x) => (x.aTavola ?? 0) >= 45)}
      {row('Voto', (x) => (x.voto ? `${String(x.voto).replace('.', ',')} su 5` : '–'), (x) => !!x.voto && x.voto === maxV)}
      {row('Aperto', (x) => (x.orariIgnoti ? 'da verificare' : x.chiude !== undefined ? `fino alle ${hm(x.chiude)}` : '–'))}
      {row('Attesa', (x) => x.attesa || '–')}
      {xs.some((x) => x.turistico === true) && row('Turistico', (x) => x.turistico ? 'segnalato' : 'non verificato')}
      {xs.some((x) => x.piatti?.length) && row('Da provare', (x) => x.piatti?.[0]?.[0] ?? '–')}
    </div>
    {!conMenu && b && best && <div class="detto"><Firma ruolo="cercatore" /><p class="u-detto">Per voi oggi sceglierei <b>{b.nome}</b>: {best.motivo}</p></div>}
  </Foglio>;
}

// ---------- cosa cambia, poi conferma ----------
function Cambia(p: { s: Extract<Sh, { k: 'cambia' }>; cat: TipoCerca; conferma: () => void; chiudi: () => void; occupato: boolean; errore: string; blocca: boolean }) {
  const { c, x } = p.s;
  const g = p.cat === 'bere' ? 'stasera' : 'oggi';
  return <Foglio chiudi={p.chiudi} etichetta="Cosa cambia" titolo={p.s.tit}
    piede={<div class="u-fila"><Tasto disabled={p.occupato || p.blocca} onClick={p.conferma}>Conferma</Tasto><Tasto tipo="sec" onClick={p.chiudi}>Annulla</Tasto></div>}>
    {p.errore && <p class="u-nota warn" role="alert">{p.errore}</p>}
    {p.blocca && <p class="u-nota warn" role="alert">Questo cambio non entra nel piano senza conflitti. Prova un altro luogo oppure rivedi prima le tappe in Prepara.</p>}
    <p class="u-sec">{p.s.nuovo.length ? 'Ecco cosa cambia nel piano di oggi.' : 'Oggi non c\'è un piano: lo aggiungo alle idee del viaggio, lo ritrovate in Prepara.'}</p>
    {p.s.nuovo.length > 0 && <div class="diff">
      {c.righe.map((r) => <div class="dr"><span class="g">{g}</span><div>
        {r.tipo === 'tolta' ? <><s>{r.prima !== undefined ? hm(r.prima) : ''} {/Pranzo|Cena/.test(r.nome) ? `${r.nome} libero` : r.nome}</s><div class="okk">{/Pranzo|Cena/.test(r.nome) ? `al suo posto: ${x.nome}` : 'torna nel parco'}</div></>
          : r.tipo === 'aggiunta' ? <><div class="nv">{r.dopo !== undefined ? hm(r.dopo) : ''} {r.nome}</div><div class="u-sec">{comeArrivo(x)}{x.orariIgnoti ? ' · orari da verificare' : ''}</div></>
          : (r.tipo === 'ora' || r.tipo === 'rientro') && r.prima !== undefined && r.dopo !== undefined ? <><s>{hm(r.prima)} {r.nome}</s><div class="nv">{hm(r.dopo)} {r.nome}</div><div class="w">{r.dopo > r.prima ? `${r.dopo - r.prima} min più tardi` : `${r.prima - r.dopo} min prima`}</div></>
          : <><div class="nv">{r.nome}</div><div class="u-sec">{r.testo}</div></>}
      </div></div>)}
      {c.nuoviAvvisi.filter((a) => !/va prenotato\.$/.test(a.testo)).map((a) => <div class="dr"><span class="g w">Nota</span><div class="w">{a.testo}</div></div>)}
      {c.avvisiRisolti.map((a) => <div class="dr"><span class="g okk">Risolto</span><div class="okk">{a.testo}</div></div>)}
      {!c.righe.some((r) => r.tipo === 'ora') && <div class="dr"><span class="g">{g}</span><div class="okk">Il resto della giornata non cambia.</div></div>}
    </div>}
    {/prenot/.test(x.attesa ?? '') && <p class="u-nota warn"><Icone.avviso /><span><b>Meglio prenotare.</b> Telefonate o prenotate online prima di andare.</span></p>}
  </Foglio>;
}

function Preferenze(p: { pref: Pref; salva: (x: Pref) => void; chiudi: () => void }) {
  const [x, setX] = useState(p.pref);
  return <Foglio chiudi={p.chiudi} etichetta="Preferenze di ricerca" titolo="Preferenze di ricerca" piede={<Tasto largo onClick={() => p.salva(x)}>Salva</Tasto>}>
    <p class="u-sec">Il punto di partenza di ogni ricerca. Nelle domande potete sempre cambiarle.</p>
    <label class="interruttore riga tog"><span class="cresce">Evita i posti per turisti<small class="u-did">li metto in fondo, non li nascondo</small></span><input type="checkbox" checked={x.noTur} onChange={() => setX({ ...x, noTur: !x.noTur })} /></label>
    <div class="grp"><h3>A piedi, di solito, fino a</h3><div class="u-filtri">{[5, 10, 15, 20].map((n) => <button type="button" class="u-filtro" aria-pressed={x.max === n} onClick={() => setX({ ...x, max: n })}>{n} min</button>)}</div></div>
  </Foglio>;
}
