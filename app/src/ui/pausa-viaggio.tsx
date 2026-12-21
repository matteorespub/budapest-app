import { useEffect, useRef, useState } from 'preact/hooks';
import { guidaPausa, type GuidaPausa } from '../ai/pausa';
import { simulatoAttivo } from '../ai/simulato';
import { ErroreAI } from '../ai/errore';
import { hm, stima, tipoPasto, type Giorno, type Luogo, type Calcolo } from '../motore/piano';
import { aggiungiNellaPausa, finestraPausa, margine, stimaPausa } from '../motore/pausa';
import { posizioneSulPosto, type PosizioneSulPosto } from '../motore/sul-posto';
import { indicazioniMoovit } from '../motore/link-trasporti';
import { ZONE, riconosciZona, luogoGuida } from '../motore/guida-zona';
import { attrazioniZona, type AttrazioneZona } from '../servizi/guida-zona';
import { oraIn } from '../motore/date';
import type { CtxPrepara } from '../schermate/prepara';

export const oraPausa = (fuso: string) => {
  const [h,m] = oraIn(new Date(), fuso).split(':').map(Number);
  return h % 24 * 60 + m;
};
export function PausaViaggio(p: {
  ctx: CtxPrepara; g: Giorno; calc: Calcolo; fuori: Luogo[]; domanda?: string; gps?: PosizioneSulPosto; gpsStato: string;
  localizza: () => void; rimuovi: () => void; scegli: (g: Giorno, l: Luogo, entro: number) => void;
}) {
  const { ctx, g } = p;
  const [spunto, setSpunto] = useState(p.domanda ?? '');
  const [zona, setZona] = useState('');
  const [max, setMax] = useState(/\b60\b|\bun[’' ]ora\b/i.test(p.domanda ?? '') ? 60 : 30);
  const esistente = p.g.voci.find((v) => tipoPasto(v) === 'pranzo');
  const [pasto, setPasto] = useState(esistente?.durata ?? 45);
  const [dati, setDati] = useState<GuidaPausa | null>(null);
  const [stato, setStato] = useState<'attesa' | 'pronto' | 'errore'>('pronto');
  const [errore, setErrore] = useState('');
  const [mappa, setMappa] = useState<AttrazioneZona[] | null>(null);
  const [mappaErrore, setMappaErrore] = useState('');
  const [mappaAttesa, setMappaAttesa] = useState(false);
  const attivaMappa = useRef<AbortController | null>(null);
  const attiva = useRef<AbortController | null>(null);
  const annulla = () => { attiva.current?.abort(); attiva.current = null; };
  useEffect(() => annulla, []);
  useEffect(() => { setMappa(null); setMappaErrore(''); setMappaAttesa(false); return () => { attivaMappa.current?.abort(); attivaMappa.current = null; }; }, [p.gps]);
  const ora = oraPausa(ctx.dest.fuso);
  const mantieniPranzo = !g.cambiSulPosto?.some((x) => x.pranzoFatto) && ora >= 11 * 60 && ora < 15 * 60;
  const f = finestraPausa(g, p.calc, ora, max, mantieniPranzo ? pasto : 0, ctx.finestre[g.data]?.a);
  const nome = f.prossima ? f.prossima.luogo?.nome ?? f.prossima.voce.testo ?? 'Impegno nel piano' : '';
  const sim = simulatoAttivo(ctx.imp);
  const indirizzo = (n: string) => `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${encodeURIComponent(n + ', ' + ctx.dest.nome)}`;
  const punto = p.gps?.punto;
  const guida = riconosciZona(ctx.dest.id, punto, zona, p.gps?.precisione);
  const baseGuida = guida?.zona.tappe.map((t) => luogoGuida(t, guida.zona)) ?? [];
  if (punto) baseGuida.sort((a,b) => stima(punto, a).km - stima(punto, b).km);

  const inPiano = new Set(ctx.piano?.giorni.flatMap((x) => x.voci.map((v) => v.luogoId)));
  const nomeChiave = (s: string) => s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const giaVisti = new Set(ctx.luoghi.filter((l) => inPiano.has(l.id)).map((l) => nomeChiave(l.nome)));
  const salvati = p.fuori.filter((l) => !l.fisso && !l.prenotare && (['vista','monumento','passeggiata','chiesa'].includes(l.tipo) || l.durata <= 30))
    .flatMap((l) => { const s = stimaPausa(l, f, punto); return s?.sta ? [{ l, s }] : []; })
    .sort((a,b) => a.s.andata + a.s.dopo - b.s.andata - b.s.dopo).slice(0, 3);

  async function cerca(e: SubmitEvent) {
    e.preventDefault();
    if (sim || attiva.current || (!p.gps && !zona.trim())) return;
    const gps = posizioneSulPosto(ctx.v.id, g.data)?.punto;
    if (!gps && !zona.trim() && !guida) { setStato('errore'); setErrore('Aggiorna la posizione oppure indica una piazza.'); return; }
    const c = new AbortController();
    attiva.current = c; setStato('attesa'); setErrore(''); setDati(null);
    try {
      const risultato = await guidaPausa({ chiave: ctx.imp.chiave ?? '', livello: ctx.imp.livello, citta: ctx.dest.nome, centro: ctx.dest,
        gps, zona: zona.trim() || guida?.zona.nome || '', domanda: spunto.trim() || 'Cosa possiamo vedere o fare a piedi qui vicino? Aggiungi un dettaglio interessante sulla zona.',
        ora, max: f.dur, pranzo: f.pranzo, data: g.data, prossima: f.prossima ? { nome, ora: f.prossima.ora } : undefined, signal: c.signal });
      if (attiva.current === c) { setDati(risultato); setStato('pronto'); }
    } catch (e) {
      if (attiva.current === c) { setStato('errore'); setErrore(e instanceof ErroreAI ? e.message : 'Non sono riuscito a verificare la zona. Riprova.'); }
    } finally { if (attiva.current === c) attiva.current = null; }
  }

  async function cercaSullaMappa() {
    const gps = posizioneSulPosto(ctx.v.id, g.data)?.punto;
    if (!gps || !ctx.imp.chiaveGoogle || attivaMappa.current) return;
    const c = new AbortController(); attivaMappa.current = c;
    setMappaAttesa(true); setMappaErrore('');
    try {
      const risultato = await attrazioniZona(ctx.imp.chiaveGoogle, gps, c.signal);
      if (attivaMappa.current === c) setMappa(risultato);
    } catch (e) {
      if (attivaMappa.current === c) setMappaErrore(e instanceof Error ? e.message : 'Non riesco a consultare Google Places.');
    } finally { if (attivaMappa.current === c) { attivaMappa.current = null; setMappaAttesa(false); } }
  }

  function azioni(n: string, l?: Luogo) {
    if (!l) return <div class="row"><a class="pb ln sm" href={indirizzo(n)} target="_blank" rel="noopener">Apri su Maps</a></div>;
    const id = 'pausa-' + l.id;
    const c = ctx.contesto(g.data);
    const st = stimaPausa(l, f, punto);
    const bozza = st?.sta && !inPiano.has(l.id) && !giaVisti.has(nomeChiave(l.nome)) && aggiungiNellaPausa({ l, g, ctx: c, f, punto, id });
    const moovit = indicazioniMoovit(ctx.dest.id, l, l.nome);
    return <>
      <p class="pnota">{st ? `≈ ${st.andata} min a piedi + ${l.durata} min sul posto + ≈ ${st.dopo} min ${f.prossima?.luogo ? 'verso la prossima tappa' : 'per tornare'}` : 'Percorso e tempi da verificare dalla tua posizione.'}</p>
      {st && !st.sta && <p class="pnota">Non rientra nella finestra stimata, oppure il luogo non è accessibile all’ora prevista.</p>}
      <div class="row">{bozza && <button class="pb as sm" type="button" onClick={() => {
        const gps = posizioneSulPosto(ctx.v.id, g.data)?.punto;
        const nuovoF = finestraPausa(g, p.calc, oraPausa(ctx.dest.fuso), max, f.pranzo, ctx.finestre[g.data]?.a);
        const nuovo = aggiungiNellaPausa({ l, g, ctx: c, f: nuovoF, punto: gps, id });
        if (nuovo && gps) p.scegli(nuovo, l, stimaPausa(l, nuovoF, gps)!.inizio - stimaPausa(l, nuovoF, gps)!.andata);
        else { setErrore('Il tempo o la posizione sono cambiati. Aggiorna la posizione e verifica di nuovo.'); setStato('errore'); }
      }}>Vedi come entra nel piano</button>}
      <a class="pb ln sm" href={indirizzo(n)} target="_blank" rel="noopener">A piedi su Maps</a>
      {moovit && <a class="pb ln sm" href={moovit}>Moovit</a>}</div>
    </>;
  }
  const utili = (dati?.posti ?? []).filter((x) => !giaVisti.has(nomeChiave(x.nome)) && !salvati.some(({l}) => nomeChiave(l.nome) === nomeChiave(x.nome)))
    .sort((a,b) => Number(!!(b.luogo && stimaPausa(b.luogo, f, punto)?.sta)) - Number(!!(a.luogo && stimaPausa(a.luogo, f, punto)?.sta)));
  return <>
    <h3>Cosa c’è qui vicino?</h3>
    <p class="pnota">{nome ? <>Prossimo impegno: <b>{nome} alle {hm(f.prossima!.ora)}</b>.</> : <>Nessuna tappa imminente nel piano.</>} {f.flessibile ? `Il pranzo è flessibile: tengo ${f.pranzo} min dopo la pausa.` : f.pranzo ? `Tengo da parte ${f.pranzo} min per il pranzo.` : ''} {f.blocco < 1440 ? `Lascio anche ${margine} min di margine.` : ''}</p>
    <p class="pnota"><b>{f.dur > 0 ? `Fino a ${f.dur} min per la pausa, cammino incluso.` : 'Non ci sta una visita prima del prossimo impegno. Puoi comunque chiedere informazioni sulla zona.'}</b></p>
    <div class="row"><button class="pb ln" type="button" onClick={p.localizza} disabled={p.gpsStato === 'Cerco la posizione…'}>{p.gps ? 'Aggiorna posizione' : 'Usa la mia posizione'}</button>
      {p.gps && <button class="pb ln" type="button" onClick={p.rimuovi}>Rimuovi posizione</button>}</div>
    <p class="pnota" role="status">{p.gpsStato || (p.gps ? 'Posizione attiva.' : 'Puoi usare il GPS oppure indicare una piazza o un quartiere.')}</p>
    {guida && <section class="prc" aria-label="Guida della zona">
      <p class="pnota">{guida.modo === 'gps' ? 'Zona indicativa dal GPS' : 'Zona indicata'} · Guida disponibile anche senza rete</p>
      <h3>{guida.zona.nome}</h3>
      <p>{guida.zona.descrizione}</p>
      <p><b>Cosa guardare:</b> {guida.zona.guarda}</p>
      <p><b>Passeggiata:</b> {guida.zona.passeggiata}</p>
      <p class="pnota">{guida.zona.fonti.map((f) => <a style="display:block" key={f.url} href={f.url} target="_blank" rel="noopener">{f.titolo} ↗</a>)}</p>
      <details open={f.dur > 0}><summary><b>Cosa vedere nei dintorni</b> ({baseGuida.length})</summary>
        {baseGuida.map((l) => <article key={l.id} style="padding-block:8px">
          <h4>{l.nome}</h4>
          <p>{l.nota}</p>
          {azioni(l.nome, l)}
        </article>)}
      </details>
    </section>}
    {!guida && ctx.dest.id === 'budapest' && <label class="pnota">Sfoglia la guida di Budapest<select class="inp" value="" onChange={(e) => { if (e.currentTarget.value) setZona(e.currentTarget.value); }}>
      <option value="">Scegli un quartiere</option>
      {ZONE.map((z) => <option value={z.nome} key={z.id}>{z.nome}</option>)}
    </select></label>}
    {!guida && p.gps && <p class="pnota">Il GPS è attivo, ma qui non riconosco con certezza una delle zone della guida. Puoi scegliere un quartiere o cercare altri luoghi con Google Places.</p>}
    {!!p.gps && !!ctx.imp.chiaveGoogle && <section class="prc" aria-label="Altri luoghi nelle vicinanze">
      <button class="pb ln" type="button" disabled={mappaAttesa} onClick={cercaSullaMappa}>{mappaAttesa ? 'Cerco sulla mappa…' : 'Trova altri posti sulla mappa'}</button>
      {mappaErrore && <p class="pnota" role="alert">{mappaErrore}</p>}
      {mappa && !mappa.length && <p class="pnota">Google Places non mostra attrazioni entro circa 1,5 km.</p>}
      {mappa?.map((t) => <div key={t.id} style="margin-block:10px">
        <b>{t.nome}</b><p class="pnota">{t.tipo}{t.indirizzo ? ' · ' + t.indirizzo : ''}{punto ? ` · circa ${stima(punto,t.punto).piedi} min a piedi` : ''}</p>
        <a class="pnota" href={t.scheda ?? indirizzo(t.nome)} target="_blank" rel="noopener">Apri su Google Maps ↗</a>
      </div>)}
    </section>}
    <p class="pnota">Le ricerche vedono solo una zona approssimativa; il GPS preciso resta sul telefono. I minuti a piedi sono stime, non tempi di navigazione.</p>
    <form onSubmit={cerca}>
      <label class="pnota">Zona o punto di riferimento<input class="inp" placeholder="Es. piazza Szentháromság" value={zona} maxLength={120} onInput={(e) => setZona(e.currentTarget.value)} /></label>
      <label class="pnota">Cosa vorreste fare?<textarea class="inp" placeholder="Es. girare a piedi prima di pranzo o capire cosa stiamo vedendo" value={spunto} maxLength={340} onInput={(e) => setSpunto(e.currentTarget.value)} /></label>
      <div class="row">
        <label class="pnota">Tempo per la pausa<select class="inp" value={max} onChange={(e) => setMax(+e.currentTarget.value)}>
          {[15,30,45,60,90].map((n) => <option value={n}>{n} min</option>)}
        </select></label>
        {mantieniPranzo && !f.pranzoFisso && <label class="pnota">Tempo da lasciare al pranzo<select class="inp" value={pasto} onChange={(e) => setPasto(+e.currentTarget.value)}>
          {[...new Set([30,45,60,...(esistente?.durata ? [esistente.durata] : [])])].sort((a,b) => a-b).map((n) => <option value={n}>{n} min</option>)}{!esistente && <option value={0}>Nessun vincolo per il pranzo</option>}
        </select></label>}
      </div>
      {sim ? <p class="pnota">Per approfondire sul web serve Claude reale. La guida di zona e le idee salvate non dipendono da Claude.</p> :
        <button class="pb as full" type="submit" disabled={stato === 'attesa' || (!p.gps && !zona.trim())}>{guida ? 'Approfondisci sul web' : f.dur >= 5 ? 'Trova idee e informazioni' : 'Chiedi informazioni sulla zona'}</button>}
    </form>
    {stato === 'attesa' && <div class="row"><p class="pnota" role="status">Controllo le fonti della zona…</p><button class="pb ln sm" onClick={() => { annulla(); setStato('pronto'); }}>Annulla ricerca</button></div>}
    {stato === 'errore' && <p class="pnota" role="alert">{errore}</p>}
    {!!utili.length && <h3>Idee dalla zona</h3>}
    {utili.map((x) => <article class="prc" key={x.nome}><h4>{x.nome}</h4>
      <p>{x.cosa}</p>{x.percorso && <p><b>Passeggiata:</b> {x.percorso}</p>}
      <p class="pnota">{x.nota} {!x.luogo && `Circa ${x.minuti} min sul posto.`}</p>
      <a class="pnota" href={x.fonte.url} target="_blank" rel="noopener">{x.fonte.titolo} ↗</a>
      {azioni(x.nome, x.luogo)}
    </article>)}
    {dati?.zona.map((z) => <div class="prc" key={z.testo}><h4>Da sapere sulla zona</h4><p>{z.testo}</p><a class="pnota" href={z.fonte.url} target="_blank" rel="noopener">{z.fonte.titolo} ↗</a></div>)}
    {dati && !utili.length && !dati.zona.length && <p class="pnota">{guida ? 'La ricerca online non ha aggiunto nuove informazioni. La guida della zona resta disponibile qui sopra.' : 'La ricerca online non ha trovato fonti. Prova a indicare una piazza o un monumento vicino.'}</p>}
    {!!salvati.length && <h3>Dal tuo parco delle alternative</h3>}
    {salvati.map(({l}) => <article class="prc" key={l.id}><h4>{l.nome}</h4>{l.nota && <p>{l.nota}</p>}{azioni(l.nome, l)}</article>)}
  </>;
}
