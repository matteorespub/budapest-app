// Prepara: un solo Consulente, quattro tappe visibili (Raccogli, Chiarisci, Proponi, Rivedi).
// Nasce dal markup del prototipo approvato (percorsi/prepara). La barra del Consulente è sempre in fondo.
import { avvisa, Firma as FirmaU, Foglio as FoglioU, BarraAssistente, Vuoto } from '../ui/sistema';
import './prepara.css';
import type { ComponentChildren } from 'preact';
import { claudeDisponibile, simulatoAttivo } from '../ai/simulato';
import { costoTipicoEuro, circaEuro } from '../motore/spesa';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Icone } from '../ui/icone';
import { fotoStatica, CREDITI_FOTO } from '../ui/foto-luoghi';
import { DESTINAZIONI, type Destinazione } from '../motore/destinazioni';
import { catena } from '../motore/catena';
import { posizioneSulPosto } from '../motore/sul-posto';
import { oraIn } from '../motore/date';
import { leggiLinkMappe, distanzaKm } from '../motore/mappe';
import { leggiPrenotato, type Prenotato } from '../motore/prenotato';
import { osserva, messaggioRaccogli, nomeGiorno, eSerale, type Osservazioni } from '../motore/osservazioni';
import { CRITERI_BASE, controllaPiano, giorniDelViaggio, durataTesto, hm, giornoSettimana, orariDel, type Luogo, type Idea, type Piano, type Risposta, type ContestoGiorno, type TipoLuogo, type PercorsiNoti, type Punto } from '../motore/piano';
import { leggiLuoghi, salvaLuogo, leggiIdee, salvaIdea, togliIdea, leggiPiano, salvaPiano, ricorda, memorizza, leggiFoto, type Impostazioni, type Viaggio } from '../dati/db';
import { cercaLuoghi, scaricaFoto, chiavePercorso, ErroreGoogle, type Trovato as TrovatoG } from '../servizi/google';
import { meteo as leggiMeteo, type Meteo } from '../servizi/meteo';
import { schedaLuogo, capisci, chiarisci, proponi, testoRisposte, orariDaTrovato, type Chiarimento, type Proposta, type Quadro, type GiornoContesto, type Trovato } from '../ai/consulente';
import { ErroreAI } from '../ai/claude';
import { useTurno, VistaTurno, anteprimaPiano, annotaCriterio, contestoConsulente } from '../ui/turno';
import type { Dati } from '../main';
import { Proponi, GiornoPiano, MappaIntera } from './giorno';
import { useAggiorna, VistaAggiorna, eMessaggioLungo } from '../ui/parco';

const nuovoId = () => Math.random().toString(36).slice(2, 10);
export const DURATE: Record<TipoLuogo, number> = { monumento: 60, vista: 45, museo: 120, chiesa: 45, terme: 180, mercato: 75, passeggiata: 60, spettacolo: 150, locale: 90, altro: 60 };
export const NOMI_TIPO: Record<TipoLuogo, string> = { monumento: 'monumento', vista: 'punto panoramico', museo: 'museo', chiesa: 'luogo di culto', terme: 'terme', mercato: 'mercato', passeggiata: 'passeggiata o parco', spettacolo: 'spettacolo', locale: 'locale', altro: 'altro' };
const maiusc = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Un genere di posto, non un nome: "terme", "mercatini di Natale", "qualche museo interessante". */
const GENERI = /^(?:(?:qualche|dei|delle|degli|i|le|gli|un|una|uno|altri|altre)\s+)?(?:terme|bagni termali|spa|mercatini|mercati|mercato tipico|musei|museo|chiese|locali|bar|ristoranti|caffè storici|caffe storici|ponti|parchi|panorami|viste|rooftop|vita notturna|ruin bar|shopping|negozi|sinagoghe|gallerie|monumenti|piscine|escursioni|crociere?)\b/i;
const MODIFICATORI = new Set(['di', 'del', 'della', 'in', 'natale', 'natalizi', 'interessanti', 'belli', 'belle', 'carini', 'carine', 'tipici', 'tipiche', 'storici', 'storiche', 'all\'aperto', 'al', 'chiuso', 'famosi', 'famose', 'particolari', 'termali', 'locali', 'da', 'vedere', 'visitare', 'e', 'o', 'se', 'ci', 'sono', 'qualche', 'altri', 'altre', 'più', 'migliori', 'economici', 'serali', 'sera', 'notte', 'città']);
export const eGenerico = (t: string) => {
  const x = t.trim().toLowerCase().replace(/[!?.,]+$/, '');
  const m = x.match(GENERI);
  if (!m || x.split(/\s+/).length > 6) return false;
  return x.slice(m[0].length).split(/\s+/).filter(Boolean).every((w) => MODIFICATORI.has(w));
};

export interface CtxPrepara {
  dati: Dati; imp: Impostazioni; v: Viaggio; dest: Destinazione;
  luoghi: Luogo[]; mappa: Record<string, Luogo>; idee: Idea[]; piano: Piano | null;
  chiar: Chiarimento | null; chiarParco: string; risposte: Record<string, Risposta>; bozza: Proposta | null; meteo: Meteo | null;
  criteri: { titolo: string; sotto: string }[] | null; risposteDelPiano: Record<string, Risposta> | null; fuori: { luogoId: string; motivo: string }[];
  giorni: string[]; alloggio: Punto & { nome: string }; alloggioStimato: boolean;
  finestre: Record<string, { da?: number; a?: number; nota?: string }>;
  contesto: (data: string, percorsi?: Map<string, PercorsiNoti>, piano?: Piano | null) => ContestoGiorno;
  quadro: () => Quadro;
  oss: Osservazioni;
  firmaParco: string;
  ricarica: () => Promise<void>;
}

const normaNome = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\b(budapest|prenotazione|biglietto|tavolo|visita)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const hmMin = (o: string) => Number(o.slice(0, 2)) * 60 + Number(o.slice(3, 5));
/** La prenotazione di un evento (tipo "altro", con giorno e ora) che corrisponde a un luogo del parco, per nome. */
export function eventoPer(nome: string, pren: Dati['prenotazioni']): { data: string; ora: number; durata?: number } | null {
  const n = normaNome(nome);
  if (n.length < 3) return null;
  for (const p of pren) {
    if (!p.confermata || p.tipo !== 'altro' || !p.partenza?.data || !p.partenza.ora || !/^\d\d:\d\d$/.test(p.partenza.ora)) continue;
    const b = normaNome(p.partenza.luogo || p.titolo);
    if (b.length < 3 || !(n.includes(b) || b.includes(n))) continue;
    const fine = p.arrivo?.ora && /^\d\d:\d\d$/.test(p.arrivo.ora) ? hmMin(p.arrivo.ora) - hmMin(p.partenza.ora) : 0;
    return { data: p.partenza.data, ora: hmMin(p.partenza.ora), ...(fine >= 15 && fine <= 480 ? { durata: fine } : {}) };
  }
  return null;
}
const minuti = (d: Date, fuso: string) => { const [h, m] = oraIn(d, fuso).split(':').map(Number); return h * 60 + m; };
const giornoDi = (d: Date, fuso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(d);

type Stato = Pick<CtxPrepara, 'luoghi' | 'idee' | 'piano' | 'chiar' | 'chiarParco' | 'risposte' | 'bozza' | 'meteo' | 'criteri' | 'risposteDelPiano' | 'fuori'>;

export function useCtx(dati: Dati, imp: Impostazioni): CtxPrepara | null {
  const [s, setS] = useState<Stato | null>(null);
  const v = dati.viaggio;
  const dest = v ? DESTINAZIONI.find((d) => d.id === v.destinazione) ?? null : null;
  const ricarica = async () => {
    if (!v || !dest) return;
    const [luoghi, idee, piano, ch, ri, bo, cr, rp, fu] = await Promise.all([leggiLuoghi(), leggiIdee(), leggiPiano(), ricorda<{ chiar: Chiarimento; parco: string }>('chiarimento'), ricorda<Record<string, Risposta>>('risposte'), ricorda<Proposta>('bozza'),
      ricorda<{ titolo: string; sotto: string }[]>('criteri'), ricorda<Record<string, Risposta>>('risposte-piano'), ricorda<{ luogoId: string; motivo: string }[]>('fuori')]);
    luoghi.sort((a, b) => a.aggiunto.localeCompare(b.aggiunto));
    // un biglietto o un tavolo già prenotato (passo 2) fissa giorno e ora del luogo con lo stesso nome nel parco
    for (const [i, l] of luoghi.entries()) {
      if (l.stato !== 'parco' || l.fisso) continue;
      const e = eventoPer(l.nome, dati.prenotazioni);
      if (!e) continue;
      luoghi[i] = { ...l, fisso: { data: e.data, ora: e.ora }, prenotare: false, ...(e.durata ? { durata: e.durata } : {}) };
      await salvaLuogo(luoghi[i]);
    }
    idee.sort((a, b) => a.aggiunta.localeCompare(b.aggiunta));
    setS((x) => ({ luoghi, idee, piano, chiar: ch?.valore.chiar ?? null, chiarParco: ch?.valore.parco ?? '', risposte: ri?.valore ?? {}, bozza: bo?.valore ?? null, meteo: x?.meteo ?? null,
      criteri: cr?.valore ?? null, risposteDelPiano: rp?.valore ?? null, fuori: fu?.valore ?? [] }));
  };
  useEffect(() => { ricarica(); }, [v?.id, dati.prenotazioni]);
  // un cambio arrivato dall'altro telefono (fetta 5): si rilegge tutto
  useEffect(() => { const f = () => { ricarica(); }; addEventListener('viaggio-aggiornato', f); return () => removeEventListener('viaggio-aggiornato', f); }, [v?.id]);
  useEffect(() => {
    if (!v || !dest) return;
    leggiMeteo(dest, v.dal, v.al).then((m) => setS((x) => (x ? { ...x, meteo: m } : x))).catch(() => {});
  }, [v?.id, v?.dal, v?.al, s !== null]);
  return useMemo(() => {
    if (!s || !v || !dest) return null;
    const giorni = giorniDelViaggio(v.dal, v.al);
    const alloggioStimato = !(v.alloggio?.lat && v.alloggio?.lng);
    const alloggio = { lat: v.alloggio?.lat ?? dest.lat, lng: v.alloggio?.lng ?? dest.lng, nome: v.alloggio?.nome || 'Alloggio' };
    // finestre dei giorni d'arrivo e di partenza, dalla catena della fetta 1
    const c = catena(v, dest, dati.prenotazioni, dati.tratte);
    const finestre: CtxPrepara['finestre'] = {};
    const andata = c.filter((t) => t.verso === 'andata' && giornoDi(new Date(t.arrivo), dest.fuso) === v.dal);
    if (andata.length) {
      const ult = andata.reduce((a, b) => (a.arrivo > b.arrivo ? a : b));
      const da = Math.min(minuti(new Date(ult.arrivo), dest.fuso) + (ult.id === 'arrivo-trasf' ? 0 : 60), 24 * 60 - 1);
      finestre[v.dal] = { da, nota: `arrivo in alloggio verso le ${hm(da)}` };
    }
    const ritorno = c.filter((t) => t.verso === 'ritorno' && giornoDi(new Date(t.partenza), dest.fuso) === v.al);
    if (ritorno.length) {
      const pri = ritorno.reduce((a, b) => (a.partenza < b.partenza ? a : b));
      const a = Math.max(minuti(new Date(pri.partenza), dest.fuso) - (pri.id === 'ritorno-trasf' ? 0 : 150), 0);
      finestre[v.al] = { ...finestre[v.al], a, nota: [finestre[v.al]?.nota, `lasciate l'alloggio alle ${hm(a)} per tornare a casa`].filter(Boolean).join(' · ') };
    }
    const mappa = Object.fromEntries([...s.luoghi, ...(s.bozza?.nuovi ?? [])].map((l) => [l.id, l]));
    const parco = s.luoghi.filter((l) => l.stato === 'parco');
    const contesto = (data: string, percorsi?: Map<string, PercorsiNoti>, piano?: Piano | null): ContestoGiorno => {
      const pianoEff = piano ?? s.piano;
      const cambi = pianoEff?.giorni.find((g) => g.data === data)?.cambiSulPosto;
      const ultimo = cambi?.at(-1);
      const punto = ultimo ? posizioneSulPosto(v.id, data)?.punto : undefined;
      return { data, alloggio, luoghi: mappa, criteri: pianoEff?.criteri ?? CRITERI_BASE, finestra: finestre[data],
        pioggia: s.meteo?.giorni.find((g) => g.data === data)?.pioggia,
        riparti: ultimo ? { ora: ultimo.ora, punto, pranzoFatto: cambi!.some((c) => c.pranzoFatto) } : undefined,
        percorsi: percorsi ? (a, b) => percorsi.get(`${data}:${chiavePercorso(a, b)}`) ?? percorsi.get(chiavePercorso(a, b)) : undefined };
    };
    const quadro = (): Quadro => ({
      citta: dest.nome, persone: v.persone,
      zonaAlloggio: alloggioStimato ? 'non indicata (centro città)' : `vicino a ${alloggio.lat.toFixed(2)}, ${alloggio.lng.toFixed(2)}`,
      giorni: giorni.map((d): GiornoContesto => ({ data: d, nota: finestre[d]?.nota, meteo: s.meteo?.giorni.find((g) => g.data === d) })),
      luoghi: parco, idee: s.idee,
    });
    const oss = osserva({ luoghi: parco, idee: s.idee, alloggio: alloggioStimato ? undefined : alloggio, giorni: giorni.map((d) => ({ data: d, finestra: finestre[d], meteo: s.meteo?.giorni.find((g) => g.data === d) })) });
    const firmaParco = parco.map((l) => `${l.id}:${l.durata}:${l.fisso?.data ?? ''}${l.fisso?.ora ?? ''}:${l.nota?.length ?? 0}`).join(',') + '|' + s.idee.map((i) => i.id).join(',');
    return { ...s, dati, imp, v, dest, giorni, alloggio, alloggioStimato, finestre, mappa, contesto, quadro, oss, firmaParco, ricarica };
  }, [s, v, dest, dati.prenotazioni, dati.tratte, imp]);
}

export function Prepara(p: { dati: Dati; imp: Impostazioni; percorso: string }) {
  const ctx = useCtx(p.dati, p.imp);
  if (!p.dati.viaggio) return <div class="stato"><h2>Prima il viaggio</h2><p>Crea o recupera il viaggio per usare il piano.</p><a class="u-tasto pri" href="#/adesso">Vai ad Adesso</a></div>;
  if (!ctx) return <p class="nota" role="status">Carico…</p>;
  const parti = p.percorso.replace('#/prepara', '').split('/').filter(Boolean);
  const [sez, arg] = parti;
  let corpo: ComponentChildren;
  if (sez === 'raccogli') corpo = <Raccogli ctx={ctx} />;
  else if (sez === 'chiarisci') corpo = <Chiarisci ctx={ctx} />;
  else if (sez === 'domanda') corpo = <DomandaSchermo ctx={ctx} n={Number(arg) || 1} />;
  else if (sez === 'capito') corpo = <Capito ctx={ctx} />;
  else if (sez === 'proponi') corpo = <Proponi ctx={ctx} />;
  else if (sez === 'mappa') corpo = <MappaIntera ctx={ctx} sel={arg ?? 'tutti'} />;
  else if (sez === 'giorno' && arg) corpo = <GiornoPiano ctx={ctx} data={arg} />;
  else if (sez === 'rivedi') {
    const oggi = giornoDi(new Date(), ctx.dest.fuso);
    const g = ctx.piano?.giorni.find((x) => x.data === oggi) ?? ctx.piano?.giorni.find((x) => !ctx.piano!.confermati.includes(x.data)) ?? ctx.piano?.giorni[0];
    location.replace(g ? `#/prepara/giorno/${g.data}` : '#/prepara/proponi');
    return null;
  } else {
    // si riparte dalla prima tappa non fatta
    const prossima = ctx.bozza ? 'proponi' : ctx.piano ? 'rivedi' : ctx.luoghi.some((l) => l.stato === 'parco') || ctx.idee.length ? 'chiarisci' : 'raccogli';
    location.replace(`#/prepara/${prossima}`);
    return null;
  }
  return <div class="pp">{corpo}</div>;
}

// ---------- pezzi comuni ----------

export const I = {
  back: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M15 5l-7 7 7 7" /></svg>,
  x: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 6l12 12M18 6L6 18" /></svg>,
  xs: () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M6 6l12 12M18 6L6 18" /></svg>,
  map: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2z" /><path d="M9 4v14M15 6v14" /></svg>,
  lock: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>,
  ck: () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12l5 5 9-10" /></svg>,
  send: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 19V5M5 12l7-7 7 7" /></svg>,
  fork: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 3v18M4 3v5a3 3 0 006 0V3M17 3c-2 0-3 2-3 5s1 4 3 4v9" /></svg>,
  tr: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="3" width="12" height="14" rx="3" /><path d="M6 11h12M9 21l1.5-4M15 21l-1.5-4" /></svg>,
  ae: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 13l18-7-5 14-4-6z" /></svg>,
  bu: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="3" width="14" height="15" rx="3" /><path d="M5 11h14M8 21v-3M16 21v-3" /></svg>,
  ca: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 11l8-7 8 7v9H4z" /></svg>,
  wk: () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="13" cy="4" r="2" /><path d="M10 21l2-6 3 3v3M9 12l2-4 4 2 2 3M11 8l-3 4" /></svg>,
  move: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 7h11l-3-3M17 17H6l3 3" /></svg>,
  out: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14" /></svg>,
  plus: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 5v14M5 12h14" /></svg>,
  up: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M6 15l6-6 6 6" /></svg>,
  down: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M6 9l6 6 6-6" /></svg>,
  clock: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></svg>,
  chat: () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5h16v11H9l-5 4z" /></svg>,
};

export function Firma(p: { t?: string }) { return <FirmaU ruolo="consulente" testo={p.t} />; }

const TAPPE = [['raccogli', 'Raccogli'], ['chiarisci', 'Chiarisci'], ['proponi', 'Proponi'], ['rivedi', 'Rivedi']] as const;
/** Una riga per tappa: a cosa serve. */
const SCOPO = ['Salva posti e idee', 'Indica priorità e vincoli', 'Guarda e confronta le proposte', 'Modifica le giornate del viaggio'];

/** Barra in alto con le quattro tappe sempre visibili. */
export function Top(p: { ctx: CtxPrepara; attiva: number; titolo?: string; sotto?: ComponentChildren; sinistra?: ComponentChildren; destra?: ComponentChildren }) {
  const c = p.ctx;
  const raggiunte = [true, c.luoghi.some((l) => l.stato === 'parco') || c.idee.length > 0, !!c.chiar || !!c.piano || !!c.bozza, !!c.piano];
  return (
    <div class="top">
      <div class="r">{p.sinistra}<div class="tt"><h1>{p.titolo ?? TAPPE[p.attiva][1]}</h1><div class="sub">{p.sotto ?? SCOPO[p.attiva]}</div></div>{p.destra ?? <a class="ib" href="#/impostazioni" aria-label="Impostazioni"><Icone.impostazioni /></a>}</div>
      <nav class="steps" aria-label="Le quattro tappe">
        {TAPPE.map(([id, nome], i) => {
          const cls = i === p.attiva ? 'on' : raggiunte[i] && i < p.attiva ? 'done' : raggiunte[i] ? 'aperta' : '';
          const segno = <i aria-hidden="true">{cls === 'done' ? <I.ck /> : i + 1}</i>;
          return raggiunte[i] && i !== p.attiva ? <a class={cls} href={`#/prepara/${id}`}>{segno}{nome}</a> : <span class={cls} aria-current={i === p.attiva ? 'step' : undefined}>{segno}{nome}</span>;
        })}
      </nav>
    </div>
  );
}

/** La barra del Consulente: testo libero per chiedere o correggere, in ogni tappa. */
export function Comp(p: { placeholder: string; onInvia: (t: string) => void; inCorso?: boolean }) {
  return <BarraAssistente ruolo="consulente" segnaposto={p.placeholder} etichetta="Scrivete al Consulente" onInvia={(t) => { if (!p.inCorso) p.onInvia(t); }} />;
}

export function Foglio(p: { chiudi: () => void; children: ComponentChildren; etichetta: string }) {
  return <FoglioU classe="sheet pp-foglio" etichetta={p.etichetta} chiudi={p.chiudi}>{p.children}</FoglioU>;
}
/** Avviso a comparsa: è quello del sistema (ui/sistema.tsx), qui resta il nome usato dalle schermate. */
export const toast = avvisa;

// ---------- foto dei luoghi: da Google (sul telefono) o quelle dell'app ----------

export function useFoto(id?: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let u: string | null = null;
    leggiFoto(id).then((b) => { if (b) { u = URL.createObjectURL(b); setUrl(u); } }).catch(() => {});
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [id]);
  return url;
}

export function Foto(p: { nome: string; fotoId?: string; cls?: string; libera?: boolean }) {
  const g = useFoto(p.fotoId);
  const url = g ?? fotoStatica(p.nome);
  if (url) return <img class={p.cls} src={url} alt="" loading="lazy" />;
  // senza foto: l'icona del luogo su fondo neutro, mai iniziali su gradiente
  return <div class={`ph ${p.cls ?? ''}`} aria-hidden="true"><Icone.luogo /></div>;
}
export const haFoto = (l?: Luogo) => !!l && (!!l.foto || !!fotoStatica(l.nome));

// ---------- 1. Raccogli ----------

type Cand = { t: Trovato; g?: TrovatoG };
type FoglioR =
  | { k: 'scegli'; q: string; genere: 'luogo' | 'tipo'; testo: string; cand: Cand[]; pren: Prenotato | null }
  | { k: 'conv'; q: string; r: string }
  | { k: 'luogo'; id: string }
  | { k: 'idea'; id: string };

/** Già prenotato: giorno, ora e durata scelti a mano. */
function FissaOrario(p: { giorni: string[]; durata: number; salva: (data: string, ora: number, durata: number) => void }) {
  const [apri, setApri] = useState(false);
  const [data, setData] = useState(p.giorni[0]);
  const [ora, setOra] = useState('');
  const [dur, setDur] = useState(String(p.durata));
  if (!apri) return <button onClick={() => setApri(true)}><I.lock /><span>Già prenotato? Fissate giorno e ora<small>entra nel piano a quell'ora</small></span></button>;
  const ok = /^\d\d:\d\d$/.test(ora) && Number(dur) >= 15;
  return <div class="fissa" style="display:grid;gap:8px;padding:10px 0">
    <label class="u-sec">Giorno<select class="inp" value={data} onChange={(e) => setData((e.target as HTMLSelectElement).value)}>{p.giorni.map((g) => <option value={g}>{nomeGiorno(g)}</option>)}</select></label>
    <label class="u-sec">Ora<input class="inp" type="time" value={ora} onInput={(e) => setOra((e.target as HTMLInputElement).value)} /></label>
    <label class="u-sec">Durata in minuti<input class="inp" type="number" min="15" max="480" step="15" value={dur} onInput={(e) => setDur((e.target as HTMLInputElement).value)} /></label>
    <button class="pb tx" disabled={!ok} onClick={() => p.salva(data, Number(ora.slice(0, 2)) * 60 + Number(ora.slice(3)), Math.min(480, Math.round(Number(dur))))}>Fissa</button>
  </div>;
}

function prenTesto(p: Prenotato): string {
  return `${p.data ? nomeGiorno(p.data) : ''}${p.ora !== null ? ` alle ${hm(p.ora)}` : ''}`.trim();
}

function Raccogli(p: { ctx: CtxPrepara }) {
  const { ctx } = p;
  const [foglio, setFoglio] = useState<FoglioR | null>(null);
  const [inCorso, setInCorso] = useState<string | null>(null);
  const [nuovi, setNuovi] = useState<string[]>([]);
  const [scelti, setScelti] = useState<number[]>([]);
  const ag = useAggiorna(ctx);
  const parco = ctx.luoghi.filter((l) => l.stato === 'parco');
  const scartati = ctx.luoghi.filter((l) => l.stato === 'scartato');
  const g = ctx.imp.chiaveGoogle;
  const giaNelParco = (nome: string, googleId?: string) => parco.find((l) => (googleId && l.googleId === googleId) || l.nome.toLowerCase() === nome.toLowerCase());

  async function salvaNuovo(l: Luogo) { await salvaLuogo(l); setNuovi((x) => [...x, l.id]); }

  /** Un luogo trovato dal Consulente (ricerca web o catalogo): posizione da verificare, fonte e data. */
  function daTrovato(t: Trovato, pren: Prenotato | null): Luogo {
    return { id: nuovoId(), nome: t.nome, tipo: t.tipo, lat: t.lat, lng: t.lng, zona: t.zona ?? undefined, durata: t.durata >= 15 && t.durata <= 480 ? Math.round(t.durata / 15) * 15 : DURATE[t.tipo],
      orari: orariDaTrovato(t), allAperto: t.all_aperto, prenotare: t.prenotare, nota: t.nota, fonte: 'ai', verificato: false, fonteWeb: t.fonte ?? undefined,
      stato: 'parco', aggiunto: new Date().toISOString(), ...(pren?.data && pren.ora !== null ? { fisso: { data: pren.data, ora: pren.ora } } : {}) };
  }

  /** Un luogo da Google: il Consulente completa durata, aperto/chiuso e prenotazione. */
  async function daGoogle(t: TrovatoG, pren: Prenotato | null): Promise<Luogo> {
    let l: Luogo = { id: nuovoId(), nome: t.nome, tipo: t.tipo, lat: t.lat, lng: t.lng, indirizzo: t.indirizzo, durata: DURATE[t.tipo], orari: t.orari ?? null, allAperto: t.tipo === 'passeggiata' || t.tipo === 'vista', prenotare: false,
      fonte: 'google', verificato: true, controllato: t.controllato, googleId: t.googleId, stato: 'parco', aggiunto: new Date().toISOString(), ...(pren?.data && pren.ora !== null ? { fisso: { data: pren.data, ora: pren.ora } } : {}) };
    if (claudeDisponibile(ctx.imp)) {
      const s = await schedaLuogo({ chiave: ctx.imp.chiave ?? '', livello: ctx.imp.livello, citta: ctx.dest.nome, nome: t.nome, tipiGoogle: t.tipiGoogle, indirizzo: t.indirizzo }).catch(() => null);
      if (s) l = { ...l, tipo: l.tipo === 'altro' ? s.tipo : l.tipo, durata: s.durata >= 15 && s.durata <= 480 ? Math.round(s.durata / 15) * 15 : DURATE[s.tipo], allAperto: s.all_aperto, prenotare: s.prenotare, zona: s.zona ?? undefined, nota: s.nota };
    }
    if (g && t.fotoNome && await scaricaFoto(g, t.fotoNome, l.id).catch(() => false)) l.foto = { id: l.id, autore: t.fotoAutore };
    return l;
  }

  async function invia(testo: string) {
    const link = leggiLinkMappe(testo);
    if (link === 'breve') { setFoglio({ k: 'conv', q: testo, r: 'Questo è un link breve: apritelo, poi copiate il link lungo dalla barra del browser. Oppure scrivete il nome del posto.' }); return; }
    // un messaggio con più cose dentro: correzioni e idee, non un nome da cercare
    if (!link && eMessaggioLungo(testo) && claudeDisponibile(ctx.imp)) { ag.invia(testo); return; }
    // un genere di posto ("terme", "mercatini di Natale", "musei"): niente ricerca per nome su Google.
    // Con Claude: opzioni diverse tra loro e la scelta di tenerla come idea aperta. Senza: idea aperta.
    const generico = !link && eGenerico(testo);
    if (generico && !claudeDisponibile(ctx.imp)) {
      await salvaIdea({ id: nuovoId(), testo: maiusc(testo.trim()), aggiunta: new Date().toISOString(), nota: 'idea aperta: scelgo i posti migliori quando propongo il piano' });
      await ctx.ricarica();
      setFoglio({ k: 'conv', q: testo, r: `«${maiusc(testo.trim())}» è un genere di posto: lo tengo come idea aperta e scelgo i posti migliori quando propongo il piano.` });
      return;
    }
    setInCorso('Ci penso…');
    try {
      if (link) {
        const nome = link.nome ?? 'Luogo dal link';
        if (giaNelParco(nome)) { setFoglio({ k: 'conv', q: testo, r: `${nome} è già nel parco.` }); return; }
        const t: TrovatoG = { nome, tipo: 'altro', lat: link.lat, lng: link.lng, orari: null, fonte: 'maps', verificato: true, tipiGoogle: [] };
        const l = { ...(await daGoogle(t, null)), fonte: 'maps' as const };
        await salvaNuovo(l); await ctx.ricarica();
        setFoglio({ k: 'conv', q: testo, r: `Aggiunto ${l.nome}: la posizione viene dal link di Google Maps, quindi è esatta.` });
        return;
      }
      const pren = leggiPrenotato(testo, ctx.giorni);
      const nome = pren?.nome ?? testo;
      if (g && !generico) {
        try {
          const ris = await cercaLuoghi(g, `${nome} ${ctx.dest.nome}`, ctx.dest);
          if (ris.length) {
            setScelti([0]);
            setFoglio({ k: 'scegli', q: testo, genere: 'luogo', testo: ris.length === 1 ? 'Su Google ho trovato questo posto. Controllate che sia quello giusto.' : `Su Google ci sono ${ris.length} posti con questo nome: scegliete quello giusto.`, pren,
              cand: ris.slice(0, 3).map((x) => ({ g: x, t: { nome: x.nome, lat: x.lat, lng: x.lng, tipo: x.tipo, zona: x.indirizzo ?? null, durata: DURATE[x.tipo], all_aperto: false, prenotare: false, nota: x.indirizzo ?? '', differenza: null, orari: null, fonte: { titolo: 'Google Maps', url: 'https://www.google.com/maps', data: x.controllato ?? '' } } })) });
            return;
          }
        } catch (e) { if (!(e instanceof ErroreGoogle)) throw e; }
      }
      if (!claudeDisponibile(ctx.imp)) { setFoglio({ k: 'conv', q: testo, r: 'Senza la chiave di Claude e di Google posso aggiungere solo da un link di Google Maps.' }); return; }
      const r = await capisci({ chiave: ctx.imp.chiave ?? '', livello: ctx.imp.livello, citta: ctx.dest.nome, testo: nome, parco: parco.map((l) => l.nome), prenotato: pren ? prenTesto(pren) : undefined });
      if (r.genere === 'idea') {
        await salvaIdea({ id: nuovoId(), testo: maiusc(testo), aggiunta: new Date().toISOString(), nota: 'da chiarire nelle domande' });
        await ctx.ricarica();
        setFoglio({ k: 'conv', q: testo, r: r.risposta });
      } else if (r.genere === 'nessuno' || !r.risultati.length) setFoglio({ k: 'conv', q: testo, r: r.risposta });
      else {
        setScelti(r.genere === 'luogo' && r.risultati.length === 1 ? [0] : []);
        setFoglio({ k: 'scegli', q: testo, genere: r.genere, testo: r.risposta, pren, cand: r.risultati.map((t) => ({ t })) });
      }
    } catch (e) {
      setFoglio({ k: 'conv', q: testo, r: e instanceof ErroreAI || e instanceof ErroreGoogle ? e.message : 'Non ci sono riuscito. Riprovate.' });
    } finally { setInCorso(null); }
  }

  async function aggiungiScelti(f: Extract<FoglioR, { k: 'scegli' }>) {
    setInCorso('Aggiungo…');
    try {
      const fatti: string[] = [];
      for (const i of scelti) {
        const c = f.cand[i];
        if (giaNelParco(c.t.nome, c.g?.googleId)) continue;
        const l = c.g ? await daGoogle(c.g, f.pren) : daTrovato(c.t, f.pren);
        await salvaNuovo(l); fatti.push(l.nome + (l.fisso ? `, ${nomeGiorno(l.fisso.data)} alle ${hm(l.fisso.ora)} fisso` : ''));
      }
      await ctx.ricarica();
      setFoglio(null); setScelti([]);
      toast(fatti.length ? `Nel parco: ${fatti.join('; ')}` : 'Era già nel parco');
    } finally { setInCorso(null); }
  }

  /** Né un posto preciso né "aggiungi tutti": l'idea resta aperta, con le opzioni trovate come esempi. */
  async function tieniIdea(f: Extract<FoglioR, { k: 'scegli' }>) {
    const nomi = f.cand.map((c) => c.t.nome).slice(0, 4);
    const testo = f.genere === 'tipo' ? `${maiusc(f.q.trim())} (per esempio ${nomi.join(', ')})` : f.cand.length > 1 ? `${maiusc(f.q.trim())}: uno tra ${nomi.join(', ')}` : maiusc(f.q.trim());
    await salvaIdea({ id: nuovoId(), testo, aggiunta: new Date().toISOString(), nota: f.cand.length > 1 ? 'opzioni da confrontare: scelgo la più comoda per il piano' : 'idea aperta' });
    await ctx.ricarica(); setFoglio(null); setScelti([]);
    toast(`Tra le idee: ${testo}`);
  }

  async function cambia(l: Luogo, c: Partial<Luogo>) { await salvaLuogo({ ...l, ...c }); await ctx.ricarica(); }
  async function avanti() {
    if (ctx.chiar && ctx.chiarParco === ctx.firmaParco) { location.hash = '#/prepara/chiarisci'; return; }
    setInCorso('Leggo il parco e preparo le domande…');
    const ok = await leggiParco(ctx);
    setInCorso(null);
    if (ok === true) location.hash = '#/prepara/chiarisci'; else setFoglio({ k: 'conv', q: 'Ho finito, chiariamo insieme', r: ok });
  }

  const arrivo = ctx.finestre[ctx.v.dal]?.da;
  const dal = new Date(ctx.v.dal + 'T12:00:00Z'), al = new Date(ctx.v.al + 'T12:00:00Z');
  const mese = (d: Date) => new Intl.DateTimeFormat('it-IT', { month: 'short' }).format(d).replace('.', '');
  return (
    <>
      <Top ctx={ctx} attiva={0} sotto={`${dal.getUTCDate()}–${al.getUTCDate()} ${mese(al)} · ${ctx.giorni.length} giorni${ctx.v.persone === 2 ? ' in due' : ` in ${ctx.v.persone}`}${arrivo !== undefined ? ` · arrivo ${nomeGiorno(ctx.v.dal).slice(0, 3)} ${hm(arrivo)}` : ''}`} />
      <div class="pg">
        {parco.length === 0 && ctx.idee.length === 0 ? <Vuoto titolo="Cosa volete vedere?" testo={<span class="say">{messaggioRaccogli(ctx.oss, { luoghi: 0, idee: 0, arrivo: arrivo !== undefined ? `${nomeGiorno(ctx.v.dal).split(' ')[0]} alle ${hm(arrivo)}` : undefined })} Per esempio:</span>} icona={Icone.luogo}>
          {['Parlamento', 'terme', 'una vista sulla città di sera'].map((x) => <button class="u-filtro" disabled={!!inCorso} onClick={() => invia(x)}>{x}</button>)}
        </Vuoto> : <div class="say"><Firma /><p>{messaggioRaccogli(ctx.oss, { luoghi: parco.length, idee: ctx.idee.length, arrivo: arrivo !== undefined ? `${nomeGiorno(ctx.v.dal).split(' ')[0]} alle ${hm(arrivo)}` : undefined })}</p></div>}
        {parco.length > 0 && <div class="sec-t"><h3>Nel parco</h3><span class="lbl">{parco.length} {parco.length === 1 ? 'luogo' : 'luoghi'}</span></div>}
        {parco.length === 0 ? null : (
          <div class="grid3">
            {parco.map((l) => (
              <button class={`tile ${nuovi.includes(l.id) ? 'nuovo' : ''}`} onClick={() => setFoglio({ k: 'luogo', id: l.id })}>
                <Foto nome={l.nome} fotoId={l.foto?.id} />
                <div class="nm">{l.nome}</div>
                {l.fisso ? <div class="st fix"><I.lock /> {nomeGiorno(l.fisso.data).slice(0, 3)} {hm(l.fisso.ora)}</div>
                  : <div class={`st ${l.verificato ? '' : 'wait'}`}>{l.verificato ? <I.ck /> : null} {l.verificato ? (l.zona ?? 'verificato') : 'da verificare'}</div>}
              </button>
            ))}
          </div>
        )}
        {ctx.idee.length > 0 && <div class="sec-t"><h3>Idee da chiarire</h3><span class="lbl">{ctx.idee.length}</span></div>}
        <div class="idee">
          {ctx.idee.map((i) => <button class="idp" onClick={() => setFoglio({ k: 'idea', id: i.id })}><span class="q">?</span><span>{i.testo}<small>{ctx.chiar?.idee.find((x) => x.id === i.id)?.lettura ?? i.nota ?? 'da chiarire'}</small></span></button>)}
        </div>
        {scartati.length > 0 && (
          <details class="pnota" style="margin-top:18px"><summary>Scartati · {scartati.length}</summary>
            {scartati.map((l) => <div style="display:flex;align-items:center;gap:8px;margin-top:6px"><span style="flex:1">{l.nome}</span><button class="pb ln sm" onClick={() => cambia(l, { stato: 'parco' })}>Rimetti</button></div>)}
          </details>
        )}
        <p class="pnota">{CREDITI_FOTO} Mappa: OpenFreeMap, © OpenStreetMap.</p>
      </div>
      <div class="u-piede foot">
        {inCorso && <div class="pensa" role="status">{inCorso}</div>}
        <Comp placeholder="Aggiungi un luogo o un'idea…" onInvia={invia} inCorso={!!inCorso} />
        <button class="pb as full" disabled={!parco.length || !!inCorso} onClick={avanti}>Ho finito, chiariamo insieme</button>
      </div>

      {foglio?.k === 'conv' && <Foglio etichetta="Risposta del Consulente" chiudi={() => setFoglio(null)}><Conv q={foglio.q} r={foglio.r} chiudi={() => setFoglio(null)} /></Foglio>}
      {ag.stato && <Foglio etichetta="Correzioni al parco" chiudi={() => ag.setStato(null)}><VistaAggiorna ctx={ctx} a={ag} chiudi={() => ag.setStato(null)} /></Foglio>}
      {foglio?.k === 'scegli' && (
        <Foglio etichetta="Cosa ho trovato" chiudi={() => setFoglio(null)}>
          <div class="conv"><div class="me">{foglio.q}</div><div class="say"><Firma /><p>{foglio.testo}</p>
            {foglio.pren && <p>{foglio.pren.data && foglio.pren.ora !== null ? <>Già prenotato <b>{prenTesto(foglio.pren)}</b>: lo fisso a quell'ora nel piano.</> : <>Ho letto che è prenotato, ma mi manca {foglio.pren.data ? 'l\'ora' : 'il giorno'}: lo aggiungo senza orario fisso. Scrivetelo di nuovo con giorno e ora, per esempio «giovedì alle 15».</>}</p>}
          </div></div>
          <div class="az" role={foglio.genere === 'tipo' ? 'group' : 'radiogroup'} aria-label="Risultati">
            {foglio.cand.map((c, i) => {
              const on = scelti.includes(i);
              return (
                <button class={`ris ${on ? 'on' : ''}`} role={foglio.genere === 'tipo' ? 'checkbox' : 'radio'} aria-checked={on} onClick={() => setScelti(foglio.genere === 'tipo' ? (on ? scelti.filter((x) => x !== i) : [...scelti, i]) : [i])}>
                  <Foto nome={c.t.nome} />
                  <span><b>{c.t.nome}</b><span class="d">{[c.t.zona, NOMI_TIPO[c.t.tipo], durataTesto(c.t.durata)].filter(Boolean).join(' · ')}</span>
                    {c.t.differenza ? <span class="df" style="display:block">{c.t.differenza}</span> : c.t.nota && !c.g ? <span class="df" style="display:block">{c.t.nota}</span> : null}
                    {c.t.fonte && <span class="fn" style="display:block">Fonte: {c.t.fonte.url ? <a href={c.t.fonte.url} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>{c.t.fonte.titolo}</a> : c.t.fonte.titolo}{c.t.fonte.data ? `, ${c.t.fonte.data}` : ''}</span>}
                    {giaNelParco(c.t.nome, c.g?.googleId) && <span class="fn" style="display:block">già nel parco</span>}
                  </span>
                </button>
              );
            })}
          </div>
          <div style="display:flex;gap:10px;margin-top:14px">
            <button class="pb ln" style="flex:1" onClick={() => setFoglio(null)}>Annulla</button>
            <button class="pb ln" style="flex:2" disabled={!!inCorso} onClick={() => tieniIdea(foglio)}>{foglio.genere === 'tipo' ? 'Tienila come idea: sceglie il Consulente' : foglio.cand.length > 1 ? 'Uno di questi: decidiamo dopo' : 'Tienila come idea'}</button>
          </div>
          <div style="display:flex;gap:10px;margin-top:10px">
            <button class="pb tx" style="flex:1" disabled={!scelti.length || !!inCorso} onClick={() => aggiungiScelti(foglio)}>{scelti.length > 1 ? `Aggiungi ${scelti.length} al parco` : 'Aggiungi al parco'}</button>
          </div>
          {!ctx.imp.chiaveGoogle && <p class="pnota">Posizione trovata dal Consulente, da verificare sulla mappa. Con la chiave di Google diventa verificata.</p>}
        </Foglio>
      )}
      {foglio?.k === 'luogo' && ctx.mappa[foglio.id] && <Foglio etichetta="Scheda del luogo" chiudi={() => setFoglio(null)}><SchedaLuogo ctx={ctx} l={ctx.mappa[foglio.id]} chiudi={() => setFoglio(null)} azioni={(() => {
        const l = ctx.mappa[foglio.id];
        const gp = ctx.piano?.giorni.find((x) => x.voci.some((v) => v.luogoId === l.id));
        return (
          <>
            {l.fisso ? <button onClick={async () => { await cambia(l, { fisso: undefined }); setFoglio(null); toast(`${l.nome}: orario fisso tolto`); }}><I.lock /><span>Togli l'orario fisso<small>{nomeGiorno(l.fisso.data)} alle {hm(l.fisso.ora)}</small></span></button>
              : <FissaOrario giorni={ctx.giorni} durata={l.durata} salva={async (data, ora, durata) => { await cambia(l, { fisso: { data, ora }, durata, prenotare: false }); setFoglio(null); toast(`${l.nome}: ${nomeGiorno(data)} alle ${hm(ora)}, fisso nel piano`); }} />}
            {gp ? <p class="pnota">È nel piano di {nomeGiorno(gp.data)}: per scartarlo, toglietelo prima da quel giorno, dove vedete cosa cambia.</p>
              : <button onClick={async () => { await cambia(l, { stato: 'scartato' }); setFoglio(null); toast(`${l.nome} scartato: non ve lo ripropongo`); }}><I.out /><span>Scarta<small>lo annoto, così non ve lo ripropongo</small></span></button>}
          </>
        );
      })()} /></Foglio>}
      {foglio?.k === 'idea' && (() => {
        const i = ctx.idee.find((x) => x.id === foglio.id);
        if (!i) return null;
        return (
          <Foglio etichetta="Idea" chiudi={() => setFoglio(null)}>
            <h3>{i.testo}</h3>
            <div class="say" style="margin-top:10px;font-size:14px"><Firma /><p>{ctx.chiar?.idee.find((x) => x.id === i.id)?.lettura ?? 'La chiarisco nelle domande, prima di proporre il piano.'}</p></div>
            <div class="az"><button onClick={async () => { await togliIdea(i.id); await ctx.ricarica(); setFoglio(null); }}><I.out /><span>Togli l'idea<small>non ne teniamo conto</small></span></button></div>
            <button class="pb gh full" style="margin-top:6px" onClick={() => setFoglio(null)}>Chiudi</button>
          </Foglio>
        );
      })()}
    </>
  );
}

export function Conv(p: { q: string; r: string; chiudi: () => void; azione?: { testo: string; fn: () => void } }) {
  return (
    <>
      <div class="conv"><div class="me">{p.q}</div><div class="say"><Firma /><p>{p.r}</p></div></div>
      <div style="display:flex;gap:10px;margin-top:14px">
        {p.azione && <button class="pb as" style="flex:1" onClick={p.azione.fn}>{p.azione.testo}</button>}
        <button class="pb ln" style="flex:1" onClick={p.chiudi}>{p.azione ? 'Lascia così' : 'Ok'}</button>
      </div>
    </>
  );
}

/** Scheda di un luogo: foto, fatti calcolati dal codice, parere del Consulente, fonte. */
export function SchedaLuogo(p: { ctx: CtxPrepara; l: Luogo; chiudi: () => void; azioni?: ComponentChildren }) {
  const l = p.l;
  const chiusi = p.ctx.giorni.filter((d) => orariDel(l, giornoSettimana(d))?.length === 0).map((d) => nomeGiorno(d));
  const oggi = orariDel(l, giornoSettimana(p.ctx.giorni[1] ?? p.ctx.giorni[0]));
  const km = Number.isNaN(l.lat) ? null : distanzaKm(l, p.ctx.alloggio);
  return (
    <>
      <div class="hero"><Foto nome={l.nome} fotoId={l.foto?.id} /></div>
      <h3>{l.nome}</h3>
      <div class="mu" style="font-size:14px">{[l.zona, NOMI_TIPO[l.tipo], km !== null ? `${km.toFixed(1).replace('.', ',')} km dall'alloggio` : null].filter(Boolean).join(' · ')}</div>
      <div class="facts">
        <div><span class="mu">Durata tipica</span><b>{durataTesto(l.durata)}</b></div>
        <div><span class="mu">Dove</span><b>{l.allAperto ? 'all\'aperto' : 'al chiuso'}</b></div>
        <div><span class="mu">Orari</span><b>{l.orari === null ? 'non noti' : oggi?.length ? `${hm(oggi[0].apre)}–${hm(oggi.at(-1)!.chiude)}` : 'vedi giorni'}</b></div>
        <div><span class="mu">Nei vostri giorni</span><b>{l.orari === null ? 'da verificare' : chiusi.length ? `chiuso ${chiusi.join(', ')}` : 'sempre aperto'}</b></div>
      </div>
      {l.fisso && <div class="me" style="margin:14px 0 0">Già prenotato: {nomeGiorno(l.fisso.data)} alle {hm(l.fisso.ora)}</div>}
      {l.nota && <div class="say" style="margin-top:10px;font-size:14px"><Firma /><p>{maiusc(l.nota)}{l.prenotare && !l.fisso ? ' Va prenotato: ve lo ricordo quando il giorno è confermato.' : ''}</p></div>}
      <p class="pnota">{l.fonte === 'google' ? `Verificato su Google${l.controllato ? `, ${l.controllato}` : ''}.` : l.fonte === 'maps' ? 'Posizione dal link di Google Maps.' : l.fonteWeb ? <>Trovato dal Consulente: <a href={l.fonteWeb.url} target="_blank" rel="noopener">{l.fonteWeb.titolo}</a>, {l.fonteWeb.data}. Posizione da verificare.</> : 'Posizione stimata dal Consulente, da verificare.'}{l.proposto ? ' Proposto dal Consulente.' : ''}</p>
      {p.azioni && <div class="az">{p.azioni}</div>}
      <button class="pb gh full" style="margin-top:6px" onClick={p.chiudi}>Chiudi</button>
    </>
  );
}

// ---------- 2. Chiarisci ----------

/** Testo delle osservazioni del codice, per il Consulente. */
const ossTesto = (o: Osservazioni) => o.note.map((n) => `- ${n.titolo}: ${n.testo}`).join('\n') || '(niente di particolare)';

/** Chiede al Consulente di leggere il parco e preparare le domande. true se va, altrimenti il messaggio d'errore. */
async function leggiParco(ctx: CtxPrepara): Promise<true | string> {
  if (!claudeDisponibile(ctx.imp)) return 'Serve la chiave di Claude: la trovate in Impostazioni.';
  try {
    const r = await chiarisci({ chiave: ctx.imp.chiave ?? '', livello: ctx.imp.livello, quadro: ctx.quadro(), osservazioni: ossTesto(ctx.oss) });
    await memorizza('chiarimento', { chiar: r, parco: ctx.firmaParco });
    await memorizza('criteri', null);
    // le risposte già date restano, se la domanda c'è ancora
    await memorizza('risposte', Object.fromEntries(Object.entries(ctx.risposte).filter(([k]) => r.domande.some((d) => d.id === k))));
    await ctx.ricarica();
    return true;
  } catch (e) { return e instanceof ErroreAI ? e.message : 'Non sono riuscito a leggere il parco. Riprovate.'; }
}

function Criteri(p: { ctx: CtxPrepara; togli?: boolean }) {
  const crit = p.ctx.criteri ?? p.ctx.chiar?.criteri ?? [];
  if (!crit.length) return null;
  return (
    <div class="crit">
      {crit.map((c, i) => (
        <span class="cr" style={p.togli ? '' : 'padding-right:13px'}><span>{c.titolo}{p.togli && <small>{c.sotto}</small>}</span>
          {p.togli && <button aria-label={`Togli il criterio ${c.titolo}`} onClick={async () => { await memorizza('criteri', crit.filter((_, k) => k !== i)); await p.ctx.ricarica(); }}><I.xs /></button>}
        </span>
      ))}
    </div>
  );
}

function Chiarisci(p: { ctx: CtxPrepara }) {
  const { ctx } = p;
  const [inCorso, setInCorso] = useState(false);
  const [conv, setConv] = useState<{ q: string; r: string } | null>(null);
  const [convT, setConvT] = useState(false);
  const tc = useTurno({ imp: ctx.imp, memoria: 'chiarisci', contesto: () => contestoConsulente(ctx, 'Prepara · Chiarisci (prima delle domande)', 'chiarisci') });
  const ag = useAggiorna(ctx);
  const parco = ctx.luoghi.filter((l) => l.stato === 'parco');
  const c = ctx.chiar;
  const vecchio = !c || ctx.chiarParco !== ctx.firmaParco;
  const o = ctx.oss;
  const max = Math.max(1, ...o.perTipo.map((t) => t.n));
  async function vai() {
    if (!vecchio) { location.hash = '#/prepara/domanda/1'; return; }
    setInCorso(true);
    const ok = await leggiParco(ctx);
    setInCorso(false);
    if (ok === true) location.hash = '#/prepara/domanda/1'; else setConv({ q: 'Rispondi alle domande', r: ok });
  }
  const note = o.note.map((n) => (n.k === 'idee' && c && !vecchio ? { ...n, testo: c.idee.map((x) => x.lettura).join(' ') || n.testo } : n));
  return (
    <>
      <Top ctx={ctx} attiva={1} sinistra={<a class="ib" href="#/prepara/raccogli" aria-label="Torna a Raccogli"><I.back /></a>} />
      <div class="pg">
        <Firma t="Consulente · ho letto le vostre idee" />
        <div class="big">{parco.length} {parco.length === 1 ? 'luogo' : 'luoghi'} per {o.giorniPieni} {o.giorniPieni === 1 ? 'giorno pieno' : 'giorni pieni'}</div>
        <p class="mu" style="font-size:15px">A ritmo medio ne entrano circa {o.entrano}, più le sere. Prima di proporre il piano vi dico cosa vedo e vi faccio {c?.domande.length ?? 5} domande.</p>
        {o.perTipo.length > 0 && <>
          <div class="sec-t"><h3>Di che tipo sono</h3></div>
          <div class="tipi">{o.perTipo.map((t) => <div class="tipo"><span>{t.nome}</span><div class="bar"><i class={t.doppio ? 'dop' : ''} style={{ width: `${(t.n / max) * 100}%` }} /></div><b class="num">{t.n}</b></div>)}</div>
        </>}
        <div class="sec-t"><h3>Cosa noto</h3></div>
        <div class="trov">
          {note.map((n) => <div class="tr"><span class={`k ${n.k}`}>{({ doppione: 'doppione', buco: 'buco', vincolo: 'vincolo', meteo: 'meteo', zone: 'zone', fisso: 'fisso', prenotare: 'da fare', idee: 'idee' } as const)[n.k]}</span><div><b>{n.titolo}</b>{n.testo}</div></div>)}
          {note.length === 0 && <p class="mu" style="font-size:14px">Niente di particolare: nessun doppione, nessuna chiusura nei vostri giorni.</p>}
        </div>
        {c && !vecchio && (ctx.criteri ?? c.criteri).length > 0 && <>
          <div class="sec-t"><h3>I criteri che leggo</h3><span class="lbl">toccate × per toglierli</span></div>
          <Criteri ctx={ctx} togli />
        </>}
        {!ctx.meteo && <p class="pnota">Il meteo arriva fino a 16 giorni prima: lo ricontrollo quando c'è.</p>}
      </div>
      <div class="u-piede foot">
        {inCorso && <div class="pensa" role="status">Leggo il parco e preparo le domande…</div>}
        <Comp placeholder="Correggete o chiedete qualcosa…" onInvia={(t) => { if (eMessaggioLungo(t)) ag.invia(t); else { setConvT(true); tc.invia(t); } }} />
        <button class="pb as full" disabled={inCorso || !parco.length} onClick={vai}>Rispondi a {c?.domande.length ?? 5} domande</button>
      </div>
      {conv && <Foglio etichetta="Risposta del Consulente" chiudi={() => setConv(null)}><Conv q={conv.q} r={conv.r} chiudi={() => setConv(null)} /></Foglio>}
      {convT && <Foglio etichetta="Conversazione con il Consulente" chiudi={() => setConvT(false)}><VistaTurno ruolo="consulente" t={tc} anteprima={(ops, q) => anteprimaPiano(ctx, ops, q)} onCriterio={(x) => annotaCriterio(ctx, x)} /></Foglio>}
      {ag.stato && <Foglio etichetta="Correzioni al parco" chiudi={() => ag.setStato(null)}><VistaAggiorna ctx={ctx} a={ag} chiudi={() => ag.setStato(null)} /></Foglio>}
    </>
  );
}

const ETICHETTE: Record<string, string> = { terme: 'Terme', ritmo: 'Ritmo', mattina: 'Mattina', cibo: 'Mangiare', sere: 'Sere', interessi: 'Interessi', piedi: 'Camminare' };
const etichetta = (d: { id: string; testo: string }) => ETICHETTE[d.id] ?? d.testo.split(' ').slice(0, 2).join(' ');
const uguali = (a?: Risposta, b?: Risposta) => JSON.stringify({ s: [...(a?.scelte ?? [])].sort(), t: a?.testo?.trim() || '', d: !!a?.decidiTu }) === JSON.stringify({ s: [...(b?.scelte ?? [])].sort(), t: b?.testo?.trim() || '', d: !!b?.decidiTu });

/** Con Claude vero, il costo stimato della proposta (Opus) da mostrare sul pulsante; con il simulato nulla. */
const costoProposta = (imp: Impostazioni) => simulatoAttivo(imp) ? '' : ` · ${circaEuro(costoTipicoEuro('proponi', imp.livello))}`;

/** Prepara una proposta: se c'è già un piano diventa una bozza da confrontare ("cosa cambia"), altrimenti è il primo piano. */
async function preparaProposta(ctx: CtxPrepara, taglio?: string): Promise<true | string> {
  const c = ctx.chiar;
  if (!c) return 'Prima rispondete alle domande.';
  if (!claudeDisponibile(ctx.imp)) return 'Serve la chiave di Claude: la trovate in Impostazioni.';
  const crit = (ctx.criteri ?? c.criteri).map((x) => x.titolo).join(', ');
  const risposte = testoRisposte(c.domande, ctx.risposte) + (crit ? `\nCriteri: ${crit}` : '');
  const parco = ctx.luoghi.filter((l) => l.stato === 'parco');
  const cercaSere = /vita notturna|locali/i.test(risposte) && !parco.some(eSerale);
  try {
    const ultimoCambio = ctx.piano?.giorni.filter((g) => g.cambiSulPosto?.length).map((g) => g.data).sort().at(-1);
    const daTenere = (ctx.piano?.giorni ?? []).filter((g) => ultimoCambio && g.data <= ultimoCambio);
    const giorniAperti = ctx.giorni.filter((d) => !ultimoCambio || d > ultimoCambio);
    if (!giorniAperti.length) return 'Il resto di oggi si rivede da Cambio di programma. Non ci sono giornate successive da rigenerare.';
    const giaUsati = new Set(daTenere.flatMap((g) => g.voci.map((v) => v.luogoId)));
    const quadro = ctx.quadro();
    const r = await proponi({ chiave: ctx.imp.chiave ?? '', livello: ctx.imp.livello, quadro: { ...quadro, giorni: quadro.giorni.filter((g) => giorniAperti.includes(g.data)), luoghi: quadro.luoghi.filter((l) => !giaUsati.has(l.id)) }, risposte, giorniViaggio: giorniAperti, cercaSere, taglio });
    if (daTenere.length && ctx.piano) {
      // I criteri globali non devono ricalcolare il passato e la giornata in corso.
      r.piano = { ...r.piano, criteri: ctx.piano.criteri, giorni: [...daTenere, ...r.piano.giorni], confermati: ctx.piano.confermati.filter((d) => daTenere.some((g) => g.data === d)) };
      const problemi = controllaPiano(r.piano, { ...ctx.mappa, ...Object.fromEntries(r.nuovi.map((l) => [l.id, l])) }, ctx.giorni);
      if (problemi.length) return 'La variante non è compatibile con il piano in corso. Il piano è rimasto invariato.';
    }
    if (ctx.piano) await memorizza('bozza', r);
    else {
      for (const l of r.nuovi) await salvaLuogo(l);
      await salvaPiano(r.piano, { testo: 'Primo piano dalla proposta del Consulente', da: 'consulente' });
      await memorizza('fuori', r.fuori);
      await memorizza('risposte-piano', ctx.risposte);
    }
    await ctx.ricarica();
    return true;
  } catch (e) { return e instanceof ErroreAI ? e.message : 'Non sono riuscito a preparare la proposta. Riprovate.'; }
}

function DomandaSchermo(p: { ctx: CtxPrepara; n: number }) {
  const { ctx } = p;
  const c = ctx.chiar;
  const d = c?.domande[p.n - 1];
  const r: Risposta = (d && ctx.risposte[d.id]) || { scelte: [] };
  const [commento, setCommento] = useState(r.testo ?? '');
  const [inCorso, setInCorso] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  useEffect(() => { setCommento(r.testo ?? ''); setErrore(null); }, [p.n]);
  if (!c) { location.replace('#/prepara/chiarisci'); return null; }
  if (!d) { location.replace('#/prepara/capito'); return null; }
  const salva = async (nuova: Risposta) => { await memorizza('risposte', { ...ctx.risposte, [d.id]: nuova }); await ctx.ricarica(); };
  const tocca = (id: string) => salva({ ...r, testo: commento, decidiTu: false, scelte: d.multipla ? (r.scelte.includes(id) ? r.scelte.filter((x) => x !== id) : [...r.scelte, id]) : [id] });
  const ok = r.decidiTu || r.scelte.length > 0 || !!commento.trim();
  const ultimo = p.n === c.domande.length;
  const cambiata = !!ctx.piano && !!ctx.risposteDelPiano && !uguali({ ...r, testo: commento }, ctx.risposteDelPiano[d.id]);
  async function vediCosaCambia() {
    await salva({ ...r, testo: commento });
    setInCorso(true); setErrore(null);
    const esito = await preparaProposta(ctx);
    setInCorso(false);
    if (esito === true) location.hash = '#/prepara/proponi'; else setErrore(esito);
  }
  return (
    <>
      <Top ctx={ctx} attiva={1} sinistra={<a class="ib" href={p.n === 1 ? '#/prepara/chiarisci' : `#/prepara/domanda/${p.n - 1}`} aria-label="Indietro"><I.back /></a>} />
      <div class="pg">
        <div class="prog" aria-hidden="true">{c.domande.map((_, i) => <i class={i < p.n ? 'on' : ''} />)}</div>
        <div class="lbl" style="margin-top:8px">Domanda {p.n} di {c.domande.length}</div>
        <h2 class="qq">{d.testo}</h2>
        <div class="say" style="font-size:14px"><Firma t="Perché ve lo chiedo" /><p>{d.perche}</p></div>
        <div class="opts" role={d.multipla ? 'group' : 'radiogroup'} aria-label={d.testo}>
          {d.opzioni.map((o) => {
            const on = r.scelte.includes(o.id) && !r.decidiTu;
            return <button class={`opt ${on ? 'on' : ''}`} role={d.multipla ? 'checkbox' : 'radio'} aria-checked={on} onClick={() => tocca(o.id)}><span>{o.testo}{o.sotto && <small>{o.sotto}</small>}</span>{on && <span class="ck"><I.ck /></span>}</button>;
          })}
          <button class={`opt ${r.decidiTu ? 'on' : ''}`} role={d.multipla ? 'checkbox' : 'radio'} aria-checked={!!r.decidiTu} onClick={() => salva({ scelte: [], testo: commento, decidiTu: !r.decidiTu })}><span>Decidi tu<small>scelgo io e vi dico perché</small></span>{r.decidiTu && <span class="ck"><I.ck /></span>}</button>
        </div>
        {d.multipla && <p class="pnota" style="margin-top:8px">Potete sceglierne più di una.</p>}
        <input class="inp" aria-label="Commento" value={commento} placeholder="Oppure scrivetelo come lo direste…" onInput={(e) => setCommento((e.target as HTMLInputElement).value)} onBlur={() => { if (commento !== (r.testo ?? '')) salva({ ...r, testo: commento }); }} />
        {cambiata && (
          <div class="cambiato">
            <Firma /><p style="margin-top:6px">Il piano è stato costruito con un'altra risposta. Vi mostro cosa cambierebbe prima di toccare qualcosa.</p>
            <button class="pb as sm" style="margin-top:10px" disabled={inCorso} onClick={vediCosaCambia}>{inCorso ? 'Ricalcolo la proposta…' : `Vedi cosa cambia nel piano${costoProposta(ctx.imp)}`}</button>
          </div>
        )}
        {errore && <div class="err" role="alert">{errore}</div>}
      </div>
      <div class="u-piede foot">
        <a class="pb as full" aria-disabled={!ok} href={ultimo ? '#/prepara/capito' : `#/prepara/domanda/${p.n + 1}`} onClick={(e) => { if (!ok) { e.preventDefault(); return; } if (commento !== (r.testo ?? '')) salva({ ...r, testo: commento }); }}>{ultimo ? 'Vedi cosa ho capito' : 'Avanti'}</a>
      </div>
    </>
  );
}

const STRATI = [['Vincoli fissi', 'voli, check-in, partenza e ciò che è già prenotato'], ['Orari dei luoghi', 'chiusure e orari corti nei vostri giorni'], ['Zone e meteo', 'luoghi vicini insieme, al chiuso quando piove'], ['Ordine e tempi', 'fasce, pasti negli orari giusti, la sera dopo cena'], ['Spostamenti', 'dall\'alloggio e ritorno, a piedi o con i mezzi'], ['Controllo finale', 'nulla fuori orario, nulla sovrapposto']];

export function Lavoro() {
  const [n, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((x) => Math.min(x + 1, STRATI.length)), 380); return () => clearInterval(t); }, []);
  return (
    <div class="pg" role="status" aria-live="polite"><Firma />
      <div class="big">Costruisco il piano a strati</div><p class="mu" style="font-size:15px">Le scelte le faccio io; tempi, spostamenti e controlli li calcola il codice.</p>
      <div class="strati">{STRATI.map(([t, s], i) => <div class={`stl ${i < n ? 'on' : ''}`}><div class="ck"><I.ck /></div><div><b>{t}</b><span>{s}</span></div></div>)}</div>
    </div>
  );
}

const TAGLI = ['Equilibrato', 'Meno spostamenti, un quartiere alla volta', 'Più visite al chiuso se il meteo è incerto'] as const;
function Capito(p: { ctx: CtxPrepara }) {
  const { ctx } = p;
  const [inCorso, setInCorso] = useState(false);
  const [conv, setConv] = useState<{ q: string; r: string } | null>(null);
  const [convT, setConvT] = useState(false);
  const [taglio, setTaglio] = useState<(typeof TAGLI)[number]>(TAGLI[0]);
  const tc = useTurno({ imp: ctx.imp, memoria: 'capito', contesto: () => ({ ...contestoConsulente(ctx, 'Prepara · Ecco cosa ho capito (risposte alle domande, prima del piano)', 'capito'),
    vincoli: (ctx.chiar?.domande ?? []).map((d) => `Domanda «${d.testo}»: risposta ${JSON.stringify(ctx.risposte[d.id]?.scelte ?? [])}${ctx.risposte[d.id]?.testo ? ` «${ctx.risposte[d.id]!.testo}»` : ''}`) }) });
  const c = ctx.chiar;
  if (!c) { location.replace('#/prepara/chiarisci'); return null; }
  const valore = (d: (typeof c.domande)[number]) => {
    const r = ctx.risposte[d.id];
    if (!r) return { v: '—', t: '' };
    const s = r.decidiTu ? 'decido io' : r.scelte.map((id) => d.opzioni.find((o) => o.id === id)?.testo).filter(Boolean).join(', ');
    return { v: s, t: r.testo?.trim() ?? '' };
  };
  async function prepara() {
    setInCorso(true);
    const esito = await preparaProposta(ctx, taglio);
    if (esito === true) location.hash = '#/prepara/proponi';
    else { setInCorso(false); setConv({ q: 'Proponi il piano completo', r: esito }); }
  }
  if (inCorso) return <><Top ctx={ctx} attiva={2} /><Lavoro /></>;
  return (
    <>
      <Top ctx={ctx} attiva={1} sinistra={<a class="ib" href={`#/prepara/domanda/${c.domande.length}`} aria-label="Indietro"><I.back /></a>} />
      <div class="pg">
        <Firma /><div class="big">Ecco cosa ho capito</div>
        <p class="mu" style="font-size:15px">Se qualcosa non torna, toccate la riga per cambiarla, o correggete a parole qui sotto. Poi costruisco il piano completo.</p>
        <div class="capt">
          {c.domande.map((d, i) => { const x = valore(d); return <a href={`#/prepara/domanda/${i + 1}`}><span>{etichetta(d)}</span><b>{x.v}{x.t && <em>«{x.t}»</em>}</b><span aria-hidden="true">›</span></a>; })}
        </div>
        <fieldset class="prc"><legend>Come volete organizzare le giornate?</legend>
          {TAGLI.map((t) => <label style="display:block;margin:8px 0"><input type="radio" name="taglio" checked={taglio === t} onChange={() => setTaglio(t)} /> {t}</label>)}
        </fieldset>
        {(ctx.criteri ?? c.criteri).length > 0 && <><div class="sec-t"><h3>Criteri</h3></div><Criteri ctx={ctx} /></>}
      </div>
      <div class="u-piede foot">
        <Comp placeholder="Correggete qualcosa…" onInvia={(t) => { setConvT(true); tc.invia(t); }} />
        <button class="pb as full" onClick={prepara}>{ctx.piano ? 'Vedi cosa cambia nel piano' : 'Proponi il piano completo'}{costoProposta(ctx.imp)}</button>
      </div>
      {conv && <Foglio etichetta="Risposta del Consulente" chiudi={() => setConv(null)}><Conv q={conv.q} r={conv.r} chiudi={() => setConv(null)} /></Foglio>}
      {convT && <Foglio etichetta="Conversazione con il Consulente" chiudi={() => setConvT(false)}><VistaTurno ruolo="consulente" t={tc} anteprima={(ops, q) => anteprimaPiano(ctx, ops, q)} onCriterio={(x) => annotaCriterio(ctx, x)} /></Foglio>}
    </>
  );
}
