import { calcolaGiorno, giornoSettimana, orariDel, stima, tipoPasto, type Calcolo, type ContestoGiorno, type Giorno, type Luogo, type Punto, type Riga, type Voce } from './piano';
import type { CambioSulPosto } from './sul-posto';

export type Tappa = Extract<Riga, { t: 'voce' }>;
export const margine = 10;
const arrotonda = (t: number) => Math.ceil(t / 5) * 5;
export function finestraPausa(g: Giorno, c: Calcolo, ora: number, max: number, pranzo: number, a?: number) {
  const presente = c.righe.filter((r): r is Tappa => r.t === 'voce');
  const pasti = presente.filter((r) => tipoPasto(r.voce) === 'pranzo');
  const fisso = (r: Tappa) => r.voce.bloccata ?? r.luogo?.fisso?.ora;
  // A past planned time is not evidence that the traveller has eaten.
  const giaPranzato = !!g.cambiSulPosto?.some((c) => c.pranzoFatto);
  const flessibile = !giaPranzato && pranzo > 0 ? pasti.find((r) => fisso(r) === undefined) : undefined;
  const pranzoFisso = pasti.find((r) => { const t = fisso(r); return t !== undefined && t + r.voce.durata > ora; });
  const libero = giaPranzato || pranzoFisso ? 0 : pranzo;
  const prossima = presente.filter((r) => r !== flessibile && !(giaPranzato && pasti.includes(r) && fisso(r) === undefined) && (fisso(r) !== undefined ? fisso(r)! + r.voce.durata > ora : r.fine > ora))
    .map((r) => fisso(r) === undefined ? r : { ...r, ora: fisso(r)!, fine: fisso(r)! + r.voce.durata }).sort((a,b) => a.ora - b.ora)[0];
  const blocco = Math.min(prossima?.ora ?? 1440, a ?? 1440);
  const dur = Math.max(0, Math.min(max, blocco - ora - (prossima || a !== undefined ? margine + libero : 0)));
  return { data: g.data, ora, max, pranzo: libero, blocco, dur, prossima, flessibile, pranzoFisso };

}
type Finestra = ReturnType<typeof finestraPausa>;

export function stimaPausa(l: Luogo, f: Finestra, punto?: Punto) {
  if (!punto) return null;
  const andata = stima(punto, l).piedi;
  // Se non conosciamo la tappa successiva, riserviamo comunque il cammino di ritorno.
  const partenzaDopo = f.prossima?.luogo ?? punto;
  const pranzo = f.flessibile?.luogo;
  const dopo = pranzo ? stima(l, pranzo).piedi + stima(pranzo, partenzaDopo).piedi : stima(l, partenzaDopo).piedi;
  const inizio = arrotonda(f.ora + andata);
  const fine = inizio + l.durata;
  const orari = orariDel(l, giornoSettimana(f.data));
  return { inizio, fine, andata, dopo, sta: fine + dopo <= f.ora + f.dur && (!orari || orari.some((o) => inizio >= o.apre && fine <= o.chiude)) };
}

export function aggiungiNellaPausa(o: { l: Luogo; g: Giorno; ctx: ContestoGiorno; f: Finestra; punto?: Punto; id: string }) {
  const { l, g, ctx, f, punto } = o;
  const st = stimaPausa(l, f, punto);
  if (!st?.sta || !punto || l.durata < 10 || l.fisso || g.voci.some((v) => v.id === o.id || v.luogoId === l.id)) return null;
  if (f.prossima && !f.prossima.luogo) return null; // Non indoviniamo dove sia l'impegno a orario fisso.
  const voci = g.voci.filter((v) => v.id !== f.flessibile?.voce.id);
  const i = f.prossima ? voci.findIndex((v) => v.id === f.prossima?.voce.id) : voci.length;
  if (i < 0) return null;
  const v: Voce = { id: o.id, luogoId: l.id, durata: l.durata, bloccata: st.inizio };
  const pranzo: Voce[] = f.pranzo ? [f.flessibile ? { ...f.flessibile.voce, durata: f.pranzo } : { id: o.id + '-pranzo', testo: 'Pranzo', pasto: 'pranzo', durata: f.pranzo }] : [];
  voci.splice(i, 0, v, ...pranzo);
  const base = calcolaGiorno(g.voci, ctx);
  const nuovo = calcolaGiorno(voci, { ...ctx, luoghi: { ...ctx.luoghi, [l.id]: l }, ...(ctx.riparti ? { riparti: { ...ctx.riparti, punto } } : {}) });
  const errore = nuovo.avvisi.some((a) => a.grave && !base.avvisi.some((b) => b.grave && a.voceId === b.voceId && a.testo === b.testo));
  if (errore || nuovo.orari[v.id] !== st.inizio || (f.prossima && nuovo.orari[f.prossima.voce.id] !== f.prossima.ora)) return null;
  return { ...g, voci };
}

export function recupero(r: NonNullable<CambioSulPosto['rinviata']>, origine: Giorno, giorni: Giorno[], get: (d: string) => ContestoGiorno, id: string) {
  const luoghi = get(origine.data).luoghi;
  const omonimi = Object.values(luoghi).filter((l) => l.nome.toLowerCase() === r.nome.toLowerCase());
  const l = r.luogoId ? luoghi[r.luogoId] : omonimi.length === 1 ? omonimi[0] : undefined;
  if (!l || l.fisso || l.stato !== 'parco' || giorni.some((g) => g.voci.some((v) => v.luogoId === l.id || v.id === id))) return [];
  return giorni.flatMap((g) => {
    if (g.data <= origine.data) return [];
    const ctx = get(g.data), orari = orariDel(l, giornoSettimana(g.data));
    if (orari?.length === 0) return [];
    const prima = calcolaGiorno(g.voci, ctx);
    const v: Voce = { id, luogoId: l.id, durata: r.durata ?? l.durata };
    const fermi = g.voci.filter((z) => z.bloccata !== undefined || (z.luogoId && ctx.luoghi[z.luogoId]?.fisso));
    const opzioni = Array.from({ length: 1 + g.voci.length }, (_, i) => {
      if (g.voci.slice(0, i).some((z) => z.sera)) return [];
      const gv = { ...g, voci: [...g.voci.slice(0, i), v, ...g.voci.slice(i)] };
      const c = calcolaGiorno(gv.voci, ctx);
      if (v.durata <= 0 || c.orari[id] + v.durata >= 19 * 60 || (c.rientro ?? 0) > Math.max(22 * 60, prima.rientro ?? 0)) return [];
      if (fermi.some((z) => c.orari[z.id] !== prima.orari[z.id])) return [];
      if (c.avvisi.some((a) => a.grave && !prima.avvisi.some((b) => b.grave && a.voceId === b.voceId && a.testo === b.testo))) return [];
      const slittamento = g.voci.reduce((n, z) => n + Math.max(0, (c.orari[z.id] ?? 0) - (prima.orari[z.id] ?? 0)), 0);
      const pioggia = l.allAperto && ctx.pioggia?.includes(Math.floor(c.orari[id] / 60)) ? 60 : 0;
      return [{ g: gv, l, ora: c.orari[id], durata: v.durata, orariNoti: orari !== null, minutiExtra: c.minutiPiedi + c.minutiMezzi - prima.minutiPiedi - prima.minutiMezzi, costo: slittamento + pioggia + Math.max(0, (c.rientro ?? 0) - (prima.rientro ?? 0)) }];
    }).flat().sort((a,b) => a.costo - b.costo);
    return opzioni.slice(0, 1);
  }).sort((a,b) => Number(b.orariNoti) - Number(a.orariNoti) || a.costo - b.costo).slice(0, 3);
}
