// La giornata vissuta (Adesso durante il viaggio): in che momento siamo, cosa viene dopo, cosa sapere.
// Tutto calcolato dal codice a partire da: ora, piano confermato (motore del giorno) e catena del viaggio.
// Nessuna funzione qui modifica il piano.

import { hm, type Calcolo, type Riga } from './piano';
import type { Tratta } from './logistica';

/** Si arriva un quarto d'ora prima degli orari fissi (visite a orario, crociere, prenotazioni). */
export const ANTICIPO = 15;

export const fineRiga = (r: Riga): number =>
  r.t === 'spost' ? r.ora + r.s.minuti : r.t === 'voce' || r.t === 'pasto' ? r.fine : r.t === 'libero' ? r.ora + r.minuti : r.ora;

/**
 * Il giorno come lo vive la Guida: lo spostamento verso un orario fisso parte 15 minuti prima
 * (se c'è il tempo), e se è il primo della giornata si esce prima dall'alloggio.
 */
export function conAnticipo(c: Calcolo): Calcolo {
  const righe = c.righe.map((r) => ({ ...r })) as Riga[];
  for (let i = 1; i < righe.length; i++) {
    const r = righe[i], s = righe[i - 1];
    if (r.t !== 'voce' || r.voce.bloccata === undefined || s.t !== 'spost') continue;
    const prima = righe[i - 2];
    // non si parte prima della fine della cosa precedente (l'alloggio e il tempo libero si possono accorciare)
    const vincolo = !prima || (prima.t === 'casa' && i - 2 === 0) ? 0 : prima.t === 'libero' ? prima.ora : fineRiga(prima);
    s.ora = Math.min(s.ora, Math.max(vincolo, Math.floor((s.ora - ANTICIPO) / 5) * 5));
    if (prima?.t === 'casa' && i - 2 === 0) prima.ora = Math.min(prima.ora, s.ora);
    if (prima?.t === 'libero') prima.minuti = s.ora - prima.ora;
  }
  return { ...c, righe: righe.filter((r) => !(r.t === 'libero' && r.minuti <= 0)) };
}

export type TipoStato = 'vuoto' | 'prima' | 'spost' | 'rientro' | 'voce' | 'attesa' | 'pasto' | 'libero' | 'sera';

export interface StatoGiornata {
  tipo: TipoStato;
  /** la riga che descrive il momento (per 'attesa' è la tappa che sta per cominciare) */
  riga?: Riga;
  /** minuti dall'inizio della riga (negativi: manca ancora) */
  da?: number;
}

/** In che momento della giornata siamo, all'ora t (minuti dalla mezzanotte, ora locale). */
export function statoAdesso(c: Calcolo, t: number): StatoGiornata {
  const R = c.righe;
  if (!R.some((r) => r.t === 'voce')) return { tipo: 'vuoto' };
  if (t < R[0].ora) return { tipo: 'prima', riga: R[0], da: t - R[0].ora };
  const ultima = R[R.length - 1];
  const tipoDi = (r: Riga, i: number): TipoStato =>
    r.t === 'spost' ? (R[i + 1]?.t === 'casa' && i + 1 === R.length - 1 ? 'rientro' : 'spost') : r.t === 'voce' ? 'voce' : r.t === 'pasto' ? 'pasto' : r.t === 'libero' ? 'libero' : 'attesa';
  for (let i = 0; i < R.length; i++) {
    const r = R[i];
    if (r.t !== 'casa' && t >= r.ora && t < fineRiga(r)) return { tipo: tipoDi(r, i), riga: r, da: t - r.ora };
  }
  if (ultima.t === 'casa' && t >= ultima.ora) return { tipo: 'sera', riga: ultima };
  // tra due righe (arrivati in anticipo, attesa breve): conta ciò che viene dopo
  const i = R.findIndex((r) => r.ora > t);
  if (i < 0) return { tipo: 'sera', riga: ultima };
  const nx = R[i];
  if (nx.t === 'spost') return { tipo: tipoDi(nx, i), riga: nx, da: t - nx.ora };
  if (nx.t === 'casa') return { tipo: 'sera', riga: nx };
  return { tipo: 'attesa', riga: nx, da: t - nx.ora };
}

/** La prossima tappa (voce) che comincia dopo t. */
export function prossimaVoce(c: Calcolo, t: number): Extract<Riga, { t: 'voce' }> | undefined {
  return c.righe.find((r): r is Extract<Riga, { t: 'voce' }> => r.t === 'voce' && r.ora > t);
}

/** Lo spostamento che porta a una voce (quella che segue la riga 'spost'). */
export function spostVerso(c: Calcolo, r: Riga): Extract<Riga, { t: 'spost' }> | undefined {
  const i = c.righe.indexOf(r);
  for (let j = i - 1; j >= 0; j--) { const x = c.righe[j]; if (x.t === 'spost') return x; if (x.t === 'voce') return undefined; }
  return undefined;
}

/** L'ultima voce prima di t (dove vi trovate durante un pasto o un tempo libero). */
export function ultimaVoce(c: Calcolo, t: number): Extract<Riga, { t: 'voce' }> | undefined {
  return c.righe.filter((r): r is Extract<Riga, { t: 'voce' }> => r.t === 'voce' && r.ora <= t).pop();
}

/** I momenti tipici della giornata, per provarla con il selettore d'ora (solo anteprima). */
export function momenti(c: Calcolo, nome: (r: Extract<Riga, { t: 'voce' }>) => string): { t: number; n: string }[] {
  const R = c.righe;
  if (!R.some((r) => r.t === 'voce')) return [];
  const m: { t: number; n: string }[] = [{ t: Math.max(0, R[0].ora - 25), n: 'Prima di uscire' }];
  R.forEach((r, i) => {
    if (r.t === 'spost' && r.s.minuti >= 8) {
      const v = R.slice(i + 1).find((x) => x.t === 'voce' || x.t === 'casa');
      m.push({ t: r.ora + Math.floor(r.s.minuti / 2), n: v?.t === 'voce' ? `In viaggio verso ${nome(v).split(' ')[0]}` : 'Rientro' });
    }
    if (r.t === 'voce') m.push({ t: r.ora + Math.min(20, Math.floor((r.fine - r.ora) / 2)), n: nome(r) });
    if (r.t === 'pasto') m.push({ t: r.ora + 15, n: r.tipo === 'pranzo' ? 'Pranzo' : 'Cena' });
    if (r.t === 'libero' && r.minuti >= 60) m.push({ t: r.ora + 30, n: 'Tempo libero' });
  });
  m.push({ t: R[R.length - 1].ora + 40, n: 'La sera, a casa' });
  return m.filter((x) => x.t < 24 * 60).sort((a, b) => a.t - b.t);
}

export interface AvvisoGiornata { tipo: 'warn' | 'info'; titolo: string; testo: string }

/**
 * "Da sapere": al massimo due avvisi utili ADESSO. Prima gli orari fissi in arrivo, poi i problemi del piano
 * che riguardano ciò che resta, poi la pioggia nelle prossime ore, poi il tramonto.
 */
export function daSapere(c: Calcolo, t: number, o: { nome: (r: Extract<Riga, { t: 'voce' }>) => string; pioggia?: number[]; tramonto?: number; documento?: (voceId: string) => boolean }): AvvisoGiornata[] {
  const out: AvvisoGiornata[] = [];
  const fisse = c.righe.filter((r): r is Extract<Riga, { t: 'voce' }> => r.t === 'voce' && r.voce.bloccata !== undefined && r.ora > t);
  for (const f of fisse.slice(0, 1)) {
    out.push({ tipo: 'warn', titolo: `${o.nome(f)} alle ${hm(f.ora)}`, testo: `Orario fisso: arrivate alle ${hm(f.ora - ANTICIPO)}, un quarto d'ora prima.${o.documento?.(f.voce.id) ? ' La prenotazione è nei Documenti.' : ''}` });
  }
  const futuri = new Set(c.righe.filter((r) => r.t === 'voce' && fineRiga(r) > t).map((r) => (r as Extract<Riga, { t: 'voce' }>).voce.id));
  for (const a of [...c.avvisi].sort((x, y) => Number(y.grave) - Number(x.grave))) {
    if (a.voceId && !futuri.has(a.voceId)) continue;
    if (/va prenotato/.test(a.testo)) continue; // a viaggio iniziato non è un avviso utile se è già nel piano
    out.push({ tipo: a.grave ? 'warn' : 'info', titolo: a.grave ? 'Da sistemare' : 'Attenzione', testo: a.testo });
  }
  const ora = Math.floor(t / 60);
  const pioggia = (o.pioggia ?? []).filter((h) => h >= ora && h <= ora + 6);
  if (pioggia.length) out.push({ tipo: 'warn', titolo: pioggia[0] <= ora ? 'Piove adesso' : `Pioggia dalle ${String(pioggia[0]).padStart(2, '0')}:00`, testo: 'Ombrello. Le tappe al chiuso sono le più comode in quelle ore.' });
  if (o.tramonto !== undefined && t < o.tramonto && t >= o.tramonto - 120) out.push({ tipo: 'info', titolo: `Tramonto alle ${hm(o.tramonto)}`, testo: 'Da lì la città si accende: è il momento per le viste e il fiume.' });
  return out.slice(0, 2);
}

// ---------- il giorno di viaggio (andata o ritorno): la catena della logistica ----------

export type StatoTransito =
  | { tipo: 'prima'; prossima: Tratta; tra: number }
  | { tipo: 'in'; tratta: Tratta; mancano: number }
  | { tipo: 'attesa'; dopo: Tratta; prossima: Tratta; tra: number }
  | { tipo: 'arrivati'; ultima: Tratta };

/** Dove siamo lungo la catena di un verso, all'istante dato. */
export function statoTransito(tratte: Tratta[], adesso: Date): StatoTransito | null {
  const c = [...tratte].sort((a, b) => a.partenza.localeCompare(b.partenza));
  if (!c.length) return null;
  const t = adesso.getTime();
  const min = (x: string) => Math.round((new Date(x).getTime() - t) / 60000);
  if (t < new Date(c[0].partenza).getTime()) return { tipo: 'prima', prossima: c[0], tra: min(c[0].partenza) };
  for (let i = 0; i < c.length; i++) {
    const x = c[i];
    if (t >= new Date(x.partenza).getTime() && t < new Date(x.arrivo).getTime()) return { tipo: 'in', tratta: x, mancano: min(x.arrivo) };
    const nx = c[i + 1];
    if (nx && t >= new Date(x.arrivo).getTime() && t < new Date(nx.partenza).getTime()) return { tipo: 'attesa', dopo: x, prossima: nx, tra: min(nx.partenza) };
  }
  return { tipo: 'arrivati', ultima: c[c.length - 1] };
}

/** "2 h 58 min", "45 min" */
export const durata = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${Math.max(0, m)} min`);

/** Prima di quest'ora (04:00) la notte appartiene ancora alla serata del giorno prima, se siete ancora fuori. */
export const CAMBIO_GIORNO = 4 * 60;

/**
 * Quale giorno del piano vale adesso. Dopo mezzanotte e prima delle 04:00 si resta nel giorno prima
 * (con i minuti oltre le 24:00) se il rientro di quel giorno supera la mezzanotte o c'è una voce serale non finita:
 * alle 00:20 ancora fuori non si passa a "prima di uscire" del giorno dopo.
 */
export function giornoInCorso(oggi: string, t: number, ieri?: { data: string; calc: Calcolo | null } | null): { data: string; t: number } {
  if (t >= CAMBIO_GIORNO || !ieri?.calc) return { data: oggi, t };
  const tIeri = t + 24 * 60;
  const c = ieri.calc;
  const fuori = (c.rientro ?? 0) > 24 * 60 || c.righe.some((r) => r.t === 'voce' && !!r.voce.sera && fineRiga(r) > tIeri);
  return fuori ? { data: ieri.data, t: tIeri } : { data: oggi, t };
}
