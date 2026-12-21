import { AlternativeNelGiorno } from '../ui/alternative-giorno';
import { esclusiViaggio, richiestaAlternative } from '../motore/alternative';
import { PausaViaggio, oraPausa } from '../ui/pausa-viaggio';
import { domandaPausa } from '../ai/pausa';
import { recupero } from '../motore/pausa';
// Proponi (un giorno per copertina) e Rivedi (il giorno come catena alloggio → alloggio), più la mappa intera.
// Dal markup del prototipo approvato. Ogni modifica passa da "cosa cambia" e si conferma: il piano non cambia mai da solo.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Mappa, type Segnaposto, type Tratto } from '../ui/mappa';
import { calcolaGiorno, cosaCambia, controllaPiano, hm, durataTesto, nomeVoce, stima, NOMI_GIORNO, giornoSettimana, orariDel, type Piano, type Giorno, type Voce, type Calcolo, type PercorsiNoti, type Riga, type Cambio, type Luogo } from '../motore/piano';
import { nomeGiorno } from '../motore/osservazioni';
import { catena } from '../motore/catena';
import { azzeraPosizione, impostaPosizione, posizioneSulPosto, registraCambio, cambiInChiaro, cercaDaCambio, cercaDestinazione } from '../motore/sul-posto';
import { indicazioniMoovit, MOOVIT_BUDAPEST } from '../motore/link-trasporti';
import { oraIn } from '../motore/date';
import { salvaPiano, salvaLuogo, salvaIdea, memorizza } from '../dati/db';
import { percorsi as chiediPercorsi, chiavePercorso, ErroreGoogle } from '../servizi/google';
import { istante } from '../motore/date';
import { SoluzioniMezzi, IndicazioniPiedi } from '../ui/mezzi-pigro';
import { useTurno, VistaTurno, anteprimaPiano, annotaCriterio, contestoConsulente } from '../ui/turno';
import { simulatoAttivo } from '../ai/simulato';
import { Top, Comp, Foglio, Conv, Firma, Foto, SchedaLuogo, I, toast, NOMI_TIPO, type CtxPrepara } from './prepara';

const nuovoId = () => Math.random().toString(36).slice(2, 10);
const colore = (i: number) => `var(--g${(i % 6) + 1})`;
const breve = (d: string) => `${NOMI_GIORNO[giornoSettimana(d)].slice(0, 3)} ${Number(d.slice(8))}`;
const mese = (d: string) => new Intl.DateTimeFormat('it-IT', { month: 'long' }).format(new Date(d + 'T12:00:00Z'));
const coloreCss = (i: number) => (typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue(`--g${(i % 6) + 1}`).trim() : '') || '#2F62F5';
const METEO: Record<string, string> = { sereno: 'sereno', nuvoloso: 'nuvoloso', pioggia: 'pioggia', neve: 'neve', nebbia: 'nebbia' };

// ---------- percorsi veri, quando c'è la chiave di Google ----------

function usePercorsi(ctx: CtxPrepara, giorni: Giorno[]): { mappa: Map<string, PercorsiNoti>; stato: string | null } {
  const [mappa, setMappa] = useState(new Map<string, PercorsiNoti>());
  const [stato, setStato] = useState<string | null>(null);
  const firma = JSON.stringify([giorni, ctx.alloggio, ctx.mappa, ctx.piano?.criteri, ctx.finestre, giorni.map((g) => !!posizioneSulPosto(ctx.v.id, g.data))]);
  useEffect(() => {
    let vivo = true;
    (async () => {
      const coppie: { data: string; a: { lat: number; lng: number }; b: { lat: number; lng: number }; quando: Date }[] = [];
      for (const g of giorni) {
        const c = calcolaGiorno(g.voci, ctx.contesto(g.data));
        for (const r of c.righe) if (r.t === 'spost' && r.da !== posizioneSulPosto(ctx.v.id, g.data)?.punto) coppie.push({ data: g.data, a: r.da, b: r.a, quando: istante(g.data, hm(r.ora), ctx.dest.fuso) });
      }
      const m = new Map<string, PercorsiNoti>();
      setStato(null);
      if (vivo) setMappa(new Map(m));
      const g = ctx.imp.chiaveGoogle;
      const mancano = coppie;
      if (!g || !mancano.length || !navigator.onLine) return;
      setStato(`Calcolo ${mancano.length} percorsi con Google…`);
      try {
        for (const x of mancano) {
          if (!vivo) return;
          const giorno = giorni.find(z => z.data === x.data)!;
          const aggiornato = calcolaGiorno(giorno.voci, ctx.contesto(x.data, m));
          const tratto = aggiornato.righe.find(r => r.t === 'spost' && chiavePercorso(r.da, r.a) === chiavePercorso(x.a, x.b));
          const quando = tratto ? istante(x.data, hm(tratto.ora), ctx.dest.fuso) : x.quando;
          const k = `${x.data}:${chiavePercorso(x.a, x.b)}`;
          if (!m.has(k)) m.set(k, await chiediPercorsi(g, x.a, x.b, quando));
          if (vivo) setMappa(new Map(m));
        }
        if (vivo) { setMappa(new Map(m)); setStato(null); }
      } catch (e) { if (vivo) setStato(e instanceof ErroreGoogle ? `Percorsi: ${e.message} Uso le stime.` : 'Percorsi non disponibili: uso le stime.'); }
    })();
    return () => { vivo = false; };
  }, [firma, ctx.imp.chiaveGoogle]);
  return { mappa, stato };
}

/** Il luogo che dà la foto alla copertina: il primo con una foto. */
function luogoCopertina(ctx: CtxPrepara, g: Giorno): Luogo | undefined {
  const ls = g.voci.map((v) => (v.luogoId ? ctx.mappa[v.luogoId] : undefined)).filter((l): l is Luogo => !!l);
  return ls.find((l) => l.foto) ?? ls.find((l) => /parlament|bastion|castell|basilica|sinagog|mercato centrale|gell|sz[eé]chenyi|szimpla|opera|belle arti|v[oö]r[oö]smarty|catene/i.test(l.nome)) ?? ls[0];
}

// ---------- copertina del giorno ----------

function Copertina(p: { ctx: CtxPrepara; g: Giorno; i: number; calc: Calcolo; stato?: 'confermato' | 'proposta'; href?: string; hero?: boolean }) {
  const l = luogoCopertina(p.ctx, p.g);
  const m = p.ctx.meteo?.giorni.find((x) => x.data === p.g.data);
  const gravi = p.calc.avvisi.filter((a) => a.grave).length;
  const luoghi = p.g.voci.filter((v) => v.luogoId).length;
  const viaggio = !!p.ctx.finestre[p.g.data];
  const Tag = p.href ? 'a' : 'div';
  return (
    <Tag class={`cov ${p.hero ? 'hero' : ''}`} href={p.href} style={p.hero ? 'height:170px' : undefined}>
      {l ? <Foto nome={l.nome} fotoId={l.foto?.id} /> : <div class="ph" aria-hidden="true" />}
      <div class="sh" />
      <div class="tx">
        <div class="dd"><i class="pt" style={{ background: colore(p.i) }} /><span>Giorno {p.i + 1} · {NOMI_GIORNO[giornoSettimana(p.g.data)].slice(0, 3)} {Number(p.g.data.slice(8))} {mese(p.g.data)}{p.hero && m ? ` · ${Math.round(m.max)}° ${METEO[m.sintesi]}` : ''}</span></div>
        <div class="tt">{p.g.titolo}</div>
        {!p.hero && <div class="sub">{viaggio && !luoghi ? 'giornata di viaggio' : `${luoghi ? `${luoghi} ${luoghi === 1 ? 'luogo' : 'luoghi'}` : 'giornata libera'}${viaggio ? ' · viaggio incluso' : ''}`}{p.stato === 'confermato' ? ' · confermato' : ''}{gravi > 0 ? ` · ${gravi} da sistemare` : ''}</div>}
      </div>
    </Tag>
  );
}

// ---------- cosa cambia ----------

export function CosaCambia(p: { c: Cambio; ctx: CtxPrepara; conferma: () => void; annulla: () => void; inCorso?: boolean; testoConferma?: string; testoAnnulla?: string }) {
  const n = p.c.righe.length;
  const ig = (d: string) => p.ctx.giorni.indexOf(d);
  if (!n && !p.c.nuoviAvvisi.length) return (
    <><h3>Non cambia niente</h3><p class="mu">Il piano resta com'è.</p><button class="pb ln full" style="margin-top:14px" onClick={p.annulla}>Chiudi</button></>
  );
  return (
    <div role="region" aria-label="Cosa cambia">
      <Firma /><h3 style="margin-top:8px">Cosa cambia</h3>
      <div class="mu" style="font-size:14px">{n} {n === 1 ? 'modifica' : 'modifiche'} al piano{p.c.nuoviAvvisi.length ? `, ${p.c.nuoviAvvisi.length} da sapere` : ''}. Spostamenti e pasti sono già ricalcolati.</div>
      <div class="diff">
        {p.c.righe.map((r) => (
          <div class="dr">
            <span class="g" style={{ color: r.data ? colore(ig(r.data)) : 'var(--tx)' }}>{r.data ? breve(r.data) : 'Tutti'}</span>
            <div>
              {r.tipo === 'tolta' ? <><s>{r.prima !== undefined ? hm(r.prima) : ''} {r.nome}</s><div class="okk">{r.nome === 'Pranzo' || r.nome === 'Cena' ? 'non serve più' : 'torna libero'}</div></>
                : r.tipo === 'aggiunta' ? <><div class="nv">{r.dopo !== undefined ? hm(r.dopo) : ''} {r.nome}</div><div class="okk">aggiunto</div></>
                : (r.tipo === 'ora' || r.tipo === 'rientro') && r.prima !== undefined && r.dopo !== undefined ? <><s>{hm(r.prima)} {r.nome}</s><div class="nv">{hm(r.dopo)} {r.nome}</div></>
                : <><div class="nv">{r.nome}</div><div class={r.tipo === 'conferma' ? 'w' : 'mu'} style="font-size:13px">{r.testo}</div></>}
            </div>
          </div>
        ))}
        {p.c.nuoviAvvisi.map((a) => <div class="dr"><span class="g" style="color:var(--warn)">Nota</span><div class="w">{a.testo}</div></div>)}
        {p.c.avvisiRisolti.map((a) => <div class="dr"><span class="g" style="color:var(--ok)">Risolto</span><div class="okk">{a.testo}</div></div>)}
      </div>
      <div style="display:flex;gap:10px;margin-top:14px">
        <button class="pb tx" style="flex:1" disabled={p.inCorso} onClick={p.conferma}>{p.testoConferma ?? 'Conferma'}</button>
        <button class="pb ln" style="flex:1" onClick={p.annulla}>{p.testoAnnulla ?? 'Annulla'}</button>
      </div>
    </div>
  );
}

// ---------- 3. Proponi ----------

export function Proponi(p: { ctx: CtxPrepara }) {
  const { ctx } = p;
  const bozza = ctx.bozza;
  const piano = ctx.piano;
  const [salvo, setSalvo] = useState(false);
  const [foglio, setFoglio] = useState<null | { k: 'luogo'; id: string } | { k: 'conv'; q: string; r: string; nuovo?: Piano } | { k: 'cambia'; nuovo: Piano; c: Cambio; testo: string }>(null);
  const [pensa] = useState(false);
  const [convT, setConvT] = useState(false);
  const tc = useTurno({ imp: ctx.imp, memoria: 'piano', contesto: () => contestoConsulente(ctx, 'Prepara · Rivedi il piano intero', 'piano') });
  const mostrata = bozza?.piano ?? piano;
  const mappa = useMemo(() => new Map<string, PercorsiNoti>(), []);
  if (!mostrata) {
    return (
      <>
        <Top ctx={ctx} attiva={2} />
        <div class="pg"><div class="say"><Firma /><p>Prima rispondete alle domande in Chiarisci: poi preparo la proposta, un giorno per copertina.</p></div></div>
        <div class="u-piede foot"><a class="pb as full" href={ctx.chiar ? '#/prepara/capito' : '#/prepara/chiarisci'}>Vai a Chiarisci</a></div>
      </>
    );
  }
  const calcoli = mostrata.giorni.map((g) => calcolaGiorno(g.voci, ctx.contesto(g.data, mappa, mostrata)));
  const giorniDaProteggere = (piano?.giorni ?? []).filter((g) => g.cambiSulPosto?.length);
  const bozzaNonAttuale = !!bozza && giorniDaProteggere.some((g) => JSON.stringify(g) !== JSON.stringify(bozza.piano.giorni.find((x) => x.data === g.data)));
  const cambio = bozza && piano ? cosaCambia(piano.giorni, bozza.piano.giorni, (d) => ctx.contesto(d, mappa, piano), (d) => ctx.contesto(d, mappa, bozza.piano), { prima: piano.confermati, dopo: [] }) : null;
  async function usa() {
    if (!bozza || bozzaNonAttuale) return;
    setSalvo(true);
    try {
      for (const l of bozza.nuovi ?? []) await salvaLuogo(l);
      await salvaPiano(bozza.piano, { testo: 'Nuova proposta del Consulente al posto del piano precedente', da: 'consulente' });
      await memorizza('fuori', bozza.fuori);
      await memorizza('risposte-piano', ctx.risposte);
      await memorizza('bozza', null);
      await ctx.ricarica();
      toast('Nuovo piano. I giorni sono da rivedere e confermare.');
    } finally { setSalvo(false); }
  }
  async function tieni() {
    await memorizza('bozza', null);
    if (ctx.risposteDelPiano) await memorizza('risposte', ctx.risposteDelPiano);
    await ctx.ricarica();
    toast('Tenuto il piano di prima');
  }
  // il Consulente a parole: un turno comune (ai/turno.ts); le proposte passano da "cosa cambia" e Conferma
  function chiedi(t: string) { setConvT(true); tc.invia(t); }
  const tutti = !!piano && !bozza && piano.confermati.length === piano.giorni.length;
  const nel = new Set(mostrata.giorni.flatMap((g) => g.voci.map((v) => v.luogoId)).filter((x): x is string => !!x));
  const daPren = [...nel].map((id) => ctx.mappa[id]).filter((l) => l?.prenotare && !l.fisso);
  const fuoriMot = bozza?.fuori ?? ctx.fuori;
  const candidati = { ...ctx.mappa, ...Object.fromEntries((bozza?.nuovi ?? []).map((l) => [l.id, l])) };
  const fuori = Object.values(candidati).filter((l) => l.stato === 'parco' && !nel.has(l.id));
  const alternativeBozza = (bozza?.nuovi ?? []).filter((l) => !nel.has(l.id) && !ctx.luoghi.some((salvato) => salvato.id === l.id));
  async function conservaAlternative() {
    setSalvo(true);
    try {
      for (const l of alternativeBozza) await salvaLuogo(l);
      const ids = new Set(alternativeBozza.map((l) => l.id));
      await memorizza('fuori', [...ctx.fuori.filter((l) => !ids.has(l.luogoId)), ...(bozza?.fuori ?? []).filter((l) => ids.has(l.luogoId))]);
      await ctx.ricarica();
      toast('Alternative salvate nel parco. Il piano non è cambiato.');
    } finally { setSalvo(false); }
  }
  const note = mostrata.note;
  const conf = piano?.confermati ?? [];
  return (
    <>
      <Top ctx={ctx} attiva={2} destra={<a class="ib" href="#/prepara/mappa/tutti" aria-label="Mappa di tutti i giorni"><I.map /></a>} />
      <div class="pg">
        {tutti ? <span class="pz ok">Piano confermato</span> : <Firma t={bozza && piano ? 'Consulente · nuova proposta' : 'Consulente · proposta'} />}
        <div class="big">{tutti ? 'Il vostro piano' : bozza && piano ? 'Una nuova proposta' : `${mostrata.giorni.length} giorni, pronti da rivedere`}</div>
        <p class="mu" style="font-size:15px">{tutti ? 'Cambia solo se lo decidete voi: ogni modifica mostra prima cosa cambia.' : bozza && piano ? 'Il piano attuale resta com\'è finché non scegliete. Sotto vedete cosa cambierebbe.' : 'Ogni giorno include gli spostamenti dall\'alloggio e il ritorno. Aprite un giorno per vederlo e cambiarlo.'}</p>
        {bozza?.scartateDalCodice.length ? <div class="avv">L'app ha tolto alcune voci che non rispettavano le regole: {bozza.scartateDalCodice.join(' ')}</div> : null}
        {bozzaNonAttuale && <div class="avv">Questa proposta è precedente a un cambio registrato sul posto. Non può sostituire il piano attuale. <button class="pb ln" onClick={tieni}>Tieni il piano attuale</button></div>}
        {cambio && !bozzaNonAttuale && <div style="margin-top:16px"><CosaCambia c={cambio} ctx={ctx} conferma={usa} annulla={tieni} inCorso={salvo} testoConferma="Usa questa proposta" testoAnnulla="Tieni il piano" /></div>}
        <div class="covs">
          {mostrata.giorni.map((g, i) => <Copertina ctx={ctx} g={g} i={i} calc={calcoli[i]} stato={bozza ? 'proposta' : conf.includes(g.data) ? 'confermato' : 'proposta'} href={bozza ? undefined : `#/prepara/giorno/${g.data}`} />)}
        </div>
        {note.length > 0 && !tutti && <div class="prc"><Firma t="Come ho deciso" /><ul class="note">{note.map((x) => <li>{x}</li>)}</ul></div>}
        {daPren.length > 0 && <><div class="sec-t"><h3>Da prenotare</h3></div><div class="trov">{daPren.map((l) => <div class="tr"><span class="k prenotare">DA FARE</span><div><b>{l.nome}</b>{l.nota}</div></div>)}</div></>}
        {fuori.length > 0 && <><div class="sec-t"><h3>Parco delle alternative</h3><span class="lbl">{fuori.length}</span></div>
          <div class="az">{fuori.map((l) => <button onClick={() => setFoglio({ k: 'luogo', id: l.id })}><span class="mn"><Foto nome={l.nome} fotoId={l.foto?.id} /></span><span>{l.nome}<small>{fuoriMot.find((f) => f.luogoId === l.id)?.motivo ?? 'disponibile se c\'è spazio'}</small></span></button>)}</div></>}
        {piano && bozza && alternativeBozza.length > 0 && <button class="pb ln full" disabled={salvo} onClick={conservaAlternative}>Salva le alternative senza cambiare il piano</button>}
        {piano && !bozza && <p class="pnota" style="margin-top:20px">Volete ripartire da capo? <a href="#/prepara/capito">Chiedete una nuova proposta</a>: vedrete cosa cambia prima di sceglierla.</p>}
      </div>
      <div class="u-piede foot">
        {pensa && <div class="pensa" role="status">Ci penso…</div>}
        {piano && !bozza && <Comp placeholder="Chiedete un parere o un cambio…" onInvia={chiedi} inCorso={pensa} />}
        {bozza && piano ? null : tutti ? <div class="row"><a class="pb ln" href="#/prepara/rivedi">Rivedi i giorni</a><a class="pb tx" href="#/adesso">Vai al viaggio</a></div>
          : <div class="row"><a class="pb ln" href={`#/prepara/giorno/${mostrata.giorni[0].data}`}>Rivedi i giorni</a><button class="pb tx" onClick={async () => { await salvaPiano({ ...piano!, confermati: piano!.giorni.map((g) => g.data) }, { testo: 'Confermati tutti i giorni', da: 'voi' }); await ctx.ricarica(); scrollTo(0, 0); toast('Piano confermato. Da qui cambia solo se lo decidete voi.'); }}>Conferma tutto</button></div>}
      </div>
      {foglio?.k === 'luogo' && ctx.mappa[foglio.id] && <Foglio etichetta="Scheda del luogo" chiudi={() => setFoglio(null)}><SchedaLuogo ctx={ctx} l={ctx.mappa[foglio.id]} chiudi={() => setFoglio(null)} /></Foglio>}
      {convT && <Foglio etichetta="Conversazione con il Consulente" chiudi={() => setConvT(false)}><VistaTurno ruolo="consulente" t={tc} anteprima={(ops, q) => anteprimaPiano(ctx, ops, q)} onCriterio={(c) => annotaCriterio(ctx, c)} /></Foglio>}
      {foglio?.k === 'conv' && <Foglio etichetta="Risposta del Consulente" chiudi={() => setFoglio(null)}><Conv q={foglio.q} r={foglio.r} chiudi={() => setFoglio(null)} azione={foglio.nuovo ? { testo: 'Vedi cosa cambia', fn: () => setFoglio({ k: 'cambia', nuovo: foglio.nuovo!, testo: `Richiesta: "${foglio.q}"`, c: cosaCambia(piano!.giorni, foglio.nuovo!.giorni, (d) => ctx.contesto(d, mappa), undefined, { prima: piano!.confermati, dopo: foglio.nuovo!.confermati }) }) } : undefined} /></Foglio>}
      {foglio?.k === 'cambia' && <Foglio etichetta="Cosa cambia" chiudi={() => setFoglio(null)}><CosaCambia c={foglio.c} ctx={ctx} annulla={() => setFoglio(null)} conferma={async () => { await salvaPiano(foglio.nuovo, { testo: foglio.testo, da: 'consulente' }); await ctx.ricarica(); setFoglio(null); toast('Piano aggiornato'); }} /></Foglio>}
    </>
  );
}

// ---------- 4. Rivedi: il giorno ----------

type FoglioG = null | { k: 'tappa'; voce: string } | { k: 'luogo'; id: string } | { k: 'sposta'; voce: string } | { k: 'durata'; voce: string } | { k: 'aggiungi' }
  | { k: 'ordine'; voce: Voce } | { k: 'alternative'; voce?: string } | { k: 'scopri'; voce?: string; q?: string } | { k: 'idea' } | { k: 'sulposto' } | { k: 'pausa'; domanda?: string } | { k: 'recupero' }
  | { k: 'cambia'; nuovo: Piano; c: Cambio; testo: string; da: 'voi' | 'consulente'; destinazione?: Luogo; base: Piano; entro?: number; controllata?: number } | { k: 'scelta-fatta'; l: Luogo } | { k: 'conv'; q: string; r: string; azione?: { testo: string; fn: () => void } }
  | { k: 'corse' | 'piedi'; da: { lat: number; lng: number }; a: { lat: number; lng: number }; daNome: string; aNome: string; ora: number };
const fasciaDi = (m: number) => (m < 13 * 60 ? 'MATTINA' : m < 18 * 60 ? 'POMERIGGIO' : 'SERA');

/** Le tratte del viaggio di quel giorno (arrivo o partenza), dalla catena della fetta 1. */
function alternativeGiorno(luoghi: Luogo[], ctx: CtxPrepara, g: Giorno, voce?: Voce) {
  const gps = posizioneSulPosto(ctx.v.id, g.data)?.punto;
  const partenza = gps ?? (voce?.luogoId ? ctx.mappa[voce.luogoId] : undefined) ?? ctx.alloggio;
  const pioggia = !!ctx.meteo?.giorni.find((m) => m.data === g.data)?.pioggia.length;
  return luoghi.map((l) => {
    const orari = orariDel(l, giornoSettimana(g.data));
    const fissa = l.fisso && (l.fisso.data !== g.data || !!voce);
    const incompatibile = orari?.length === 0 || !!fissa;
    const min = stima(partenza, l).piedi;
    const motivo = ctx.fuori.find((x) => x.luogoId === l.id)?.motivo;
    const nota = [fissa ? 'Prenotazione fissa' : incompatibile ? 'Chiuso quel giorno' : orari === null ? 'Orari da verificare' : `Orari: ${orari.map((o) => `${hm(o.apre)}–${hm(o.chiude)}`).join(', ')}`, `${durataTesto(l.durata)} di visita`, `circa ${min} min a piedi ${gps ? 'da qui' : voce?.luogoId ? 'dalla tappa' : 'dall’alloggio'}`, motivo].filter(Boolean).join(' · ');
    return { l, incompatibile, nota, punteggio: (incompatibile ? 10000 : 0) + min + (orari === null ? 10 : 0) + (pioggia && l.allAperto ? 25 : 0) + (voce ? Math.abs(l.durata - voce.durata) / 5 : 0) };
  }).sort((a, b) => a.punteggio - b.punteggio);
}
function logistica(ctx: CtxPrepara, data: string) {
  const c = catena(ctx.v, ctx.dest, ctx.dati.prenotazioni, ctx.dati.tratte);
  const giornoDi = (iso: string, fuso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(new Date(iso));
  const nomeMezzo: Record<string, string> = { aereo: 'Volo', treno: 'Treno', bus: 'Bus', taxi: 'Taxi', auto: 'Auto', piedi: 'A piedi' };
  return c.filter((t) => (t.verso === 'andata' ? data === ctx.v.dal && giornoDi(t.arrivo, ctx.dest.fuso) === data : data === ctx.v.al && giornoDi(t.partenza, ctx.dest.fuso) === data))
    .map((t) => ({ verso: t.verso, ora: oraIn(new Date(t.partenza), t.fusi?.[0] ?? ctx.dest.fuso), titolo: `${nomeMezzo[t.mezzo] ?? t.mezzo} ${t.da} → ${t.a}`, dett: `arrivo ${oraIn(new Date(t.arrivo), t.fusi?.[1] ?? ctx.dest.fuso)}${t.fisso ? '' : ' · da confermare'}`, mezzo: t.mezzo }));
}
const IconaMezzo = (p: { m: string }) => (p.m === 'aereo' ? <I.ae /> : p.m === 'treno' ? <I.tr /> : p.m === 'piedi' ? <I.wk /> : <I.bu />);

export function GiornoPiano(p: { ctx: CtxPrepara; data: string }) {
  const { ctx } = p;
  const piano = ctx.piano;
  const [foglio, setFoglio] = useState<FoglioG>(null);
  const [ordina, setOrdina] = useState(false);
  const [libera, setLibera] = useState({ testo: '', durata: 60 });
  const [salvando, setSalvando] = useState(false);
  const [sulPosto, setSulPosto] = useState({ fatto: '', rinvia: '', pranzoFatto: false });
  const [gpsStato, setGpsStato] = useState('');
  const gpsTurno = useRef(0);
  const gps = posizioneSulPosto(ctx.v.id, p.data);
  useEffect(() => {
    if (!gps) return;
    const t = setTimeout(() => setGpsStato('La posizione è scaduta. Puoi rilevarla di nuovo.'), Math.max(50, gps.scade - Date.now() + 50));
    return () => clearTimeout(t);
  }, [gps]);
  useEffect(() => () => { gpsTurno.current++; }, [p.data]);
  function localizza() {
    if (!navigator.geolocation) { setGpsStato('GPS non disponibile. Puoi dire al Consulente in che zona sei.'); return; }
    const n = ++gpsTurno.current;
    setGpsStato('Cerco la posizione…');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (n !== gpsTurno.current) return;
      const ok = impostaPosizione(ctx.v.id, p.data, { lat: coords.latitude, lng: coords.longitude }, coords.accuracy);
      setGpsStato(ok ? 'Posizione usata sul telefono per stimare le distanze.' : 'Posizione troppo imprecisa. Puoi indicare il quartiere a parole.');
    }, () => { if (n === gpsTurno.current) setGpsStato('Non ho accesso alla posizione. Puoi indicare il quartiere a parole.'); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  }
  const [convT, setConvT] = useState(false);
  const [contestoTappa, setContestoTappa] = useState('');
  const [no, setNo] = useState<string[]>([]);
  const tc = useTurno({ imp: ctx.imp, memoria: `giorno:${p.data}`, contesto: () => contestoConsulente(ctx, `Prepara · Rivedi il giorno ${p.data}`, `giorno:${p.data}`, p.data) });
  const [idea, setIdea] = useState('');
  const [ideaStato, setIdeaStato] = useState('');
  const ti = useTurno({ imp: ctx.imp, memoria: `idee:${p.data}`, ricercaWeb: true, contesto: () => ({ ...contestoConsulente(ctx, 'Valuta una nuova idea durante il viaggio', `idee:${p.data}`, p.data), valutaIdea: true }) });
  async function conservaIdea() {
    const testo = idea.trim();
    if (!testo || ideaStato === 'Salvo…') return;
    if (ctx.idee.some((i) => i.testo.trim().toLowerCase() === testo.toLowerCase())) { setIdeaStato('L’idea è già in Raccogli.'); return; }
    setIdeaStato('Salvo…');
    try { await salvaIdea({ id: nuovoId(), testo, aggiunta: new Date().toISOString(), nota: `Da valutare durante il viaggio · ${nomeGiorno(p.data)}` }); await ctx.ricarica(); setIdeaStato('Salvata in Raccogli. L’itinerario non è cambiato.'); }
    catch { setIdeaStato('Non ho potuto salvare l’idea. Riprova.'); }
  }
  const giorni = piano?.giorni ?? [];
  const { mappa: perc, stato } = usePercorsi(ctx, giorni.filter((x) => x.data === p.data));
  useEffect(() => { setFoglio(null); setConvT(false); setContestoTappa(''); setIdea(''); setIdeaStato(''); setOrdina(false); scrollTo(0, 0); }, [p.data]);
  if (!piano) { location.replace('#/prepara/proponi'); return null; }
  const i = giorni.findIndex((g) => g.data === p.data);
  const g = giorni[i];
  if (!g) { location.replace('#/prepara/rivedi'); return null; }
  const col = colore(i);
  const calc = calcolaGiorno(g.voci, ctx.contesto(g.data, perc));
  const conf = piano.confermati.includes(g.data);
  const inPiano = new Set(giorni.flatMap((x) => x.voci.map((v) => v.luogoId)).filter(Boolean));
  const esclusi = esclusiViaggio(giorni, ctx.mappa);
  const fuori = ctx.luoghi.filter((l) => l.stato === 'parco' && !inPiano.has(l.id) && !esclusi.esclude(l));
  const nome = (v: Voce) => nomeVoce(v, ctx.mappa);
  const meteo = ctx.meteo?.giorni.find((x) => x.data === g.data);
  const pioveIn = (f: string) => !!meteo?.pioggia.some((h) => fasciaDi(h * 60) === f);

  function anteprimaSulPosto() {
    const [h, m] = oraIn(new Date(), ctx.dest.fuso).split(':').map(Number);
    const nuova = registraCambio(g, { ...sulPosto, ora: (h % 24) * 60 + m }, ctx.mappa);
    if (!nuova) return;
    proponi(giorni.map((x) => x.data === g.data ? nuova : x), 'Registrato il cambio di programma');
  }
  function proponi(nuoviGiorni: Giorno[], testo: string, da: 'voi' | 'consulente' = 'voi', destinazione?: Luogo, entro?: number, controllata?: number) {
    const nuovo: Piano = { ...piano!, giorni: nuoviGiorni, confermati: piano!.confermati.filter((d) => JSON.stringify(nuoviGiorni.find((x) => x.data === d)) === JSON.stringify(giorni.find((x) => x.data === d))) };
    setFoglio({ k: 'cambia', nuovo, testo, da, destinazione, base: piano!, entro, controllata, c: cosaCambia(giorni, nuoviGiorni, (d) => ctx.contesto(d, perc), (d) => { const c = ctx.contesto(d, perc, nuovo); return destinazione ? { ...c, luoghi: { ...c.luoghi, [destinazione.id]: destinazione } } : c; }, { prima: piano!.confermati, dopo: nuovo.confermati }) });
  }
  const conVoci = (data: string, f: (v: Voce[]) => Voce[]) => giorni.map((x) => (x.data === data ? { ...x, voci: f([...x.voci]) } : x));
  const sposta = (v: Voce, verso: string) => proponi(giorni.map((y) => (y.data === g.data ? { ...y, voci: y.voci.filter((z) => z.id !== v.id) } : y.data === verso ? { ...y, voci: [...y.voci.filter((z) => !z.sera), { ...v, bloccata: undefined, nonPrima: undefined }, ...y.voci.filter((z) => z.sera)] } : y)), `Spostato ${nome(v)} a ${nomeGiorno(verso)}`);
  async function applica() {
    if (foglio?.k !== 'cambia' || salvando) return;
    if (foglio.controllata !== undefined && (Date.now() - foglio.controllata > 5 * 60_000 || foglio.c.nuoviAvvisi.some(a => a.grave))) {
      setFoglio({ k: 'conv', q: foglio.testo, r: 'Il tempo è cambiato o la proposta non entra più nel piano. Cerca di nuovo le alternative.' }); return;
    }
    if (foglio.entro !== undefined && (oraPausa(ctx.dest.fuso) > foglio.entro || !posizioneSulPosto(ctx.v.id, g.data))) {
      setFoglio({ k: 'conv', q: foglio.testo, r: 'Il tempo o la posizione sono cambiati. Apri di nuovo le idee qui vicino.' }); return;
    }
    if (foglio.destinazione && (g.cambiSulPosto?.length || foglio.entro !== undefined) && foglio.c.nuoviAvvisi.some((a) => a.grave)) {
      setFoglio({ k: 'conv', q: foglio.testo, r: 'Questa tappa crea un conflitto nel resto della giornata. Riprova con un’alternativa o rivedi prima gli impegni.' }); return;
    }
    const giaPresenti = new Set(controllaPiano(piano!, ctx.mappa, ctx.giorni));
    const errori = controllaPiano(foglio.nuovo, foglio.destinazione ? { ...ctx.mappa, [foglio.destinazione.id]: foglio.destinazione } : ctx.mappa, ctx.giorni).filter((e) => !giaPresenti.has(e));
    if (errori.length) { setFoglio({ k: 'conv', q: foglio.testo, r: `Non posso salvarlo: ${errori.join(' ')}` }); return; }
    setSalvando(true);
    try { await salvaPiano(foglio.nuovo, { testo: foglio.testo, da: foglio.da }, foglio.base, foglio.destinazione && !ctx.mappa[foglio.destinazione.id] ? foglio.destinazione : undefined); await ctx.ricarica(); toast(foglio.testo); setFoglio(foglio.destinazione ? { k: 'scelta-fatta', l: foglio.destinazione } : null); setSulPosto({ fatto: '', rinvia: '', pranzoFatto: false }); setOrdina(false); }
    catch { setFoglio({ k: 'conv', q: foglio.testo, r: 'Non sono riuscito a salvare sul telefono. Riprovate.' }); }
    finally { setSalvando(false); }
  }
  function apriConsulente(tappa = '') {
    setFoglio(null); setContestoTappa(tappa); setConvT(true);
  }
  function chiedi(t: string) {
    if (richiestaAlternative(t)) {
      const voce = voci.find(v => nome(v) === contestoTappa)?.id;
      tc.chiudi(); setConvT(false); setFoglio({ k: 'scopri', voce, q: t }); return;
    }
    if (!contestoTappa && g.data === oggi && domandaPausa(t)) {
      tc.chiudi(); setConvT(false); setFoglio({ k: 'pausa', domanda: t }); return;
    }
    tc.invia(contestoTappa ? `Su ${contestoTappa}: ${t}` : t);
  }
  async function confermaGiorno() {
    const confermati = [...piano!.confermati, g.data];
    await salvaPiano({ ...piano!, confermati }, { testo: `Confermato il giorno ${g.data}`, da: 'voi' });
    await ctx.ricarica();
    const nx = giorni.find((x) => !confermati.includes(x.data));
    toast(nx ? `Confermato. Ecco ${breve(nx.data)}.` : 'Tutti i giorni confermati.');
    location.hash = nx ? `#/prepara/giorno/${nx.data}` : '#/prepara/proponi';
  }

  // suggerimenti del Consulente sullo sfondo: calcolati dal codice, si applicano solo dopo "cosa cambia"
  const sugg: { id: string; testo: string; fn: () => void }[] = [];
  for (const r of calc.righe) {
    if (r.t !== 'voce' || r.voce.bloccata !== undefined || r.luogo?.fisso || !r.luogo?.allAperto || !meteo?.pioggia.some((h) => h * 60 >= r.ora - 59 && h * 60 < r.fine)) continue;
    const alt = giorni.find((x, k) => k > 0 && k < giorni.length - 1 && x.data !== g.data && !(ctx.meteo?.giorni.find((m) => m.data === x.data)?.pioggia.length) && orariDel(r.luogo!, giornoSettimana(x.data))?.length !== 0);
    if (alt) sugg.push({ id: `p-${r.voce.id}`, testo: `${r.luogo.nome} è all'aperto e ${breve(g.data)} a quell'ora piove. ${breve(alt.data).replace(/^./, (c) => c.toUpperCase())} è asciutto: lo sposto lì?`, fn: () => sposta(r.voce, alt.data) });
  }
  const buco = calc.righe.find((r): r is Extract<Riga, { t: 'libero' }> => r.t === 'libero' && r.minuti >= 150 && r.ora >= 12 * 60 && r.ora < 17 * 60);
  if (buco) {
    const c = fuori.find((l) => !l.allAperto && l.durata <= buco.minuti - 30 && orariDel(l, giornoSettimana(g.data))?.length !== 0);
    if (c) sugg.push({ id: `b-${g.data}-${c.id}`, testo: `Avete ${durataTesto(buco.minuti)} liberi nel pomeriggio. ${c.nome} è al chiuso e tra le alternative: ve lo inserisco?`, fn: () => proponi(conVoci(g.data, (vs) => [...vs.filter((z) => !z.sera), { id: nuovoId(), luogoId: c.id, durata: c.durata }, ...vs.filter((z) => z.sera)]), `Aggiunto ${c.nome} a ${nomeGiorno(g.data)}`) });
  }
  const suggerimento = sugg.filter((s) => !no.includes(s.id))[0];

  // timeline: fasce, catena alloggio → alloggio, tratte del viaggio
  const log = logistica(ctx, g.data);
  const voci = g.voci;
  const righe: preact.JSX.Element[] = [];
  let fascia = '';
  const intesta = (m: number) => { const f = fasciaDi(m); if (f !== fascia) { fascia = f; righe.push(<div class="fascia"><span>{f}</span>{pioveIn(f) && <span style="color:var(--as)">pioggia prevista</span>}</div>); } };
  const rigaLog = (x: ReturnType<typeof logistica>[number]) => <div class="tp fix"><div class="ph"><IconaMezzo m={x.mezzo} /></div><div class="c"><div class="o num">{x.ora}</div><div class="t">{x.titolo}</div><div class="d">{x.dett}</div></div><span class="lk"><I.lock /></span></div>;
  const andate = log.filter((x) => x.verso === 'andata'), ritorni = log.filter((x) => x.verso === 'ritorno');
  if (andate.length) { righe.push(<div class="fascia"><span>IL VIAGGIO</span></div>); andate.forEach((x) => righe.push(rigaLog(x))); }
  for (const r of calc.righe) {
    if (r.t !== 'spost') intesta(r.ora);
    if (r.t === 'casa') righe.push(<div class="tp casa"><div class="ph"><I.ca /></div><div class="c"><div class="o num">{hm(r.ora)}</div><div class="t">{r.testo === 'Partenza dall\'alloggio' && i === giorni.length - 1 && ritorni.length ? 'Check-out' : r.testo}</div></div></div>);
    else if (r.t === 'spost') {
      const s = r.s;
      const prec = [...calc.righe.slice(0, calc.righe.indexOf(r))].reverse().find((x) => x.t === 'voce' || x.t === 'casa');
      const daNome = prec?.t === 'voce' ? nomeVoce(prec.voce, ctx.mappa) : 'Alloggio';
      righe.push(<div role="button" tabIndex={0} aria-label={s.modo === 'mezzi' ? `Corse dei mezzi verso ${r.verso}` : `Percorso a piedi verso ${r.verso}`} onClick={() => setFoglio({ k: s.modo === 'mezzi' ? 'corse' : 'piedi', da: r.da, a: r.a, daNome, aNome: r.verso, ora: r.ora })} class={`leg ${s.modo === 'mezzi' ? 'mz' : ''}`} style="cursor:pointer"><span class="ic">{s.modo === 'mezzi' ? <I.bu /> : <I.wk />}</span>
        {s.modo === 'mezzi' ? <>{(s.linee ?? []).map((l) => <span class="linea" style={{ background: l.colore ?? 'var(--sf2)', color: l.testo ?? (l.colore ? '#fff' : 'var(--tx)') }}>{l.nome}</span>)}<span><b>{s.linee?.at(-1)?.fermata ? `fino a ${s.linee.at(-1)!.fermata}` : 'con i mezzi'}</b> · {s.minuti} min</span></> : <span>{s.minuti} min a piedi{meteo?.pioggia.includes(Math.floor(r.ora / 60)) && s.minuti > 10 ? ' · con la pioggia' : ''}</span>}
        {s.fonte === 'stima' && <span class="st">stima</span>}<span class="st">{s.modo === 'mezzi' ? 'corse ›' : 'percorso ›'}</span></div>);
    } else if (r.t === 'libero') righe.push(<div class="tp gap"><div class="c"><div class="t">Tempo libero · {durataTesto(r.minuti)}</div></div></div>);
    else if (r.t === 'pasto') righe.push(<button class="tp lib" aria-label={`Sposta ${r.tipo} nella giornata`} onClick={() => setFoglio({ k: 'ordine', voce: { id: nuovoId(), testo: r.tipo === 'pranzo' ? 'Pranzo' : 'Cena', pasto: r.tipo, durata: r.fine - r.ora } })}><div class="ph"><I.fork /></div><div class="c"><div class="o num">{hm(r.ora)}</div><div class="t">{r.tipo === 'pranzo' ? 'Pranzo' : 'Cena'}</div><div class="d">{r.veloce ? 'poco tempo: qualcosa al volo' : 'si sceglie con Cerca, anche sul posto'}</div></div></button>);
    else {
      const l = r.luogo, k = voci.findIndex((x) => x.id === r.voce.id);
      const avv = calc.avvisi.filter((a) => a.voceId === r.voce.id && a.grave);
      righe.push(
        <div style="display:flex;gap:8px;align-items:center">
          <button class={`tp ${conf ? '' : 'prop'} ${l ? '' : 'mia'}`} onClick={() => setFoglio({ k: 'tappa', voce: r.voce.id })} aria-label={`${nome(r.voce)}, alle ${hm(r.ora)}: modifica`}>
            <Foto nome={nome(r.voce)} fotoId={l?.foto?.id} libera={!l} />
            <div class="c"><div class="o num">{hm(r.ora)}</div><div class="t">{nome(r.voce)}</div><div class="d">{durataTesto(r.voce.durata)} · {l ? (l.nota?.split(/[;.]/)[0] ?? NOMI_TIPO[l.tipo]) : r.voce.sera ? 'la sera, dopo cena' : 'voce vostra'}</div>{avv[0] && <div class="warnl">{avv[0].testo}</div>}</div>
            {r.voce.bloccata !== undefined && <span class="lk" aria-label="orario fisso"><I.lock /></span>}
          </button>
          {ordina && <div class="ord"><button disabled={k === 0} aria-label="Prima" onClick={() => proponi(conVoci(g.data, (vs) => { [vs[k - 1], vs[k]] = [vs[k], vs[k - 1]]; return vs.map((x) => ({ ...x, bloccata: x.bloccata !== undefined && ctx.mappa[x.luogoId ?? '']?.fisso ? x.bloccata : undefined })); }), 'Ordine cambiato')}><I.up /></button>
            <button disabled={k === voci.length - 1} aria-label="Dopo" onClick={() => proponi(conVoci(g.data, (vs) => { [vs[k + 1], vs[k]] = [vs[k], vs[k + 1]]; return vs.map((x) => ({ ...x, bloccata: x.bloccata !== undefined && ctx.mappa[x.luogoId ?? '']?.fisso ? x.bloccata : undefined })); }), 'Ordine cambiato')}><I.down /></button></div>}
        </div>,
      );
    }
  }
  if (ritorni.length) ritorni.forEach((x) => righe.push(rigaLog(x)));
  const avvGenerali = calc.avvisi.filter((a) => !a.voceId && a.grave);

  const punti: Segnaposto[] = [{ ...ctx.alloggio, testo: 'Alloggio', casa: true }];
  calc.righe.forEach((r) => { if (r.t === 'voce' && r.luogo) punti.push({ lat: r.luogo.lat, lng: r.luogo.lng, testo: String(punti.length), titolo: r.luogo.nome, colore: col }); });
  const tratti: Tratto[] = calc.righe.filter((r): r is Extract<Riga, { t: 'spost' }> => r.t === 'spost').map((r) => ({ da: [r.da.lat, r.da.lng], a: [r.a.lat, r.a.lng], modo: r.s.modo, poly: r.s.poly, colore: coloreCss(i) }));
  const stime = calc.righe.some((r) => r.t === 'spost' && r.s.fonte === 'stima');
  const voceF = foglio && 'voce' in foglio ? voci.find((v) => v.id === foglio.voce) : undefined;
  const oggi = new Intl.DateTimeFormat('en-CA', { timeZone: ctx.dest.fuso }).format(new Date());
  const rinviate = (g.cambiSulPosto ?? []).flatMap((c) => c.rinviata ? [c.rinviata] : []).filter((r) => !giorni.some((d) => d.voci.some((v) => (r.luogoId && v.luogoId === r.luogoId) || nome(v) === r.nome)));
  const propostaRecupero = rinviate[0] && recupero(rinviate[0], g, giorni, (d) => ctx.contesto(d, perc), 'recupera-' + rinviate[0].id)[0];
  const titolo = `${NOMI_GIORNO[giornoSettimana(g.data)].replace(/^./, (c) => c.toUpperCase())} ${Number(g.data.slice(8))}`;

  return (
    <>
      <Top ctx={ctx} attiva={3} titolo={titolo} sotto={`Giorno ${i + 1} di ${giorni.length} · ${conf ? 'confermato' : 'da confermare'}`} sinistra={<a class="ib" href="#/prepara/proponi" aria-label="Tutti i giorni"><I.back /></a>} />
      <nav class="strip" aria-label="Giorni">
        {giorni.map((x, k) => { const l = luogoCopertina(ctx, x); return <a href={`#/prepara/giorno/${x.data}`} aria-current={x.data === g.data ? 'page' : undefined}><div class="th">{l ? <Foto nome={l.nome} fotoId={l.foto?.id} /> : <div class="ph" />}<b>{k + 1}</b></div><div class="lb">{breve(x.data)}{piano.confermati.includes(x.data) ? ' ✓' : ''}</div></a>; })}
      </nav>
      <div class="pg" style="padding-top:10px">
        <Copertina ctx={ctx} g={g} i={i} calc={calc} hero />
        <div class="toolbar" aria-label="Azioni per la giornata" style="flex-wrap:wrap">
          <button class="pb as" onClick={() => apriConsulente()}><I.chat /> Modifica con l’IA</button>
          {p.data === oggi && <button class="pb ln" onClick={() => setFoglio({ k: 'pausa' })}>Cosa c’è qui vicino?</button>}
          {p.data !== oggi && giorni.some((x) => x.data === oggi) && <a class="pb ln" href={`#/prepara/giorno/${oggi}`}>Vai a oggi</a>}
        </div>
        <details class="prc">
          <summary>Altre azioni per il giorno</summary>
          <div class="toolbar" style="flex-wrap:wrap;margin-top:8px">
            <button class="pb ln" onClick={() => setFoglio({ k: 'alternative' })}>Alternative ({fuori.length})</button>
            <button class="pb ln" onClick={() => setFoglio({ k: 'aggiungi' })}><I.plus /> Aggiungi</button>
            <button class="pb ln" onClick={() => setFoglio({ k: 'idea' })}>Valuta una nuova idea</button>
            {p.data === oggi && <button class="pb ln" onClick={() => setFoglio({ k: 'sulposto' })}>Cambio di programma</button>}
            {voci.length > 1 && <button class="pb ln" onClick={() => setOrdina(!ordina)}>{ordina ? 'Fatto' : 'Cambia ordine'}</button>}
          </div>
        </details>
        {!!g.cambiSulPosto?.length && <div class="prc">
          <h3>Cosa è successo davvero</h3>
          {cambiInChiaro(g).map((x) => <p class="pnota">{x}</p>)}
          {propostaRecupero && <p class="pnota">Per recuperare <b>{propostaRecupero.l.nome}</b>: una possibilità è {nomeGiorno(propostaRecupero.g.data)} alle {hm(propostaRecupero.ora)}{propostaRecupero.orariNoti ? '.' : ' (apertura da controllare).'}</p>}
          {!!rinviate.length && <div class="row"><button class="pb ln" onClick={() => setFoglio({ k: 'recupero' })}>Quando recuperare le tappe saltate</button></div>}
          <div class="row"><a class="pb ln" href={cercaDaCambio(g.data)}>Cerca un’alternativa</a><a class="pb ln" href="#/adesso">Vedi in Adesso</a></div>
        </div>}
        {punti.length > 1 && (
          <a class="minimap" href={`#/prepara/mappa/${g.data}`} aria-label="Mappa del giorno">
            <Mappa punti={punti} tratti={tratti} etichetta={`Anteprima della mappa del giorno, ${punti.length - 1} luoghi`} altezza="150px" />
            <span class="lay" /><span class="apri"><I.map /> Apri la mappa</span>
          </a>
        )}
        {stato && <p class="pnota" role="status">{stato}</p>}
        {ctx.alloggioStimato && <div class="avv">Manca la posizione dell'alloggio: i tempi partono dal centro. Aggiungetela in Adesso › Modifica il viaggio.</div>}
        {avvGenerali.map((a) => <div class="avv">{a.testo}</div>)}
        {suggerimento && <div class="sugg"><Firma t="Consulente · suggerimento" /><div style="margin-top:6px">{suggerimento.testo}</div><div class="row"><button class="pb as sm" onClick={suggerimento.fn}>Vedi cosa cambia</button><button class="pb gh sm" onClick={() => { setNo([...no, suggerimento.id]); toast('Va bene, lascio così'); }}>No, grazie</button></div></div>}
        <div class="tl">{righe}</div>
        {voci.length === 0 && !log.length && <p class="mu" style="font-size:14px;margin-top:12px">Giornata libera: aggiungete qualcosa, o lasciatela così.</p>}
        <div class="prc"><Firma t="Perché così" /><div style="margin-top:6px">{g.tema ? `${g.tema.replace(/^./, (c) => c.toUpperCase())}.` : 'Giorno costruito da voi.'} {calc.minutiPiedi} minuti a piedi{calc.minutiMezzi ? ` e ${calc.minutiMezzi} con i mezzi` : ''}{calc.rientro !== null ? `, rientro alle ${hm(calc.rientro)}` : ''}.</div></div>
        <p class="pnota">{stime ? 'Tempi a piedi e coi mezzi stimati in linea retta (segnati «stima»).' : 'Spostamenti di Google Routes.'}</p>
        <p class="pnota"><a href="#/prepara/capito">Chiedete una nuova proposta</a>: torna a Proponi e mostra cosa cambia.</p>
      </div>
      <div class="u-piede foot">
        {conf ? <a class="pb tx full" href={piano.confermati.length === giorni.length ? '#/adesso' : '#/prepara/proponi'}>{piano.confermati.length === giorni.length ? 'Vai al viaggio' : 'Torna ai giorni'}</a> : <button class="pb tx full" onClick={confermaGiorno}>Conferma {breve(g.data)}</button>}
      </div>

      {foglio?.k === 'sulposto' && <Foglio etichetta="Cambio di programma" chiudi={() => { gpsTurno.current++; setFoglio(null); }}>
        <h3>Cambio di programma</h3>
        <p class="pnota">Segna cosa avete fatto davvero e quale tappa non avete fatto. Prima di salvare vedrai il resto della giornata ricalcolato.</p>
        <label class="pnota">Cosa avete già fatto?<input class="inp" aria-label="Attività già fatta" placeholder="Es. passeggiata in centro" maxLength={240} value={sulPosto.fatto} onInput={(e) => setSulPosto({ ...sulPosto, fatto: (e.target as HTMLInputElement).value })} /></label>
        <label class="pnota">Tappa non svolta<select class="inp" aria-label="Tappa non svolta" value={sulPosto.rinvia} onChange={(e) => setSulPosto({ ...sulPosto, rinvia: (e.target as HTMLSelectElement).value })}>
          <option value="">Nessuna da togliere</option>
          {voci.filter((v) => v.bloccata === undefined && !(v.luogoId && ctx.mappa[v.luogoId]?.fisso)).map((v) => <option value={v.id}>{nome(v)}</option>)}
        </select></label>
        <label class="pnota"><input type="checkbox" checked={sulPosto.pranzoFatto} onChange={(e) => setSulPosto({ ...sulPosto, pranzoFatto: (e.target as HTMLInputElement).checked })} /> Abbiamo già pranzato</label>
        <div class="row" style="margin-top:8px"><button class="pb ln" onClick={localizza} disabled={gpsStato === 'Cerco la posizione…'}>{gps ? 'Aggiorna posizione' : 'Usa la mia posizione'}</button>
          {gps && <button class="pb ln" onClick={() => { azzeraPosizione(); setGpsStato('Posizione rimossa.'); }}>Rimuovi posizione</button>}</div>
        <p class="pnota" role="status">{gpsStato || (gps ? 'Posizione attiva per le stime sul posto.' : 'Il GPS è facoltativo. Le coordinate non vengono salvate né inviate all’IA.')}</p>
        <button class="pb as full" disabled={!sulPosto.fatto.trim() && !sulPosto.rinvia && !sulPosto.pranzoFatto} onClick={anteprimaSulPosto}>Vedi cosa cambia</button>
        <div class="row" style="margin-top:8px"><button class="pb ln" onClick={() => { setFoglio({ k: 'alternative' }); }}>Confronta alternative</button>
          <a class="pb ln" href={cercaDaCambio(g.data)}>Passa a Cerca</a></div>
      </Foglio>}
      {foglio?.k === 'pausa' && <Foglio etichetta="Cosa c’è qui vicino?" chiudi={() => { gpsTurno.current++; setFoglio(null); }}>
        <PausaViaggio ctx={ctx} g={g} calc={calc} fuori={fuori} domanda={foglio.domanda} gps={gps} gpsStato={gpsStato} localizza={localizza} rimuovi={() => { gpsTurno.current++; azzeraPosizione(); setGpsStato('Posizione rimossa.'); }}
          scegli={(nuova, l, entro) => proponi(giorni.map((x) => x.data === g.data ? nuova : x), `${l.nome} aggiunto nella pausa`, 'voi', l, entro)} />
      </Foglio>}
      {foglio?.k === 'recupero' && <Foglio etichetta="Tappe da recuperare" chiudi={() => setFoglio(null)}>
        <h3>Tappe da recuperare</h3>
        <p class="pnota">Cerco uno spazio nei giorni successivi senza spostare gli orari fissi. Niente cambia finché non confermi.</p>
        {rinviate.map((r) => {
          const opzioni = recupero(r, g, giorni, (d) => ctx.contesto(d, perc), 'recupera-' + r.id);
          return <section class="prc" key={r.id}><h4>{r.nome}</h4>
            {opzioni.length ? opzioni.map((x) => <div key={x.g.data} style="margin-block:10px">
              <b>{nomeGiorno(x.g.data)} · {hm(x.ora)}</b>
              <p class="pnota">{durataTesto(x.durata)} di visita · {x.orariNoti ? 'compatibile con gli orari salvati' : 'orari di apertura da verificare'}{x.minutiExtra > 0 ? ` · circa ${x.minutiExtra} min in più di spostamenti` : ''}</p>
              <button class="pb ln sm" onClick={() => proponi(giorni.map((d) => d.data === x.g.data ? x.g : d), `Recuperato ${r.nome} ${nomeGiorno(x.g.data)}`)}>Vedi cosa cambia</button>
            </div>) : <p class="pnota">Non trovo un inserimento compatibile nei giorni che restano. La tappa rimane fuori dal piano.</p>}
          </section>;
        })}
      </Foglio>}
      {foglio?.k === 'tappa' && voceF && (() => {
        const v = voceF, l = v.luogoId ? ctx.mappa[v.luogoId] : undefined;
        const ora = calc.orari[v.id];
        return (
          <Foglio etichetta={nome(v)} chiudi={() => setFoglio(null)}>
            <div style="display:flex;gap:12px;align-items:center"><span class="mn" style="width:56px;height:56px"><Foto nome={nome(v)} fotoId={l?.foto?.id} libera={!l} /></span><div><h3>{nome(v)}</h3><div class="mu" style="font-size:14px">{[l?.zona, durataTesto(v.durata)].filter(Boolean).join(' · ')}</div></div></div>
            <div class="az">
              <button onClick={() => setFoglio({ k: 'ordine', voce: v })}><I.move /><span>Sposta nella giornata<small>scegliete prima o dopo quale tappa</small></span></button>
              {v.bloccata === undefined && !l?.fisso && <button onClick={() => setFoglio({ k: 'alternative', voce: v.id })}><I.move /><span>Sostituisci con un’alternativa<small>confronta i luoghi rimasti fuori dal piano</small></span></button>}
              {l && <a class="pb ln full" href={cercaDestinazione(g.data, l.id)}>Indicazioni per {l.nome}</a>}
              {l && <button onClick={() => setFoglio({ k: 'luogo', id: l.id })}><I.chat /><span>Scheda e parere<small>orari, durata, cosa ne pensa il consulente</small></span></button>}
              <button onClick={() => proponi(conVoci(g.data, (vs) => vs.map((x) => (x.id === v.id ? { ...x, bloccata: v.bloccata !== undefined ? undefined : ora } : x))), v.bloccata !== undefined ? `Orario sbloccato per ${nome(v)}` : `${nome(v)} fissato alle ${hm(ora)}`)}><I.lock /><span>{v.bloccata !== undefined ? 'Sblocca l\'orario' : 'Blocca l\'orario'}<small>{v.bloccata !== undefined ? 'potrà spostarsi quando cambia il resto' : `resta alle ${hm(ora)} anche se il resto cambia`}</small></span></button>
              <button onClick={() => setFoglio({ k: 'durata', voce: v.id })}><I.clock /><span>Cambia la durata<small>ora {durataTesto(v.durata)}</small></span></button>
              <button onClick={() => (v.bloccata !== undefined ? toast('L\'orario è bloccato: sbloccatelo prima') : setFoglio({ k: 'sposta', voce: v.id }))}><I.move /><span>Sposta a un altro giorno<small>vedrete prima cosa cambia</small></span></button>
              <button onClick={() => proponi(conVoci(g.data, (vs) => vs.filter((x) => x.id !== v.id)), `${nome(v)} ${l ? 'è tornato nel parco' : 'tolto'}`)}><I.out /><span>Togli dal giorno<small>{l ? 'torna nel parco' : 'la voce viene cancellata'}</small></span></button>
              <button onClick={() => apriConsulente(nome(v))}><I.chat /><span>Chiedi al consulente<small>un parere o un'alternativa</small></span></button>
            </div>
            <button class="pb gh full" style="margin-top:6px" onClick={() => setFoglio(null)}>Chiudi</button>
          </Foglio>
        );
      })()}
      {foglio?.k === 'ordine' && <Foglio etichetta="Sposta nella giornata" chiudi={() => setFoglio(null)}>
        <h3>Sposta {nome(foglio.voce)}</h3>
        <div class="az">{voci.filter(v => v.id !== foglio.voce.id).map(v => <div>
          {(['prima', 'dopo'] as const).map(pos => <button onClick={() => {
            const voce = foglio.voce;
            proponi(conVoci(g.data, vs => {
              const altre = vs.filter(x => x.id !== voce.id);
              const indice = altre.findIndex(x => x.id === v.id);
              altre.splice(indice + (pos === 'dopo' ? 1 : 0), 0, { ...voce });
              return altre;
            }), `${nome(voce)} ${pos} ${nome(v)}`);
          }}><I.move /><span>{pos === 'prima' ? 'Prima di' : 'Dopo'} {nome(v)}</span></button>)}
        </div>)}</div>
      </Foglio>}
      {foglio?.k === 'luogo' && ctx.mappa[foglio.id] && <Foglio etichetta="Scheda del luogo" chiudi={() => setFoglio(null)}><SchedaLuogo ctx={ctx} l={ctx.mappa[foglio.id]} chiudi={() => setFoglio(null)} /></Foglio>}
      {foglio?.k === 'sposta' && voceF && (
        <Foglio etichetta="Sposta" chiudi={() => setFoglio(null)}>
          <h3>Sposta {nome(voceF)}</h3><div class="mu" style="font-size:14px">Scegliete il giorno. Quelli in cui è chiuso sono spenti.</div>
          <div class="dsel">{giorni.filter((x) => x.data !== g.data).map((x) => {
            const l = voceF.luogoId ? ctx.mappa[voceF.luogoId] : undefined;
            const ch = !!l && orariDel(l, giornoSettimana(x.data))?.length === 0;
            const m = ctx.meteo?.giorni.find((y) => y.data === x.data);
            return <button disabled={ch} onClick={() => sposta(voceF, x.data)}><span class="num">{breve(x.data)}</span><small>{ch ? 'chiuso' : m ? METEO[m.sintesi] : ' '}</small></button>;
          })}</div>
          <button class="pb gh full" style="margin-top:10px" onClick={() => setFoglio(null)}>Annulla</button>
        </Foglio>
      )}
      {foglio?.k === 'durata' && voceF && (
        <Foglio etichetta="Durata" chiudi={() => setFoglio(null)}>
          <h3>Quanto tempo a {nome(voceF)}?</h3><div class="mu" style="font-size:14px">Ora è {durataTesto(voceF.durata)}. Il resto del giorno si adatta.</div>
          <div class="durs">{[30, 45, 60, 90, 120, 150, 180, 240].filter((m) => Math.abs(m - voceF.durata) <= 120).map((m) => <button class={m === voceF.durata ? 'on' : ''} onClick={() => m !== voceF.durata && proponi(conVoci(g.data, (vs) => vs.map((x) => (x.id === voceF.id ? { ...x, durata: m } : x))), `Durata di ${nome(voceF)}: ${durataTesto(m)}`)}>{durataTesto(m)}</button>)}</div>
          <button class="pb gh full" style="margin-top:14px" onClick={() => setFoglio(null)}>Annulla</button>
        </Foglio>
      )}
      {foglio?.k === 'scopri' && <Foglio etichetta="Trova un’alternativa" chiudi={() => { gpsTurno.current++; setFoglio(null); }}>
        <AlternativeNelGiorno ctx={ctx} g={g} oggi={oggi} contesto={ctx.contesto(g.data, perc)} voce={foglio.voce} q={foglio.q}
          gpsStato={gpsStato} localizza={localizza} torna={() => apriConsulente(foglio.voce ? nome(voci.find(v => v.id === foglio.voce)!) : '')}
          scegli={(a) => proponi(a.giorni, `Alternativa scelta: ${a.l.nome}`, 'consulente', a.l, undefined, Date.now())} />
      </Foglio>}
      {foglio?.k === 'alternative' && (
        <Foglio etichetta="Alternative" chiudi={() => setFoglio(null)}>
          <h3>{voceF ? `Alternative a ${nome(voceF)}` : 'Luoghi fuori dall’itinerario'}</h3>
          <button class="pb as full" onClick={() => setFoglio({ k: 'scopri', voce: voceF?.id })}>Trova alternative nuove</button>
          <p class="pnota">Scegli un luogo per vedere cosa cambierebbe. Non salvi nulla finché non confermi.</p>
          <div class="az">{alternativeGiorno(fuori, ctx, g, voceF).map(({ l, incompatibile, nota }) =>
            <button type="button" disabled={incompatibile} onClick={() => {
              const entrata = { id: nuovoId(), luogoId: l.id, durata: l.durata, ...(l.fisso ? { bloccata: l.fisso.ora } : {}), ...(voceF?.sera ? { sera: true } : {}) };
              proponi(conVoci(g.data, (vs) => {
                if (voceF) return vs.map((v) => v.id === voceF.id ? entrata : v);
                if (g.cambiSulPosto?.length) {
                  const riparti = g.cambiSulPosto.at(-1)!.ora;
                  const indice = vs.findIndex((v) => v.bloccata === undefined || v.bloccata + v.durata > riparti);
                  vs.splice(indice < 0 ? vs.length : indice, 0, entrata); return vs;
                }
                return [...vs.filter((v) => !v.sera), entrata, ...vs.filter((v) => v.sera)];
              }), voceF ? `${l.nome} al posto di ${nome(voceF)}` : `${l.nome} aggiunto a ${nomeGiorno(g.data)}`, 'voi', l);
            }}><span>{l.nome}<small>{nota}</small></span></button>)}</div>
          {!fuori.length && <p class="mu">Non ci sono ancora luoghi fuori dal piano. Cerca altri luoghi in Raccogli oppure prepara una variante in Proponi.</p>}
          <button class="pb ln full" onClick={() => setFoglio({ k: 'idea' })}>Valuta una nuova idea</button>
          <div class="row"><a class="pb ln" href="#/prepara/raccogli">Trova altri luoghi</a><a class="pb ln" href="#/prepara/proponi">Tutte le alternative</a></div>
        </Foglio>
      )}
      {foglio?.k === 'idea' && (
        <Foglio etichetta="Valuta una nuova idea" chiudi={() => { ti.chiudi(); setFoglio(null); }}>
          <h3>Valuta una nuova idea</h3>
          <p class="pnota">Scrivi anche un’idea vaga. Il Consulente la confronta con le tappe già previste; salvare l’idea non cambia l’itinerario.</p>
          {!ti.corrente?.turno && <form onSubmit={(e) => { e.preventDefault(); if (idea.trim() && !simulatoAttivo(ctx.imp)) ti.invia(idea.trim()); }}>
            <textarea class="inp" aria-label="Nuova idea" maxLength={400} rows={3} value={idea} placeholder="Es. un giro in battello al tramonto, se non toglie tempo a Buda" onInput={(e) => { setIdea((e.target as HTMLTextAreaElement).value); setIdeaStato(''); }} />
            <div class="row">
              <button class="pb as" disabled={!idea.trim() || simulatoAttivo(ctx.imp) || (!!ti.corrente && !ti.corrente.turno && !ti.corrente.err)}>Valuta con l’IA</button>
              <button type="button" class="pb ln" disabled={!idea.trim() || ideaStato === 'Salvo…'} onClick={conservaIdea}>Tieni da parte</button>
            </div>
          </form>}
          {ti.corrente?.turno && <div class="row"><button type="button" class="pb ln" onClick={() => ti.chiudi()}>Modifica l’idea</button><button type="button" class="pb ln" disabled={ideaStato === 'Salvo…'} onClick={conservaIdea}>Tieni da parte</button></div>}
          {simulatoAttivo(ctx.imp) && <p class="pnota">Per una valutazione con fonti, attiva Claude vero in <a href="#/impostazioni">Impostazioni</a>. Puoi già salvare l’idea.</p>}
          {ideaStato && <p role="status" class="pnota">{ideaStato}</p>}
          {ti.corrente && <VistaTurno mostraBarra={!!ti.corrente.turno} ruolo="consulente" t={ti} segnaposto="Chiedi un confronto più preciso…" />}
          {ti.corrente?.turno && <p class="pnota">Se vuoi aggiungere un luogo reale al parco, cercalo per nome in <a href="#/prepara/raccogli">Raccogli</a>. Poi lo trovi tra le alternative del giorno.</p>}
          {ctx.idee.length > 0 && <p class="pnota"><a href="#/prepara/raccogli">Rivedi le idee salvate in Raccogli</a></p>}
        </Foglio>
      )}
      {foglio?.k === 'aggiungi' && (
        <Foglio etichetta="Aggiungi" chiudi={() => setFoglio(null)}>
          <h3>Aggiungi a {breve(g.data)}</h3>
          <div class="sec-t" style="margin-top:12px"><h3 style="font-size:16px">Una voce vostra</h3></div>
          <form style="display:grid;gap:8px" onSubmit={(e) => { e.preventDefault(); const t = libera.testo.trim(); if (!t) return; setLibera({ testo: '', durata: 60 }); proponi(conVoci(g.data, (vs) => [...vs, { id: nuovoId(), testo: t.replace(/^./, (c) => c.toUpperCase()), durata: libera.durata }]), `«${t}» aggiunto`); }}>
            <input class="inp" style="margin:0" aria-label="Cosa" placeholder="Es. pausa in alloggio, shopping in Váci utca" value={libera.testo} onInput={(e) => setLibera({ ...libera, testo: (e.target as HTMLInputElement).value })} />
            <div class="durs" style="margin:0">{[30, 60, 90, 120].map((m) => <button type="button" class={libera.durata === m ? 'on' : ''} onClick={() => setLibera({ ...libera, durata: m })}>{durataTesto(m)}</button>)}</div>
            <button class="pb tx full" type="submit" disabled={!libera.testo.trim()}>Aggiungi la voce</button>
          </form>
          <div class="sec-t" style="margin-top:20px"><h3 style="font-size:16px">Dal parco</h3><span class="lbl">{fuori.length}</span></div>
          <div class="az" style="margin-top:0">{fuori.length ? fuori.map((l) => {
            const ch = orariDel(l, giornoSettimana(g.data))?.length === 0;
            return <button disabled={ch} onClick={() => proponi(conVoci(g.data, (vs) => [...vs.filter((z) => !z.sera), { id: nuovoId(), luogoId: l.id, durata: l.durata, ...(l.fisso?.data === g.data ? { bloccata: l.fisso.ora } : {}) }, ...vs.filter((z) => z.sera)]), `${l.nome} aggiunto a ${nomeGiorno(g.data)}`)}>
              <span class="mn"><Foto nome={l.nome} fotoId={l.foto?.id} /></span><span>{l.nome}<small>{ch ? 'chiuso oggi' : `${l.zona ?? NOMI_TIPO[l.tipo]} · ${durataTesto(l.durata)}${l.allAperto && meteo?.pioggia.length ? ' · all\'aperto, oggi piove' : ''}`}</small></span></button>;
          }) : <p class="mu">Tutti i luoghi del parco sono nel piano.</p>}</div>
          <button class="pb gh full" style="margin-top:6px" onClick={() => setFoglio(null)}>Chiudi</button>
        </Foglio>
      )}
      {foglio?.k === 'scelta-fatta' && <Foglio etichetta="Tappa salvata" chiudi={() => setFoglio(null)}><h3>{foglio.l.nome} nel piano</h3>
        <div class="row"><a class="pb as" href={cercaDestinazione(g.data, foglio.l.id)}>Indicazioni per {foglio.l.nome}</a><a class="pb ln" href="#/adesso">Vedi in Adesso</a></div>
      </Foglio>}
      {foglio?.k === 'cambia' && <Foglio etichetta="Cosa cambia" chiudi={() => setFoglio(null)}><CosaCambia c={foglio.c} ctx={ctx} conferma={applica} annulla={() => setFoglio(null)} inCorso={salvando} /></Foglio>}
      {foglio?.k === 'conv' && <Foglio etichetta="Risposta del Consulente" chiudi={() => setFoglio(null)}><Conv q={foglio.q} r={foglio.r} chiudi={() => setFoglio(null)} azione={foglio.azione} /></Foglio>}
      {(foglio?.k === 'piedi' || foglio?.k === 'corse') && gps && foglio.da === gps.punto && <Foglio etichetta="Indicazioni dalla posizione attuale" chiudi={() => setFoglio(null)}>
        <h3>{foglio.aNome}</h3><p class="pnota">Per il tragitto reale apri Moovit: l’app sceglie la partenza con i suoi permessi.</p>
        {indicazioniMoovit(ctx.dest.id, foglio.a, foglio.aNome) && <div class="row"><a class="pb as" href={indicazioniMoovit(ctx.dest.id, foglio.a, foglio.aNome)}>Indicazioni con Moovit</a><a class="pb ln" href={MOOVIT_BUDAPEST} target="_blank" rel="noopener">Moovit sul web</a></div>}
      </Foglio>}
      {foglio?.k === 'piedi' && (!gps || foglio.da !== gps.punto) && <Foglio etichetta="Percorso a piedi" chiudi={() => setFoglio(null)}><IndicazioniPiedi chiave={ctx.imp.chiaveGoogle} da={foglio.da} a={foglio.a} daNome={foglio.daNome} aNome={foglio.aNome} /></Foglio>}
      {foglio?.k === 'corse' && (!gps || foglio.da !== gps.punto) && <Foglio etichetta="Corse dei mezzi" chiudi={() => setFoglio(null)}><SoluzioniMezzi chiave={ctx.imp.chiaveGoogle} da={foglio.da} a={foglio.a} daNome={foglio.daNome} aNome={foglio.aNome} fuso={ctx.dest.fuso} quando={{ parti: istante(p.data, hm(foglio.ora), ctx.dest.fuso) }} citta={ctx.dest} imp={ctx.imp} /></Foglio>}
      {convT && <Foglio etichetta="Conversazione con il Consulente" chiudi={() => { tc.chiudi(); setConvT(false); }}><p class="pnota">Puoi chiedere un consiglio o proporre una modifica {contestoTappa ? `per ${contestoTappa}` : `per ${breve(g.data)}`}. Tengo conto dell’intero viaggio. Nessuna modifica al piano senza conferma.</p><button class="pb ln sm" onClick={() => { const voce = voci.find(v => nome(v) === contestoTappa)?.id; tc.chiudi(); setConvT(false); setFoglio({ k: 'scopri', voce }); }}>Trova alternative nuove</button><VistaTurno ruolo="consulente" t={tc} invia={chiedi} anteprima={(ops, q) => anteprimaPiano(ctx, ops, q, g.data)} onCriterio={(c) => annotaCriterio(ctx, c)} /></Foglio>}
    </>
  );
}

// ---------- mappa intera ----------

export function MappaIntera(p: { ctx: CtxPrepara; sel: string }) {
  const { ctx } = p;
  const piano = ctx.bozza?.piano ?? ctx.piano;
  const [pin, setPin] = useState<{ l?: Luogo; titolo: string; sopra: string; sotto: string } | null>(null);
  useEffect(() => setPin(null), [p.sel]);
  const giorni = piano?.giorni ?? [];
  const sel = giorni.findIndex((g) => g.data === p.sel);
  // gli stessi percorsi di Google dell'anteprima: senza, la mappa grande tirava linee dritte
  const { mappa: perc } = usePercorsi(ctx, sel >= 0 ? [giorni[sel]] : []);
  const punti: Segnaposto[] = [{ ...ctx.alloggio, testo: 'Alloggio', casa: true, onTocca: () => setPin({ titolo: 'Alloggio', sopra: 'Alloggio', sotto: 'Ogni giorno parte e finisce qui' }) }];
  const tratti: Tratto[] = [];
  giorni.forEach((g, i) => {
    if (sel >= 0 && i !== sel) return;
    const calc = calcolaGiorno(g.voci, ctx.contesto(g.data, perc));
    let n = 0;
    for (const r of calc.righe) {
      if (r.t === 'voce' && r.luogo) { n++; const l = r.luogo, ora = r.ora; punti.push({ lat: l.lat, lng: l.lng, testo: String(sel >= 0 ? n : i + 1), titolo: l.nome, colore: colore(i), onTocca: () => setPin({ l, titolo: l.nome, sopra: `${breve(g.data)} · ${hm(ora)}`, sotto: `${l.zona ?? NOMI_TIPO[l.tipo]} · ${durataTesto(l.durata)}` }) }); }
      if (sel >= 0 && r.t === 'spost') tratti.push({ da: [r.da.lat, r.da.lng], a: [r.a.lat, r.a.lng], modo: r.s.modo, poly: r.s.poly, colore: coloreCss(i) });
    }
  });
  const indietro = () => { if (history.length > 1) history.back(); else location.hash = sel >= 0 ? `#/prepara/giorno/${p.sel}` : '#/prepara/proponi'; };
  return (
    <div class="mf">
      <Mappa punti={punti} tratti={tratti} interattiva altezza="100%" etichetta={sel >= 0 ? `Mappa di ${nomeGiorno(p.sel)}` : 'Mappa di tutti i giorni'} />
      <div class="bar">
        <button class="ib" onClick={indietro} aria-label="Chiudi la mappa"><I.x /></button>
        <nav class="fil" aria-label="Quale giorno">
          <a href="#/prepara/mappa/tutti" aria-current={sel < 0 ? 'true' : undefined}>Tutti</a>
          {giorni.map((g, i) => g.voci.some((v) => v.luogoId) && <a href={`#/prepara/mappa/${g.data}`} aria-current={i === sel ? 'true' : undefined}><i style={{ background: colore(i) }} />{breve(g.data)}</a>)}
        </nav>
      </div>
      {sel >= 0 && <div class="lg2"><span><i style={{ borderTop: `3px dotted ${colore(sel)}` }} />a piedi</span><span><i style={{ borderTop: `5px solid ${colore(sel)}` }} />con i mezzi</span><span class="mu">{tratti.some((t) => !t.poly) ? 'tracciato indicativo' : 'percorsi Google'}</span></div>}
      {pin && <div class="pin">{pin.l ? <Foto nome={pin.l.nome} fotoId={pin.l.foto?.id} /> : <div class="ph" style="background:var(--sf);color:var(--tx)"><I.ca /></div>}<div style="flex:1"><div class="lbl">{pin.sopra}</div><div style="font-weight:700;font-size:17px">{pin.titolo}</div><div class="mu" style="font-size:13px">{pin.sotto}</div></div></div>}
    </div>
  );
}
