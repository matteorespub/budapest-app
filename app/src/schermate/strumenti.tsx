// Strumenti (nessun prototipo: disegnati nello stile 3 e nel linguaggio di giornata e prepara).
// Una schermata, un compito: indice a schede grandi, ogni strumento nella sua pagina (#/strumenti/<nome>).
// Documenti, piano e sicurezza si leggono dal telefono: funzionano senza rete.
import './giornata.css';
import './strumenti.css';
import { Testata, RigaLuogo, Vuoto } from '../ui/sistema';
import { sicurezzaDi, NOME_VALUTA, type Destinazione } from '../motore/destinazioni';
import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { useCtx, toast, type CtxPrepara } from './prepara';
import { GI, iconaMeteo, dataLunga, dataIn, tramontoMin } from './giornata';
import { Mappa, type Segnaposto, type Tratto } from '../ui/mappa';
import { Icone, Mezzi } from '../ui/icone';
import { calcolaGiorno, hm, nomeVoce, durataTesto, type Riga } from '../motore/piano';
import { conAnticipo } from '../motore/giornata';
import { inOrdine, type Prenotazione } from '../motore/prenotazioni';
import { euro, fiorini, inEuro, inFiorini, leggiNumero } from '../motore/valuta';
import { indirizzoUngherese, cambioDaFrankfurter, verificaPiano } from '../motore/strumenti';
import { ANTEPRIMA_COMPLETA, leggiImmagini, aggiungiImmagini } from '../dati/db';
import { NoteViaggio } from './insieme';
import type { Dati, Salva } from '../main';
import type { Impostazioni } from '../dati/db';

const STRUMENTI = [
  { id: 'documenti', nome: 'Documenti', I: GI.doc, offline: true },
  { id: 'valuta', nome: 'Valuta', I: GI.eur, offline: true },
  { id: 'sicurezza', nome: 'Sicurezza', I: GI.sos, offline: true },
  { id: 'mappa', nome: 'Mappa del giorno', I: GI.mapb, offline: false },
  { id: 'meteo', nome: 'Meteo', I: GI.meteo, offline: false },
  { id: 'verifica', nome: 'Verifica del piano', I: GI.check, offline: true },
  { id: 'note', nome: 'Note del viaggio', I: GI.doc, offline: true }, // fetta 5: comuni ai due telefoni
] as const;

function Top(p: { titolo: string; sub: string; indietro?: string }) {
  return <Testata titolo={p.titolo} sotto={p.sub} indietro={p.indietro}
    azione={p.indietro ? undefined : <a class="u-icona" href="#/impostazioni" aria-label="Impostazioni"><Icone.impostazioni /></a>} />;
}

export function Strumenti(p: { dati: Dati; imp: Impostazioni; salva: Salva; percorso: string }) {
  const ctx = useCtx(p.dati, p.imp);
  const sez = p.percorso.replace('#/strumenti', '').split('/').filter(Boolean)[0];
  const s = STRUMENTI.find((x) => x.id === sez);
  // senza viaggio funziona solo la valuta (non dipende dal viaggio)
  if (!p.dati.viaggio && sez === 'valuta') return <div class="gd st"><Top titolo="Valuta" sub="Disponibile anche senza rete" indietro="#/strumenti" /><div class="pg"><Valuta imp={p.imp} salva={p.salva} /></div></div>;
  if (!p.dati.viaggio) return <div class="gd st"><Top titolo="Strumenti" sub="Funzionano anche senza rete" /><div class="pg"><Vuoto titolo="Prima il viaggio" testo="Qui troverete documenti, sicurezza, mappa e meteo dei vostri giorni."><a class="u-tasto pri" href="#/crea/1">Crea il viaggio</a></Vuoto>
    <div class="u-lista"><RigaLuogo piccola href="#/strumenti/valuta" icona={GI.eur} nome="Valuta" meta={<span class="num">1 € = {String(p.imp.cambio.ftPerEuro).replace('.', ',')} Ft</span>} destra={<Icone.avanti />} /></div></div></div>;
  if (!ctx) return <div class="gd st"><Top titolo="Strumenti" sub="Carico…" /></div>;
  if (!s) return <Indice ctx={ctx} imp={p.imp} />;
  const corpo: Record<string, () => ComponentChildren> = {
    documenti: () => <Documenti ctx={ctx} />,
    valuta: () => ctx.dest.valuta === 'HUF' ? <Valuta imp={p.imp} salva={p.salva} /> : <AltraValuta dest={ctx.dest} />,
    sicurezza: () => <Sicurezza ctx={ctx} />,
    mappa: () => <MappaGiorno ctx={ctx} />,
    meteo: () => <MeteoGiorni ctx={ctx} />,
    verifica: () => <Verifica ctx={ctx} />,
    note: () => <NoteViaggio />,
  };
  return <div class="gd st"><Top titolo={s.nome} sub={s.id === 'note' && ANTEPRIMA_COMPLETA ? 'Appunti salvati su questo telefono' : SCOPO[s.id](ctx)} indietro="#/strumenti" /><div class="pg">{corpo[s.id]()}<div style="height:24px" /></div></div>;
}

/** La riga sotto il titolo di ogni strumento: a cosa serve (e se funziona senza rete). */
const SCOPO: Record<string, (ctx: CtxPrepara) => string> = {
  documenti: () => 'Biglietti e prenotazioni, anche senza rete',
  valuta: (c) => c.dest.valuta === 'HUF' ? 'Fiorini ed euro, anche senza rete' : `A ${c.dest.nome} si paga in ${NOME_VALUTA[c.dest.valuta]}`,
  sicurezza: (c) => `Emergenze e alloggio, ${c.dest.nome} · anche senza rete`,
  mappa: () => 'Le tappe di un giorno sulla mappa',
  meteo: () => 'Previsioni ora per ora, giorno per giorno',
  verifica: () => "Chiusure, orari fissi e pioggia, controllati dall'app",
  note: () => 'Appunti comuni ai due telefoni',
};

function oggiNelViaggio(ctx: CtxPrepara): string {
  const oggi = dataIn(new Date(), ctx.dest.fuso);
  if (oggi >= ctx.v.dal && oggi <= ctx.v.al) return oggi;
  return ctx.piano?.giorni.find((g) => g.voci.length)?.data ?? ctx.v.dal;
}

function Indice(p: { ctx: CtxPrepara; imp: Impostazioni }) {
  const { ctx } = p;
  const docs = ctx.dati.prenotazioni.filter((x) => x.confermata).length;
  const data = oggiNelViaggio(ctx);
  const tappe = ctx.piano?.giorni.find((g) => g.data === data)?.voci.filter((v) => v.luogoId).length ?? 0;
  const ver = ctx.piano ? verificaPiano(ctx.piano, ctx.mappa, ctx.giorni, (d) => ctx.contesto(d)) : null;
  const gravi = ver ? ver.controlli.filter((c) => c.grave).length + ver.errori.length : 0;
  const c = p.imp.cambio;
  const sotto: Record<string, string> = {
    documenti: docs ? `${docs} ${docs === 1 ? 'prenotazione' : 'prenotazioni'}, codici coperti` : 'nessuna prenotazione ancora',
    valuta: ctx.dest.valuta === 'HUF' ? `1 € = ${String(c.ftPerEuro).replace('.', ',')} Ft · ${new Date(c.data + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}` : `Si paga in ${NOME_VALUTA[ctx.dest.valuta]}`,
    sicurezza: `${sicurezzaDi(ctx.dest).emergenze ?? 'Emergenze'}, alloggio per il taxi, ambasciata`,
    mappa: tappe ? `${tappe} ${tappe === 1 ? 'tappa' : 'tappe'} · ${dataLunga(data).replace(/ \w+$/, '')}` : 'il giorno sulla mappa',
    meteo: ctx.meteo ? `${ctx.meteo.giorni.length} giorni, ora per ora` : 'previsioni non ancora disponibili',
    verifica: !ver ? 'nessun piano ancora' : gravi ? `${gravi} ${gravi === 1 ? 'cosa' : 'cose'} da sistemare` : 'tutto in regola',
    note: ANTEPRIMA_COMPLETA ? 'appunti su questo telefono' : 'appunti per tutti e due',
  };
  return <div class="gd st">
    <Top titolo="Strumenti" sub="Quello che serve sul posto, anche senza rete" />
    <div class="pg">
      {(['Durante il viaggio', 'Per controllare il piano'] as const).map((sezione, i) => <section key={sezione}>
      <h2 class="u-sezione">{sezione}</h2>
      <div class="u-lista">
        {STRUMENTI.filter((s) => (['mappa', 'meteo', 'verifica'].includes(s.id) ? 1 : 0) === i).map((s) => <RigaLuogo piccola href={`#/strumenti/${s.id}`} icona={s.I} nome={s.nome}
          meta={<span class="num" style={s.id === 'verifica' && gravi ? 'color:var(--warn)' : undefined}>{sotto[s.id]}</span>} destra={<Icone.avanti />} />)}
      </div></section>)}
      <div style="height:24px" />
    </div>
  </div>;
}

// ---------- Documenti ----------
const ICONA_TIPO: Record<string, () => preact.JSX.Element> = { volo: Mezzi.aereo, treno: Mezzi.treno, alloggio: Mezzi.alloggio, bus: Mezzi.bus };
function quandoDoc(x: Prenotazione): string {
  if (x.tipo === 'alloggio' && x.alloggio) return `check-in ${x.alloggio.checkin_data ? dataLunga(x.alloggio.checkin_data) : ''}${x.alloggio.checkin_ora ? ` dalle ${x.alloggio.checkin_ora}` : ''}`;
  const pa = x.partenza;
  return pa?.data ? `${dataLunga(pa.data)}${pa.ora ? ` · ${pa.ora}` : ''}${x.numero ? ` · ${x.numero}` : ''}` : x.numero ?? '';
}
function Documenti(p: { ctx: CtxPrepara }) {
  const lista = inOrdine(p.ctx.dati.prenotazioni.filter((x) => x.confermata));
  return <>
    {!lista.length && <Vuoto icona={GI.doc} titolo="Nessun documento ancora" testo="Aggiungete voli, alloggio e biglietti: qui si aprono anche senza rete."><a class="u-tasto pri" href="#/crea/2">Aggiungi le prenotazioni</a></Vuoto>}
    <div class="lista">{lista.map((x) => <Doc x={x} />)}</div>
    {lista.length > 0 && <a class="db ln full" style="margin-top:14px" href="#/crea/2">Aggiungi o correggi le prenotazioni</a>}
  </>;
}
function Doc(p: { x: Prenotazione }) {
  const x = p.x;
  const [vedi, setVedi] = useState(false);
  const [imm, setImm] = useState<string[]>([]);
  const carica = () => leggiImmagini(x.id).then((bs) => setImm(bs.map((b) => URL.createObjectURL(b)))).catch(() => {});
  useEffect(() => { carica(); }, [x.id]);
  const I = ICONA_TIPO[x.tipo] ?? GI.doc;
  const pax = x.passeggeri ?? [];
  const imbarco = x.tipo === 'volo' || x.tipo === 'treno';
  return <div class="doc">
    <div class="r"><span class="ic"><I /></span><span style="flex:1;min-width:0"><b>{x.titolo}</b><small class="num">{quandoDoc(x)}{x.stimati?.includes('arrivo') ? ' · arrivo da confermare' : ''}</small></span></div>
    {x.codice && <div class="cod"><span><GI.lock />Codice</span><span class="v num">{vedi ? x.codice : '••••••'}</span><button onClick={() => setVedi(!vedi)} aria-pressed={vedi}>{vedi ? 'nascondi' : 'mostra'}</button></div>}
    {pax.length > 0 && <div class="cod"><span><GI.lock />{pax.length} {pax.length === 1 ? 'passeggero' : 'passeggeri'}</span><span style="font-size:14px;font-weight:600;text-align:right">{vedi ? pax.join(', ') : '••••'}</span>{!x.codice && <button onClick={() => setVedi(!vedi)}>{vedi ? 'nascondi' : 'mostra'}</button>}</div>}
    {x.tipo === 'alloggio' && x.alloggio?.indirizzo && <div class="cod"><span><GI.lock />Indirizzo</span><span style="font-size:14px;font-weight:600;text-align:right">{x.alloggio.indirizzo}</span></div>}
    {imm.map((u, k) => <a class="imm" href={u} target="_blank" rel="noopener"><img src={u} alt={`${x.tipo === 'volo' ? 'Carta d\'imbarco' : 'Immagine'} ${imm.length > 1 ? k + 1 : ''} di ${x.titolo}`} /></a>)}
    {imbarco && <label class="db ln sm full" style="cursor:pointer">
      <input type="file" accept="image/*" multiple style="display:none" onChange={async (e) => { const f = [...((e.target as HTMLInputElement).files ?? [])]; if (!f.length) return; await aggiungiImmagini(x.id, f); await carica(); toast('Immagine salvata sul telefono: si apre anche senza rete'); }} />
      {imm.length ? 'Aggiungi un\'altra immagine' : x.tipo === 'volo' ? 'Aggiungi la carta d\'imbarco (immagine)' : 'Aggiungi il biglietto (immagine)'}
    </label>}
  </div>;
}

// ---------- Valuta ----------
/** Fuori dall'Ungheria: in euro non serve un convertitore; per le altre valute lo diciamo, senza inventare un cambio. */
function AltraValuta(p: { dest: Destinazione }) {
  const d = p.dest;
  if (d.valuta === 'EUR') return <Vuoto icona={GI.eur} titolo="Si paga in euro" testo={`A ${d.nome} i prezzi sono già in euro: non c'è niente da cambiare.`} />;
  return <Vuoto icona={GI.eur} titolo={`Si paga in ${NOME_VALUTA[d.valuta]}`} testo="Il convertitore per ora c'è solo per i fiorini. Il cambio di riferimento lo trovate sul sito della BCE.">
    <a class="u-tasto sec" href={`https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-${d.valuta.toLowerCase()}.it.html`} target="_blank" rel="noopener">Cambio della BCE</a>
  </Vuoto>;
}

function Valuta(p: { imp: Impostazioni; salva: Salva }) {
  const c = p.imp.cambio;
  const [ft, setFt] = useState('5.000');
  const [eu, setEu] = useState(() => euro(inEuro(5000, c)).replace(' €', ''));
  const [dubbio, setDubbio] = useState(false);
  const [mano, setMano] = useState(false);
  const [stato, setStato] = useState<string | null>(null);
  const daFt = (v: string) => { setFt(v); const n = leggiNumero(v); setDubbio(v !== '' && n === null); setEu(n === null ? '' : euro(inEuro(n, c)).replace(' €', '')); };
  const daEu = (v: string) => { setEu(v); const n = leggiNumero(v); setDubbio(v !== '' && n === null); setFt(n === null ? '' : fiorini(inFiorini(n, c)).replace(' Ft', '')); };
  async function aggiorna() {
    if (!navigator.onLine) { setStato('Senza rete: resta il cambio salvato. Potete inserirlo a mano.'); return; }
    setStato('Aggiorno…');
    try {
      const r = await fetch('https://api.frankfurter.app/latest?from=EUR&to=HUF');
      const n = r.ok ? cambioDaFrankfurter(await r.json()) : null;
      if (!n) throw new Error();
      p.salva((i) => ({ ...i, cambio: n }));
      setStato(null); toast(`Cambio aggiornato: 1 € = ${String(n.ftPerEuro).replace('.', ',')} Ft`);
    } catch { setStato('La fonte del cambio non risponde: resta quello salvato. Potete inserirlo a mano.'); }
  }
  return <>
    <div class="cvt">
      <label><input id="ft" aria-label="Fiorini" inputMode="numeric" value={ft} onInput={(e) => daFt((e.target as HTMLInputElement).value)} /><span>Ft</span></label>
      <label><input id="eu" aria-label="Euro" inputMode="decimal" value={eu} onInput={(e) => daEu((e.target as HTMLInputElement).value)} /><span>€</span></label>
    </div>
    {dubbio && <div class="avv" role="alert"><span class="ic"><GI.warn /></span><div>Non capisco il numero: scrivete per esempio 12.500 oppure 7,40.</div></div>}
    <div class="qk">{[1000, 2500, 5000, 10000, 20000].map((v) => <button onClick={() => daFt(fiorini(v).replace(' Ft', ''))}>{fiorini(v)}</button>)}</div>
    <div class="sec"><h3>Cambio</h3><span class="num">{new Date(c.data + 'T12:00:00').toLocaleDateString('it-IT')}</span></div>
    <div class="grp" style="margin-top:0">
      <div class="ri"><div class="c"><b class="num">1 € = {String(c.ftPerEuro).replace('.', ',')} Ft</b><small>{c.fonte}, {new Date(c.data + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}</small></div></div>
      {mano && <div class="blk"><label class="lbl" for="cambio">Fiorini per 1 euro</label>
        <input id="cambio" class="fld num" style="margin-top:6px" inputMode="decimal" placeholder="es. 390,5" onChange={(e) => { const n = leggiNumero((e.target as HTMLInputElement).value); if (n && n > 100 && n < 1000) { p.salva((i) => ({ ...i, cambio: { ftPerEuro: n, data: new Date().toISOString().slice(0, 10), fonte: 'inserito a mano' } })); setMano(false); toast('Cambio salvato'); } else setStato('Cambio non valido, non l\'ho cambiato. Scrivete per esempio 390 oppure 390,5.'); }} /></div>}
    </div>
    {stato && <p class="dnota" role="status">{stato}</p>}
    <div class="row2"><button class="db tx" onClick={aggiorna}>Aggiorna dalla BCE</button><button class="db ln" onClick={() => setMano(!mano)}>{mano ? 'Annulla' : 'Inserisci a mano'}</button></div>
    <p class="dnota">Fonte: cambio di riferimento della Banca centrale europea (Frankfurter, gratuito, senza chiave). Al cambiavalute o con la carta il cambio è un po' peggiore.</p>
  </>;
}

// ---------- Sicurezza ----------
function Sicurezza(p: { ctx: CtxPrepara }) {
  const a = p.ctx.v.alloggio;
  const pren = p.ctx.dati.prenotazioni.find((x) => x.confermata && x.tipo === 'alloggio')?.alloggio;
  const sic = sicurezzaDi(p.ctx.dest);
  const budapest = p.ctx.dest.id === 'budapest';
  const grezzo = a?.indirizzo ?? pren?.indirizzo ?? undefined;
  const ind = budapest ? indirizzoUngherese(grezzo) : grezzo ? { testo: grezzo, ungherese: true } : null;
  return <>
    <div class="sos" style="margin-top:0">
      {sic.emergenze
        ? <a href={`tel:${sic.emergenze.split(' ')[0]}`}><span><span style="font-weight:600">Emergenze</span><small>Polizia, ambulanza, vigili del fuoco</small></span><b class="num">{sic.emergenze}</b></a>
        : <a href={`https://www.google.com/search?q=${encodeURIComponent(`numero emergenze ${p.ctx.dest.paese}`)}`} target="_blank" rel="noopener"><span><span style="font-weight:600">Emergenze</span><small>Numero da verificare prima di partire</small></span><span class="mu"><Icone.avanti /></span></a>}
    </div>
    <div class="sec"><h3>Da mostrare al taxi</h3></div>
    {ind ? <div class="taxi" role="region" aria-label="Indirizzo dell'alloggio da mostrare al taxi">
      {sic.taxi && <div class="k">{sic.taxi.frase}</div>}
      <div class="a">{ind.testo}</div>
      {a?.nome && <div class="f">{a.nome}</div>}
      {sic.taxi && sic.taxi.lingua !== 'inglese' && <div class="f" style="font-size:13px">«Per favore, mi porti a questo indirizzo»</div>}
    </div> : <Vuoto icona={GI.warn} titolo="Manca l'indirizzo dell'alloggio" testo="Aggiungetelo: qui compare scritto grande, da mostrare al taxi."><a class="u-tasto sec" href="#/crea/2">Aggiungi l'alloggio</a></Vuoto>}
    {ind && budapest && !ind.ungherese && <p class="dnota">L'indirizzo è come l'avete scritto: controllate che sia quello in ungherese della prenotazione.</p>}
    <div class="sec"><h3>Ambasciata</h3></div>
    <div class="u-lista">
      <RigaLuogo piccola icona={GI.info} nome={sic.ambasciata} meta="Indirizzo e telefono da verificare sul sito ufficiale" href={sic.cerca} destra={<Icone.avanti />} />
      <RigaLuogo piccola icona={GI.sos} nome="Viaggiare Sicuri" meta="Avvisi della Farnesina e Unità di crisi" href="https://www.viaggiaresicuri.it/" destra={<Icone.avanti />} />
    </div>
  </>;
}

// ---------- Mappa del giorno ----------
function MappaGiorno(p: { ctx: CtxPrepara }) {
  const { ctx } = p;
  const [data, setData] = useState(oggiNelViaggio(ctx));
  const g = ctx.piano?.giorni.find((x) => x.data === data);
  const calc = g ? conAnticipo(calcolaGiorno(g.voci, ctx.contesto(data))) : null;
  const col = getComputedStyle(document.documentElement).getPropertyValue('--guida').trim() || '#0E7C6B';
  const voci = calc?.righe.filter((r): r is Extract<Riga, { t: 'voce' }> => r.t === 'voce' && !!r.luogo) ?? [];
  const punti: Segnaposto[] = [{ ...ctx.alloggio, testo: 'casa', casa: true, titolo: 'Alloggio' }, ...voci.map((r, i) => ({ lat: r.luogo!.lat, lng: r.luogo!.lng, testo: String(i + 1), colore: col, titolo: r.luogo!.nome }))];
  const tratti: Tratto[] = (calc?.righe.filter((r): r is Extract<Riga, { t: 'spost' }> => r.t === 'spost') ?? []).map((r) => ({ da: [r.da.lat, r.da.lng], a: [r.a.lat, r.a.lng], modo: r.s.modo, poly: r.s.poly, colore: col }));
  return <>
    <div class="qk" style="margin-top:0">{ctx.giorni.map((d) => <button class={d === data ? 'on' : ''} aria-pressed={d === data} onClick={() => setData(d)}>{dataLunga(d).replace(/ \w+$/, '')}</button>)}</div>
    <div style="margin-top:12px"><Mappa punti={punti} tratti={tratti} interattiva etichetta={`Mappa di ${dataLunga(data)}`} altezza="52vh" /></div>
    {!voci.length && <p class="dnota">Nessuna tappa con un luogo in questo giorno.</p>}
    <div class="oggi" style="margin-top:8px">{voci.map((r, i) => <div class="og"><span class="h num">{hm(r.ora)}</span><span class="b" style="background:var(--guida);border-color:var(--guida)" /><span>{i + 1}. {nomeVoce(r.voce, ctx.mappa)}<small>{durataTesto(r.fine - r.ora)}</small></span></div>)}</div>
    <p class="dnota">Senza rete si vedono solo le zone della mappa già aperte. Linee a puntini: a piedi; piene: con i mezzi{tratti.some((t) => !t.poly) ? ' (tracciato in linea retta)' : ''}.</p>
  </>;
}

// ---------- Meteo dei giorni ----------
function MeteoGiorni(p: { ctx: CtxPrepara }) {
  const { ctx } = p;
  const [aperto, setAperto] = useState<string | null>(null);
  const m = ctx.meteo;
  if (!m) return <><div class="avv info"><span class="ic"><GI.info /></span><div><b>Previsioni non disponibili</b>{navigator.onLine ? 'Open-Meteo dà le previsioni fino a 16 giorni prima: compaiono qui quando ci sono.' : 'Senza rete non posso aggiornarle, e sul telefono non ce ne sono di salvate.'}</div></div></>;
  const vecchio = Date.now() - new Date(m.quando).getTime() > 3 * 3600000;
  return <>
    <p class="lead">Previsioni di Open-Meteo, aggiornate {new Date(m.quando).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{vecchio ? ' (non recenti: senza rete mostro le ultime salvate)' : ''}.</p>
    <div class="gm">{ctx.giorni.map((d) => {
      const x = m.giorni.find((y) => y.data === d);
      if (!x) return <div><b>{dataLunga(d).replace(/ \w+$/, '')}</b><span class="mu">non ancora disponibile</span><span /></div>;
      const I = iconaMeteo(x.sintesi === 'pioggia' ? 61 : x.sintesi === 'neve' ? 71 : x.sintesi === 'nuvoloso' || x.sintesi === 'nebbia' ? 3 : 0, false);
      return <>
        <button style="display:grid;grid-template-columns:88px 1fr auto;gap:10px;align-items:center;background:var(--sf);border-radius:14px;padding:12px 14px;font-size:14px;width:100%;min-height:52px" aria-expanded={aperto === d} onClick={() => setAperto(aperto === d ? null : d)}>
          <b>{dataLunga(d).replace(/ \w+$/, '')}</b><span style="display:flex;gap:8px;align-items:center"><I />{x.sintesi}{x.pioggia.length ? `, pioggia dalle ${x.pioggia[0]}` : ''}</span><span class="t num">{x.min}° / {x.max}°</span>
        </button>
        {aperto === d && x.ore && <div class="ore" style="margin:0 0 6px">{x.ore.filter((o) => o.ora >= 7).map((o) => { const J = iconaMeteo(o.c, (tramontoMin(d, ctx.alloggio, ctx.dest.fuso) ?? 1e9) <= o.ora * 60); return <div><span class="num">{o.ora}</span><J /><b class="num">{o.t}°</b>{o.p >= 30 ? <span class="pp2 num">{o.p}%</span> : <span class="pp2">&nbsp;</span>}</div>; })}</div>}
      </>;
    })}</div>
    <p class="dnota">Toccate un giorno per vederlo ora per ora. Tramonto oggi alle {hm(tramontoMin(dataIn(new Date(), ctx.dest.fuso), ctx.alloggio, ctx.dest.fuso) ?? 0)}.</p>
  </>;
}

// ---------- Verifica del piano ----------
function Verifica(p: { ctx: CtxPrepara }) {
  const { ctx } = p;
  if (!ctx.piano) return <div class="avv info"><span class="ic"><GI.info /></span><div><b>Nessun piano ancora</b>Preparatelo in Prepara: qui l'app controlla chiusure, orari fissi e pioggia.</div></div>;
  const v = verificaPiano(ctx.piano, ctx.mappa, ctx.giorni, (d) => ctx.contesto(d));
  const gravi = v.controlli.filter((c) => c.grave).length + v.errori.length;
  const fissi = ctx.piano.giorni.flatMap((g) => g.voci.filter((x) => x.bloccata !== undefined).map((x) => ({ g, x })));
  return <>
    <div class="dstato" style="font-size:26px">{gravi ? `${gravi} ${gravi === 1 ? 'cosa' : 'cose'} da sistemare` : 'Il piano regge'}<small>Controlli fatti dall'app su tutti i giorni: aperture e chiusure, orari fissi, pioggia sui luoghi all'aperto, rientro.{ctx.meteo ? '' : ' Il meteo non c\'è ancora: la pioggia si controlla quando arrivano le previsioni.'}</small></div>
    <div class="chk">
      {v.errori.map((e) => <div><span class="ic w"><GI.warn /></span><span><b>Regola del piano</b>{e}</span></div>)}
      {ctx.giorni.map((d) => {
        const cc = v.controlli.filter((c) => c.data === d);
        const g = ctx.piano!.giorni.find((x) => x.data === d);
        if (!g) return null;
        return <a href={`#/prepara/giorno/${d}`} style="display:flex;gap:12px;align-items:flex-start;background:var(--sf);border-radius:16px;padding:12px 14px;font-size:14px">
          <span class={`ic ${cc.some((c) => c.grave) ? 'w' : ''}`} style="flex:none;width:26px;height:26px;border-radius:8px;display:flex;align-items:center;justify-content:center">{cc.some((c) => c.grave) ? <GI.warn /> : <GI.ck />}</span>
          <span style="flex:1;min-width:0"><b style="display:block;font-size:15px">{dataLunga(d)} · {g.titolo}</b>{cc.length ? cc.map((c) => <span style="display:block" class={c.grave ? '' : 'mu'}>{c.testo}</span>) : <span class="mu">tutto in regola</span>}</span>
        </a>;
      })}
    </div>
    {fissi.length > 0 && <><div class="sec"><h3>Orari fissi</h3></div><div class="chk">{fissi.map(({ g, x }) => <div><span class="ic"><GI.cal /></span><span><b>{nomeVoce(x, ctx.mappa)}</b>{dataLunga(g.data)} alle {hm(x.bloccata!)} · arrivo un quarto d'ora prima</span></div>)}</div></>}
    <p class="dnota">Per cambiare qualcosa aprite il giorno in Prepara: vedrete prima cosa cambia.</p>
  </>;
}

