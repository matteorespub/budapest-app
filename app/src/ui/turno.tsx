// La conversazione con un assistente, uguale per tutte le barre: memoria breve, resa per tipo di risposta,
// "cosa cambia" calcolato dal motore con Conferma/Annulla. Regole di aspetto in app/docs/design.md.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { BarraAssistente, Firma, Tasto, type Ruolo } from './sistema';
import { Icone } from './icone';
import { chiediTurno, leggiMemoria, ricordaCoppia, cancellaMemoria, TURNO_NON_VALIDO, type ContestoTurno, type Coppia, type Turno, type TappaContesto, type LuogoContesto } from '../ai/turno';
import { ErroreAI } from '../ai/errore';
import { claudeDisponibile } from '../ai/simulato';
import { applicaOperazioni, type Operazione } from '../motore/operazioni';
import { calcolaGiorno, cosaCambia, hm, orariDel, giornoSettimana, nomeVoce, stima, type RigaCambio, type Luogo, type Riga } from '../motore/piano';
import { salvaPiano, memorizza } from '../dati/db';
import type { Impostazioni } from '../dati/db';
import type { CtxPrepara } from '../schermate/prepara';
import './turno.css';

export interface Corrente { q: string; turno?: Turno; err?: string }
export interface Anteprima { righe: RigaCambio[]; avvisi: string[]; errori: string[]; conferma: () => Promise<void> }

/** Stato di una conversazione: memoria (ultime 4 coppie, per contesto) e turno in corso. */
export function useTurno(o: { imp: Impostazioni; memoria: string; contesto: () => ContestoTurno | null; ricercaWeb?: boolean }) {
  const [memoria, setMemoria] = useState<Coppia[]>([]);
  const [corrente, setCorrente] = useState<Corrente | null>(null);
  const chiave = o.memoria;
  useEffect(() => { if (chiave) leggiMemoria(chiave).then(setMemoria).catch(() => {}); }, [chiave]);
  async function invia(q: string) {
    const c = o.contesto();
    if (!c) return;
    setCorrente({ q });
    if (!claudeDisponibile(o.imp)) { setCorrente({ q, err: 'Serve la chiave di Claude: la trovate in Impostazioni.' }); return; }
    try {
      const turno = await chiediTurno({ chiave: o.imp.chiave ?? '', livello: o.imp.livello, contesto: c, testo: q, memoria, ricercaWeb: o.ricercaWeb });
      setCorrente({ q, turno });
      setMemoria(await ricordaCoppia(chiave, { q, r: turno.testo, tipo: turno.tipo, quando: new Date().toISOString() }));
    } catch (e) { setCorrente({ q, err: e instanceof ErroreAI ? e.message : TURNO_NON_VALIDO }); }
  }
  async function cancella() { await cancellaMemoria(chiave); setMemoria([]); setCorrente(null); }
  return { memoria, corrente, invia, cancella, chiudi: () => setCorrente(null) };
}

/** Il riquadro "cosa cambia": prima barrato, dopo in evidenza. Calcolato dal motore. */
export function RiquadroCambio(p: { righe: RigaCambio[]; avvisi: string[] }) {
  const g = (d: string) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric' }) : '');
  return <div class="t-cambio" role="region" aria-label="Cosa cambia">
    <div class="u-etichetta">Cosa cambia</div>
    {p.righe.map((r) => <div class="t-riga"><span class="u-did">{g(r.data)}</span><div>
      {r.tipo === 'tolta' ? <><s>{r.prima !== undefined ? hm(r.prima) : ''} {r.nome}</s> <span class="u-sec">tolto</span></>
        : r.tipo === 'aggiunta' ? <b>{r.dopo !== undefined ? hm(r.dopo) : ''} {r.nome} <span class="u-sec">aggiunto</span></b>
          : (r.tipo === 'ora' || r.tipo === 'rientro') && r.prima !== undefined && r.dopo !== undefined ? <><s>{hm(r.prima)}</s> <b>{hm(r.dopo)}</b> {r.nome}</>
            : <><b>{r.nome}</b> <span class="u-sec">{r.testo}</span></>}
    </div></div>)}
    {p.avvisi.map((a) => <p class="u-nota warn"><Icone.avviso /><span>{a}</span></p>)}
  </div>;
}

/**
 * La conversazione: domanda dell'utente, risposta resa secondo il tipo, barra per continuare.
 * Nessuna azione parte da sola tranne l'annotazione di un criterio, che si può annullare subito.
 */
export function VistaTurno(p: {
  ruolo: Ruolo; segnaposto?: string; t: ReturnType<typeof useTurno>;
  anteprima?: (ops: Operazione[], testo: string) => Anteprima | null;
  onRicerca?: (r: NonNullable<Turno['ricerca']>) => void;
  onCriterio?: (c: string) => Promise<() => Promise<void>>;
  onScelta?: (id: string) => void;
  onFine?: () => void;
}) {
  const { memoria, corrente: cr, invia, cancella } = p.t;
  const tu = cr?.turno;
  const [fatto, setFatto] = useState<string | null>(null);
  const [annulla, setAnnulla] = useState<(() => Promise<void>) | null>(null);
  const [salvo, setSalvo] = useState(false);
  const ant = useMemo(() => (tu?.tipo === 'proposta' && p.anteprima ? p.anteprima(tu.operazioni, cr!.q) : null), [tu]);
  useEffect(() => { setFatto(null); setAnnulla(null); if (tu?.tipo === 'criterio' && tu.criterio && p.onCriterio) p.onCriterio(tu.criterio).then((u) => setAnnulla(() => u)).catch(() => setFatto('Non sono riuscito ad annotarlo sul telefono.')); }, [tu]);
  const prima = cr ? memoria.filter((m) => !(m.q === cr.q && tu && m.r === tu.testo)) : memoria;
  return <div class="t-conv" data-tipo={tu?.tipo ?? (cr?.err ? 'errore' : cr ? 'attesa' : 'vuoto')}>
    {prima.length > 0 && <details class="t-prima"><summary class="u-did">Conversazione precedente ({prima.length}) · <button type="button" class="t-cancella" onClick={(e) => { e.preventDefault(); cancella(); }}>Cancella</button></summary>
      {prima.map((m) => <div class="t-scambio"><p class="t-me">{m.q}</p><p class="u-sec">{m.r}</p></div>)}</details>}
    {cr && <p class="t-me">{cr.q}</p>}
    {cr && !tu && !cr.err && <p class="u-sec" role="status">Ci penso…</p>}
    {cr?.err && <p class="u-nota warn" role="alert"><Icone.avviso /><span>{cr.err}</span></p>}
    {tu && <div class="t-risposta">
      <Firma ruolo={p.ruolo} />
      <p class="u-detto">{tu.testo}</p>
      {tu.fonti.length > 0 && <p class="u-did t-fonti"><Icone.fonte /><span>Fonte: {tu.fonti.map((f, i) => <>{i ? ', ' : ''}<a href={f.url} target="_blank" rel="noopener">{f.titolo}</a></>)} · {new Date(f0(tu).data + 'T12:00:00').toLocaleDateString('it-IT')}</span></p>}
      {tu.tipo === 'domanda' && <div class="u-filtri t-opzioni">{tu.opzioni.map((o) => <button type="button" class="u-filtro" onClick={() => invia(o)}>{o}</button>)}</div>}
      {tu.tipo === 'non_capito' && <div class="t-esempi">{tu.esempi.map((o) => <button type="button" class="u-filtro" onClick={() => invia(o)}>{o}</button>)}</div>}
      {tu.tipo === 'ricerca' && tu.ricerca && <Tasto onClick={() => p.onRicerca ? p.onRicerca(tu.ricerca!) : apriCerca(tu.ricerca!)}><Icone.cercatore />Apri Cerca</Tasto>}
      {tu.tipo === 'criterio' && (fatto ? <p class="u-sec">{fatto}</p> : annulla && <Tasto tipo="ter" piccolo onClick={async () => { await annulla(); setAnnulla(null); setFatto('Tolto: non lo considero.'); }}>Annulla</Tasto>)}
      {tu.scelta && p.onScelta && <Tasto tipo="sec" onClick={() => p.onScelta!(tu.scelta!)}>Vedi la proposta</Tasto>}
      {tu.tipo === 'proposta' && (!ant ? <p class="u-nota warn"><Icone.avviso /><span>Qui non posso cambiare il piano: aprite il giorno in Prepara.</span></p>
        : ant.errori.length ? <p class="u-nota warn" role="alert"><Icone.avviso /><span>Non posso farlo così: {ant.errori.join(' ')} Il piano resta com'è.</span></p>
          : fatto ? <p class="u-nota"><Icone.ok /><span>{fatto}</span></p>
            : !ant.righe.length ? <p class="u-sec">Non cambierebbe niente nel piano.</p>
              : <><RiquadroCambio righe={ant.righe} avvisi={ant.avvisi} />
                <div class="t-azioni"><Tasto disabled={salvo} onClick={async () => { setSalvo(true); try { await ant.conferma(); setFatto('Fatto: il piano è aggiornato.'); p.onFine?.(); } catch { setFatto('Non sono riuscito a salvare. Riprovate.'); } finally { setSalvo(false); } }}>Conferma</Tasto>
                  <Tasto tipo="sec" onClick={() => setFatto('Lasciato com\'era.')}>Annulla</Tasto></div></>)}
    </div>}
    <BarraAssistente ruolo={p.ruolo} segnaposto={p.segnaposto ?? 'Rispondete o chiedete altro'} onInvia={invia} />
  </div>;
}
const f0 = (t: Turno) => t.fonti[0];

/** Apre Cerca con una richiesta (tipo e testo): Cerca la legge all'apertura. */
export function apriCerca(r: NonNullable<Turno['ricerca']>) {
  try { sessionStorage.setItem('cerca-richiesta', JSON.stringify(r)); } catch { /* niente */ }
  location.hash = '#/cerca';
}

// ---------- aiuti per costruire il contesto e l'anteprima dal piano ----------

/** Le tappe dei giorni indicati, con orari calcolati dal motore (id = id della voce). */
export function tappeDi(ctx: CtxPrepara, date: string[]): TappaContesto[] {
  const piano = ctx.piano;
  if (!piano) return [];
  return piano.giorni.filter((g) => date.includes(g.data)).flatMap((g) => {
    const calc = calcolaGiorno(g.voci, ctx.contesto(g.data));
    return calc.righe.filter((r): r is Extract<Riga, { t: 'voce' }> => r.t === 'voce').map((r) => {
      const l = r.luogo, o = l ? orariDel(l, giornoSettimana(g.data)) : null;
      return { id: r.voce.id, nome: nomeVoce(r.voce, ctx.mappa), data: g.data, ora: hm(r.ora), fine: hm(r.fine), fissa: r.voce.bloccata !== undefined,
        ...(l ? { tipo: l.tipo, alChiuso: !l.allAperto, ...(o?.length ? { chiude: hm(Math.max(...o.map((x) => x.chiude))) } : {}) } : {}) };
    });
  });
}
/** I luoghi del parco (i più vicini a un punto, se c'è), con chi è già nel piano. */
export function parcoDi(ctx: CtxPrepara, vicino?: { lat: number; lng: number }, data?: string): LuogoContesto[] {
  const nel = new Set(ctx.piano?.giorni.flatMap((g) => g.voci.map((v) => v.luogoId)) ?? []);
  const lista = ctx.luoghi.filter((l) => l.stato === 'parco').map((l: Luogo) => {
    const o = data ? orariDel(l, giornoSettimana(data)) : null;
    return { id: l.id, nome: l.nome, tipo: l.tipo, alChiuso: !l.allAperto, ...(vicino ? { minuti: stima(vicino, l).piedi } : {}), ...(data ? { orari: o === null ? 'orari da verificare' : o.length ? o.map((x) => `${hm(x.apre)}-${hm(x.chiude)}`).join(',') : 'chiuso quel giorno' } : {}), nelPiano: nel.has(l.id) };
  });
  return vicino ? lista.sort((a, b) => (a.minuti ?? 0) - (b.minuti ?? 0)) : lista;
}
/** Le preferenze annotate (criteri) in chiaro. */
export const preferenzeDi = (ctx: CtxPrepara) => (ctx.criteri ?? ctx.chiar?.criteri ?? []).map((c) => c.titolo);

/** Anteprima di una proposta sul piano: il motore applica le operazioni e calcola cosa cambia; si salva solo con Conferma. */
export function anteprimaPiano(ctx: CtxPrepara, ops: Operazione[], testo: string, oggi?: string): Anteprima | null {
  const piano = ctx.piano;
  if (!piano) return null;
  const r = applicaOperazioni(piano.giorni, ops, { luoghi: ctx.mappa, giorniViaggio: ctx.giorni, oggi, criteri: piano.criteri });
  if (r.errori.length) return { righe: [], avvisi: [], errori: r.errori, conferma: async () => {} };
  const c = cosaCambia(piano.giorni, r.giorni, (d) => ctx.contesto(d));
  const toccati = new Set(r.giorni.filter(g => JSON.stringify(g) !== JSON.stringify(piano.giorni.find(x => x.data === g.data))).map(g => g.data));
  return { righe: c.righe, avvisi: c.nuoviAvvisi.map((a) => a.testo), errori: [],
    conferma: async () => { await salvaPiano({ ...piano, giorni: r.giorni, confermati: piano.confermati.filter((d) => !toccati.has(d)) }, { testo: `${r.descrizioni.join('; ')} (richiesta: "${testo.slice(0, 80)}")`, da: 'consulente' }); await ctx.ricarica(); } };
}

/** Annota un criterio tra le preferenze; restituisce come annullarlo. */
export async function annotaCriterio(ctx: CtxPrepara, c: string): Promise<() => Promise<void>> {
  const prima = ctx.criteri ?? ctx.chiar?.criteri ?? [];
  await memorizza('criteri', [...prima, { titolo: c, sotto: 'detto da voi' }]);
  await ctx.ricarica();
  return async () => { await memorizza('criteri', prima); await ctx.ricarica(); };
}

/** Il meteo di un giorno in poche righe: temperatura e pioggia per fascia (mattina, pomeriggio, sera). */
export function meteoFasce(m?: { data?: string; min: number; max: number; sintesi: string; pioggia: number[] }): string[] {
  if (!m) return [];
  const f = (a: number, b: number) => m.pioggia.some((h) => h >= a && h < b);
  return [`${m.data ?? ''} ${m.sintesi}, ${m.min}…${m.max} °C`.trim(), `pioggia: mattina ${f(6, 13) ? 'sì' : 'no'}, pomeriggio ${f(13, 18) ? 'sì' : 'no'}, sera ${f(18, 24) ? 'sì' : 'no'}`];
}

/** Contesto del Consulente: in un giorno (data) il giorno con orari calcolati, vincoli e parco; altrimenti tutto il piano. */
export function contestoConsulente(ctx: CtxPrepara, dove: string, memoria: string, data?: string): ContestoTurno {
  const date = data ? [data] : ctx.giorni;
  const vincoli: string[] = [];
  for (const d of date) {
    const g = ctx.piano?.giorni.find((x) => x.data === d);
    if (g) vincoli.push(...calcolaGiorno(g.voci, ctx.contesto(d)).avvisi.map((a) => `${d}: ${a.testo}`));
    const n = ctx.finestre[d]?.nota; if (n) vincoli.push(`${d}: ${n}`);
  }
  return { assistente: 'consulente', citta: ctx.dest.nome, dove, memoria, data, giorni: ctx.giorni, tappe: tappeDi(ctx, date),
    meteo: date.flatMap((d) => meteoFasce(ctx.meteo?.giorni.find((x) => x.data === d) as Parameters<typeof meteoFasce>[0])).slice(0, 12),
    vincoli: vincoli.slice(0, 10), parco: parcoDi(ctx, undefined, data), preferenze: preferenzeDi(ctx) };
}
