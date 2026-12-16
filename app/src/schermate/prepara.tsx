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
import { oraIn } from '../motore/date';
import { leggiLinkMappe, distanzaKm } from '../motore/mappe';
import { leggiPrenotato, type Prenotato } from '../motore/prenotato';
import { osserva, messaggioRaccogli, nomeGiorno, eSerale, type Osservazioni } from '../motore/osservazioni';
import { CRITERI_BASE, giorniDelViaggio, durataTesto, hm, giornoSettimana, orariDel, type Luogo, type Idea, type Piano, type Risposta, type ContestoGiorno, type TipoLuogo, type PercorsiNoti, type Punto } from '../motore/piano';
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
    const contesto = (data: string, percorsi?: Map<string, PercorsiNoti>, piano?: Piano | null): ContestoGiorno => ({
      data, alloggio, luoghi: mappa, criteri: (piano ?? s.piano)?.criteri ?? CRITERI_BASE, finestra: finestre[data],
      pioggia: s.meteo?.giorni.find((g) => g.data === data)?.pioggia,
      percorsi: percorsi ? (a, b) => percorsi.get(`${data}:${chiavePercorso(a, b)}`) ?? percorsi.get(chiavePercorso(a, b)) : undefined,
    });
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
  if (!p.dati.viaggio) return <div class="stato"><h2>Prima il viaggio.</h2><p>Create il viaggio da Adesso, poi tornate qui.</p></div>;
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
    const g = ctx.piano?.giorni.find((x) => !ctx.piano!.confermati.includes(x.data)) ?? ctx.piano?.giorni[0];
    location.replace(g ? `#/prepara/giorno/${g.data}` : '#/prepara/proponi');
    return null;
  } else {
    // si riparte dalla prima tappa non fatta
    const prossima = !ctx.luoghi.some((l) => l.stato === 'parco') ? 'raccogli' : !ctx.piano && !ctx.bozza ? 'chiarisci' : 'proponi';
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
  send: () => <svg width="1