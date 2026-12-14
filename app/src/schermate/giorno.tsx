// Proponi (un giorno per copertina) e Rivedi (il giorno come catena completa, con modifiche libere).
import { claudeDisponibile } from '../ai/simulato';
// Ogni modifica passa da "cosa cambia" e si conferma: il piano non cambia mai da solo.
import { useEffect, useState } from 'preact/hooks';
import { Assistente } from '../ui/componenti';
import { Mappa, type Segnaposto, type Tratto } from '../ui/mappa';
import { Mezzi } from '../ui/icone';
import { calcolaGiorno, cosaCambia, controllaPiano, hm, durataTesto, nomeVoce, NOMI_GIORNO, giornoSettimana, type Piano, type Giorno, type Voce, type Calcolo, type PercorsiNoti, type Riga, type Cambio } from '../motore/piano';
import { salvaPiano, memorizza, ricorda } from '../dati/db';
import { percorsi as chiediPercorsi, chiavePercorso, ErroreGoogle } from '../servizi/google';
import { istante } from '../motore/date';
import { rivedi, type Revisione } from '../ai/consulente';
import { ErroreAI } from '../ai/claude';
import { useFoto, NOMI_TIPO, StrisciaMeteo, type CtxPrepara } from './prepara';

const nuovoId = () => Math.random().toString(36).slice(2, 10);
const colore = (i: number) => `var(--g${(i % 6) + 1})`;
const dataLunga = (d: string) => `${NOMI_GIORNO[giornoSettimana(d)]} ${Number(d.slice(8))} ${new Intl.DateTimeFormat('it-IT', { month: 'long' }).format(new Date(d + 'T12:00:00Z'))}`;

// ---------- percorsi veri, quando c'è la chiave di Google ----------

function usePercorsi(ctx: CtxPrepara, giorni: Giorno[]): { mappa: Map<string, PercorsiNoti>; stato: string | null } {
  const [mappa, setMappa] = useState(new Map<string, PercorsiNoti>());
  const [stato, setStato] = useState<string | null>(null);
  const firma = JSON.stringify(giorni.map((g) => g.voci.map((v) => v.luogoId ?? '')));
  useEffect(() => {
    let vivo = true;
    (async () => {
      const coppie: { a: { lat: number; lng: number }; b: { lat: number; lng: number }; quando: Date }[] = [];
      for (const g of giorni) {
        const c = calcolaGiorno(g.voci, ctx.contesto(g.data));
        for (const r of c.righe) if (r.t === 'spost') coppie.push({ a: r.da, b: r.a, quando: istante(g.data, hm(r.ora), ctx.dest.fuso) });
      }
      const m = new Map<string, PercorsiNoti>();
      for (const x of coppie) { const k = chiavePercorso(x.a, x.b); const r = await ricorda<PercorsiNoti>(k); if (r) m.set(k, r.valore); }
      if (vivo) setMappa(new Map(m));
      const g = ctx.imp.chiaveGoogle;
      const mancano = coppie.filter((x) => !m.has(chiavePercorso(x.a, x.b)));
      if (!g || !mancano.length || !navigator.onLine) return;
      setStato(`Calcolo ${mancano.length} percorsi con Google…`);
      try {
        for (const x of mancano) { if (!vivo) return; m.set(chiavePercorso(x.a, x.b), await chiediPercorsi(g, x.a, x.b, x.quando)); }
        if (vivo) { setMappa(new Map(m)); setStato(null); }
      } catch (e) { if (vivo) setStato(e instanceof ErroreGoogle ? `Percorsi: ${e.message} Uso le stime.` : 'Percorsi non disponibili: uso le stime.'); }
    })();
    return () => { vivo = false; };
  }, [firma, ctx.imp.chiaveGoogle]);
  return { mappa, stato };
}

// ---------- copertina del giorno ----------

function Copertina(p: { ctx: CtxPrepara; g: Giorno; i: number; calc: Calcolo; confermato?: boolean; href?: string }) {
  const prima = p.g.voci.map((v) => (v.luogoId ? p.ctx.mappa[v.luogoId] : undefined)).find((l) => l?.foto);
  const url = useFoto(prima?.foto?.id);
  const m = p.ctx.meteo?.giorni.find((x) => x.data === p.g.data);
  const gravi = p.calc.avvisi.filter((a) => a.grave).length;
  const luoghi = p.g.voci.filter((v) => v.luogoId).length;
  const Tag = p.href ? 'a' : 'div';
  return (
    <Tag class="cover" href={p.href} style={{ '--gc': colore(p.i) }}>
      {url ? <img src={url} alt="" /> : <div class="cover-fondo" />}
      <div class="sh" /><div class="band" />
      <div class="mt">
        {m && <span>{m.min}°/{m.max}° {m.sintesi}</span>}
        {p.confermato && <span>✓ confermato</span>}
        {gravi > 0 && <span class="att">{gravi} da sistemare</span>}
      </div>
      <div class="tx">
        <div class="dd"><b class="num">{Number(p.g.data.slice(8))}</b><span>{NOMI_GIORNO[giornoSettimana(p.g.data)]}</span></div>
        <div class="tt">{p.g.titolo}</div>
        <div class="sub">{luoghi ? `${luoghi} ${luoghi === 1 ? 'luogo' : 'luoghi'}` : 'giornata libera'}{p.calc.rientro !== null ? ` · rientro alle ${hm(p.calc.rientro)}` : ''}</div>
      </div>
    </Tag>
  );
}

// ---------- cosa cambia ----------

export function CosaCambia(p: { c: Cambio; titolo?: string; conferma: () => void; annulla: () => void; inCorso?: boolean; testoConferma?: string }) {
  const n = p.c.righe.length;
  return (
    <div class="card cambia" role="region" aria-label="Cosa cambia">
      <div class="t1">{p.titolo ?? 'Cosa cambia'}</div>
      {n === 0 && <p class="t2">Nessun orario e nessuna voce cambiano.</p>}
      {p.c.righe.map((r) => (
        <div class="cr">
          <span class="g">{r.data ? `${NOMI_GIORNO[giornoSettimana(r.data)].slice(0, 3)} ${Number(r.data.slice(8))}` : 'Tutti'}</span>
          <span class="cresce">{r.nome}{r.testo && <span class="t2" style="display:block">{r.testo}</span>}</span>
          {r.tipo === 'tolta' ? <span class="via">tolto</span>
            : r.tipo === 'aggiunta' ? <span class="add">+ {hm(r.dopo!)}</span>
            : (r.tipo === 'ora' || r.tipo === 'rientro') && r.prima !== undefined && r.dopo !== undefined ? <span class="num"><s>{hm(r.prima)}</s> → <b>{hm(r.dopo)}</b></span>
            : null}
        </div>
      ))}
      {p.c.nuoviAvvisi.map((a) => <div class={`avviso ${a.grave ? 'grave' : ''}`}><i />{a.testo}</div>)}
      {p.c.avvisiRisolti.map((a) => <div class="esito ok"><i />Risolto: {a.testo}</div>)}
      <div class="riga" style="margin-top:14px">
        <button class="btn sec" style="width:auto" onClick={p.annulla}>Lascia com'era</button>
        <button class="btn pri cresce" disabled={p.inCorso} onClick={p.conferma}>{p.testoConferma ?? 'Conferma'}</button>
      </div>
    </div>
  );
}

// ---------- 3. Proponi ----------

export function Proponi(p: { ctx: CtxPrepara; rivedi?: boolean }) {
  const { ctx } = p;
  const bozza = ctx.bozza;
  const [salvo, setSalvo] = useState(false);
  const mostrata = !p.rivedi && bozza ? bozza.piano : ctx.piano;
  const { mappa } = usePercorsi(ctx, mostrata?.giorni ?? []);
  if (!mostrata) {
    return (
      <>
        <div class="stato"><h2>Proponi</h2><p>Un giorno per copertina, con tutti gli spostamenti.</p></div>
        <Assistente tipo="consulente" ruolo="propone l'itinerario">Prima rispondete alle domande in Chiarisci: poi preparo la proposta.</Assistente>
        <div class="fondo"><a class="btn pri" href="#/prepara/chiarisci" style="text-decoration:none">Vai a Chiarisci</a></div>
      </>
    );
  }
  const calcoli = mostrata.giorni.map((g) => calcolaGiorno(g.voci, ctx.contesto(g.data, mappa, mostrata)));
  const inBozza = !p.rivedi && !!bozza;
  const cambio = inBozza && ctx.piano ? cosaCambia(ctx.piano.giorni, bozza!.piano.giorni, (d) => ctx.contesto(d, mappa, ctx.piano), (d) => ctx.contesto(d, mappa, bozza!.piano), { prima: ctx.piano.confermati, dopo: [] }) : null;
  async function usa() {
    setSalvo(true);
    try {
      await salvaPiano(bozza!.piano, { testo: ctx.piano ? 'Nuova proposta del Consulente al posto del piano precedente' : 'Primo piano dalla proposta del Consulente', da: 'consulente' });
      await memorizza('bozza', null);
      await ctx.ricarica();
      location.hash = '#/prepara/rivedi';
    } finally { setSalvo(false); }
  }
  const gravi = calcoli.reduce((n, c) => n + c.avvisi.filter((a) => a.grave).length, 0);
  const confermati = ctx.piano?.confermati ?? [];
  return (
    <>
      <div class="stato"><h2>{inBozza ? 'La proposta' : 'Il piano'}</h2><p>{inBozza ? 'Guardatela con calma: diventa il vostro piano solo se la usate.' : `${confermati.length} giorni su ${mostrata.giorni.length} confermati. Toccate un giorno per rivederlo.`}</p></div>
      {inBozza && (
        <Assistente tipo="consulente" ruolo="ha preparato la proposta">
          {bozza!.piano.note.length ? <ul class="note">{bozza!.piano.note.map((n) => <li>{n}</li>)}</ul> : 'Ecco come metterei i giorni.'}
          {bozza!.scartateDalCodice.length > 0 && <p class="nota">L'app ha tolto alcune voci che non rispettavano le regole: {bozza!.scartateDalCodice.join(' ')}</p>}
        </Assistente>
      )}
      {gravi > 0 && <div class="avviso grave" style="margin-top:12px"><i />{gravi === 1 ? 'Un punto da sistemare' : `${gravi} punti da sistemare`}: li trovate nei giorni segnati.</div>}
      <div class="covers">
        {mostrata.giorni.map((g, i) => <Copertina ctx={ctx} g={g} i={i} calc={calcoli[i]} confermato={!inBozza && confermati.includes(g.data)} href={inBozza ? undefined : `#/prepara/giorno/${g.data}`} />)}
      </div>
      {inBozza && bozza!.fuori.length > 0 && (
        <>
          <div class="etq">Restano nel parco</div>
          <div class="card">{bozza!.fuori.map((f) => <div class="prossimo"><span class="cresce"><b>{ctx.mappa[f.luogoId]?.nome}</b><br /><span class="mu">{f.motivo}</span></span></div>)}</div>
        </>
      )}
      {!inBozza && <StrisciaMeteo ctx={ctx} />}
      {inBozza && (cambio ? (
        <div style="margin-top:16px"><CosaCambia c={cambio} titolo="Cosa cambia rispetto al piano attuale" conferma={usa} annulla={async () => { await memorizza('bozza', null); await ctx.ricarica(); location.hash = '#/prepara/rivedi'; }} inCorso={salvo} testoConferma="Usa questa proposta" /></div>
      ) : (
        <div class="fondo"><div class="riga">
          <a class="btn sec" style="width:auto;text-decoration:none" href="#/prepara/capito">Cambia risposte</a>
          <button class="btn pri cresce" disabled={salvo} onClick={usa}>Usa questo piano</button>
        </div></div>
      ))}
    </>
  );
}

// ---------- 4. Rivedi: il giorno ----------

type Azione = { tipo: 'menu'; voce: string } | { tipo: 'sposta'; voce: string } | { tipo: 'aggiungi' } | null;

function RigaPiano(p: { r: Riga; ctx: CtxPrepara; colore: string; avvisi: string[]; onMenu?: () => void; aperta?: boolean }) {
  const r = p.r;
  if (r.t === 'casa') return <div class="rp casa"><span class="ora num">{hm(r.ora)}</span><span class="pt"><Mezzi.alloggio /></span><span class="cresce t1">{r.testo}</span></div>;
  if (r.t === 'spost') {
    const s = r.s;
    return (
      <div class="rp spost">
        <span class="ora num mu">{hm(r.ora)}</span><span class="pt linea" style={{ borderColor: p.colore }} />
        <span class="cresce t2">
          {s.modo === 'piedi' ? `${s.minuti} min a piedi` : `${s.minuti} min con i mezzi`}
          {s.linee?.map((l) => <span class="linea-tag" style={{ background: l.colore ?? 'var(--sf2)', color: l.testo ?? (l.colore ? '#fff' : 'inherit') }}>{l.nome}</span>)}
          {s.linee?.at(-1)?.fermata ? ` fino a ${s.linee.at(-1)!.fermata}` : ''}
          <span class="fonte-sp">{s.fonte === 'google' ? 'Google' : 'stima'}</span>
        </span>
      </div>
    );
  }
  if (r.t === 'pasto') return <div class="rp pasto"><span class="ora num">{hm(r.ora)}</span><span class="pt">•</span><span class="cresce"><span class="t1">{r.tipo === 'pranzo' ? 'Pranzo' : 'Cena'}</span><span class="t2" style="display:block">{r.veloce ? 'poco tempo: qualcosa al volo' : 'si sceglie con Cerca, anche sul posto'} · {durataTesto(r.fine - r.ora)}</span></span></div>;
  if (r.t === 'libero') return <div class="rp libero"><span class="ora num mu">{hm(r.ora)}</span><span class="pt" /><span class="cresce t2">Tempo libero · {durataTesto(r.minuti)}</span></div>;
  const l = r.luogo;
  return (
    <div class={`rp voce ${p.aperta ? 'aperta' : ''}`}>
      <span class="ora num">{hm(r.ora)}</span>
      <span class="pt n" style={{ background: p.colore }}>{l ? r.n : '·'}</span>
      <button class="cresce corpo" onClick={p.onMenu} aria-expanded={p.aperta} aria-label={`${nomeVoce(r.voce, p.ctx.mappa)}, alle ${hm(r.ora)}: modifica`}>
        <span class="t1">{nomeVoce(r.voce, p.ctx.mappa)}{r.voce.bloccata !== undefined ? ' · orario fisso' : ''}</span>
        <span class="t2" style="display:block">{l ? NOMI_TIPO[l.tipo] : 'voce libera'} · {durataTesto(r.voce.durata)} · fino alle {hm(r.fine)}</span>
        {p.avvisi.map((a) => <span class="avviso grave" style="display:flex"><i />{a}</span>)}
      </button>
    </div>
  );
}

export function GiornoPiano(p: { ctx: CtxPrepara; data: string; mappaIntera: boolean }) {
  const { ctx } = p;
  const piano = ctx.piano;
  const [azione, setAzione] = useState<Azione>(null);
  const [proposta, setProposta] = useState<{ nuovo: Piano; c: Cambio; testo: string; da: 'voi' | 'consulente'; spiegazione?: string } | null>(null);
  const [richiesta, setRichiesta] = useState('');
  const [consulente, setConsulente] = useState<{ inCorso: boolean; errore?: string; risposta?: Revisione } | null>(null);
  const [libera, setLibera] = useState({ testo: '', durata: 60 });
  const [ora, setOra] = useState('');
  const [salvando, setSalvando] = useState(false);
  const giorni = piano?.giorni ?? [];
  const { mappa: perc, stato } = usePercorsi(ctx, giorni);
  useEffect(() => { setAzione(null); setProposta(null); setConsulente(null); }, [p.data]);
  if (!piano) { location.replace('#/prepara/proponi'); return null; }
  const i = giorni.findIndex((g) => g.data === p.data);
  const g = giorni[i];
  if (!g) { location.replace('#/prepara/rivedi'); return null; }
  const col = colore(i);
  const calc = calcolaGiorno(g.voci, ctx.contesto(g.data, perc));
  const conf = piano.confermati.includes(g.data);
  const inPiano = new Set(giorni.flatMap((x) => x.voci.map((v) => v.luogoId)).filter(Boolean));
  const fuori = ctx.luoghi.filter((l) => l.stato === 'parco' && !inPiano.has(l.id));
  const avvisiVoce = (id: string) => calc.avvisi.filter((a) => a.voceId === id && a.grave).map((a) => a.testo);

  // ogni azione costruisce un piano nuovo e mostra cosa cambia; niente si salva prima della conferma
  function proponi(nuoviGiorni: Giorno[], testo: string, da: 'voi' | 'consulente' = 'voi', spiegazione?: string) {
    const nuovo: Piano = { ...piano!, giorni: nuoviGiorni, confermati: piano!.confermati.filter((d) => JSON.stringify(nuoviGiorni.find((x) => x.data === d)?.voci) === JSON.stringify(giorni.find((x) => x.data === d)?.voci)) };
    setProposta({ nuovo, c: cosaCambia(giorni, nuoviGiorni, (d) => ctx.contesto(d, perc), undefined, { prima: piano!.confermati, dopo: nuovo.confermati }), testo, da, spiegazione });
    setAzione(null);
  }
  const conVoci = (data: string, f: (v: Voce[]) => Voce[]) => giorni.map((x) => (x.data === data ? { ...x, voci: f([...x.voci]) } : x));
  const nome = (v: Voce) => nomeVoce(v, ctx.mappa);
  async function conferma() {
    if (!proposta || salvando) return;
    // si blocca solo ciò che la modifica introduce: un problema già presente (date cambiate, luogo scartato) non deve impedire di sistemare il resto
    const giaPresenti = new Set(controllaPiano(piano!, ctx.mappa, ctx.giorni));
    const errori = controllaPiano(proposta.nuovo, ctx.mappa, ctx.giorni).filter((e) => !giaPresenti.has(e));
    if (errori.length) { setConsulente({ inCorso: false, errore: `Non posso salvarlo: ${errori.join(' ')}` }); return; }
    setSalvando(true);
    try {
      await salvaPiano(proposta.nuovo, { testo: proposta.testo, da: proposta.da });
      setProposta(null); setConsulente(null); setRichiesta('');
      await ctx.ricarica();
    } catch {
      setConsulente({ inCorso: false, errore: 'Non sono riuscito a salvare sul telefono. Riprovate.' });
    } finally { setSalvando(false); }
  }
  async function chiedi() {
    if (!claudeDisponibile(ctx.imp)) { setConsulente({ inCorso: false, errore: 'Serve la chiave di Claude: la trovate in Impostazioni.' }); return; }
    setConsulente({ inCorso: true });
    try {
      const r = await rivedi({ chiave: ctx.imp.chiave ?? '', livello: ctx.imp.livello, quadro: ctx.quadro(), piano: piano!, richiesta, giorno: g.data, giorniViaggio: ctx.giorni });
      setConsulente({ inCorso: false, risposta: r });
      if (!r.domanda && r.giorni.length && !r.errori.length) proponi(giorni.map((x) => r.giorni.find((y) => y.data === x.data) ?? x), `Richiesta: "${richiesta.trim()}"`, 'consulente', r.spiegazione);
    } catch (e) { setConsulente({ inCorso: false, errore: e instanceof ErroreAI ? e.message : 'Il Consulente non risponde. Riprovate.' }); }
  }
  async function confermaGiorno() {
    const confermati = conf ? piano!.confermati.filter((d) => d !== g.data) : [...piano!.confermati, g.data];
    await salvaPiano({ ...piano!, confermati }, { testo: `${conf ? 'Riaperto' : 'Confermato'} il giorno ${g.data}`, da: 'voi' });
    await ctx.ricarica();
  }

  const punti: Segnaposto[] = [{ ...ctx.alloggio, testo: 'Alloggio', casa: true }];
  calc.righe.forEach((r) => { if (r.t === 'voce' && r.luogo) punti.push({ lat: r.luogo.lat, lng: r.luogo.lng, testo: String(r.n), titolo: r.luogo.nome, colore: col }); });
  const tratti: Tratto[] = calc.righe.filter((r): r is Extract<Riga, { t: 'spost' }> => r.t === 'spost').map((r) => ({ da: [r.da.lat, r.da.lng], a: [r.a.lat, r.a.lng], modo: r.s.modo, poly: r.s.poly, colore: getComputedStyle(document.documentElement).getPropertyValue(`--g${(i % 6) + 1}`).trim() || '#2F62F5' }));
  const stime = calc.righe.some((r) => r.t === 'spost' && r.s.fonte === 'stima');

  if (p.mappaIntera) {
    return (
      <div class="mfull">
        <Mappa punti={punti} tratti={tratti} interattiva altezza="100%" etichetta={`Mappa del ${dataLunga(g.data)}`} />
        <div class="mfull-barra">
          <a class="tondo" href={`#/prepara/giorno/${g.data}`} aria-label="Chiudi la mappa">✕</a>
          <div class="mfull-tit"><b>{g.titolo}</b><span>{dataLunga(g.data)}</span></div>
        </div>
        <div class="leg2"><span><i style={{ borderTop: `3px dotted ${tratti[0]?.colore ?? '#888'}` }} />a piedi</span><span><i style={{ borderTop: `5px solid ${tratti[0]?.colore ?? '#888'}` }} />con i mezzi</span>{stime && <span class="mu">alcuni tratti sono indicativi</span>}</div>
      </div>
    );
  }

  return (
    <>
      <div class="giorno-testa" style={{ '--gc': col }}>
        <div class="riga">
          <a class="tondo" href="#/prepara/rivedi" aria-label="Tutti i giorni">‹</a>
          <div class="cresce">
            <div class="mu" style="font-size:13px;font-weight:600">Giorno {i + 1} di {giorni.length} · {dataLunga(g.data)}</div>
            <h2 style="font-size:26px;margin-top:2px">{g.titolo}</h2>
          </div>
        </div>
        {g.tema && <p class="t2" style="margin-top:6px">{g.tema}</p>}
        <div class="giorni-nav">
          {giorni.map((x, k) => <a href={`#/prepara/giorno/${x.data}`} aria-current={x.data === g.data ? 'page' : undefined} style={{ '--gc': colore(k) }}>{NOMI_GIORNO[giornoSettimana(x.data)].slice(0, 3)} {Number(x.data.slice(8))}{piano.confermati.includes(x.data) ? ' ✓' : ''}</a>)}
        </div>
      </div>

      <a href={`#/prepara/giorno/${g.data}/mappa`} class="mappa-link" aria-label="Apri la mappa a tutto schermo">
        <Mappa punti={punti} tratti={tratti} etichetta={`Anteprima della mappa del giorno, ${punti.length - 1} luoghi`} altezza="170px" />
        <span class="apri">Apri la mappa</span>
      </a>
      {stato && <div class="esito mu" role="status"><i />{stato}</div>}
      {ctx.alloggioStimato && <div class="avviso"><i />Manca la posizione dell'alloggio: i tempi partono dal centro. Aggiungetela in Adesso › Modifica il viaggio.</div>}

      <div class="card piano-giorno">
        {calc.righe.map((r) => (
          <>
            <RigaPiano r={r} ctx={ctx} colore={col} avvisi={r.t === 'voce' ? avvisiVoce(r.voce.id) : []} aperta={r.t === 'voce' && azione?.tipo !== 'aggiungi' && azione?.voce === r.voce.id}
              onMenu={r.t === 'voce' ? () => setAzione(azione && azione.tipo !== 'aggiungi' && azione.voce === r.voce.id ? null : { tipo: 'menu', voce: r.voce.id }) : undefined} />
            {r.t === 'voce' && azione && azione.tipo !== 'aggiungi' && azione.voce === r.voce.id && (() => {
              const v = r.voce, k = g.voci.findIndex((x) => x.id === v.id);
              if (azione.tipo === 'sposta') return (
                <div class="azioni">
                  <div class="t2" style="margin-bottom:8px">Spostare {nome(v)} a quale giorno?</div>
                  <div class="chips">{giorni.filter((x) => x.data !== g.data).map((x) => (
                    <button class="chip" onClick={() => proponi(giorni.map((y) => (y.data === g.data ? { ...y, voci: y.voci.filter((z) => z.id !== v.id) } : y.data === x.data ? { ...y, voci: [...y.voci, { ...v, bloccata: undefined }] } : y)), `Spostato ${nome(v)} da ${g.data} a ${x.data}`)}>
                      {NOMI_GIORNO[giornoSettimana(x.data)].slice(0, 3)} {Number(x.data.slice(8))}</button>
                  ))}</div>
                </div>
              );
              return (
                <div class="azioni">
                  <div class="chips">
                    <button class="chip" disabled={k === 0} onClick={() => proponi(conVoci(g.data, (vs) => { [vs[k - 1], vs[k]] = [vs[k], vs[k - 1]]; return vs; }), `Anticipato ${nome(v)} il ${g.data}`)}>↑ Prima</button>
                    <button class="chip" disabled={k === g.voci.length - 1} onClick={() => proponi(conVoci(g.data, (vs) => { [vs[k + 1], vs[k]] = [vs[k], vs[k + 1]]; return vs; }), `Posticipato ${nome(v)} il ${g.data}`)}>↓ Dopo</button>
                    <button class="chip" onClick={() => proponi(conVoci(g.data, (vs) => vs.map((x) => (x.id === v.id ? { ...x, durata: x.durata + 30 } : x))), `Più tempo per ${nome(v)} (+30 min)`)}>+30 min</button>
                    <button class="chip" disabled={v.durata <= 30} onClick={() => proponi(conVoci(g.data, (vs) => vs.map((x) => (x.id === v.id ? { ...x, durata: Math.max(15, x.durata - 30) } : x))), `Meno tempo per ${nome(v)} (−30 min)`)}>−30 min</button>
                    <button class="chip" onClick={() => setAzione({ tipo: 'sposta', voce: v.id })}>Sposta a un altro giorno</button>
                    <button class="chip" onClick={() => proponi(conVoci(g.data, (vs) => vs.filter((x) => x.id !== v.id)), `Tolto ${nome(v)} dal ${g.data}`)}>Togli</button>
                  </div>
                  <div class="riga" style="margin-top:10px">
                    <label class="nome" for={`ora-${v.id}`} style="margin:0">Orario fisso</label>
                    <input id={`ora-${v.id}`} class="campo piccolo" type="time" style="width:130px" value={ora || (v.bloccata !== undefined ? hm(v.bloccata) : '')} onInput={(e) => setOra((e.target as HTMLInputElement).value)} />
                    <button class="pic" disabled={!ora} onClick={() => { const [h, m] = ora.split(':').map(Number); setOra(''); proponi(conVoci(g.data, (vs) => vs.map((x) => (x.id === v.id ? { ...x, bloccata: h * 60 + m } : x))), `${nome(v)} fissato alle ${ora}`); }}>Fissa</button>
                    {v.bloccata !== undefined && <button class="pic" onClick={() => proponi(conVoci(g.data, (vs) => vs.map((x) => (x.id === v.id ? { ...x, bloccata: undefined } : x))), `Tolto l'orario fisso a ${nome(v)}`)}>Libera</button>}
                  </div>
                </div>
              );
            })()}
          </>
        ))}
        {g.voci.length === 0 && <p class="t2" style="padding:8px 0">Giornata libera: aggiungete qualcosa, o lasciatela così.</p>}
        <button class="pic" style="margin-top:12px" aria-expanded={azione?.tipo === 'aggiungi'} onClick={() => setAzione(azione?.tipo === 'aggiungi' ? null : { tipo: 'aggiungi' })}>+ Aggiungi</button>
        {azione?.tipo === 'aggiungi' && (
          <div class="azioni">
            {fuori.length > 0 && <><div class="t2" style="margin-bottom:6px">Dal parco</div><div class="chips">{fuori.map((l) => (
              <button class="chip" onClick={() => proponi(conVoci(g.data, (vs) => [...vs, { id: nuovoId(), luogoId: l.id, durata: l.durata }]), `Aggiunto ${l.nome} il ${g.data}`)}>+ {l.nome}</button>
            ))}</div></>}
            <div class="t2" style="margin:12px 0 6px">Una voce libera</div>
            <input class="campo piccolo" aria-label="Cosa" placeholder="Per esempio: passeggiata sul lungodanubio" value={libera.testo} onInput={(e) => setLibera({ ...libera, testo: (e.target as HTMLInputElement).value })} />
            <div class="riga" style="margin-top:8px">
              <select class="campo piccolo cresce" aria-label="Quanto tempo" value={libera.durata} onChange={(e) => setLibera({ ...libera, durata: Number((e.target as HTMLSelectElement).value) })}>{[30, 45, 60, 90, 120, 180].map((m) => <option value={m}>{durataTesto(m)}</option>)}</select>
              <button class="pic" disabled={!libera.testo.trim()} onClick={() => { proponi(conVoci(g.data, (vs) => [...vs, { id: nuovoId(), testo: libera.testo.trim(), durata: libera.durata }]), `Aggiunto "${libera.testo.trim()}" il ${g.data}`); setLibera({ testo: '', durata: 60 }); }}>Aggiungi</button>
            </div>
          </div>
        )}
      </div>

      {proposta && <div style="margin-top:14px">
        {proposta.spiegazione && <Assistente tipo="consulente" ruolo="propone"><p>{consulente?.risposta?.capito}</p><p class="t2" style="margin-top:6px">{proposta.spiegazione}</p></Assistente>}
        <div style="margin-top:12px"><CosaCambia c={proposta.c} conferma={conferma} annulla={() => setProposta(null)} inCorso={salvando} /></div>
      </div>}

      <div style="margin-top:16px">
        <Assistente tipo="consulente" ruolo="sullo sfondo, valuta il giorno">
          <ul class="note">
            {calc.avvisi.filter((a) => a.grave).map((a) => <li class="grave">{a.testo}</li>)}
            {calc.avvisi.filter((a) => !a.grave).map((a) => <li>{a.testo}</li>)}
            <li>{calc.minutiPiedi} minuti a piedi{calc.minutiMezzi ? ` e ${calc.minutiMezzi} con i mezzi` : ''}{calc.rientro !== null ? `, rientro alle ${hm(calc.rientro)}` : ''}.</li>
            {stime && <li>I tempi dei tratti segnati "stima" sono calcolati sulla distanza: con la chiave di Google diventano percorsi veri.</li>}
          </ul>
          {consulente?.risposta?.domanda && <p style="margin-top:8px"><b>{consulente.risposta.domanda}</b></p>}
          {consulente?.risposta?.errori.length ? <p class="nota">La proposta non rispettava le regole ({consulente.risposta.errori.join(' ')}): riformulate la richiesta.</p> : null}
          {consulente?.errore && <div class="avviso grave" role="alert"><i />{consulente.errore}</div>}
          <label class="nome" for="richiesta" style="margin-top:12px">Chiedete un cambio a parole</label>
          <div class="riga">
            <input id="richiesta" class="campo cresce piccolo" value={richiesta} placeholder="Per esempio: oggi più leggero" onInput={(e) => setRichiesta((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter' && richiesta.trim()) chiedi(); }} />
            <button class="pic" disabled={!richiesta.trim() || consulente?.inCorso} onClick={chiedi}>{consulente?.inCorso ? 'Penso…' : 'Chiedi'}</button>
          </div>
        </Assistente>
      </div>

      <div class="fondo"><div class="riga">
        {i > 0 && <a class="btn sec" style="width:auto;text-decoration:none" href={`#/prepara/giorno/${giorni[i - 1].data}`} aria-label="Giorno prima">‹</a>}
        <button class="btn pri cresce" onClick={confermaGiorno}>{conf ? 'Giorno confermato ✓ · riapri' : 'Conferma questo giorno'}</button>
        {i < giorni.length - 1 && <a class="btn sec" style="width:auto;text-decoration:none" href={`#/prepara/giorno/${giorni[i + 1].data}`} aria-label="Giorno dopo">›</a>}
      </div></div>
    </>
  );
}
