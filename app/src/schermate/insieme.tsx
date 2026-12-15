// Due telefoni (fetta 5): Telefoni collegati (in Impostazioni), Unisciti (#/unisciti, fotocamera o link),
// stato discreto della sincronizzazione, conflitto sulla stessa tappa con "cosa cambia", note del viaggio,
// diario d'uso. Stile: Impostazioni e giornata (tavola 3); Unisciti dal benvenuto del prototipo "nuovo".
import './avvisi.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import qrcode from 'qrcode-generator';
import { GI } from './giornata';
import { useCtx, toast } from './prepara';
import { IC } from './crea';
import { DESTINAZIONI } from '../motore/destinazioni';
import { cosaCambia, hm } from '../motore/piano';
import { fa, risolvi } from '../motore/condiviso';
import { codificaQR, leggiQR, provaServizio, statoRete, ErroreRete, type Collegamento } from '../servizi/rete';
import {
  leggiSituazione, collegamento, condividiViaggio, uniscitiAlViaggio, scollega, conflitti, decidiConflitto, questoTelefono,
  rinominaTelefono, altriTelefoni, leggiNote, type Situazione, type Nota,
} from '../servizi/insieme';
import { leggiDiario, esportaDiario, svuotaDiario, registraEvento, type EventoDiario } from '../servizi/diario';
import { memorizza, type Impostazioni as Imp } from '../dati/db';
import type { Dati, Salva } from '../main';

function useSituazione(): Situazione {
  const [s, setS] = useState(leggiSituazione());
  const [, batti] = useState(0);
  useEffect(() => {
    const f = () => setS(leggiSituazione());
    addEventListener('insieme-stato', f);
    const t = setInterval(() => batti((n) => n + 1), 5000); // "aggiornato 5 s fa" resta vero
    return () => { removeEventListener('insieme-stato', f); clearInterval(t); };
  }, []);
  return s;
}

export function testoSituazione(s: Situazione): string {
  if (s.tipo === 'locale') return 'Solo su questo telefono';
  if (s.tipo === 'senza-rete') return s.inCoda ? `Senza rete: ${s.inCoda === 1 ? 'un cambio parte' : `${s.inCoda} cambi partono`} quando torna` : 'Senza rete: riprovo da solo';
  if (s.tipo === 'errore') return s.messaggio;
  return s.inCoda ? 'Invio in corso…' : `Aggiornato ${fa(s.aggiornato)}`;
}

/** Link da mandare in alternativa al QR (messaggio, mail): apre l'app direttamente su "Unisciti". */
export function linkUnisciti(c: Collegamento): string {
  return `${location.origin}${location.pathname}#unisciti=${codificaQR(c)}`;
}

function Qr(p: { testo: string }) {
  const q = qrcode(0, 'M');
  q.addData(p.testo);
  q.make();
  return <div class="ins-qr" role="img" aria-label="Codice QR del viaggio" dangerouslySetInnerHTML={{ __html: q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) }} />;
}

// ---------- Impostazioni › Telefoni collegati ----------

export function TelefoniCollegati(p: { imp: Imp; dati: Dati }) {
  const s = useSituazione();
  const [mostra, setMostra] = useState(false);
  const [inCorso, setInCorso] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [nome, setNome] = useState(questoTelefono()?.nome ?? '');
  const [togli, setTogli] = useState(false);
  const col = collegamento();
  const rete = statoRete(p.imp.servizioUrl);
  async function collega() {
    setInCorso(true); setErr(null);
    try { await provaServizio(p.imp.servizioUrl); await condividiViaggio(p.imp.servizioUrl!); setMostra(true); }
    catch (e) { setErr(e instanceof ErroreRete ? e.message : 'Non riesco a creare il viaggio condiviso. Riprovate tra poco.'); registraEvento('errore', 'collega telefono'); }
    finally { setInCorso(false); }
  }
  const altri = altriTelefoni();
  return <>
    <div class="blk">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
        <span><b style="display:block;font-size:15px;font-weight:600">Questo telefono</b><small class="mu" style="font-size:13px">{testoSituazione(s)}</small></span>
        <span class={`pill ${s.tipo === 'ok' ? 'ok' : s.tipo === 'locale' ? '' : 'w'}`} role="status">{s.tipo === 'ok' ? 'collegato' : s.tipo === 'locale' ? 'locale' : s.tipo === 'senza-rete' ? 'senza rete' : 'da controllare'}</span>
      </div>
      <label class="lbl" for="nometel" style="display:block;margin-top:12px">Nome di questo telefono</label>
      <input id="nometel" class="fld" style="margin-top:6px" value={nome} maxLength={40} onInput={(e) => setNome((e.target as HTMLInputElement).value)} onBlur={() => rinominaTelefono(nome)} placeholder="es. Telefono di Marta" />
      <p class="dnota" style="margin-top:6px">Compare accanto ai cambi sull'altro telefono ("Marta ha cambiato giovedì").</p>
    </div>
    {!rete.attivo && <div class="blk"><p style="font-size:14px">Il viaggio è solo su questo telefono. Per usarlo in due serve il servizio in rete: incollate qui sopra il suo indirizzo.</p></div>}
    {rete.attivo && !col && <div class="blk">
      {p.dati.viaggio ? <>
        <p style="font-size:14px">Un solo viaggio, usato allo stesso modo da due telefoni. Il servizio conserva solo una copia cifrata: la chiave passa all'altro telefono dentro il QR.</p>
        {err && <div class="avv" role="alert"><span class="ic"><GI.warn /></span><div>{err}</div></div>}
        <button class="db tx full" style="margin-top:12px" disabled={inCorso} onClick={collega}>{inCorso ? 'Preparo il codice…' : 'Collega un altro telefono'}</button>
      </> : <p style="font-size:14px">Prima create il viaggio, oppure unitevi a quello dell'altro telefono da <a class="lnk" href="#/unisciti">Unisciti a un viaggio</a>.</p>}
    </div>}
    {col && <div class="blk">
      {altri.length > 0 && <p style="font-size:14px;margin-bottom:8px">Collegato con: <b>{altri.join(', ')}</b></p>}
      {!mostra ? <button class="db ln full" onClick={() => setMostra(true)}>Mostra il codice per l'altro telefono</button> : <>
        <p style="font-size:14px">Sull'altro telefono aprite l'app, toccate <b>Unisciti a un viaggio</b> e inquadrate questo codice.</p>
        <Qr testo={codificaQR(col)} />
        <p class="dnota" style="margin-top:8px">Oppure mandate il link: aprendolo, l'altro telefono entra nel viaggio. Chi ha il codice o il link può leggere e cambiare il viaggio: mostratelo solo a chi viaggia con voi.</p>
        <div class="row2">
          <button class="db ln sm" onClick={async () => {
            const l = linkUnisciti(col);
            if (navigator.share) { try { await navigator.share({ title: 'Il nostro viaggio', url: l }); return; } catch { /* annullato */ } }
            try { await navigator.clipboard.writeText(l); toast('Link copiato'); } catch { prompt('Copiate il link', l); }
          }}>Manda il link</button>
          <button class="db ln sm" onClick={() => setMostra(false)}>Nascondi</button>
        </div>
      </>}
      {!togli ? <button class="db gh full" style="margin-top:8px" onClick={() => setTogli(true)}>Scollega questo telefono</button> : <>
        <p class="dnota">Il viaggio resta su questo telefono com'è, ma non riceve più i cambi dell'altro. Per ricollegarlo serve di nuovo il codice.</p>
        <div class="row2"><button class="db ln sm" onClick={() => setTogli(false)}>No</button><button class="db ln sm" style="color:var(--warn);border-color:var(--warn)" onClick={async () => { await scollega(); setTogli(false); setMostra(false); }}>Sì, scollega</button></div>
      </>}
    </div>}
    <div class="blk"><p class="dnota" style="margin-top:0"><b>Comune</b> ai due telefoni: piano, decisioni, parco, prenotazioni, documenti, preferenze, note, avvisi decisi. <b>Solo di questo telefono</b>: posizione, stato di Adesso, ricerca in corso, tema, chiavi di Claude e Google.</p></div>
  </>;
}

// ---------- #/unisciti ----------

export function Unisciti(p: { dati: Dati; imp: Imp }) {
  const [fase, setFase] = useState<'scegli' | 'camera' | 'incolla' | 'conferma' | 'scarico' | 'fatto'>('scegli');
  const [c, setC] = useState<Collegamento | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [testo, setTesto] = useState('');
  const [esito, setEsito] = useState<{ da: string; dest: string; dal?: string; al?: string } | null>(null);
  // arrivati da un link "#unisciti=…": il codice è già qui
  useEffect(() => {
    const dalLink = () => {
      const h = location.hash;
      if (h.includes('unisciti=')) { try { setC(leggiQR(h)); setErr(null); setFase('conferma'); } catch (e) { setErr((e as Error).message); } history.replaceState(null, '', '#/unisciti'); }
    };
    dalLink();
    addEventListener('hashchange', dalLink);
    registraEvento('schermata', 'unisciti');
    return () => removeEventListener('hashchange', dalLink);
  }, []);
  function letto(t: string) {
    try { setC(leggiQR(t)); setErr(null); setFase('conferma'); } catch (e) { setErr((e as Error).message); }
  }
  async function unisciti() {
    if (!c) return;
    setFase('scarico'); setErr(null);
    try {
      const r = await uniscitiAlViaggio(c);
      const dest = DESTINAZIONI.find((d) => d.id === r.destinazione)?.nome ?? 'il viaggio';
      setEsito({ da: r.da, dest, dal: r.dal, al: r.al });
      await p.dati.ricarica();
      setFase('fatto');
    } catch (e) { setErr(e instanceof ErroreRete ? e.message : 'Non riesco a scaricare il viaggio. Riprovate.'); setFase('conferma'); registraEvento('errore', 'unisciti'); }
  }
  const data = (d?: string) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }) : '');
  return (
    <div class="nv">
      <div class="ntop" style="border:0">
        <a class="ib" href={p.dati.viaggio && fase === 'fatto' ? '#/adesso' : '#/adesso'} aria-label="Indietro"><IC.back /></a>
        <div class="tt"><div class="sub">Unisciti a un viaggio</div></div>
      </div>
      <div class="pg">
        {fase === 'fatto' && esito ? <>
          <h1 class="h1x">Vi siete uniti al viaggio di {esito.da}</h1>
          <div class="lead">{esito.dest}{esito.dal ? `, dal ${data(esito.dal)} al ${data(esito.al)}` : ''}. Da adesso i due telefoni vedono lo stesso viaggio: un cambio fatto su uno arriva sull'altro in pochi secondi.</div>
          <div class="avv info"><span class="ic"><IC.lock /></span><span><b>Restano su questo telefono</b>Chiavi di Claude e Google, tema, posizione e stato di Adesso non arrivano dall'altro telefono e non ci vanno.</span></div>
          <div style="height:110px" />
        </> : <>
          <h1 class="h1x">Inquadrate il codice dell'altro telefono</h1>
          <div class="lead">Sul telefono che ha già il viaggio aprite Impostazioni › Telefoni collegati: compare un codice QR. Inquadratelo qui, oppure incollate il link che vi ha mandato.</div>
          {!statoRete(p.imp.servizioUrl).attivo && fase === 'scegli' && <p class="nnota" style="margin-top:10px">Non serve configurare nulla qui: l'indirizzo del servizio è dentro il codice.</p>}
          {fase === 'camera' && <Camera letto={letto} errore={(m) => { setErr(m); setFase('scegli'); }} />}
          {fase === 'incolla' && <div style="margin-top:14px">
            <label class="lbl" for="link">Link o codice ricevuto</label>
            <textarea id="link" class="ncampo" style="width:100%;min-height:96px;margin-top:6px;padding:12px;font-size:16px;border-radius:14px" value={testo} onInput={(e) => setTesto((e.target as HTMLTextAreaElement).value)} placeholder="https://…#unisciti=VIAGGIO1:…" />
          </div>}
          {fase === 'conferma' && c && <div class="avv info" style="margin-top:14px"><span class="ic"><IC.info /></span><span><b>Codice letto</b>{p.dati.viaggio ? 'Su questo telefono c\'è già un viaggio: verrà sostituito da quello condiviso. Le impostazioni e le chiavi restano.' : 'Scarico il viaggio, lo decifro qui e lo vedrete com\'è sull\'altro telefono.'}</span></div>}
          {fase === 'scarico' && <div class="avv info" style="margin-top:14px" role="status"><span class="ic"><IC.info /></span><span><b>Scarico il viaggio…</b>Lo decifro su questo telefono.</span></div>}
          {fase === 'scegli' && <div class="qr-box" aria-hidden="true"><span /><span /><span /><span /></div>}
          {err && <div class="avv" role="alert" style="margin-top:14px"><span class="ic"><IC.warn /></span><span>{err}</span></div>}
          <div style="height:160px" />
        </>}
      </div>
      <div class="cta">
        {fase === 'fatto' && <a class="nb tx full" href="#/adesso">Apri il viaggio</a>}
        {fase === 'scegli' && <><button class="nb tx full" onClick={() => { setErr(null); setFase('camera'); }}>Inquadra il codice</button><button class="nb ln full" style="margin-top:8px" onClick={() => setFase('incolla')}>Incolla il link</button></>}
        {fase === 'camera' && <button class="nb ln full" onClick={() => setFase('incolla')}>Incolla il link invece</button>}
        {fase === 'incolla' && <><button class="nb tx full" disabled={!testo.trim()} onClick={() => letto(testo)}>Continua</button><button class="nb ln full" style="margin-top:8px" onClick={() => setFase('scegli')}>Indietro</button></>}
        {(fase === 'conferma' || fase === 'scarico') && <><button class="nb tx full" disabled={fase === 'scarico'} onClick={unisciti}>{fase === 'scarico' ? 'Un momento…' : 'Unisciti al viaggio'}</button><button class="nb ln full" style="margin-top:8px" onClick={() => { setC(null); setFase('scegli'); }}>Annulla</button></>}
      </div>
    </div>
  );
}

/** Fotocamera e lettura del QR con jsQR (iPhone Safari non ha BarcodeDetector). Il permesso si chiede solo qui. */
function Camera(p: { letto: (t: string) => void; errore: (m: string) => void }) {
  const v = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let flusso: MediaStream | null = null, fermo = false;
    const tela = document.createElement('canvas');
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { p.errore('Questo browser non può usare la fotocamera: incollate il link.'); return; }
      try { flusso = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); }
      catch { p.errore('Fotocamera non permessa. Potete permetterla dalle impostazioni del browser, oppure incollare il link.'); return; }
      if (fermo) { flusso.getTracks().forEach((t) => t.stop()); return; }
      const { default: jsQR } = await import('jsqr');
      const el = v.current!;
      el.srcObject = flusso; await el.play().catch(() => {});
      const giro = () => {
        if (fermo) return;
        if (el.videoWidth) {
          const w = Math.min(640, el.videoWidth), h = Math.round(el.videoHeight * (w / el.videoWidth));
          tela.width = w; tela.height = h;
          const c = tela.getContext('2d', { willReadFrequently: true })!;
          c.drawImage(el, 0, 0, w, h);
          const r = jsQR(c.getImageData(0, 0, w, h).data, w, h);
          if (r?.data) { fermo = true; flusso?.getTracks().forEach((t) => t.stop()); p.letto(r.data); return; }
        }
        setTimeout(() => requestAnimationFrame(giro), 150);
      };
      giro();
    })();
    return () => { fermo = true; flusso?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return <div class="ins-cam"><video ref={v} playsInline muted /><div class="mira" /></div>;
}

// ---------- stato discreto e conflitti (montati una volta nell'app) ----------

export function StatoInsieme() {
  const s = useSituazione();
  const [arrivo, setArrivo] = useState<string | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const f = (e: Event) => { const d = (e as CustomEvent<{ da: string; cosa: string[] }>).detail; if (!d?.da) return; setArrivo(`Aggiornato da ${d.da}`); clearTimeout(t); t = setTimeout(() => setArrivo(null), 4000); };
    addEventListener('viaggio-aggiornato', f);
    return () => { removeEventListener('viaggio-aggiornato', f); clearTimeout(t); };
  }, []);
  if (s.tipo === 'senza-rete' && s.inCoda) return <div class="ins-chip w" role="status">{testoSituazione(s)}</div>;
  if (arrivo) return <div class="ins-chip" role="status">{arrivo} · adesso</div>;
  return null;
}

/** Due cambi sulla stessa tappa: prima di applicare quello arrivato si mostra cosa cambia, e decidete voi. */
export function ConflittiInsieme(p: { dati: Dati; imp: Imp }) {
  const ctx = useCtx(p.dati, p.imp);
  const [l, setL] = useState(conflitti());
  useEffect(() => {
    const f = () => setL([...conflitti()]);
    addEventListener('insieme-stato', f); addEventListener('viaggio-aggiornato', f);
    return () => { removeEventListener('insieme-stato', f); removeEventListener('viaggio-aggiornato', f); };
  }, []);
  const c = l[0];
  if (!c || !ctx) return null;
  const loro = risolvi(c, 'loro');
  const diff = cosaCambia(c.mio ? [c.mio] : [], loro ? [loro] : [], (d) => ctx.contesto(d));
  const giorno = new Date(c.data + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric' });
  const nomi = c.tappe.map((id) => { const v = [...(c.mio?.voci ?? []), ...(c.loro?.voci ?? []), ...(c.base?.voci ?? [])].find((x) => x.id === id); return v ? (v.luogoId ? ctx.mappa[v.luogoId]?.nome : v.testo) ?? 'una tappa' : id === '#titolo' ? 'il titolo del giorno' : 'una tappa'; });
  const decidi = async (s: 'mio' | 'loro') => { await decidiConflitto(c.data, s); await ctx.ricarica(); toast(s === 'loro' ? `Tenuta la versione di ${c.da}` : 'Tenuta la vostra: parte verso l\'altro telefono'); };
  return <div class="gd"><div class="vel" /><div class="sheet" role="dialog" aria-modal="true" aria-label="Stessa tappa cambiata su due telefoni">
    <div class="lbl">Due telefoni</div>
    <h3 style="margin-top:6px">{c.da} ha cambiato {nomi.join(', ')}</h3>
    <div class="mu" style="font-size:14px">{giorno}, alle {new Date(c.ora).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}. Anche qui l'avevate cambiata e il vostro cambio non era ancora partito. Se tenete la loro versione, ecco cosa cambia:</div>
    <div class="diff">{diff.righe.length ? diff.righe.map((r) => <div class="dr"><span class="g">{r.data ? Number(r.data.slice(8)) + ' dic' : ''}</span><div>
      {r.tipo === 'tolta' ? <><s>{hm(r.prima!)} {r.nome}</s><div class="w">tolta</div></> : r.tipo === 'aggiunta' ? <><div class="nv">{hm(r.dopo!)} {r.nome}</div><div class="w">torna nel piano</div></>
        : r.prima !== undefined && r.dopo !== undefined ? <><s>{hm(r.prima)} {r.nome}</s><div class="nv">{hm(r.dopo)} {r.nome}</div></> : <><b style="font-weight:600">{r.nome}</b><div class="mu" style="font-size:13px">{r.testo}</div></>}
    </div></div>) : <div class="dr"><span class="g" /><div>Gli orari non cambiano.</div></div>}</div>
    <div class="row2"><button class="db tx" onClick={() => decidi('loro')}>Tieni la loro</button><button class="db ln" onClick={() => decidi('mio')}>Tieni la vostra</button></div>
    <p class="dnota">Quello che scegliete diventa il piano di tutti e due i telefoni.</p>
  </div></div>;
}

// ---------- note del viaggio (Strumenti) ----------

export function NoteViaggio() {
  const [l, setL] = useState<Nota[]>([]);
  const [t, setT] = useState('');
  useEffect(() => {
    const f = () => leggiNote().then(setL);
    f(); addEventListener('viaggio-aggiornato', f);
    return () => removeEventListener('viaggio-aggiornato', f);
  }, []);
  async function aggiungi() {
    const testo = t.trim();
    if (!testo) return;
    const n: Nota = { id: Math.random().toString(36).slice(2, 10), testo: testo.slice(0, 500), quando: new Date().toISOString(), chi: questoTelefono()?.nome ?? 'Questo telefono' };
    const nuove = [n, ...(await leggiNote())];
    await memorizza('note', nuove);
    setL(nuove); setT('');
    registraEvento('azione', 'nota aggiunta');
  }
  const quando = (iso: string) => new Date(iso).toLocaleString('it-IT', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  return <>
    <p style="font-size:15px">Appunti per tutti e due: cosa comprare, un posto visto per strada, un orario da ricordare. Con i telefoni collegati compaiono anche sull'altro.</p>
    <div class="comp" style="margin-top:12px"><input aria-label="Nuova nota" placeholder="Scrivete una nota" value={t} maxLength={500} onInput={(e) => setT((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') aggiungi(); }} /><button aria-label="Aggiungi la nota" onClick={aggiungi}><GI.send /></button></div>
    <div class="grp" style="margin-top:14px">{l.length ? l.slice(0, 30).map((n) => <div class="ri"><span class="c"><b style="font-weight:500">{n.testo}</b><small>{n.chi} · {quando(n.quando)}</small></span>
      <button class="ib" style="background:none" aria-label="Togli la nota" onClick={async () => { const x = (await leggiNote()).filter((y) => y.id !== n.id); await memorizza('note', x); setL(x); }}><GI.x /></button></div>)
      : <div class="ri"><span class="c"><small>Nessuna nota ancora.</small></span></div>}</div>
  </>;
}

// ---------- Impostazioni › Diario d'uso ----------

export function DiarioUso(p: { imp: Imp; salva: Salva }) {
  const [l, setL] = useState<EventoDiario[]>([]);
  const acceso = !p.imp.diarioSpento;
  useEffect(() => { leggiDiario().then(setL); }, [acceso]);
  const ora = (iso: string) => new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return <>
    <label class="ri interruttore">
      <span class="c"><b>Diario d'uso</b><small>{acceso ? 'Acceso: annota quali schermate aprite, le azioni e gli errori, senza testi né luoghi. Resta su questo telefono.' : 'Spento: non annota nulla.'}</small></span>
      <input type="checkbox" role="switch" class="sw" aria-label="Diario d'uso" checked={acceso} onChange={(e) => { const v = (e.target as HTMLInputElement).checked; p.salva((i) => ({ ...i, diarioSpento: !v })); }} />
    </label>
    <div class="blk">
      <b style="display:block;font-size:15px;font-weight:600">{l.length} {l.length === 1 ? 'evento' : 'eventi'} su questo telefono</b>
      {l.length > 0 && <div style="display:grid;grid-template-columns:auto 1fr;gap:2px 12px;font-size:13px;margin-top:8px">{l.slice(-6).reverse().map((e) => <><span class="mu num">{ora(e.quando)}</span><span>{e.tipo === 'errore' ? 'Errore: ' : e.tipo === 'schermata' ? 'Aperta: ' : ''}{e.nome}</span></>)}</div>}
      <div class="row2">
        <button class="db ln sm" disabled={!l.length} onClick={async () => { const b = await esportaDiario(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `diario-viaggio-${new Date().toISOString().slice(0, 10)}.json`; a.click(); }}>Esporta</button>
        <button class="db ln sm" disabled={!l.length} onClick={async () => { await svuotaDiario(); setL([]); }}>Svuota</button>
      </div>
      <p class="dnota">Serve a capire dove l'app vi fa inciampare. Non parte da solo: lo esportate voi, se volete mandarlo.</p>
    </div>
  </>;
}
