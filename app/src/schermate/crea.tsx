// Creare il viaggio: sei passi brevi. Ogni passo si salva subito, si può interrompere e riprendere.
import { claudeDisponibile } from '../ai/simulato';
import { useState } from 'preact/hooks';
import { Segmenti, Assistente } from '../ui/componenti';
import { Mezzi, iconaMezzo } from '../ui/icone';
import { DESTINAZIONI, cercaDestinazione, type Destinazione } from '../motore/destinazioni';
import { notti, dataBreve, oraIn, giornoIn, istante, sposta } from '../motore/date';
import { controllaPrenotazione, inOrdine, type Estratta, type Prenotazione, type Punto } from '../motore/prenotazioni';
import { leggiLinkMappe, distanzaKm } from '../motore/mappe';
import { catena, opzioniTrasferimento, totaleTrasferimento } from '../motore/catena';
import { controllaCatena, trattaArrivo, trattaPartenza, type Tratta, type Mezzo } from '../motore/logistica';
import { euro, fiorini, inEuro } from '../motore/valuta';
import { salvaViaggio, salvaPrenotazione, togliPrenotazione, salvaTratta, togliTratta, type Viaggio, type Impostazioni } from '../dati/db';
import { leggiPrenotazioni, testoDaPdf, fotoInBase64, type Origine } from '../ai/prenotazioni';
import { ErroreAI } from '../ai/claude';
import type { Dati } from '../main';

const NOMI_FUSO: Record<string, string> = { 'Europe/Rome': 'Roma', 'Europe/Budapest': 'Budapest', 'Europe/Vienna': 'Vienna', 'Europe/Prague': 'Praga', 'Europe/Warsaw': 'Varsavia', 'Europe/Berlin': 'Berlino', 'Europe/Paris': 'Parigi', 'Europe/Amsterdam': 'Amsterdam', 'Europe/Copenhagen': 'Copenaghen', 'Europe/Lisbon': 'Lisbona', 'Europe/London': 'Londra', 'Europe/Madrid': 'Madrid' };

export const PASSI = ['Dove e quando', 'Prenotazioni', 'Alloggio', 'Logistica', 'Chiave e dati', 'Cartolina'];
const nuovoId = () => Math.random().toString(36).slice(2, 10);

export function Crea(p: { passo: number; dati: Dati; imp: Impostazioni }) {
  const vai = (n: number) => { location.hash = `#/crea/${n}`; };
  const { viaggio } = p.dati;
  const passo = viaggio ? p.passo : 1;
  return (
    <>
      <div class="passi" aria-hidden="true">{PASSI.map((_, i) => <i class={i < passo ? 'fatto' : ''} />)}</div>
      <div class="passo-tit">Passo {passo} di {PASSI.length} · {PASSI[passo - 1]}</div>
      {passo === 1 && <Passo1 dati={p.dati} avanti={() => vai(2)} />}
      {passo === 2 && viaggio && <Passo2 dati={p.dati} imp={p.imp} avanti={() => vai(3)} indietro={() => vai(1)} />}
      {passo === 3 && viaggio && <Passo3 dati={p.dati} avanti={() => vai(4)} indietro={() => vai(2)} />}
      {passo === 4 && viaggio && <Passo4 dati={p.dati} imp={p.imp} avanti={() => vai(5)} indietro={() => vai(3)} />}
      {passo === 5 && viaggio && <Passo5 imp={p.imp} avanti={() => vai(6)} indietro={() => vai(4)} />}
      {passo === 6 && viaggio && <Passo6 dati={p.dati} indietro={() => vai(5)} />}
    </>
  );
}

function Fondo(p: { avanti?: () => void; indietro?: () => void; testo?: string; disabilitato?: boolean }) {
  return (
    <div class="fondo"><div class="riga" style="gap:10px">
      {p.indietro && <button class="btn sec" style="width:auto;padding:0 18px" onClick={p.indietro}>Indietro</button>}
      {p.avanti && <button class="btn pri" disabled={p.disabilitato} onClick={p.avanti}>{p.testo ?? 'Avanti'}</button>}
    </div></div>
  );
}

// ---------- 1. Dove e quando ----------
function Passo1(p: { dati: Dati; avanti: () => void }) {
  const v = p.dati.viaggio;
  const [citta, setCitta] = useState(v ? DESTINAZIONI.find((d) => d.id === v.destinazione)?.nome ?? '' : '');
  const [dal, setDal] = useState(v?.dal ?? '');
  const [al, setAl] = useState(v?.al ?? '');
  const [persone, setPersone] = useState(String(v?.persone ?? 2));
  const dest = cercaDestinazione(citta);
  const n = dal && al ? notti(dal, al) : 0;
  const ok = !!dest && !!dal && !!al && n > 0;
  async function salva() {
    const nuovo: Viaggio = { ...(v ?? { id: nuovoId(), stato: 'bozza', creato: new Date().toISOString() }), destinazione: dest!.id, dal, al, persone: Number(persone) };
    await salvaViaggio(nuovo); await p.dati.ricarica(); p.avanti();
  }
  return (
    <>
      <div class="stato"><h2>Dove andate?</h2></div>
      <div class="card blocco-campi">
        <label class="nome" for="citta" style="margin-top:0">Città</label>
        <input id="citta" class="campo" list="citta-note" value={citta} autoComplete="off" placeholder="Budapest" onInput={(e) => setCitta((e.target as HTMLInputElement).value)} />
        <datalist id="citta-note">{DESTINAZIONI.map((d) => <option value={d.nome} />)}</datalist>
        {citta && !dest && <div class="avviso"><i />Non conosco ancora questa città. Per ora l'app conosce: {DESTINAZIONI.map((d) => d.nome).join(', ')}.</div>}
        {dest && <p class="nota">{dest.paese} · valuta {dest.valuta === 'HUF' ? 'fiorino ungherese' : dest.valuta} · {dest.fuso === 'Europe/Rome' || ['Europe/Budapest', 'Europe/Vienna', 'Europe/Prague', 'Europe/Warsaw', 'Europe/Berlin', 'Europe/Paris', 'Europe/Amsterdam', 'Europe/Copenhagen'].includes(dest.fuso) ? "stessa ora dell'Italia" : "un'ora indietro rispetto all'Italia"}</p>}
        <div class="griglia2">
          <div><label class="nome" for="dal">Dal</label><input id="dal" class="campo" type="date" value={dal} onInput={(e) => setDal((e.target as HTMLInputElement).value)} /></div>
          <div><label class="nome" for="al">Al</label><input id="al" class="campo" type="date" value={al} min={dal} onInput={(e) => setAl((e.target as HTMLInputElement).value)} /></div>
        </div>
        {dal && al && n <= 0 && <div class="avviso grave"><i />La data di ritorno deve venire dopo quella di partenza.</div>}
        {n > 0 && <p class="nota">{n + 1} giorni, {n} {n === 1 ? 'notte' : 'notti'}: da {dataBreve(dal)} a {dataBreve(al)}.</p>}
        <label class="nome">Quanti siete</label>
        <Segmenti etichetta="Quanti siete" valore={persone} opzioni={['1', '2', '3', '4'].map((x) => ({ id: x, nome: x }))} onScegli={setPersone} />
      </div>
      <Fondo avanti={salva} disabilitato={!ok} />
    </>
  );
}

// ---------- 2. Prenotazioni ----------
const vuota = (tipo: Estratta['tipo']): Estratta => ({
  tipo, titolo: '', compagnia: null, numero: null, ospiti: null, codice: null, prezzo: null, incerto: [],
  partenza: tipo === 'alloggio' ? null : { luogo: '', codice: null, data: null, ora: null, fuso: 'Europe/Rome' },
  arrivo: tipo === 'alloggio' ? null : { luogo: '', codice: null, data: null, ora: null, fuso: 'Europe/Budapest' },
  alloggio: tipo === 'alloggio' ? { nome: '', indirizzo: '', checkin_data: null, checkin_ora: null, checkout_data: null, checkout_ora: null } : null,
});

function Passo2(p: { dati: Dati; imp: Impostazioni; avanti: () => void; indietro: () => void }) {
  const v = p.dati.viaggio!;
  const dest = cercaDestinazione(v.destinazione) ?? DESTINAZIONI.find((d) => d.id === v.destinazione)!;
  const [modo, setModo] = useState<'testo' | 'pdf' | 'foto' | 'mano'>('testo');
  const [testo, setTesto] = useState('');
  const [inCorso, setInCorso] = useState<string | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [daConfermare, setDaConfermare] = useState<Prenotazione[]>([]);
  const [info, setInfo] = useState<string | null>(null);
  const chiaveOk = claudeDisponibile(p.imp);

  async function leggi(origine: Origine, fonte: Prenotazione['fonte']) {
    setErrore(null); setInfo(null); setInCorso('Leggo la conferma…');
    try {
      const r = await leggiPrenotazioni({ origine, chiave: p.imp.chiave ?? '', livello: p.imp.livello, viaggio: { dal: v.dal, al: v.al, destinazione: dest.nome } });
      if (!r.prenotazioni.length) setErrore('Non ho trovato prenotazioni in questo testo.');
      setDaConfermare((x) => [...x, ...r.prenotazioni.map((e) => ({ ...e, id: nuovoId(), fonte, confermata: false }))]);
      if (fonte !== 'foto') setInfo(r.codiciNascosti ? `${r.codiciNascosti === 1 ? 'Un codice è stato nascosto' : `${r.codiciNascosti} codici sono stati nascosti`} prima di inviare il testo e rimesso qui sul telefono.` : null);
      if (r.prenotazioni.length) setTesto('');
    } catch (e) {
      setErrore(e instanceof ErroreAI ? e.message : 'Qualcosa non è andato. Riprovate.');
    } finally { setInCorso(null); }
  }
  async function file(e: Event, tipo: 'pdf' | 'foto') {
    const f = (e.target as HTMLInputElement).files?.[0];
    (e.target as HTMLInputElement).value = '';
    if (!f) return;
    try {
      if (tipo === 'pdf') { setInCorso('Leggo il PDF sul telefono…'); const t = await testoDaPdf(f); if (t.trim().length < 20) { setInCorso(null); setErrore('Questo PDF non contiene testo (forse è una scansione): provate con una foto.'); return; } await leggi({ tipo: 'pdf', testo: t }, 'pdf'); }
      else { setInCorso('Preparo la foto…'); const b = await fotoInBase64(f); await leggi({ tipo: 'foto', ...b }, 'foto'); }
    } catch { setInCorso(null); setErrore('Non riesco ad aprire questo file.'); }
  }
  async function conferma(pr: Prenotazione) {
    await salvaPrenotazione({ ...pr, confermata: true });
    setDaConfermare((x) => x.filter((y) => y.id !== pr.id));
    await p.dati.ricarica();
  }
  const confermate = inOrdine(p.dati.prenotazioni.filter((x) => x.confermata));

  return (
    <>
      <div class="stato"><h2>Le prenotazioni</h2><p>Voli, alloggio, treni. Li leggo io, voi controllate.</p></div>
      {confermate.length > 0 && <div class="etq">Confermate</div>}
      {confermate.map((x) => <RigaPrenotazione p={x} togli={async () => { await togliPrenotazione(x.id); await p.dati.ricarica(); }} />)}
      {daConfermare.map((x) => (
        <Editor key={x.id} iniziale={x} viaggio={v} conferma={conferma} scarta={() => setDaConfermare((l) => l.filter((y) => y.id !== x.id))} />
      ))}
      <div class="etq">Aggiungi</div>
      <div class="card">
        <Segmenti etichetta="Come" valore={modo} onScegli={(m) => { setModo(m); setErrore(null); }}
          opzioni={[{ id: 'testo', nome: 'Testo' }, { id: 'pdf', nome: 'PDF' }, { id: 'foto', nome: 'Foto' }, { id: 'mano', nome: 'A mano' }]} />
        {modo !== 'mano' && !chiaveOk && (
          <div class="avviso" style="margin-top:8px"><i />Per farle leggere all'AI serve la chiave di Claude.&nbsp;<a href="#/impostazioni" style="font-weight:700">Inseritela</a>, oppure aggiungete a mano.</div>
        )}
        {modo === 'testo' && (
          <>
            <label class="nome" for="incolla" style="margin-top:14px">Incollate la mail di conferma, o descrivetela a parole</label>
            <textarea id="incolla" class="campo" value={testo} placeholder="Per esempio: volo da Bari a Budapest il 15 dicembre alle 18:40, ritorno il 20 alle 16…" onInput={(e) => setTesto((e.target as HTMLTextAreaElement).value)} />
            <p class="nota">I codici di prenotazione vengono nascosti prima di partire e restano sul telefono.</p>
            <button class="btn pri" style="margin-top:12px" disabled={!chiaveOk || testo.trim().length < 15 || !!inCorso} onClick={() => leggi({ tipo: 'testo', testo }, 'testo')}>{inCorso ?? 'Leggi'}</button>
          </>
        )}
        {modo === 'pdf' && (
          <>
            <p class="nota" style="margin-top:12px">Il PDF viene letto sul telefono: all'AI arriva solo il testo, con i codici nascosti.</p>
            <label class={`btn pri ${!chiaveOk || inCorso ? 'spento' : ''}`} style="margin-top:12px">{inCorso ?? 'Scegli il PDF'}<input type="file" accept="application/pdf" class="nascosto" disabled={!chiaveOk || !!inCorso} onChange={(e) => file(e, 'pdf')} /></label>
          </>
        )}
        {modo === 'foto' && (
          <>
            <p class="nota" style="margin-top:12px">Uno screenshot della mail o una foto del biglietto. Attenzione: in una foto i codici non si possono nascondere, quindi li vede anche l'AI (che non li salva). Se potete, usate il testo o il PDF.</p>
            <label class={`btn pri ${!chiaveOk || inCorso ? 'spento' : ''}`} style="margin-top:12px">{inCorso ?? 'Scegli la foto'}<input type="file" accept="image/*" class="nascosto" disabled={!chiaveOk || !!inCorso} onChange={(e) => file(e, 'foto')} /></label>
          </>
        )}
        {modo === 'mano' && (
          <div class="chips" style="margin-top:12px">
            {(['volo', 'alloggio', 'treno', 'bus'] as const).map((t) => (
              <button class="chip" onClick={() => setDaConfermare((x) => [...x, { ...vuota(t), id: nuovoId(), fonte: 'mano', confermata: false }])}>+ {t}</button>
            ))}
          </div>
        )}
        {errore && <div class="avviso grave" role="alert"><i />{errore}</div>}
        {info && <div class="esito ok" role="status"><i />{info}</div>}
      </div>
      <Fondo indietro={p.indietro} avanti={p.avanti} testo={confermate.length ? 'Avanti' : 'Salta per ora'} disabilitato={daConfermare.length > 0} />
      {daConfermare.length > 0 && <p class="nota" style="text-align:center;margin-top:-6px">Confermate o scartate quelle da controllare prima di andare avanti.</p>}
    </>
  );
}

export function RigaPrenotazione(p: { p: Prenotazione; togli?: () => void }) {
  const x = p.p;
  const I = x.tipo === 'alloggio' ? Mezzi.alloggio : iconaMezzo(x.tipo === 'volo' ? 'aereo' : x.tipo);
  const sotto = x.tipo === 'alloggio'
    ? `${x.alloggio?.checkin_data ? dataBreve(x.alloggio.checkin_data) : '?'} › ${x.alloggio?.checkout_data ? dataBreve(x.alloggio.checkout_data) : '?'}`
    : `${x.partenza?.data ? dataBreve(x.partenza.data) : ''} · ${x.partenza?.ora ?? '?'} › ${x.arrivo?.ora ?? '?'}${x.numero ? ' · ' + x.numero : ''}`;
  return (
    <div class="card pren">
      <div class="ico" aria-hidden="true"><I /></div>
      <div class="cresce" style="flex:1;min-width:0">
        <div class="t1">{x.titolo || 'Prenotazione'}</div>
        <div class="t2">{sotto}</div>
        {x.codice && <div class="lucchetto" style="margin-top:4px"><Mezzi.lucchetto />codice salvato solo qui</div>}
      </div>
      {p.togli && <button class="pic" onClick={p.togli} aria-label={`Togli ${x.titolo}`}>Togli</button>}
    </div>
  );
}

function CampoPunto(p: { nome: string; v: Punto; cambia: (v: Punto) => void }) {
  const c = (k: keyof Punto) => (e: Event) => p.cambia({ ...p.v, [k]: (e.target as HTMLInputElement).value || null });
  return (
    <>
      <label class="nome">{p.nome}</label>
      <input class="campo piccolo" aria-label={`${p.nome}: luogo`} placeholder="Luogo" value={p.v.luogo ?? ''} onInput={c('luogo')} />
      <div class="griglia3" style="margin-top:8px">
        <input class="campo piccolo" type="date" aria-label={`${p.nome}: data`} value={p.v.data ?? ''} onInput={c('data')} />
        <input class="campo piccolo" type="time" aria-label={`${p.nome}: ora`} value={p.v.ora ?? ''} onInput={c('ora')} />
        <select class="campo piccolo" aria-label={`${p.nome}: fuso`} value={p.v.fuso ?? ''} onChange={c('fuso')}>
          {!p.v.fuso && <option value="">Che ora?</option>}
          {[...new Set(['Europe/Rome', 'Europe/Budapest', ...DESTINAZIONI.map((d) => d.fuso), ...(p.v.fuso ? [p.v.fuso] : [])])].map((f) => <option value={f}>ora di {NOMI_FUSO[f] ?? f.split('/').pop()!.replace(/_/g, ' ')}</option>)}
        </select>
      </div>
    </>
  );
}

function Editor(p: { iniziale: Prenotazione; viaggio: Viaggio; conferma: (p: Prenotazione) => void; scarta: () => void }) {
  const [x, setX] = useState<Prenotazione>(() => {
    const v = vuota(p.iniziale.tipo);
    // se l'AI non ha trovato partenza, arrivo o alloggio, i campi compaiono vuoti da riempire
    return { ...p.iniziale, partenza: p.iniziale.partenza ?? v.partenza, arrivo: p.iniziale.arrivo ?? v.arrivo, alloggio: p.iniziale.alloggio ?? v.alloggio };
  });
  const controlli = controllaPrenotazione(x, p.viaggio);
  const grave = controlli.some((c) => c.grave) || !x.titolo.trim();
  const s = (k: keyof Estratta) => (e: Event) => setX({ ...x, [k]: (e.target as HTMLInputElement).value || null });
  const a = x.alloggio;
  const sa = (k: keyof NonNullable<Estratta['alloggio']>) => (e: Event) => setX({ ...x, alloggio: { ...a!, [k]: (e.target as HTMLInputElement).value || null } });
  return (
    <div class="card blocco-campi" style="border-color:var(--tx)">
      <div class="riga"><span class="t1 cresce">Da controllare</span><span class="lucchetto">{x.fonte === 'mano' ? 'a mano' : `letto da ${x.fonte}`}</span></div>
      <label class="nome">Titolo</label>
      <input class="campo piccolo" aria-label="Titolo" value={x.titolo} placeholder={x.tipo === 'alloggio' ? 'Appartamento in centro' : 'Volo Bari › Budapest'} onInput={(e) => setX({ ...x, titolo: (e.target as HTMLInputElement).value })} />
      {x.tipo !== 'alloggio' && x.partenza && x.arrivo && (
        <>
          <div class="griglia2">
            <div><label class="nome">Compagnia</label><input class="campo piccolo" aria-label="Compagnia" value={x.compagnia ?? ''} onInput={s('compagnia')} /></div>
            <div><label class="nome">Numero</label><input class="campo piccolo" aria-label="Numero" value={x.numero ?? ''} onInput={s('numero')} /></div>
          </div>
          <CampoPunto nome="Partenza" v={x.partenza} cambia={(v) => setX({ ...x, partenza: v })} />
          <CampoPunto nome="Arrivo" v={x.arrivo} cambia={(v) => setX({ ...x, arrivo: v })} />
        </>
      )}
      {x.tipo === 'alloggio' && a && (
        <>
          <label class="nome">Nome</label><input class="campo piccolo" aria-label="Nome dell'alloggio" value={a.nome ?? ''} onInput={sa('nome')} />
          <label class="nome">Indirizzo</label><input class="campo piccolo" aria-label="Indirizzo" value={a.indirizzo ?? ''} onInput={sa('indirizzo')} />
          <div class="griglia2">
            <div><label class="nome">Arrivo</label><input class="campo piccolo" type="date" aria-label="Data di arrivo" value={a.checkin_data ?? ''} onInput={sa('checkin_data')} />
              <input class="campo piccolo" type="time" aria-label="Ora di arrivo" style="margin-top:8px" value={a.checkin_ora ?? ''} onInput={sa('checkin_ora')} /></div>
            <div><label class="nome">Partenza</label><input class="campo piccolo" type="date" aria-label="Data di partenza" value={a.checkout_data ?? ''} onInput={sa('checkout_data')} />
              <input class="campo piccolo" type="time" aria-label="Ora di partenza" style="margin-top:8px" value={a.checkout_ora ?? ''} onInput={sa('checkout_ora')} /></div>
          </div>
        </>
      )}
      <label class="nome">Codice di prenotazione <span class="lucchetto" style="margin-left:6px"><Mezzi.lucchetto />resta sul telefono</span></label>
      <input class="campo piccolo" aria-label="Codice di prenotazione" value={x.codice ?? ''} autoComplete="off" onInput={s('codice')} />
      {controlli.map((c) => <div class={`avviso ${c.grave ? 'grave' : ''}`}><i />{c.testo}</div>)}
      <div class="riga" style="gap:10px;margin-top:14px">
        <button class="btn sec" style="width:auto;padding:0 18px" onClick={p.scarta}>Scarta</button>
        <button class="btn pri" disabled={grave} onClick={() => p.conferma(x)}>Conferma</button>
      </div>
    </div>
  );
}

// ---------- 3. Alloggio ----------
function Passo3(p: { dati: Dati; avanti: () => void; indietro: () => void }) {
  const v = p.dati.viaggio!;
  const dest = DESTINAZIONI.find((d) => d.id === v.destinazione)!;
  const daPren = p.dati.prenotazioni.find((x) => x.confermata && x.tipo === 'alloggio')?.alloggio;
  const [nome, setNome] = useState(v.alloggio?.nome ?? daPren?.nome ?? '');
  const [indirizzo, setIndirizzo] = useState(v.alloggio?.indirizzo ?? daPren?.indirizzo ?? '');
  const [link, setLink] = useState('');
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(v.alloggio?.lat != null ? { lat: v.alloggio.lat, lng: v.alloggio.lng! } : null);
  const letto = link ? leggiLinkMappe(link) : null;
  function usaLink(t: string) {
    setLink(t);
    const l = leggiLinkMappe(t);
    if (l && l !== 'breve') { setPos({ lat: l.lat, lng: l.lng }); if (!nome && l.nome) setNome(l.nome); }
  }
  async function salva() {
    await salvaViaggio({ ...v, alloggio: { nome: nome || undefined, indirizzo: indirizzo || undefined, lat: pos?.lat, lng: pos?.lng } });
    await p.dati.ricarica(); p.avanti();
  }
  const km = pos ? distanzaKm(pos, dest) : null;
  return (
    <>
      <div class="stato"><h2>Dove dormite?</h2><p>{daPren ? 'Ho preso i dati dalla prenotazione: controllateli.' : 'Nome e indirizzo, oppure il link di Google Maps.'}</p></div>
      <div class="card blocco-campi">
        <label class="nome" for="anome" style="margin-top:0">Nome</label>
        <input id="anome" class="campo" value={nome} placeholder="Appartamento in centro" onInput={(e) => setNome((e.target as HTMLInputElement).value)} />
        <label class="nome" for="aind">Indirizzo</label>
        <input id="aind" class="campo" value={indirizzo} placeholder="Via, numero, quartiere" onInput={(e) => setIndirizzo((e.target as HTMLInputElement).value)} />
        <label class="nome" for="alink">Link di Google Maps (facoltativo)</label>
        <input id="alink" class="campo" value={link} inputMode="url" placeholder="https://www.google.com/maps/place/…" onInput={(e) => usaLink((e.target as HTMLInputElement).value)} />
        {letto === 'breve' && <div class="avviso"><i />Questo è un link breve: apritelo, poi copiate l'indirizzo lungo dalla barra del browser.</div>}
        {link && letto === null && <div class="avviso"><i />Non riconosco questo link come un luogo di Google Maps.</div>}
        {pos && km != null && <div class="esito ok" role="status"><i />Posizione presa: a {km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace('.', ',')} km`} dal centro di {dest.nome}.</div>}
        <p class="nota">Nome e indirizzo restano sul telefono. All'AI, quando servirà, arriva solo la zona.</p>
      </div>
      <Fondo indietro={p.indietro} avanti={salva} testo={nome || indirizzo ? 'Avanti' : 'Salta per ora'} />
    </>
  );
}

// ---------- 4. Logistica ----------
function Passo4(p: { dati: Dati; imp: Impostazioni; avanti: () => void; indietro: () => void }) {
  const v = p.dati.viaggio!;
  const dest = DESTINAZIONI.find((d) => d.id === v.destinazione)!;
  const opz = opzioniTrasferimento(dest);
  const tutte = catena(v, dest, p.dati.prenotazioni, p.dati.tratte);
  const problemi = controllaCatena(tutte);
  const voloA = tutte.find((t) => t.verso === 'andata' && t.mezzo === 'aereo');
  const voloR = tutte.find((t) => t.verso === 'ritorno' && t.mezzo === 'aereo');
  const [nuovo, setNuovo] = useState<null | 'andata' | 'ritorno'>(null);
  const scegli = async (verso: 'andata' | 'ritorno', id: string) => { await salvaViaggio({ ...v, trasferimento: { ...v.trasferimento, [verso]: id } }); await p.dati.ricarica(); };
  const cambio = p.imp.cambio;
  const prezzo = (o: (typeof opz)[number]) => {
    const tot = totaleTrasferimento(o, v.persone);
    const ft = o.prezzo.valuta === 'HUF';
    const testo = ft ? `${fiorini(tot)} (≈ ${euro(inEuro(tot, cambio))})` : euro(tot);
    return o.prezzo.per === 'testa' && v.persone > 1 ? `${testo} in ${v.persone}` : `${testo} in tutto`;
  };
  const sezione = (verso: 'andata' | 'ritorno') => {
    const lista = tutte.filter((t) => t.verso === verso);
    const volo = verso === 'andata' ? voloA : voloR;
    return (
      <>
        <div class="etq">{verso === 'andata' ? 'Andata' : 'Ritorno'}</div>
        <div class="card">
          {lista.length === 0 && <p class="t2" style="margin:0">Nessun tratto ancora.</p>}
          {lista.map((t) => <RigaTratta t={t} dest={dest} togli={!t.fisso && !t.id.endsWith('-trasf') ? async () => { await togliTratta(t.id); await p.dati.ricarica(); } : undefined} problema={problemi.find((x) => x.tratta === t.id)?.testo} />)}
          <button class="pic" style="margin-top:10px" onClick={() => setNuovo(verso)}>+ Aggiungi un tratto</button>
          {nuovo === verso && <NuovaTratta verso={verso} dest={dest} viaggio={v} chiudi={() => setNuovo(null)} salvata={p.dati.ricarica} />}
        </div>
        {opz.length > 0 && (
          <>
            <div class="etq">{verso === 'andata' ? `Dall'aeroporto all'alloggio` : `Dall'alloggio all'aeroporto`}</div>
            {!volo && <p class="nota" style="margin:0 2px">Aggiungete il volo nelle prenotazioni per calcolare gli orari.</p>}
            <div role="radiogroup" aria-label={`Trasferimento ${verso}`}>
              {opz.map((o) => {
                const sel = v.trasferimento?.[verso] === o.id;
                const quando = volo ? (verso === 'andata'
                  ? `arrivate verso le ${oraIn(new Date(trattaArrivo(new Date(volo.arrivo), o, volo.a, '').arrivo), dest.fuso)}`
                  : `partite dall'alloggio alle ${oraIn(new Date(trattaPartenza(new Date(volo.partenza), o, '', volo.da).partenza), dest.fuso)}`) : `${o.minuti} minuti`;
                return (
                  <button class="opz" role="radio" aria-checked={sel} onClick={() => scegli(verso, o.id)}>
                    <span class="pall" />
                    <span style="flex:1"><span class="t1">{o.nome}</span><span class="t2" style="display:block">{quando} · {prezzo(o)}</span><span class="t2" style="display:block;font-size:13px">{o.nota}</span></span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </>
    );
  };
  return (
    <>
      <div class="stato"><h2>Dalla porta di casa all'alloggio</h2><p>E ritorno. Gli orari e i margini li calcolo io.</p></div>
      {sezione('andata')}
      {sezione('ritorno')}
      {opz.length > 0 && <p class="nota" style="margin:10px 2px 0">Tempi e prezzi dei trasferimenti sono stime, da ricontrollare prima di partire. Margini usati: 2 ore in aeroporto prima del volo, 30 minuti per uscire dopo l'atterraggio.</p>}
      <Fondo indietro={p.indietro} avanti={p.avanti} />
    </>
  );
}

export function RigaTratta(p: { t: Tratta; dest: Destinazione; togli?: () => void; problema?: string }) {
  const I = iconaMezzo(p.t.mezzo);
  const [fusoP, fusoA] = p.t.fusi ?? [p.dest.fuso, p.dest.fuso];
  return (
    <div class="tratta">
      <div class="ora num">{oraIn(new Date(p.t.partenza), fusoP)}<span>{giornoIn(new Date(p.t.partenza), fusoP)}</span></div>
      <div style="flex:1;min-width:0">
        <div class="riga" style="gap:8px"><span style="width:18px;height:18px;flex:none"><I /></span><span class="t1">{p.t.da} › {p.t.a}</span></div>
        <div class="t2">arrivo {oraIn(new Date(p.t.arrivo), fusoA)}{p.t.note ? ` · ${p.t.note}` : ''}{p.t.fisso ? ' · prenotato' : ''}</div>
        {p.problema && <div class="avviso grave"><i />{p.problema}</div>}
      </div>
      {p.togli && <button class="pic" onClick={p.togli} aria-label={`Togli ${p.t.da} › ${p.t.a}`}>Togli</button>}
    </div>
  );
}

function NuovaTratta(p: { verso: 'andata' | 'ritorno'; dest: Destinazione; viaggio: Viaggio; chiudi: () => void; salvata: () => Promise<void> }) {
  const [mezzo, setMezzo] = useState<Mezzo>('treno');
  const [da, setDa] = useState(p.verso === 'andata' ? 'Casa' : '');
  const [a, setA] = useState(p.verso === 'ritorno' ? 'Casa' : '');
  const [data, setData] = useState(p.verso === 'andata' ? p.viaggio.dal : p.viaggio.al);
  const [oraP, setOraP] = useState('');
  const [oraA, setOraA] = useState('');
  const fuso = 'Europe/Rome'; // i tratti a mano sono quelli da e verso casa
  const ok = da && a && data && oraP && oraA;
  async function salva() {
    const part = istante(data, oraP, fuso);
    let arr = istante(data, oraA, fuso);
    if (arr <= part) arr = istante(sposta(data, 1), oraA, fuso); // arrivo dopo mezzanotte
    await salvaTratta({ id: nuovoId(), verso: p.verso, mezzo, da, a, partenza: part.toISOString(), arrivo: arr.toISOString(), fisso: false, fusi: [fuso, fuso] });
    await p.salvata(); p.chiudi();
  }
  return (
    <div class="blocco-campi" style="margin-top:12px;border-top:1px solid var(--ln);padding-top:4px">
      <label class="nome">Mezzo</label>
      <select class="campo piccolo" aria-label="Mezzo" value={mezzo} onChange={(e) => setMezzo((e.target as HTMLSelectElement).value as Mezzo)}>
        {[['treno', 'Treno'], ['bus', 'Bus'], ['auto', 'Auto'], ['taxi', 'Taxi'], ['piedi', 'A piedi']].map(([k, n]) => <option value={k}>{n}</option>)}
      </select>
      <div class="griglia2">
        <div><label class="nome">Da</label><input class="campo piccolo" aria-label="Da" value={da} onInput={(e) => setDa((e.target as HTMLInputElement).value)} /></div>
        <div><label class="nome">A</label><input class="campo piccolo" aria-label="A" value={a} placeholder={p.verso === 'andata' ? 'Stazione di Bari' : ''} onInput={(e) => setA((e.target as HTMLInputElement).value)} /></div>
      </div>
      <label class="nome">Giorno</label><input class="campo piccolo" type="date" aria-label="Giorno" value={data} onInput={(e) => setData((e.target as HTMLInputElement).value)} />
      <div class="griglia2">
        <div><label class="nome">Parte</label><input class="campo piccolo" type="time" aria-label="Ora di partenza" value={oraP} onInput={(e) => setOraP((e.target as HTMLInputElement).value)} /></div>
        <div><label class="nome">Arriva</label><input class="campo piccolo" type="time" aria-label="Ora di arrivo" value={oraA} onInput={(e) => setOraA((e.target as HTMLInputElement).value)} /></div>
      </div>
      <p class="nota">Orari in ora italiana.</p>
      <div class="riga" style="gap:10px;margin-top:10px">
        <button class="pic" onClick={p.chiudi}>Annulla</button>
        <button class="pic" style="background:var(--tx);color:var(--bg);border-color:var(--tx)" disabled={!ok} onClick={salva}>Aggiungi</button>
      </div>
    </div>
  );
}

// ---------- 5. Chiave e dati ----------
function Passo5(p: { imp: Impostazioni; avanti: () => void; indietro: () => void }) {
  const ok = p.imp.chiave && p.imp.chiaveEsito?.esito === 'verificata';
  return (
    <>
      <div class="stato"><h2>Chiave e dati</h2><p>Cosa resta sul telefono e cosa può sapere l'AI.</p></div>
      <div class="card">
        <div class="riga"><span style="width:22px;flex:none"><Mezzi.chiave /></span><div class="cresce"><div class="t1">Chiave di Claude</div><div class="t2">{ok ? 'Inserita e verificata.' : p.imp.chiave ? 'Inserita, non ancora verificata.' : 'Non ancora inserita: potete farlo anche dopo.'}</div></div>
          <a class="pic" href="#/impostazioni">{p.imp.chiave ? 'Apri' : 'Inserisci'}</a></div>
      </div>
      <div class="card">
        {[['Sempre', 'piano, luoghi, orari, meteo, gusti generali'], ['Solo se serve', "zona dell'alloggio, posizione approssimata, nomi"], ['Mai', 'chiave, documenti, codici di prenotazione, contatti']].map(([n, t]) =>
          <div class="prossimo"><span class="n" style="min-width:96px">{n}</span><span class="mu">{t}</span></div>)}
      </div>
      <Assistente tipo="sentinella" ruolo="controlla il viaggio sullo sfondo">Quando arriverò, controllerò voli, meteo e chiusure e vi avviserò solo quando serve.</Assistente>
      <Fondo indietro={p.indietro} avanti={p.avanti} />
    </>
  );
}

// ---------- 6. Cartolina ----------
function Passo6(p: { dati: Dati; indietro: () => void }) {
  const v = p.dati.viaggio!;
  const dest = DESTINAZIONI.find((d) => d.id === v.destinazione)!;
  async function fatto() { await salvaViaggio({ ...v, stato: 'pronto' }); await p.dati.ricarica(); location.hash = '#/adesso'; }
  return (
    <>
      <div class="stato"><h2>Tutto pronto.</h2><p>Ecco il vostro viaggio. Potete cambiare tutto quando volete.</p></div>
      <div style="border-radius:22px;overflow:hidden;margin-top:6px"><Cartolina dest={dest} viaggio={v} sottotitolo="La vostra cartolina" /></div>
      <Fondo indietro={p.indietro} avanti={fatto} testo="Fatto" />
    </>
  );
}

export function Cartolina(p: { dest: Destinazione; viaggio: Viaggio; sottotitolo?: string; conto?: { numero: string; unita: string } | null; prima?: string }) {
  const foto = p.dest.id === 'budapest' ? 'cartolina-budapest.jpg' : null;
  const n = notti(p.viaggio.dal, p.viaggio.al);
  return (
    <div class="cart" style="margin:0">
      {foto && <img src={foto} alt={`${p.dest.nome}, il Parlamento sul Danubio`} />}
      <div class="su"><span>{p.dest.paese}</span><span>{n} {n === 1 ? 'notte' : 'notti'}</span></div>
      <div class="giu">
        <h2>{p.dest.nome}</h2>
        <div style="font-weight:600;margin-top:6px">{dataBreve(p.viaggio.dal)} – {dataBreve(p.viaggio.al)}</div>
        {p.conto ? <div class="cd">{p.prima ?? 'si parte tra'} <b class="num">{p.conto.numero}</b> {p.conto.unita}</div> : p.sottotitolo && <div class="cd">{p.sottotitolo}</div>}
      </div>
      {foto && <span class="cr">Foto: Godot13, CC BY-SA 4.0</span>}
    </div>
  );
}
