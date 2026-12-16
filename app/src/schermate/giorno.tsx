// Proponi (un giorno per copertina) e Rivedi (il giorno come catena alloggio → alloggio), più la mappa intera.
// Dal markup del prototipo approvato. Ogni modifica passa da "cosa cambia" e si conferma: il piano non cambia mai da solo.
import { useEffect, useState } from 'preact/hooks';
import { Mappa, type Segnaposto, type Tratto } from '../ui/mappa';
import { calcolaGiorno, cosaCambia, controllaPiano, hm, durataTesto, nomeVoce, NOMI_GIORNO, giornoSettimana, orariDel, type Piano, type Giorno, type Voce, type Calcolo, type PercorsiNoti, type Riga, type Cambio, type Luogo } from '../motore/piano';
import { nomeGiorno } from '../motore/osservazioni';
import { catena } from '../motore/catena';
import { oraIn } from '../motore/date';
import { salvaPiano, salvaLuogo, memorizza } from '../dati/db';
import { percorsi as chiediPercorsi, chiavePercorso, ErroreGoogle } from '../servizi/google';
import { istante } from '../motore/date';
import { SoluzioniMezzi, IndicazioniPiedi } from '../ui/mezzi-pigro';
import { useTurno, VistaTurno, anteprimaPiano, annotaCriterio, contestoConsulente } from '../ui/turno';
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
  const firma = JSON.stringify([giorni, ctx.alloggio, ctx.mappa, ctx.piano?.criteri, ctx.finestre]);
  useEffect(() => {
    let vivo = true;
    (async () => {
      const coppie: { data: string; a: { lat: number; lng: number }; b: { lat: number; lng: number }; quando: Date }[] = [];
      for (const g of giorni) {
        const c = calcolaGiorno(g.voci, ctx.contesto(g.data));
        for (const r of c.righe) if (r.t === 'spost') coppie.push({ data: g.data, a: r.da, b: r.a, quando: istante(g.data, hm(r.ora), ctx.dest.fuso) });
      }
      const m = new Map<string, PercorsiNoti>();
      if (vivo) setMappa(new Map(m));
      const g = ctx.imp.chiaveGoogle;
      const mancano = coppie.filter((x) => !m.has(chiavePercorso(x.a, x.b)));
      if (!g || !mancano.length || !navigator.onLine) return;
      setStato(`Calcolo ${mancano.length} percorsi con Google…`);
      try {
        for (const x of mancano) {
          if (!vivo) return;
          const giorno = giorni.find(z => z.data === x.data)!;
          const aggiornato = calcolaGiorno(giorno.voci, ctx.contesto(x.data, m));
          const tratto = aggiornato.righe.find(r => r.t === 'spost' && chiavePercorso(r.da, r.a) === chiavePercorso(x.a, x.b));
          const quando = tratto ? istante(x.data, hm(tratto.ora), ctx.dest.fuso) : x.quando;
          m.set(`${x.data}:${chiavePercorso(x.a, x.b)}`, await chiediPercorsi(g, x.a, x.b, quando));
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
  const { mappa } = usePercorsi(ctx, mostrata?.giorni ?? []);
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
  const cambio = bozza && piano ? cosaCambia(piano.giorni, bozza.piano.giorni, (d) => ctx.contesto(d, mappa, piano), (d) => ctx.contesto(d, mappa, bozza.piano), { prima: piano.confermati, dopo: [] }) : null;
  async function usa() {
    if (!bozza) return;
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
        {cambio && <div style="margin-top:16px"><CosaCambia c={cambio} ctx={ctx} conferma={usa} annulla={tieni} inCorso={salvo} testoConferma="Usa questa proposta" testoAnnulla="Tieni il piano" /></div>}
        <div class="covs">
          {mostrata.giorni.map((g, i) => <Copertina ctx={ctx} g={g} i={i} calc={calcoli[i]} stato={bozza ? 'proposta' : conf.includes(g.data) ? 'confermato' : 'proposta'} href={bozza ? undefined : `#/prepara/giorno/${g.data}`} />)}
        </div>
        {note.length > 0 && !tutti && <div class="prc"><Firma t="Come ho deciso" /><ul class="note">{note.map((x) => <li>{x}</li>)}</ul></div>}
        {daPren.length > 0 && <><div class="sec-t"><h3>Da prenotare</h3></div><div class="trov">{daPren.map((l) => <div class="tr"><span class="k prenotare">DA FARE</span><div><b>{l.nome}</b>{l.nota}</div></div>)}</div></>}
        {fuori.length > 0 && <><div class="sec-t"><h3>Parco delle alternative</h3><span class="lbl">{fuori.length}</span></div>
          <div class="az">{fuori.map((l) => <button onClick={() => setFoglio({ k: 'luogo', id: l.id })}><span class="mn"><Foto nome={l