// Creare il viaggio: rifatto dal prototipo approvato (percorsi/nuovo). Cinque passi, ognuno si salva subito.
// 1 Dove e quando · 2 Prenotazioni (fogli per voli, alloggio, treni, biglietti) · 3 Logistica (catena porta-alloggio) · 4 Chiave e dati · 5 Cartolina
import './crea.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { claudeDisponibile } from '../ai/simulato';
import { DESTINAZIONI, cercaDestinazione, type Destinazione } from '../motore/destinazioni';
import { notti, oraIn, istante, sposta } from '../motore/date';
import { controllaPrenotazione, inOrdine, unisciStessoVolo, stimaArrivo, type Prenotazione, type Estratta } from '../motore/prenotazioni';
import { leggiLinkMappe } from '../motore/mappe';
import { catenaVisiva, opzioniVere, primoPasso, chiavePosizione, nomePosto, totaleTrasferimento, type Nodo } from '../motore/catena';
import { scalo } from '../motore/aeroporti';
import type { Tratta, Mezzo } from '../motore/logistica';
import { fiorini, euro, inEuro } from '../motore/valuta';
import { salvaViaggio, salvaPrenotazione, togliPrenotazione, salvaTratta, aggiungiImmagini, type Viaggio, type Impostazioni } from '../dati/db';
import { leggiPrenotazioni, testoDaPdf, fotoInBase64, type Origine } from '../ai/prenotazioni';
import { verificaChiave, pulisciChiave } from '../ai/chiave';
import { ErroreAI } from '../ai/claude';
import { trovaAlloggio, type Posizione } from '../servizi/posizione';
import { tempiGoogle } from '../servizi/trasferimenti';
import { SoluzioniMezzi } from '../ui/mezzi-pigro';
import { riassunto, type Soluzione } from '../motore/mezzi';
import { MARGINE } from '../motore/logistica';
import { Mappa } from '../ui/mappa';
import { Testata, Piede, Tasto, Foglio, Firma, RigaLuogo, avvisa } from '../ui/sistema';
import { Icone } from '../ui/icone';
import { iconaMezzo } from '../ui/icone';
import type { Dati, Salva } from '../main';
import { temaDa } from '../motore/tema';
import { BUDAPEST } from '../motore/tramonto';

export const PASSI = ['Dove e quando', 'Prenotazioni', 'Logistica', 'Chiave e dati', 'Cartolina'];
const N = PASSI.length;
const nuovoId = () => Math.random().toString(36).slice(2, 10);
const vai = (n: number) => { location.hash = `#/crea/${n}`; };

// ---------- icone del prototipo ----------
const S = { fill: 'none', stroke: 'currentColor', 'stroke-width': 2 } as const;
export const IC = {
  back: () => <svg width="20" height="20" viewBox="0 0 24 24" {...S} stroke-width={2.2}><path d="M15 5l-7 7 7 7" /></svg>,
  chk: () => <svg width="16" height="16" viewBox="0 0 24 24" {...S} stroke-width={3}><path d="M5 12l5 5 9-10" /></svg>,
  plane: () => <svg width="20" height="20" viewBox="0 0 24 24" {...S}><path d="M3 13l18-7-5 16-4-6z" /><path d="M12 16l9-10" /></svg>,
  bed: () => <svg width="20" height="20" viewBox="0 0 24 24" {...S}><path d="M3 18V7M3 14h18v4M21 14v-3a3 3 0 00-3-3h-7v6" /><circle cx="7" cy="11" r="2" /></svg>,
  train: () => <svg width="20" height="20" viewBox="0 0 24 24" {...S}><rect x="5" y="3" width="14" height="14" rx="3" /><path d="M5 10h14M8 21l2-4M16 21l-2-4" /></svg>,
  tick: () => <svg width="20" height="20" viewBox="0 0 24 24" {...S}><path d="M4 8h16v3a2 2 0 000 4v3H4v-3a2 2 0 000-4z" /><path d="M14 8v10" stroke-dasharray="2 2" /></svg>,
  lock: () => <svg width="14" height="14" viewBox="0 0 24 24" {...S} stroke-width={2.2}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>,
  spark: () => <svg width="14" height="14" viewBox="0 0 24 24" {...S} stroke-width={2.2}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" /></svg>,
  moon: () => <svg width="18" height="18" viewBox="0 0 24 24" {...S}><path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z" /></svg>,
  sun: () => <svg width="18" height="18" viewBox="0 0 24 24" {...S}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>,
  casa: () => <svg width="20" height="20" viewBox="0 0 24 24" {...S}><path d="M4 11l8-7 8 7v9H4z" /></svg>,
  warn: () => <svg width="20" height="20" viewBox="0 0 24 24" {...S}><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17h.01" /></svg>,
  info: () => <svg width="20" height="20" viewBox="0 0 24 24" {...S}><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7h.01" /></svg>,
  doc: () => <svg width="18" height="18" viewBox="0 0 24 24" {...S}><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5" /></svg>,
  foto: () => <svg width="18" height="18" viewBox="0 0 24 24" {...S}><path d="M4 8h3l2-2.5h6L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>,
  voce: () => <svg width="18" height="18" viewBox="0 0 24 24" {...S}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" /></svg>,
  incolla: () => <svg width="18" height="18" viewBox="0 0 24 24" {...S}><rect x="6" y="4" width="12" height="17" rx="2" /><path d="M9 4V3h6v1" /></svg>,
};

const FUSO_ITALIA = ['Europe/Rome', 'Europe/Budapest', 'Europe/Vienna', 'Europe/Prague', 'Europe/Warsaw', 'Europe/Berlin', 'Europe/Paris', 'Europe/Amsterdam', 'Europe/Copenhagen'];
const VALUTE: Record<string, string> = { HUF: 'fiorino ungherese (Ft)', EUR: 'euro (€)', CZK: 'corona ceca (Kč)', PLN: 'złoty polacco (zł)', GBP: 'sterlina (£)', CHF: 'franco svizzero', DKK: 'corona danese (kr)' };
const CHI = [['solo', 'Da solo'], ['due', 'In due'], ['fam', 'Famiglia'], ['amici', 'Amici']] as const;
const CHI_TXT = { solo: 'da solo', due: 'in due', fam: 'in famiglia', amici: 'con gli amici' } as const;
const giornoLungo = (d: string) => new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));
const dataCorta = (d: string) => new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));
const maiusc = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const destDi = (v: Viaggio) => DESTINAZIONI.find((d) => d.id === v.destinazione)!;

/** "si parte domani", "si parte tra 3 giorni" (calcolato sul calendario della destinazione). */
export function quandoSiParte(dal: string, fuso: string, adesso = new Date()): string {
  const oggi = new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(adesso);
  const g = notti(oggi, dal);
  return g < 0 ? 'viaggio in corso' : g === 0 ? 'si parte oggi' : g === 1 ? 'si parte domani' : `si parte tra ${g} giorni`;
}

export const toast = avvisa;

export function Crea(p: { passo: number; dati: Dati; imp: Impostazioni; salva: Salva }) {
  const { viaggio } = p.dati;
  const passo = viaggio ? Math.min(p.passo, N) : 1;
  return (
    <div class="nv crea">
      {passo === 1 && <Passo1 dati={p.dati} imp={p.imp} salva={p.salva} />}
      {passo === 2 && viaggio && <Passo2 dati={p.dati} imp={p.imp} salva={p.salva} />}
      {passo === 3 && viaggio && <Passo3 dati={p.dati} imp={p.imp} salva={p.salva} />}
      {passo === 4 && viaggio && <Passo4 dati={p.dati} imp={p.imp} salva={p.salva} />}
      {passo === 5 && viaggio && <Passo5 dati={p.dati} imp={p.imp} salva={p.salva} />}
    </div>
  );
}

type PP = { dati: Dati; imp: Impostazioni; salva: Salva };

export function BottoneTema(p: { salva: Salva; imp: Impostazioni }) {
  const notte = temaDa(p.imp.tema, new Date(), BUDAPEST) === 'B';
  return <button class="ib" aria-label={notte ? 'Tema chiaro' : 'Tema notte'} onClick={() => p.salva((i) => ({ ...i, tema: notte ? 'chiaro' : 'notte' }))}>{notte ? <IC.sun /> : <IC.moon />}</button>;
}

function Testa(p: { n: number; salva: Salva; imp: Impostazioni; pronto?: boolean; titolo: string }) {
  return (
    <>
      <Testata titolo={p.titolo} sotto={`${p.pronto ? 'Il viaggio' : 'Nuovo viaggio'} · passo ${p.n} di ${N}`} indietro={() => { location.hash = p.n <= 1 ? '#/adesso' : `#/crea/${p.n - 1}`; }} />
      <div class="step"><div class="prog2" aria-hidden="true">{PASSI.map((_, i) => <i class={i < p.n ? 'on' : ''} />)}</div></div>
    </>
  );
}

function Cta(p: { children: ComponentChildren; nota?: string }) {
  return <Piede>{p.children}{p.nota && <div class="u-did">{p.nota}</div>}</Piede>;
}

// ---------- 1. Dove e quando ----------
function Passo1(p: PP) {
  const v = p.dati.viaggio;
  const [citta, setCitta] = useState(v ? destDi(v).nome : '');
  const [dal, setDal] = useState(v?.dal ?? '');
  const [al, setAl] = useState(v?.al ?? '');
  const [chi, setChi] = useState<NonNullable<Viaggio['chi']>>(v?.chi ?? (v?.persone === 1 ? 'solo' : 'due'));
  const [persone, setPersone] = useState(v?.persone && v.persone > 2 ? v.persone : 4);
  const [nomi, setNomi] = useState(v?.nomi ?? '');
  const dest = cercaDestinazione(citta);
  const n = dal && al ? notti(dal, al) : 0;
  const ok = !!dest && !!dal && !!al && n > 0;
  const quanti = chi === 'solo' ? 1 : chi === 'due' ? 2 : persone;
  async function salva() {
    const nuovo: Viaggio = { ...(v ?? { id: nuovoId(), stato: 'bozza', creato: new Date().toISOString() }), destinazione: dest!.id, dal, al, persone: quanti, chi, nomi: nomi.trim() || undefined };
    await salvaViaggio(nuovo); await p.dati.ricarica(); vai(2);
  }
  const fuso = dest ? (dest.fuso === 'Europe/Rome' || FUSO_ITALIA.includes(dest.fuso) ? "stesso fuso orario dell'Italia" : "un'ora indietro rispetto all'Italia") : '';
  return (
    <>
      <Testa n={1} salva={p.salva} imp={p.imp} pronto={v?.stato === 'pronto'} titolo="Dove andate, e quando?" />
      <div class="pg">
        <div class="lead">Bastano tre dati per iniziare.</div>
        <div class="ncampo"><label for="citta">Destinazione</label>
          <input class="inp" id="citta" list="citta-note" value={citta} autoComplete="off" placeholder="Budapest" onInput={(e) => setCitta((e.target as HTMLInputElement).value)} />
          <datalist id="citta-note">{DESTINAZIONI.map((d) => <option value={d.nome} />)}</datalist>
          {dest ? <div class="conto">{dest.paese} · {VALUTE[dest.valuta]} · {fuso}</div>
            : citta ? <div class="conto" style="color:var(--warn)">Non conosco ancora questa città. Per ora: {DESTINAZIONI.map((d) => d.nome).join(', ')}.</div> : null}
        </div>
        <div class="ncampo"><label>Date</label>
          <div class="ndate">
            <label><small>Partenza</small><input id="dal" type="date" value={dal} onInput={(e) => setDal((e.target as HTMLInputElement).value)} /></label>
            <label><small>Ritorno</small><input id="al" type="date" value={al} min={dal} onInput={(e) => setAl((e.target as HTMLInputElement).value)} /></label>
          </div>
          {dal && al && n <= 0 && <div class="conto" style="color:var(--warn)">La data di ritorno deve venire dopo quella di partenza.</div>}
          {n > 0 && <div class="conto">{n + 1} giorni, {n} {n === 1 ? 'notte' : 'notti'} · {quandoSiParte(dal, dest?.fuso ?? 'Europe/Rome')}</div>}
        </div>
        <div class="ncampo"><label>Chi viaggia</label>
          <div class="nopz" role="radiogroup" aria-label="Chi viaggia">{CHI.map(([k, t]) => <button role="radio" aria-checked={chi === k} class={chi === k ? 'on' : ''} onClick={() => setChi(k)}>{t}</button>)}</div>
          {(chi === 'fam' || chi === 'amici') && <div class="nopz" style="margin-top:8px" role="radiogroup" aria-label="Quanti siete">{[3, 4, 5, 6].map((x) => <button role="radio" aria-checked={persone === x} class={persone === x ? 'on' : ''} onClick={() => setPersone(x)}>{x} persone</button>)}</div>}
          <input class="inp" id="nomi" style="margin-top:8px;font-size:16px;font-weight:500" placeholder="Come vi chiamo? (facoltativo)" value={nomi} onInput={(e) => setNomi((e.target as HTMLInputElement).value)} />
        </div>
      <Cta><Tasto largo disabled={!ok} onClick={salva}>Continua</Tasto></Cta>
      </div>
    </>
  );
}

// ---------- 2. Prenotazioni ----------
type Foglio = 'volo' | 'casa' | 'treno' | 'big';
const TIPI_FOGLIO: Record<Foglio, Prenotazione['tipo'][]> = { volo: ['volo'], casa: ['alloggio'], treno: ['treno', 'bus'], big: ['altro'] };

function Passo2(p: PP) {
  const v = p.dati.viaggio!;
  const [foglio, setFoglio] = useState<Foglio | null>(null);
  const conf = p.dati.prenotazioni.filter((x) => x.confermata);
  const di = (f: Foglio) => conf.filter((x) => TIPI_FOGLIO[f].includes(x.tipo));
  const voli = inOrdine(di('volo'));
  const pass = Math.max(0, ...voli.map((x) => x.ospiti ?? x.passeggeri?.length ?? 0));
  const okVoli = voli.length ? `${voli.map((x) => (x.partenza?.data ? dataCorta(x.partenza.data) : '?') + ' ' + (x.partenza?.codice ?? x.partenza?.luogo ?? '') + ' › ' + (x.arrivo?.codice ?? x.arrivo?.luogo ?? '')).join(' · ')}${pass ? ` · ${pass} ${pass === 1 ? 'passeggero' : 'passeggeri'}` : ''}` : '';
  const a = v.alloggio;
  const okCasa = a?.confermata ? `${a.nome ?? a.zona ?? 'Alloggio'}${di('casa')[0]?.alloggio?.checkin_ora ? ' · check-in ' + di('casa')[0].alloggio!.checkin_ora : ''}` : '';
  const treni = di('treno');
  const fatti = [voli.length > 0, !!a?.confermata, treni.length > 0, di('big').length > 0].filter(Boolean).length;
  const fx = (k: Foglio, Ic: () => preact.JSX.Element, n: string, d: string, okTxt: string) => {
    const ok = !!okTxt;
    return (
      <button class={`fx ${ok ? 'ok' : ''}`} onClick={() => setFoglio(k)} aria-label={`${n}: ${ok ? okTxt : d}`}>
        <span class="ic">{ok ? <IC.chk /> : <Ic />}</span><span style="flex:1;min-width:0"><b>{n}</b><small>{ok ? okTxt : d}</small></span><span class="pl">{ok ? 'Fatto' : <Icone.avanti />}</span>
      </button>
    );
  };
  return (
    <>
      <Testa n={2} salva={p.salva} imp={p.imp} pronto={v.stato === 'pronto'} titolo="Cosa avete già prenotato?" />
      <div class="pg">
        <div class="lead">Mail, PDF, screenshot o a voce: leggo io, voi controllate.</div>
        <div class="fis">
          {fx('volo', IC.plane, 'Voli', "la mail di conferma o le carte d'imbarco", okVoli)}
          {fx('casa', IC.bed, 'Alloggio', 'un link di Google Maps, oppure nome e indirizzo', okCasa)}
          {fx('treno', IC.train, 'Treni e altri trasferimenti', "per arrivare all'aeroporto, per esempio", treni.length ? `${treni.length} ${treni.every((x) => x.tipo === 'treno') ? (treni.length === 1 ? 'treno' : 'treni') : (treni.length === 1 ? 'trasferimento' : 'trasferimenti')}: ${inOrdine(treni).map((x) => x.titolo).join(', ')}` : '')}
          {fx('big', IC.tick, 'Biglietti ed eventi', 'visite, spettacoli, crociere', di('big').length ? di('big').map((x) => x.titolo).join(', ') : '')}
        </div>
      <Cta nota={fatti ? `${fatti} ${fatti === 1 ? 'cosa fissata' : 'cose fissate'}` : 'Potete aggiungerle anche dopo'}>{fatti ? <Tasto largo onClick={() => vai(3)}>Continua</Tasto> : <Tasto tipo="sec" largo onClick={() => vai(3)}>Salta per ora</Tasto>}</Cta>
      </div>
      {foglio && foglio !== 'casa' && <FoglioLettura tipo={foglio} dati={p.dati} imp={p.imp} chiudi={() => setFoglio(null)} />}
      {foglio === 'casa' && <FoglioAlloggio dati={p.dati} imp={p.imp} chiudi={() => setFoglio(null)} />}
    </>
  );
}

export function FoglioBase(p: { chiudi: () => void; children: ComponentChildren; etichetta: string; titolo?: string }) {
  return <Foglio chiudi={p.chiudi} etichetta={p.etichetta} titolo={p.titolo ?? p.etichetta} classe="nv-foglio sheet">{p.children}</Foglio>;
}

const TESTI: Record<Exclude<Foglio, 'casa'>, { t: string; d: string; ph: string }> = {
  volo: { t: 'Voli', d: "Incollate la mail di conferma, oppure caricate il PDF o la foto delle carte d'imbarco (anche una per persona).", ph: 'Incollate qui la conferma, o scrivetela come la direste…' },
  treno: { t: 'Treni e trasferimenti', d: 'Incollate i biglietti del treno, caricate lo screenshot della mail o scrivete gli orari.', ph: 'Per esempio: treno 14:10 da Gioia del Colle a Bari Centrale…' },
  big: { t: 'Biglietti ed eventi', d: 'Incollate le conferme di visite, spettacoli e crociere.', ph: 'Incollate qui…' },
};

type Riconoscimento = { start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; lang: string; interimResults: boolean };
function voceDisponibile(): (new () => Riconoscimento) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Riconoscimento; webkitSpeechRecognition?: new () => Riconoscimento };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Strumenti per dare un documento: incolla, PDF, foto/screenshot, voce. */
function Fonti(p: { pdf?: boolean; foto: (f: File[]) => void; pdfFile: (f: File) => void; testo: (t: string) => void; spento: boolean; area: () => HTMLTextAreaElement | HTMLInputElement | null }) {
  const [ascolto, setAscolto] = useState(false);
  const rec = useRef<Riconoscimento | null>(null);
  const file = (cb: (f: File) => void) => (e: Event) => { const i = e.target as HTMLInputElement; const f = i.files?.[0]; i.value = ''; if (f) cb(f); };
  const files = (cb: (f: File[]) => void) => (e: Event) => { const i = e.target as HTMLInputElement; const f = [...(i.files ?? [])]; i.value = ''; if (f.length) cb(f); };
  async function incolla() {
    try { const t = await navigator.clipboard.readText(); if (t) p.testo(t); else toast('Negli appunti non c\'è testo.'); }
    catch { p.area()?.focus(); toast('Tenete premuto nel riquadro e scegliete Incolla.'); }
  }
  function voce() {
    const R = voceDisponibile();
    if (!R) { p.area()?.focus(); toast('Su questo telefono la voce nell\'app non c\'è: usate il microfono della tastiera.'); return; }
    if (ascolto) { rec.current?.stop(); return; }
    const r = new R(); r.lang = 'it-IT'; r.interimResults = false; rec.current = r;
    r.onresult = (e) => { const t = Array.from(e.results).map((x) => x[0].transcript).join(' '); p.testo(t); };
    r.onend = () => setAscolto(false); r.onerror = () => { setAscolto(false); toast('Non ho sentito: riprovate o scrivete.'); };
    setAscolto(true); r.start();
  }
  return (
    <div class="fonti">
      <button onClick={incolla} disabled={p.spento}><IC.incolla />Incolla</button>
      {p.pdf !== false && <label class={p.spento ? 'spento' : ''}><IC.doc />PDF<input type="file" accept="application/pdf" class="nascosto" disabled={p.spento} onChange={file(p.pdfFile)} /></label>}
      <label class={p.spento ? 'spento' : ''}><IC.foto />Foto<input type="file" accept="image/*" multiple class="nascosto" disabled={p.spento} onChange={files(p.foto)} /></label>
      <button onClick={voce} disabled={p.spento} aria-pressed={ascolto}><IC.voce />{ascolto ? 'Ascolto…' : 'A voce'}</button>
    </div>
  );
}

/** Legge un documento con l'AI. Il codice nasconde codici, indirizzi e nomi prima dell'invio (testo e PDF). */
function useLettura(dati: Dati, imp: Impostazioni, iniziali: Prenotazione[] = []) {
  const v = dati.viaggio!;
  const [inCorso, setInCorso] = useState<string | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [lette, setLette] = useState<Prenotazione[]>(iniziali);
  async function leggi(origine: Origine, fonte: Prenotazione['fonte'], immagine?: Blob, etichetta?: string): Promise<boolean> {
    setErrore(null); setInCorso(etichetta ?? (fonte === 'foto' ? 'Leggo la foto…' : 'Leggo i dati…'));
    try {
      const r = await leggiPrenotazioni({ origine, chiave: imp.chiave ?? '', livello: imp.livello, viaggio: { dal: v.dal, al: v.al, destinazione: destDi(v).nome },
        nomi: [...new Set([...dati.prenotazioni, ...lette].flatMap((x) => x.passeggeri ?? []).concat(v.nomi ? v.nomi.split(/\s*(?:,|\be\b)\s*/) : []))] });
      if (!r.prenotazioni.length) setErrore('Non ho trovato prenotazioni qui dentro. Provate con un altro documento, o scrivete i dati.');
      // l'immagine (carta d'imbarco, biglietto con QR) resta sul telefono, legata alla prenotazione: si apre in Documenti anche senza rete
      const nuove = r.prenotazioni.map((e, k) => ({ ...e, id: nuovoId(), fonte, confermata: false, ...(immagine && k === 0 && e.tipo !== 'alloggio' ? { immagini: [immagine] } : {}) }) as Prenotazione);
      setLette((x) => unisciStessoVolo([...x, ...nuove]).map(stimaArrivo));
      return nuove.length > 0;
    } catch (e) {
      setErrore(e instanceof ErroreAI ? e.message : 'Qualcosa non è andato. Riprovate.');
      return false;
    } finally { setInCorso(null); }
  }
  async function pdf(f: File) {
    try { setInCorso('Leggo il PDF sul telefono…'); const t = await testoDaPdf(f); if (t.trim().length < 20) { setInCorso(null); setErrore('Questo PDF non contiene testo (forse è una scansione): provate con una foto.'); return; } await leggi({ tipo: 'pdf', testo: t }, 'pdf'); }
    catch { setInCorso(null); setErrore('Non riesco ad aprire questo PDF.'); }
  }
  async function foto(fs: File[]) {
    for (const [i, f] of fs.entries()) {
      const di = fs.length > 1 ? ` ${i + 1} di ${fs.length}` : '';
      try { setInCorso(`Preparo la foto${di}…`); const b = await fotoInBase64(f); await leggi({ tipo: 'foto', ...b }, 'foto', f, `Leggo la foto${di}…`); }
      catch { setInCorso(null); setErrore('Non riesco ad aprire questa immagine.'); }
    }
  }
  return { inCorso, errore, setErrore, lette, setLette, leggi, pdf, foto };
}

/** Un dato coperto (classe "mai"): si vede toccando, resta solo sul telefono. */
function Coperto(p: { valore: string }) {
  const [vedi, setVedi] = useState(false);
  return <button class="cop" aria-label={vedi ? 'Copri' : 'Mostra'} onClick={() => setVedi(!vedi)}>{vedi ? p.valore : '•'.repeat(Math.min(8, Math.max(5, p.valore.length)))}<small>{vedi ? 'copri' : 'mostra'}</small></button>;
}

type Riga = { k: string; nome: string; valore: string; priv?: boolean; stimato?: boolean; manca?: boolean; cambia?: (t: string) => void; tipo?: 'time' | 'date' | 'text' };

/** Righe del letto, campo per campo; si toccano per correggere. */
function Letto(p: { righe: Riga[] }) {
  const [apri, setApri] = useState<string | null>(null);
  return (
    <div class="letto">
      {p.righe.map((r) => (
        <div class={`lr ${r.priv ? 'priv' : ''} ${r.stimato || r.manca ? 'dub' : ''}`}>
          <small>{r.nome}</small>
          {apri === r.k && r.cambia
            ? <input class="inp lr-in" aria-label={r.nome} type={(r.tipo ?? 'text') as 'text'} value={r.valore} autoFocus onBlur={() => setApri(null)} onKeyDown={(e) => { if (e.key === 'Enter') setApri(null); }} onInput={(e) => r.cambia!((e.target as HTMLInputElement).value)} />
            : r.priv && r.valore ? <Coperto valore={r.valore} />
            : <button class="lr-b" disabled={!r.cambia} onClick={() => setApri(r.k)} aria-label={`${r.nome}: ${r.valore || 'manca'}. Tocca per correggere`}>
                <b>{r.valore || 'manca: toccate per scriverlo'}</b>
                {r.stimato && <span class="w">stimato dalla tratta · da confermare</span>}
              </button>}
          <span class="v">{r.priv ? <IC.lock /> : r.stimato || r.manca ? <IC.warn /> : <IC.chk />}</span>
        </div>
      ))}
    </div>
  );
}

/** Righe di una prenotazione letta (volo, treno, biglietto). */
function righePren(x: Prenotazione, cambia: (y: Prenotazione) => void): Riga[] {
  const pt = (k: 'partenza' | 'arrivo') => x[k];
  const set = (k: 'partenza' | 'arrivo', campo: 'ora' | 'data' | 'luogo', t: string) => cambia({ ...x, [k]: { ...(x[k] ?? { luogo: null, codice: null, data: null, ora: null, fuso: null }), [campo]: t || null }, stimati: campo === 'ora' && k === 'arrivo' ? (x.stimati ?? []).filter((s) => s !== 'arrivo') : x.stimati });
  const luogo = (k: 'partenza' | 'arrivo') => [pt(k)?.luogo, pt(k)?.codice && pt(k)?.codice !== pt(k)?.luogo ? `(${pt(k)!.codice})` : ''].filter(Boolean).join(' ');
  const r: Riga[] = [];
  if (x.tipo !== 'altro') {
    r.push({ k: 'tratta', nome: x.tipo === 'volo' ? 'Volo' : 'Treno', valore: [x.compagnia, x.numero].filter(Boolean).join(' ') || x.titolo, cambia: (t) => cambia({ ...x, numero: t }) });
    r.push({ k: 'pd', nome: 'Partenza', valore: `${pt('partenza')?.data ? dataCorta(pt('partenza')!.data!) : '?'} · ${luogo('partenza')}`, manca: !pt('partenza')?.data });
    r.push({ k: 'po', nome: 'Ora partenza', valore: pt('partenza')?.ora ?? '', manca: !pt('partenza')?.ora, tipo: 'time', cambia: (t) => set('partenza', 'ora', t) });
    r.push({ k: 'ad', nome: 'Arrivo', valore: luogo('arrivo'), manca: !pt('arrivo')?.luogo, cambia: (t) => set('arrivo', 'luogo', t) });
    r.push({ k: 'ao', nome: 'Ora arrivo', valore: pt('arrivo')?.ora ?? '', stimato: x.stimati?.includes('arrivo'), manca: !pt('arrivo')?.ora, tipo: 'time', cambia: (t) => set('arrivo', 'ora', t) });
  } else {
    r.push({ k: 't', nome: 'Cosa', valore: x.titolo, cambia: (t) => cambia({ ...x, titolo: t }) });
    r.push({ k: 'd', nome: 'Quando', valore: `${pt('partenza')?.data ? dataCorta(pt('partenza')!.data!) : '?'} ${pt('partenza')?.ora ?? ''}` });
  }
  const n = x.ospiti ?? x.passeggeri?.length;
  if (n) r.push({ k: 'osp', nome: 'Passeggeri', valore: `${n} ${n === 1 ? 'persona' : 'persone'}` });
  if (x.passeggeri?.length) r.push({ k: 'nomi', nome: 'Nomi', valore: x.passeggeri.join(', '), priv: true });
  if (x.codice) r.push({ k: 'cod', nome: 'Codice', valore: x.codice, priv: true });
  return r;
}

function FoglioLettura(p: { tipo: Exclude<Foglio, 'casa'>; dati: Dati; imp: Impostazioni; chiudi: () => void }) {
  const f = TESTI[p.tipo];
  const [testo, setTesto] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  // quelle già salvate di questo tipo si riaprono qui: si correggono o si tolgono
  const salvate = inOrdine(p.dati.prenotazioni.filter((x) => x.confermata && TIPI_FOGLIO[p.tipo].includes(x.tipo)));
  const L = useLettura(p.dati, p.imp, salvate);
  const [tolte, setTolte] = useState<string[]>([]);
  const modificato = L.lette.length !== salvate.length || tolte.length > 0 || L.lette.some((x) => !salvate.includes(x));
  const disp = claudeDisponibile(p.imp);
  const fotoUsata = L.lette.some((x) => x.fonte === 'foto');
  const gravi = L.lette.some((x) => controllaPrenotazione(x, p.dati.viaggio).some((c) => c.grave));
  async function conferma() {
    const ids = new Set(L.lette.map((x) => x.id));
    const gia = p.dati.prenotazioni.filter((x) => x.confermata && !ids.has(x.id) && !tolte.includes(x.id));
    for (const id of tolte) await togliPrenotazione(id);
    const unite = unisciStessoVolo([...gia, ...L.lette.map((x) => ({ ...x, confermata: true }))]);
    for (const x of unite) {
      const { immagini, ...pren } = x as Prenotazione & { immagini?: Blob[] };
      await salvaPrenotazione(pren);
      if (immagini?.length) await aggiungiImmagini(pren.id, immagini);
    }
    for (const x of L.lette) if (!unite.some((u) => u.id === x.id)) await togliPrenotazione(x.id);
    await p.dati.ricarica();
    toast(`${f.t}: salvato. Fa parte del piano`); p.chiudi();
  }
  return (
    <FoglioBase chiudi={p.chiudi} etichetta={f.t}>
      <div class="u-sec">{f.d}</div>
      <textarea ref={area} class="inp" id="incolla" style="margin-top:12px" placeholder={f.ph} value={testo} onInput={(e) => setTesto((e.target as HTMLTextAreaElement).value)} />
      <Fonti spento={!disp || !!L.inCorso} area={() => area.current} testo={(t) => setTesto((x) => (x ? x + '\n' : '') + t)} pdfFile={L.pdf} foto={L.foto} />
      {!disp && <div class="avv"><span class="ic"><IC.warn /></span><span><b>Serve la chiave di Claude</b>Per leggere i documenti: la inserite al passo 4, oppure attivate Claude simulato in Impostazioni.</span></div>}
      <div class="conto"><IC.lock /> Prima di inviare il testo nascondo codici e indirizzi: restano qui. In una foto invece si vedono: Claude la legge così com'è e ricopia codice e nomi solo nei campi col lucchetto, che restano sul telefono.</div>
      {L.inCorso && <div class="nlav"><span class="nspin" />{L.inCorso}</div>}
      {L.errore && <div class="avv" role="alert"><span class="ic"><IC.warn /></span><span>{L.errore}</span></div>}
      {L.lette.map((x) => (
        <div class="letto-blocco">
          <div class="lbt" style="display:flex;align-items:baseline;gap:8px"><span style="flex:1">{x.titolo}{x.confermata ? <span class="mu"> · salvata</span> : x.fonte !== 'mano' && <span class="mu"> · da {x.fonte === 'foto' ? 'foto' : x.fonte}</span>}</span>
            <button class="u-tasto ter" onClick={() => { L.setLette((l) => l.filter((z) => z.id !== x.id)); if (x.confermata) setTolte((t) => [...t, x.id]); }}>Togli</button></div>
          <Letto righe={righePren(x, (y) => L.setLette((l) => l.map((z) => (z.id === y.id ? y : z))))} />
          {controllaPrenotazione(x, p.dati.viaggio).filter((c) => !/orario di arrivo/i.test(c.testo)).map((c) => <div class={`conto ${c.grave ? 'grave' : ''}`}>{c.testo}</div>)}
        </div>
      ))}
      {L.lette.length > 0 && <div class="conto">{fotoUsata ? "Avete un'altra carta d'imbarco? Caricatela: se è lo stesso volo diventa un passeggero in più. " : ''}Controllate: se qualcosa non torna, toccatelo per correggerlo.</div>}
      <div class="row2">
        {testo.trim().length >= 10 && <button class="nb tx" disabled={!disp || !!L.inCorso} onClick={async () => { if (await L.leggi({ tipo: 'testo', testo }, 'testo')) setTesto(''); }}>Leggi i dati</button>}
        {(L.lette.length > 0 || tolte.length > 0) && testo.trim().length < 10 && <button class="nb tx" disabled={gravi || !!L.inCorso || !modificato} onClick={conferma}>{modificato ? 'Confermo' : 'Nessuna modifica'}</button>}
        {!L.lette.length && !tolte.length && testo.trim().length < 10 && <button class="nb tx" disabled>Leggi i dati</button>}
        <button class="nb ln" onClick={p.chiudi}>Annulla</button>
      </div>
    </FoglioBase>
  );
}

// ---------- Alloggio ----------
function FoglioAlloggio(p: { dati: Dati; imp: Impostazioni; chiudi: () => void }) {
  const v = p.dati.viaggio!;
  const dest = destDi(v);
  const pren = p.dati.prenotazioni.find((x) => x.confermata && x.tipo === 'alloggio');
  const [testo, setTesto] = useState('');
  const area = useRef<HTMLInputElement>(null);
  const L = useLettura(p.dati, p.imp);
  const letta = L.lette.find((x) => x.tipo === 'alloggio') ?? pren;
  const [nome, setNome] = useState(v.alloggio?.nome ?? pren?.alloggio?.nome ?? '');
  const [indirizzo, setIndirizzo] = useState(v.alloggio?.indirizzo ?? pren?.alloggio?.indirizzo ?? '');
  const [pos, setPos] = useState<Posizione | null>(v.alloggio?.lat != null ? { lat: v.alloggio.lat, lng: v.alloggio.lng!, zona: v.alloggio.zona, fonte: v.alloggio.posizione === 'link' ? 'mappe' : (v.alloggio.posizione ?? 'mappe') as Posizione['fonte'], nota: '' } : null);
  const [cerco, setCerco] = useState(false);
  const [nonTrovo, setNonTrovo] = useState(false);
  const [checkin, setCheckin] = useState(pren?.alloggio?.checkin_ora ?? '');
  const [checkout, setCheckout] = useState(pren?.alloggio?.checkout_ora ?? '');
  const breve = testo && leggiLinkMappe(testo) === 'breve';
  // dalla conferma letta: nome, indirizzo e orari
  useEffect(() => {
    const a = L.lette.find((x) => x.tipo === 'alloggio')?.alloggio;
    if (!a) return;
    if (a.nome) setNome(a.nome); if (a.indirizzo) setIndirizzo(a.indirizzo);
    if (a.checkin_ora) setCheckin(a.checkin_ora); if (a.checkout_ora) setCheckout(a.checkout_ora);
    if (a.indirizzo) cerca(a.nome ?? '', a.indirizzo);
  }, [L.lette]);
  async function cerca(n: string, ind: string) {
    setCerco(true); setNonTrovo(false);
    const r = await trovaAlloggio({ nome: n, indirizzo: ind, citta: dest.nome, centro: dest, chiaveGoogle: p.imp.chiaveGoogle });
    setCerco(false); setPos(r); setNonTrovo(!r);
  }
  function usa() {
    const t = testo.trim();
    const l = leggiLinkMappe(t);
    if (l && l !== 'breve') { setPos({ lat: l.lat, lng: l.lng, fonte: 'mappe', nota: 'Posizione presa dal link di Google Maps.' }); if (l.nome) setNome(l.nome); return; }
    if (l === 'breve') return;
    if (t.length > 120 || /check-?in|prenotazione|notti/i.test(t)) { L.leggi({ tipo: 'testo', testo: t }, 'testo'); return; }
    // "nome, indirizzo": se la prima parte ha un numero civico è tutto indirizzo
    const parti = t.split(',').map((x) => x.trim()).filter(Boolean);
    const [n, ...resto] = /\d/.test(parti[0] ?? '') ? ['', ...parti] : parti;
    setNome(n); setIndirizzo(resto.join(', ')); cerca(n, resto.join(', '));
  }
  async function conferma() {
    await salvaViaggio({ ...v, alloggio: { nome: nome || undefined, indirizzo: indirizzo || undefined, lat: pos?.lat, lng: pos?.lng, zona: pos?.zona ?? v.alloggio?.zona, posizione: pos ? (pos.fonte === 'mappe' && /link/.test(pos.nota) ? 'link' : pos.fonte) : undefined, confermata: true } });
    const base = letta ?? ({ id: nuovoId(), tipo: 'alloggio', titolo: nome || 'Alloggio', compagnia: null, numero: null, partenza: null, arrivo: null, ospiti: v.persone, codice: null, prezzo: null, incerto: [], fonte: 'mano', confermata: true, alloggio: null } as Prenotazione);
    await salvaPrenotazione({ ...base, confermata: true, titolo: nome || base.titolo, alloggio: { nome: nome || null, indirizzo: indirizzo || null, checkin_data: base.alloggio?.checkin_data ?? v.dal, checkin_ora: checkin || null, checkout_data: base.alloggio?.checkout_data ?? v.al, checkout_ora: checkout || null } });
    await p.dati.ricarica(); toast('Alloggio: salvato. Fa parte del piano'); p.chiudi();
  }
  const zona = pos?.zona ?? v.alloggio?.zona;
  const righe: Riga[] = [
    { k: 'n', nome: 'Nome', valore: nome, cambia: setNome },
    ...(zona ? [{ k: 'z', nome: 'Zona', valore: zona }] : []),
    { k: 'ci', nome: 'Check-in', valore: checkin ? `${dataCorta(letta?.alloggio?.checkin_data ?? v.dal)}, dalle ${checkin}` : '', manca: !checkin, tipo: 'time' as const, cambia: setCheckin },
    { k: 'co', nome: 'Check-out', valore: checkout ? `${dataCorta(letta?.alloggio?.checkout_data ?? v.al)}, entro le ${checkout}` : '', manca: !checkout, tipo: 'time' as const, cambia: setCheckout },
    { k: 'i', nome: 'Indirizzo', valore: indirizzo, priv: true },
    ...(letta?.codice ? [{ k: 'c', nome: 'Codice', valore: letta.codice, priv: true }] : []),
  ];
  const mostra = pos || nome || indirizzo || L.lette.length;
  return (
    <FoglioBase chiudi={p.chiudi} etichetta="Alloggio">
      <div class="u-sec">Incollate il link di Google Maps, oppure scrivete nome e indirizzo. Va bene anche il PDF o lo screenshot della conferma.</div>
      <input ref={area} class="inp" id="incolla" style="margin-top:12px;font-size:16px;font-weight:500" placeholder="https://maps.app.goo.gl/… oppure nome, indirizzo" value={testo} onInput={(e) => setTesto((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') usa(); }} />
      <Fonti spento={!!L.inCorso || cerco} area={() => area.current} testo={(t) => setTesto(t)} pdfFile={L.pdf} foto={L.foto} />
      {breve && <div class="avv"><span class="ic"><IC.warn /></span><span>Questo è un link breve: apritelo, poi copiate l'indirizzo lungo dalla barra del browser. Oppure scrivete nome e indirizzo.</span></div>}
      {(L.inCorso || cerco) && <div class="nlav"><span class="nspin" />{L.inCorso ?? 'Cerco la posizione…'}</div>}
      {L.errore && <div class="avv" role="alert"><span class="ic"><IC.warn /></span><span>{L.errore}</span></div>}
      {nonTrovo && <div class="avv" role="alert"><span class="ic"><IC.warn /></span><span><b>Non trovo questo indirizzo</b>Controllate come è scritto, oppure incollate il link di Google Maps dell'alloggio.</span></div>}
      {mostra && !L.inCorso && <>
        <Letto righe={righe} />
        {pos && <div class="nmini"><Mappa punti={[{ lat: pos.lat, lng: pos.lng, testo: '', casa: true, titolo: 'Alloggio' }]} interattiva altezza="240px" etichetta="Posizione dell'alloggio: si può spostare e ingrandire" /></div>}
        {pos && <div class="conto">{pos.nota || 'Posizione salvata.'} È qui? <a href={`https://www.google.com/maps/search/?api=1&query=${pos.lat},${pos.lng}`} target="_blank" rel="noopener">Controllate su Google Maps</a>. Se non è giusta, incollate qui il link di Google Maps dell'alloggio.</div>}
        <div class="conto"><IC.lock /> Le voci col lucchetto restano su questo telefono e non vanno all'AI: all'AI arriva solo la zona.</div>
      </>}
      <div class="row2">
        {mostra && !L.inCorso
          ? <button class="nb tx" disabled={!pos || cerco} onClick={conferma}>{pos ? "Sì, l'alloggio è qui" : 'Manca la posizione'}</button>
          : <button class="nb tx" disabled={testo.trim().length < 5 || !!L.inCorso || cerco} onClick={usa}>Cerca</button>}
        <button class="nb ln" onClick={p.chiudi}>Annulla</button>
      </div>
    </FoglioBase>
  );
}

// ---------- 3. Logistica ----------
const ICO_MEZZO = (m: Mezzo) => (m === 'aereo' ? IC.plane : m === 'treno' ? IC.train : iconaMezzo(m));
/** Titolo di un tratto: i voli con le città (Volo Bari → Budapest), gli altri con i posti (Treno Bari Centrale → Aeroporto di Bari). */
const titoloTratta = (t: Tratta) => t.mezzo === 'aereo' ? `Volo ${scalo(t.da)?.citta ?? t.da} → ${scalo(t.a)?.citta ?? t.a}` : `${t.mezzo === 'treno' ? 'Treno' : t.mezzo === 'piedi' ? 'A piedi' : maiusc(t.mezzo)} ${nomePosto(t.da)} → ${nomePosto(t.a)}`;
const durTxt = (min: number) => `${Math.floor(min / 60) ? Math.floor(min / 60) + ' h ' : ''}${min % 60 ? (min % 60) + ' min' : ''}`.trim();

export function datiCatena(dati: Dati) {
  const v = dati.viaggio!;
  const dest = destDi(v);
  const all = dati.prenotazioni.find((x) => x.confermata && x.tipo === 'alloggio')?.alloggio;
  const orari = { checkin: all?.checkin_ora ?? undefined, checkout: all?.checkout_ora ?? undefined };
  const c = catenaVisiva(v, dest, dati.prenotazioni, dati.tratte, orari);
  return { v, dest, c, orari };
}

function Passo3(p: PP) {
  const { v, dest, c, orari } = datiCatena(p.dati);
  const [buco, setBuco] = useState<Extract<Nodo, { k: 'buco' }> | null>(null);
  const [foglio, setFoglio] = useState<Foglio | null>(null);
  const [corse, setCorse] = useState<'andata' | 'ritorno' | null>(null);
  const voloAndata = c.andata.find((n): n is Extract<Nodo, { k: 'tratta' }> => n.k === 'tratta' && n.t.mezzo === 'aereo')?.t;
  const voloRitorno = c.ritorno.find((n): n is Extract<Nodo, { k: 'tratta' }> => n.k === 'tratta' && n.t.mezzo === 'aereo')?.t;
  /** Una corsa scelta diventa il trasferimento con i mezzi: i minuti sono calcolati perché la catena dia gli stessi orari. */
  async function scegliCorsa(verso: 'andata' | 'ritorno', s: Soluzione) {
    const o = opzioniVere(v, dest, verso).find((x) => x.id === 'bus100e');
    const att = o?.attesaMedia ?? 0;
    const minuti = verso === 'andata' && voloAndata
      ? Math.round((new Date(s.arriva).getTime() - new Date(voloAndata.arrivo).getTime()) / 60000) - MARGINE.uscitaDopoAtterraggio - att
      : verso === 'ritorno' && voloRitorno
        ? Math.round((new Date(voloRitorno.partenza).getTime() - MARGINE.arrivoInAeroporto * 60000 - new Date(s.parte).getTime()) / 60000) - att
        : s.minuti;
    const dettaglio = `Mezzi scelti: ${riassunto(s, (iso) => oraIn(new Date(iso), dest.fuso))}`;
    await salvaViaggio({ ...v, trasferimento: { ...v.trasferimento, [verso]: 'bus100e', google: { ...v.trasferimento?.google, [`${verso}-bus100e`]: { minuti: Math.max(s.minuti, minuti), dettaglio } }, googlePer: v.trasferimento?.googlePer ?? chiavePosizione(v.alloggio) } });
    await p.dati.ricarica(); setCorse(null); toast('Corsa scelta: entra nel viaggio');
  }
  const voli = c.andata.some((n) => n.k === 'tratta' && n.t.mezzo === 'aereo') || c.ritorno.some((n) => n.k === 'tratta' && n.t.mezzo === 'aereo');
  const pronto = voli || v.alloggio?.confermata;
  // con la chiave di Google: tempi veri aeroporto-alloggio (una volta, poi restano nel viaggio)
  useEffect(() => {
    const k = p.imp.chiaveGoogle, a = v.alloggio;
    // si ricalcolano se l'alloggio è stato spostato (per esempio dopo il link di Google Maps)
    if (!k || a?.lat == null || (v.trasferimento?.google && v.trasferimento.googlePer === chiavePosizione(a))) return;
    const aer = dest.aeroporti[0];
    const volo = c.andata.find((n): n is Extract<Nodo, { k: 'tratta' }> => n.k === 'tratta' && n.t.mezzo === 'aereo');
    const quando = volo ? new Date(volo.t.arrivo) : istante(v.dal, '12:00', dest.fuso);
    Promise.all([tempiGoogle(k, aer, { lat: a.lat, lng: a.lng! }, quando), tempiGoogle(k, { lat: a.lat, lng: a.lng! }, aer, istante(v.al, '09:00', dest.fuso))])
      .then(async ([an, ri]) => {
        const google = Object.fromEntries([...Object.entries(an).map(([id, x]) => [`andata-${id}`, x]), ...Object.entries(ri).map(([id, x]) => [`ritorno-${id}`, x])]);
        if (Object.keys(google).length) { await salvaViaggio({ ...v, trasferimento: { ...v.trasferimento, google, googlePer: chiavePosizione(a) } }); await p.dati.ricarica(); }
      }).catch(() => { /* restano le stime dichiarate */ });
  }, [p.imp.chiaveGoogle, v.alloggio?.lat, v.alloggio?.lng]);
  const scegli = async (verso: 'andata' | 'ritorno', id: string) => { const y = scrollY; await salvaViaggio({ ...v, trasferimento: { ...v.trasferimento, [verso]: id } }); await p.dati.ricarica(); scrollTo(0, y); };
  if (!pronto) return (
    <>
      <Testa n={3} salva={p.salva} imp={p.imp} pronto={v.stato === 'pronto'} titolo="Da casa all'alloggio" />
      <div class="pg">
        <div class="u-vuoto"><div class="u-icona-vuoto" aria-hidden="true"><IC.plane /></div><h2>Mancano voli e alloggio</h2><p>Con quelli collego la porta di casa all'alloggio, e ritorno, con gli orari e i margini.</p>
          <div class="u-azioni"><Tasto tipo="sec" onClick={() => vai(2)}>Aggiungi voli e alloggio</Tasto></div></div>
      <Cta nota="Potete farlo anche dopo"><Tasto largo onClick={() => vai(4)}>Continua</Tasto></Cta>
      </div>
    </>
  );
  const cambio = p.imp.cambio;
  const Alt = (verso: 'andata' | 'ritorno') => opzioniVere(v, dest, verso).map((o) => {
    const tot = totaleTrasferimento(o, v.persone);
    const ft = o.prezzo.valuta === 'HUF';
    return (
      <button class={v.trasferimento?.[verso] === o.id ? 'on' : ''} role="radio" aria-checked={v.trasferimento?.[verso] === o.id} onClick={() => scegli(verso, o.id)}>
        <span><b>{o.google?.startsWith('Mezzi scelti') ? 'Con i mezzi, corsa scelta' : verso === 'ritorno' && o.id === 'bus100e' ? o.nome.replace(/Bus 100E fino a Deák, poi (\d+) min a piedi/, '$1 min a piedi fino a Deák, poi bus 100E') : o.nome}</b><small>{o.google?.replace(/^Mezzi scelti: /, '') ?? `${o.stima ? 'stima: ' : ''}circa ${o.minuti + o.attesaMedia} min in tutto`}</small></span>
        <span class="pr">{ft ? fiorini(tot) : euro(tot)}<br /><small>{ft ? euro(inEuro(tot, cambio)) : ''}{o.prezzo.per === 'testa' && v.persone > 1 ? ` in ${v.persone}` : ' in tutto'}</small></span>
      </button>
    );
  });
  const riga = (n: Nodo, i: number) => {
    if (n.k === 'casa') {
      const fuso = 'Europe/Rome';
      return <div class="ln2" key={i}><span class="h num">{n.quando ? oraIn(new Date(new Date(n.quando).getTime() - (n.verso === 'andata' ? 20 * 60000 : -20 * 60000)), fuso) : ''}</span><span class="ic"><IC.casa /></span><span><b>{n.verso === 'andata' ? 'Uscite di casa' : 'A casa'}</b><small>{n.verso === 'andata' ? (n.quando ? `per partire alle ${oraIn(new Date(n.quando), fuso)}` : 'la porta di casa') : 'fine del viaggio'}</small></span></div>;
    }
    if (n.k === 'tratta') {
      const t = n.t; const Ic = ICO_MEZZO(t.mezzo); const [fp, fa] = t.fusi ?? [dest.fuso, dest.fuso];
      const trasf = t.id.endsWith('-trasf');
      return (
        <div class={`ln2 ${t.fisso ? 'fis2' : ''}`} key={i}><span class="h num">{oraIn(new Date(t.partenza), fp)}</span><span class="ic"><Ic /></span>
          <span><b>{trasf ? t.note : titoloTratta(t)}</b>
            <small>{t.mezzo === 'aereo' ? `atterraggio ${oraIn(new Date(t.arrivo), fa)}, uscita verso le ${oraIn(new Date(new Date(t.arrivo).getTime() + 20 * 60000), fa)}` : `arrivo ${oraIn(new Date(t.arrivo), fa)}`}{t.note && !trasf ? ` · ${t.note}` : ''}{stimatoTratta(p.dati, t) ? ' · arrivo stimato, da confermare' : ''}</small>
            {n.nota && <span class={n.nota.ok ? 'okk' : 'w'}>{n.nota.testo}</span>}</span></div>
      );
    }
    if (n.k === 'buco') return (
      <div class="buco" key={i}><span class="h num">{n.dopo ? oraIn(new Date(n.dopo), 'Europe/Rome') : ''}</span>
        <button class="bc" onClick={() => (n.azione === 'volo' ? setFoglio('volo') : setBuco(n))}><span class="t"><IC.warn /> {n.testo}</span><span class="az">{n.azione === 'volo' ? 'Aggiungi il volo' : 'Aggiungi come ci arrivate'}</span></button></div>
    );
    if (n.k === 'scelta') return <div class="scegli" key={i}><div class="t"><IC.spark /> Da scegliere: {n.verso === 'andata' ? "dall'aeroporto all'alloggio" : "dall'alloggio all'aeroporto"}</div><div class="alt" role="radiogroup" aria-label={n.verso === 'andata' ? "Dall'aeroporto all'alloggio" : "Dall'alloggio all'aeroporto"}>{Alt(n.verso)}</div>
      {v.alloggio?.lat != null && <button class="u-tasto sec largo" style="margin-top:10px" onClick={() => setCorse(n.verso)}>Corse dei mezzi con orari e linee</button>}</div>;
    // alloggio
    const nome = v.alloggio?.zona ? `Alloggio, ${v.alloggio.zona.replace(/^Quartiere /, 'Quartiere ')}` : v.alloggio?.nome ? `Alloggio, ${v.alloggio.nome}` : 'Alloggio';
    if (n.verso === 'ritorno') return <div class="ln2" key={i}><span class="h num">{n.quando ? oraIn(new Date(n.quando), dest.fuso) : orari.checkout ?? ''}</span><span class="ic"><IC.bed /></span><span><b>{n.quando ? 'Partenza dall\'alloggio' : 'Check-out'}</b><small>{orari.checkout ? `check-out entro le ${orari.checkout}` : 'orario del check-out da aggiungere'}</small></span></div>;
    const arr = n.quando ? oraIn(new Date(n.quando), dest.fuso) : '';
    const att = n.quando && n.orario ? (Number(n.orario.slice(0, 2)) * 60 + Number(n.orario.slice(3))) - (Number(arr.slice(0, 2)) * 60 + Number(arr.slice(3))) : 0;
    return (
      <>
        <div class="ln2" key={i}><span class="h num">{arr}</span><span class="ic"><IC.bed /></span><span><b>{nome}</b><small>{v.alloggio?.confermata ? (n.orario ? `check-in dalle ${n.orario}` : 'orario del check-in da aggiungere') : 'alloggio da aggiungere'}</small>
          {att > 0 && <span class="w">{durTxt(att)} prima del check-in</span>}</span></div>
        {att > 0 && <div class="nv-detto"><Firma ruolo="consulente" /><p class="u-detto">Arrivate prima del check-in: chiedete all'host se potete lasciare le valigie.</p></div>}
        {!v.alloggio?.confermata && <div class="buco"><span class="h" /><button class="bc" onClick={() => setFoglio('casa')}><span class="t"><IC.warn /> Manca l'alloggio</span><span class="az">Aggiungi l'alloggio</span></button></div>}
      </>
    );
  };
  const giornoDi = (verso: 'andata' | 'ritorno') => maiusc(giornoLungo(verso === 'andata' ? v.dal : v.al));
  return (
    <>
      <Testa n={3} salva={p.salva} imp={p.imp} pronto={v.stato === 'pronto'} titolo="Da casa all'alloggio" />
      <div class="pg">
        <div class="lead">I buchi sono segnati al loro posto.</div>
        <div class="cat">
          <div class="gg">{giornoDi('andata')} · andata</div>
          {c.andata.map(riga)}
          <div class="gg">{giornoDi('ritorno')} · ritorno</div>
          {c.ritorno.map(riga)}
        </div>
        <div class="nnota">{p.imp.chiaveGoogle ? 'Tempi da Google quando disponibili. ' : 'Tempi stimati dalla distanza (senza Google). '}{dest.valuta === 'HUF' ? `Taxi con la tariffa ufficiale, cambio 1 € = ${cambio.ftPerEuro} Ft. ` : ''}Margini: 2 ore in aeroporto, 30 minuti dopo l'atterraggio.</div>
      <Cta nota="Potete cambiarli quando volete"><Tasto largo onClick={() => vai(4)}>Mettili nel piano</Tasto></Cta>
      </div>
      {buco && <FoglioTratta buco={buco} viaggio={v} chiudi={() => setBuco(null)} salvata={p.dati.ricarica} />}
      {foglio && foglio !== 'casa' && <FoglioLettura tipo={foglio} dati={p.dati} imp={p.imp} chiudi={() => setFoglio(null)} />}
      {foglio === 'casa' && <FoglioAlloggio dati={p.dati} imp={p.imp} chiudi={() => setFoglio(null)} />}
      {corse && v.alloggio?.lat != null && (() => {
        const aer = dest.aeroporti[0], casa = { lat: v.alloggio!.lat!, lng: v.alloggio!.lng! };
        const andata = corse === 'andata';
        const quando = andata
          ? { parti: voloAndata ? new Date(new Date(voloAndata.arrivo).getTime() + MARGINE.uscitaDopoAtterraggio * 60000) : istante(v.dal, '18:00', dest.fuso) }
          : { arriva: voloRitorno ? new Date(new Date(voloRitorno.partenza).getTime() - MARGINE.arrivoInAeroporto * 60000) : istante(v.al, '10:00', dest.fuso) };
        return <FoglioBase chiudi={() => setCorse(null)} etichetta={andata ? "Mezzi dall'aeroporto all'alloggio" : "Mezzi dall'alloggio all'aeroporto"}>
          <SoluzioniMezzi chiave={p.imp.chiaveGoogle} da={andata ? aer : casa} a={andata ? casa : aer} daNome={andata ? aer.nome : 'Alloggio'} aNome={andata ? 'Alloggio' : aer.nome} fuso={dest.fuso} quando={quando} citta={dest} imp={p.imp}
            scegli={{ testo: 'Scegli questa corsa', fn: (s) => scegliCorsa(corse, s) }} />
        </FoglioBase>;
      })()}
    </>
  );
}

function stimatoTratta(dati: Dati, t: Tratta) {
  return dati.prenotazioni.some((x) => 'pren-' + x.id === t.id && x.stimati?.includes('arrivo'));
}

/** Riempie un buco della catena: un tratto a mano (treno, bus, auto, taxi, a piedi), in ora italiana. */
function FoglioTratta(p: { buco: Extract<Nodo, { k: 'buco' }>; viaggio: Viaggio; chiudi: () => void; salvata: () => Promise<void> }) {
  const b = p.buco;
  const fuso = 'Europe/Rome';
  const [mezzo, setMezzo] = useState<Mezzo>('treno');
  const [oraP, setOraP] = useState('');
  const [oraA, setOraA] = useState('');
  const data = b.dopo ? new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(new Date(b.dopo)) : b.prima ? new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(new Date(b.prima)) : b.verso === 'andata' ? p.viaggio.dal : p.viaggio.al;
  const ok = oraP && oraA;
  async function salva() {
    const part = istante(data, oraP, fuso);
    let arr = istante(data, oraA, fuso);
    if (arr <= part) arr = istante(sposta(data, 1), oraA, fuso);
    await salvaTratta({ id: nuovoId(), verso: b.verso, mezzo, da: b.da === 'Casa' ? 'Casa' : b.da, a: b.a === 'Casa' ? 'Casa' : b.a, partenza: part.toISOString(), arrivo: arr.toISOString(), fisso: false, fusi: [fuso, fuso] });
    await p.salvata(); toast('Pezzo aggiunto alla catena'); p.chiudi();
  }
  return (
    <FoglioBase chiudi={p.chiudi} etichetta="Aggiungi un pezzo">
      <div class="u-forte">{b.da} → {b.a}</div>
      <div class="u-sec">{b.dopo ? `Arrivate alle ${oraIn(new Date(b.dopo), fuso)}` : ''}{b.dopo && b.prima ? ' · ' : ''}{b.prima ? `dovete ripartire alle ${oraIn(new Date(b.prima), fuso)}` : ''}. Orari in ora italiana.</div>
      <div class="ncampo"><label>Come</label>
        <div class="nopz">{([['treno', 'Treno'], ['bus', 'Bus'], ['auto', 'Auto'], ['taxi', 'Taxi'], ['piedi', 'A piedi']] as const).map(([k, t]) => <button class={mezzo === k ? 'on' : ''} aria-pressed={mezzo === k} onClick={() => setMezzo(k)}>{t}</button>)}</div></div>
      <div class="ncampo"><label>Orari</label>
        <div class="ndate">
          <label><small>Parte</small><input type="time" aria-label="Ora di partenza" value={oraP} onInput={(e) => setOraP((e.target as HTMLInputElement).value)} /></label>
          <label><small>Arriva</small><input type="time" aria-label="Ora di arrivo" value={oraA} onInput={(e) => setOraA((e.target as HTMLInputElement).value)} /></label>
        </div></div>
      <div class="row2"><button class="nb tx" disabled={!ok} onClick={salva}>Aggiungi</button><button class="nb ln" onClick={p.chiudi}>Annulla</button></div>
    </FoglioBase>
  );
}

// ---------- 4. Chiave e dati ----------
const LIVELLI = [['essenziale', 'Essenziale', 'il minimo: costa pochissimo'], ['bilanciato', 'Bilanciato', 'il modello giusto per ogni compito'], ['massimo', 'Massimo', 'i modelli migliori anche dove non serve']] as const;
function Passo4(p: PP) {
  const v = p.dati.viaggio!;
  const [bozza, setBozza] = useState('');
  const [inCorso, setInCorso] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const salvata = !!p.imp.chiave;
  async function verifica(testo: string) {
    const chiave = pulisciChiave(testo);
    if (!chiave) return;
    setInCorso(true); setMsg(null);
    const r = await verificaChiave(chiave).catch(() => ({ esito: 'errore' as const, dettaglio: undefined }));
    setInCorso(false);
    if (r.esito === 'verificata' || r.esito === 'senza-rete') { p.salva((i) => ({ ...i, chiave, chiaveEsito: { esito: r.esito, quando: new Date().toISOString() }, claudeSimulato: undefined })); setBozza(''); }
    else setMsg(r.esito === 'non-valida' ? 'Claude non accetta questa chiave: controllate di averla copiata tutta.' : r.dettaglio ?? 'Non riesco a verificarla adesso: riprovate.');
  }
  async function incolla() { try { const t = await navigator.clipboard.readText(); setBozza(t); if (t) verifica(t); } catch { document.getElementById('chiave')?.focus(); toast('Tenete premuto nel campo e scegliete Incolla.'); } }
  return (
    <>
      <Testa n={4} salva={p.salva} imp={p.imp} pronto={v.stato === 'pronto'} titolo="Assistente e dati" />
      <div class="pg">
        <div class="lead">La chiave e i vostri dati restano su questo telefono.</div>
        <div class="ncampo"><label for="chiave">Chiave di Claude</label>
          {salvata
            ? <div class="conto"><span style="color:var(--ok);font-weight:600">Chiave salvata su questo telefono.</span> Non viene mai mostrata né inviata ad altri. Per ora Claude resta simulato, gratis: lo spegnete in <a href="#/impostazioni" class="lnk">Impostazioni</a> quando volete le risposte vere.</div>
            : <>
              <div class="key"><input class="inp" id="chiave" type="password" placeholder="sk-ant-…" value={bozza} autoComplete="off" onInput={(e) => setBozza((e.target as HTMLInputElement).value)} />
                <button class="nb ln sm" onClick={() => (bozza.trim() ? verifica(bozza) : incolla())} disabled={inCorso}>{inCorso ? 'Verifico…' : bozza.trim() ? 'Salva' : 'Incolla'}</button></div>
              <div class="conto">{msg ?? 'Si crea sul sito di Anthropic (console.anthropic.com). Ve la chiedo una volta sola.'}</div>
            </>}
        </div>
        <div class="ncampo"><label>Livello dell'AI</label>
          <div class="nopz" role="radiogroup" aria-label="Livello dell'AI">{LIVELLI.map(([k, t]) => <button role="radio" aria-checked={p.imp.livello === k} class={p.imp.livello === k ? 'on' : ''} onClick={() => p.salva((i) => ({ ...i, livello: k }))}>{t}</button>)}</div>
          <div class="conto">{LIVELLI.find((x) => x[0] === p.imp.livello)?.[2]}. Il modello lo sceglie l'app per ogni compito; tetto di spesa: {p.imp.tettoGiornoEuro} € al giorno.</div>
        </div>
        <div class="sec"><h3>Cosa vede l'AI</h3></div>
        <div class="u-lista">
          <RigaLuogo piccola icona={Icone.ok} nome="Sempre" meta="Destinazione, date, piano, idee e gusti" />
          <RigaLuogo piccola icona={Icone.luogo} nome="Solo quando serve" meta="La zona dell'alloggio e gli orari dei voli" />
          <RigaLuogo piccola icona={IC.lock} nome="Mai" meta="Codici, documenti, nomi completi, indirizzo esatto, la chiave" />
        </div>
      <Cta nota={salvata ? undefined : 'Senza chiave le risposte sono registrate, per provare'}><Tasto largo onClick={() => vai(5)}>{salvata ? 'Continua' : 'Continua senza chiave'}</Tasto></Cta>
      </div>
    </>
  );
}

// ---------- 5. Cartolina ----------
export function Cartolina(p: { viaggio: Viaggio; sopra: string; grande?: boolean }) {
  const v = p.viaggio; const d = destDi(v);
  // senza una foto della città: la foto generica di viaggio del benvenuto, mai un gradiente
  const foto = d.id === 'budapest' ? `${import.meta.env.BASE_URL}foto/catene.jpg` : `${import.meta.env.BASE_URL}foto/benvenuto.jpg`;
  const al = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(v.al + 'T12:00:00Z'));
  const dal = new Intl.DateTimeFormat('it-IT', { day: 'numeric', timeZone: 'UTC' }).format(new Date(v.dal + 'T12:00:00Z'));
  const stessoMese = v.dal.slice(0, 7) === v.al.slice(0, 7);
  const date = stessoMese ? `${dal}–${al}` : `${new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(v.dal + 'T12:00:00Z'))} – ${al}`;
  return (
    <div class="ncart">
      <img src={foto} alt={d.id === 'budapest' ? `${d.nome}, il Ponte delle Catene` : ''} />
      <div class="sh" />
      <div class="tx"><small>{p.sopra}</small><b>{d.nome}</b><span>{date} · {CHI_TXT[v.chi ?? (v.persone === 1 ? 'solo' : 'due')]}{v.nomi ? ' · ' + v.nomi : ''}</span></div>
    </div>
  );
}

export function Riepilogo(p: { dati: Dati }) {
  const v = p.dati.viaggio!;
  const conf = p.dati.prenotazioni.filter((x) => x.confermata);
  const voli = conf.filter((x) => x.tipo === 'volo').length, treni = conf.filter((x) => x.tipo === 'treno' || x.tipo === 'bus').length, big = conf.filter((x) => x.tipo === 'altro').length;
  const n = notti(v.dal, v.al);
  return (
    <p class="riep">{[`${n + 1} giorni`, voli > 0 && `${voli} ${voli === 1 ? 'volo' : 'voli'}`, treni > 0 && `${treni} ${treni === 1 ? 'treno' : 'treni'}`,
      v.alloggio?.confermata && `alloggio${v.alloggio.zona ? ` a ${v.alloggio.zona.split(',')[0]}` : ''}`, big > 0 && `${big} ${big === 1 ? 'biglietto' : 'biglietti'}`].filter(Boolean).join(' · ')}</p>
  );
}

/** Il primo passo della catena: un tratto con l'orario, o un buco con l'azione per riempirlo. */
export function PrimoPasso(p: { dati: Dati }) {
  const { c, dest } = datiCatena(p.dati);
  const n = primoPasso(c);
  if (!n) return <div class="u-lista"><RigaLuogo piccola icona={IC.plane} nome="Aggiungete come arrivate" meta="Voli o treni: il primo passo compare qui" href="#/crea/2" destra={<Icone.avanti />} /></div>;
  if (n.k === 'buco') return <div class="u-lista"><RigaLuogo piccola icona={IC.warn} nome={n.testo} meta="Aggiungetelo alla catena" href="#/crea/3" destra={<Icone.avanti />} /></div>;
  if (n.k !== 'tratta') return null;
  const t = n.t; const Ic = ICO_MEZZO(t.mezzo); const fp = (t.fusi ?? [dest.fuso])[0];
  const g = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', timeZone: fp }).format(new Date(t.partenza));
  return (
    <div class="u-lista"><RigaLuogo piccola icona={Ic} nome={<>{maiusc(g)}, <span class="num">{oraIn(new Date(t.partenza), fp)}</span></>} meta={titoloTratta(t)} href="#/crea/3" destra={<Icone.avanti />} /></div>
  );
}

function Passo5(p: PP) {
  const v = p.dati.viaggio!;
  const dest = destDi(v);
  const fatti = p.dati.prenotazioni.some((x) => x.confermata);
  async function fine(dove: string) { await salvaViaggio({ ...v, stato: 'pronto' }); await p.dati.ricarica(); location.hash = dove; }
  return (
    <>
      <Testa n={5} salva={p.salva} imp={p.imp} pronto={v.stato === 'pronto'} titolo="Il viaggio c'è" />
      <div class="pg">
        <Cartolina viaggio={v} sopra={maiusc(quandoSiParte(v.dal, dest.fuso))} />
        <Riepilogo dati={p.dati} />
        <h2 class="u-sezione">Il primo passo</h2>
        <PrimoPasso dati={p.dati} />
        <div class="nv-detto"><Firma ruolo="consulente" /><p class="u-detto">{fatti ? "La base c'è." : "Il viaggio c'è."} Ora raccogliamo le idee, anche vaghe: poi vi propongo un piano giorno per giorno.</p></div>
      <Cta><Tasto largo onClick={() => fine('#/prepara/raccogli')}>Raccogli le idee</Tasto><Tasto tipo="ter" largo onClick={() => fine('#/adesso')}>Vai alla Home</Tasto></Cta>
      </div>
    </>
  );
}

export type { Estratta, Destinazione };
