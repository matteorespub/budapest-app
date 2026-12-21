// Impostazioni (nessun prototipo: stile 3 e linguaggio di giornata/prepara). Le voci di prima, in ordine:
// assistenti e spesa, servizi, aspetto, cosa esce dal telefono, preferenze imparate, viaggio, app, versione in fondo.
import './giornata.css';
import './strumenti.css';
import { Testata } from '../ui/sistema';
import { Icone } from '../ui/icone';
import { DESTINAZIONI } from '../motore/destinazioni';
import { useEffect, useState } from 'preact/hooks';
import { LIVELLI, sceltaPer, nomeBreve, type Livello } from '../motore/modelli';
import { totaleDelMese, totaleDelGiorno, giornoDi, dollari, EURO_PER_DOLLARO, costoTipicoEuro, circaEuro, type VoceSpesa } from '../motore/spesa';
import { ANTEPRIMA_CERCA, ANTEPRIMA_COMPLETA, UFFICIALE, copiaChiaveClaudePerProva, copiaChiaveGooglePerProva, copiaViaggioPerProva } from '../dati/db';
import type { Compito } from '../motore/modelli';
import { simulatoAttivo } from '../ai/simulato';
import { albaTramonto, oraLocale, BUDAPEST } from '../motore/tramonto';
import type { SceltaTema } from '../motore/tema';
import { leggiSpese, ricorda, eliminaViaggio, type Impostazioni as Imp, type EsitoChiave } from '../dati/db';
import { formaValida, verificaChiave, pulisciChiave, problemaForma } from '../ai/chiave';
import { verificaChiaveGoogle } from '../servizi/google';
import { statoRete, normalizzaUrl } from '../servizi/rete';
import { GI } from './giornata';
import { TelefoniCollegati, DiarioUso } from './insieme';
import type { Salva, Dati } from '../main';
import type { ComponentChildren } from 'preact';

export interface Installa { evento: { prompt: () => Promise<unknown> } | null; installata: boolean; ios: boolean }

const euro2 = (n: number) => new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + ' €';
const quando = (iso: string) => new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function Seg<T extends string>(p: { valore: T; opzioni: { id: T; nome: string }[]; onScegli: (v: T) => void; etichetta: string }) {
  return <div class="seg2" role="group" aria-label={p.etichetta}>{p.opzioni.map((o) => <button type="button" aria-pressed={o.id === p.valore} onClick={() => p.onScegli(o.id)}>{o.nome}</button>)}</div>;
}
const COSTI: [Compito, string][] = [['proponi', 'Costruire l\'itinerario (Proponi)'], ['consulente', 'Chiarisci, Rivedi, schede dei luoghi'], ['cercatore', 'Una ricerca in Cerca'], ['guida', 'Un racconto della Guida'], ['sentinella', 'Proposte su un avviso'], ['sistema', 'Leggere una prenotazione']];
/** Un gruppo stile iOS: titolo piccolo sopra, righe dentro un solo riquadro. */
const Sez = (p: { t: string; children: ComponentChildren; nota?: string }) => <section aria-label={p.t}><h2 class="gtit">{p.t}{p.nota && <span> · {p.nota}</span>}</h2>{p.children}</section>;

const TESTO_ESITO: Record<EsitoChiave, [string, string]> = {
  verificata: ['ok', 'Chiave verificata'],
  'non-valida': ['w', 'Claude non accetta questa chiave. Controllate di averla copiata intera.'],
  'senza-rete': ['', 'salvata, non ancora verificata (nessuna rete)'],
  errore: ['w', 'Claude non ha risposto. Riprovate tra poco.'],
};

function ChiaveClaude(p: { imp: Imp; salva: Salva }) {
  const { imp, salva } = p;
  const [bozza, setBozza] = useState('');
  const [inCorso, setInCorso] = useState(false);
  const [rifiuto, setRifiuto] = useState<EsitoChiave | null>(null);
  const [copiaMsg, setCopiaMsg] = useState('');
  const [dettaglio, setDettaglio] = useState<string | null>(null);
  async function verifica(testo: string) {
    const chiave = pulisciChiave(testo);
    setInCorso(true); setRifiuto(null); setDettaglio(null);
    let esito: EsitoChiave = 'errore';
    try { const r = await verificaChiave(chiave); esito = r.esito; setDettaglio(r.dettaglio ?? null); } catch (e) { esito = 'errore'; setDettaglio(String(e).slice(0, 160)); } finally { setInCorso(false); }
    const q = new Date().toISOString();
    if (esito === 'verificata' || esito === 'senza-rete' || imp.chiave === chiave) {
      // una chiave nuova: si passa a Claude vero (l'interruttore "simulato" torna al suo valore predefinito)
      salva((i) => ({ ...i, chiave, chiaveEsito: { esito, quando: q }, ...(i.chiave !== chiave ? { claudeSimulato: ANTEPRIMA_CERCA || ANTEPRIMA_COMPLETA ? true : undefined } : {}) }));
      setBozza('');
    } else setRifiuto(esito);
  }
  async function copiaDaApp() {
    setCopiaMsg('');
    try {
      const c = await copiaChiaveClaudePerProva();
      if (!c?.chiave) { setCopiaMsg('Non trovo una chiave nell’app su questo browser. Puoi inserirla qui sotto.'); return; }
      salva((i) => ({ ...i, ...c, claudeSimulato: true }));
    } catch { setCopiaMsg('Non riesco a leggere la chiave salvata su questo browser.'); }
  }
  const e = imp.chiaveEsito ? TESTO_ESITO[imp.chiaveEsito.esito] : null;
  if (imp.chiave) return <div class="blk">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span><b style="display:block;font-size:15px;font-weight:600">Chiave di Claude</b><small class="mu num" style="font-size:13px">sk-ant-…{imp.chiave.slice(-4)}</small></span>
      {e && <span class={`pill ${e[0]}`} role="status">{e[1].length < 40 ? e[1] : 'da controllare'}{imp.chiaveEsito?.esito === 'verificata' ? ` · ${quando(imp.chiaveEsito.quando)}` : ''}</span>}</div>
    {e && e[1].length >= 40 && <p class="dnota" style="margin-top:8px">{e[1]}</p>}
    {dettaglio && <p class="dnota" style="margin-top:6px">{dettaglio}</p>}
    <div class="row2"><button class="db ln sm" disabled={inCorso} onClick={() => verifica(imp.chiave!)}>{inCorso ? 'Verifico…' : 'Verifica di nuovo'}</button><button class="db ln sm" onClick={() => salva(({ chiave: _c, chiaveEsito: _e, ...resto }) => resto)}>Togli la chiave</button></div>
  </div>;
  return <div class="blk">
    {(ANTEPRIMA_CERCA || ANTEPRIMA_COMPLETA) && <div>
      <button type="button" class="db ln sm" onClick={copiaDaApp}>Copia la chiave dall’app installata</button>
      <p class="dnota">La copia resta in questo browser. La guida rimane simulata finché non confermi l’attivazione qui sotto.</p>
      {copiaMsg && <p class="dnota" role="status">{copiaMsg}</p>}
    </div>}
    <label class="lbl" for="chiave">Chiave di Claude</label>
    <input id="chiave" class="fld" style="margin-top:6px" type="password" autoComplete="off" spellcheck={false} placeholder="sk-ant-…" value={bozza}
      onInput={(ev) => setBozza((ev.target as HTMLInputElement).value)} onChange={(ev) => setBozza((ev.target as HTMLInputElement).value)}
      onPaste={(ev) => { const t = ev.clipboardData?.getData('text'); if (t) { ev.preventDefault(); setBozza(t); } }} />
    <p class="dnota" style="margin-top:8px">La create nella console di Anthropic, alla voce API keys. Resta su questo telefono: non va mai all'AI come dato e non finisce nel repository.</p>
    {bozza && !formaValida(bozza) && !rifiuto && <p class="dnota">{problemaForma(bozza) ?? 'Non sembra la forma solita di una chiave: provate comunque, la verifica dirà se va.'}</p>}
    {rifiuto && <div class="avv" role="alert"><span class="ic"><GI.warn /></span><div>{TESTO_ESITO[rifiuto][1]} Non l'ho salvata.{dettaglio ? ` ${dettaglio}` : ''}</div></div>}
    <button class="db tx full" style="margin-top:12px" disabled={!bozza.trim() || inCorso} onClick={() => verifica(bozza.trim())}>{inCorso ? 'Verifico…' : 'Salva e verifica'}</button>
  </div>;
}

function ChiaveGoogle(p: { imp: Imp; salva: Salva }) {
  const { imp, salva } = p;
  const [bozza, setBozza] = useState('');
  const [inCorso, setInCorso] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function verifica(chiave: string) {
    setInCorso(true); setMsg(null);
    try {
      const r = await verificaChiaveGoogle(chiave);
      if (r.esito === 'non-valida' && imp.chiaveGoogle !== chiave) { setMsg(`${r.messaggio ?? 'Google non accetta questa chiave.'} Non l'ho salvata.`); return; }
      salva((i) => ({ ...i, chiaveGoogle: chiave, chiaveGoogleEsito: { esito: r.esito, quando: new Date().toISOString() } }));
      setBozza(''); setMsg(r.esito === 'verificata' ? 'Luoghi e percorsi funzionano.' : r.messaggio ?? null);
    } finally { setInCorso(false); }
  }
  const e = imp.chiaveGoogleEsito;
  if (imp.chiaveGoogle) return <div class="blk">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span><b style="display:block;font-size:15px;font-weight:600">Chiave di Google</b><small class="mu num" style="font-size:13px">…{imp.chiaveGoogle.slice(-4)} · luoghi e percorsi</small></span>
      {e && <span class={`pill ${e.esito === 'verificata' ? 'ok' : 'w'}`} role="status">{e.esito === 'verificata' ? 'verificata' : e.esito === 'senza-rete' ? 'non verificata' : 'in parte'}</span>}</div>
    {msg && <p class="dnota">{msg}</p>}
    <div class="row2"><button class="db ln sm" disabled={inCorso} onClick={() => verifica(imp.chiaveGoogle!)}>{inCorso ? 'Verifico…' : 'Verifica di nuovo'}</button><button class="db ln sm" onClick={() => salva(({ chiaveGoogle: _c, chiaveGoogleEsito: _e, ...resto }) => resto)}>Togli la chiave</button></div>
  </div>;
  return <div class="blk">
    {ANTEPRIMA_COMPLETA && <button class="db ln sm" onClick={async () => {
      try { const chiaveGoogle = await copiaChiaveGooglePerProva(); if (chiaveGoogle) salva((i) => ({ ...i, chiaveGoogle }));
        else setMsg('Non trovo una chiave Google nell’app su questo browser.'); }
      catch { setMsg('Non riesco a leggere la chiave su questo browser.'); }
    }}>Copia la chiave Google dall’app installata</button>}
    <label class="lbl" for="chiaveg">Chiave di Google (facoltativa)</label>
    <input id="chiaveg" class="fld" style="margin-top:6px" type="password" autoComplete="off" spellcheck={false} placeholder="AIza…" value={bozza} onInput={(ev) => setBozza((ev.target as HTMLInputElement).value)} />
    <p class="dnota" style="margin-top:8px">Per posizioni, orari e foto veri dei luoghi e per i percorsi con le linee dei mezzi. Senza, l'app usa stime e le segna come tali. Resta su questo telefono e non va mai all'AI.</p>
    {msg && <div class="avv" role="alert"><span class="ic"><GI.warn /></span><div>{msg}</div></div>}
    <button class="db ln full" style="margin-top:12px" disabled={bozza.trim().length < 30 || inCorso} onClick={() => verifica(bozza.trim())}>{inCorso ? 'Verifico…' : 'Salva e verifica'}</button>
  </div>;
}

/** Indirizzo del servizio in rete: qui solo il campo salvato; il collegamento tra telefoni lo usa la fetta 5. */
function Servizio(p: { imp: Imp; salva: Salva }) {
  const [bozza, setBozza] = useState(p.imp.servizioUrl ?? '');
  const [err, setErr] = useState<string | null>(null);
  const st = statoRete(p.imp.servizioUrl);
  return <div class="blk">
    <label class="lbl" for="servizio">Indirizzo del servizio in rete</label>
    <input id="servizio" class="fld" style="margin-top:6px" type="url" inputMode="url" autoComplete="off" spellcheck={false} placeholder="https://…workers.dev" value={bozza} onInput={(ev) => { setBozza((ev.target as HTMLInputElement).value); setErr(null); }} />
    <p class="dnota" style="margin-top:8px">{st.messaggio} Serve per i due telefoni e per gli avvisi della Sentinella.</p>
    {err && <div class="avv" role="alert"><span class="ic"><GI.warn /></span><div>{err}</div></div>}
    <div class="row2">
      <button class="db ln sm" disabled={bozza.trim() === (p.imp.servizioUrl ?? '')} onClick={() => {
        if (!bozza.trim()) { p.salva(({ servizioUrl: _s, ...r }) => r); return; }
        try { const u = normalizzaUrl(bozza); p.salva((i) => ({ ...i, servizioUrl: u })); setBozza(u); } catch (e) { setErr((e as Error).message); }
      }}>Salva l'indirizzo</button>
      {p.imp.servizioUrl && <button class="db ln sm" onClick={() => { p.salva(({ servizioUrl: _s, ...r }) => r); setBozza(''); }}>Togli</button>}
    </div>
  </div>;
}

export function Impostazioni(p: { imp: Imp; salva: Salva; installa: Installa; dati: Dati; indietro?: string }) {
  const { imp, salva } = p;
  const [spese, setSpese] = useState<VoceSpesa[]>([]);
  const [prefs, setPrefs] = useState<{ titolo: string; sotto: string }[]>([]);
  const [eliminare, setEliminare] = useState(false);
  const [spegnere, setSpegnere] = useState(false);
  const [copia, setCopia] = useState("");
  const [copiando, setCopiando] = useState(false);
  useEffect(() => { leggiSpese().then(setSpese).catch(() => {}); ricorda<{ titolo: string; sotto: string }[]>('criteri').then((r) => setPrefs(r?.valore ?? [])).catch(() => {}); }, []);
  const mese = new Date().toISOString().slice(0, 7);
  const tot = totaleDelMese(spese, mese);
  const quota = Math.min(1, tot.dollari / imp.tettoMeseDollari);
  const oggiDollari = totaleDelGiorno(spese, giornoDi(new Date()));
  const dest = DESTINAZIONI.find((d) => d.id === p.dati.viaggio?.destinazione) ?? null;
  const oggi = albaTramonto(new Date(), dest ?? BUDAPEST);
  const sim = simulatoAttivo(imp);
  const bloccato = !imp.chiave;
  const liv = LIVELLI.find((l) => l.id === imp.livello)!;

  return <div class="gd st">
    <Testata titolo="Impostazioni" sotto={ANTEPRIMA_COMPLETA ? 'Assistente, ricerca e dati del telefono' : 'Assistente, servizi, telefoni e privacy'} indietro={() => { location.hash = p.indietro ?? '#/adesso'; }} />
    <div class="pg">
      {UFFICIALE && <Sez t="Questa versione"><p class="dnota">Questa app usa il viaggio già salvato in Viaggio (prova). Non sovrascrive i dati della vecchia app sulla Home. Sincronizzazione tra telefoni e notifiche push non sono attive qui.</p><div class="blk"><InstallaRiga i={p.installa} /></div></Sez>}
      {ANTEPRIMA_COMPLETA && !p.dati.viaggio && <Sez t="Viaggio dall’app installata">
        <div class="grp"><div class="blk">
          <p class="dnota">Copia piano, tappe e dati delle prenotazioni da questo browser. Non copia gli allegati, le chiavi o i collegamenti ad altri telefoni. L’originale non cambia.</p>
          <button type="button" class="db ln full" disabled={copiando} onClick={async () => {
            setCopiando(true); setCopia('');
            try {
              const esito = await copiaViaggioPerProva();
              if (esito === 'copiato') { await p.dati.ricarica(); location.hash = '#/adesso'; }
              else setCopia(esito === 'presente' ? 'C’è già un viaggio in questa anteprima.' : 'Non trovo il viaggio su questo browser.');
            } catch { setCopia('Non riesco a copiare il viaggio.'); }
            finally { setCopiando(false); }
          }}>Copia il viaggio</button>
          {copia && <p role="status" class="dnota">{copia}</p>}
        </div></div>
      </Sez>}
      <Sez t="Assistente e costi" nota={sim ? 'simulato, gratis' : 'Claude vero, a pagamento'}>
        <div class="grp" style="margin-top:0">
          <ChiaveClaude imp={imp} salva={salva} />
          <label class="ri interruttore">
            <span class="c"><b>{sim ? 'Claude simulato: acceso' : 'Claude vero: ogni richiesta costa'}</b><small>{bloccato ? 'Senza la chiave di Claude le risposte sono sempre simulate: servono a provare l\'app, non sono consigli veri.' : sim ? 'Le prove non costano nulla: Claude non viene chiamato. Spegnetelo per usare Claude vero.' : 'Risponde Claude vero, con la vostra chiave: ogni richiesta si paga ad Anthropic.'}</small></span>
            <input type="checkbox" role="switch" class="sw" aria-label="Claude simulato" checked={sim && !spegnere} disabled={bloccato} onChange={(e) => { const v = (e.target as HTMLInputElement).checked; if (v) { setSpegnere(false); salva((i) => ({ ...i, claudeSimulato: true })); } else setSpegnere(true); }} />
          </label>
          {spegnere && <div class="blk" role="alertdialog" aria-label="Passare a Claude vero">
            <b style="display:block;font-size:15px">Passare a Claude vero?</b>
            <p class="dnota" style="margin-top:4px">Da qui ogni richiesta si paga con la vostra chiave. Costi indicativi per richiesta, al livello {liv.nome}:</p>
            <div style="display:grid;grid-template-columns:1fr auto;gap:2px 12px;font-size:13px;margin-top:8px">
              {COSTI.map(([c, n]) => <><span class="mu">{n}</span><b class="num">{circaEuro(costoTipicoEuro(c, imp.livello))}</b></>)}
            </div>
            <p class="dnota" style="margin-top:8px">I tetti di spesa qui sotto fermano l'app prima di superarli.</p>
            <div class="row2"><button class="db ln" onClick={() => setSpegnere(false)}>Resta simulato</button><button class="db ln" onClick={() => { setSpegnere(false); salva((i) => ({ ...i, claudeSimulato: false })); }}>Sì, usa Claude vero</button></div>
          </div>}
          <div class="blk">
            <b style="display:block;font-size:15px;font-weight:600">Livello</b>
            <div class="seg2" role="radiogroup" aria-label="Livello dell'AI">{LIVELLI.map((l) => <button type="button" role="radio" aria-checked={imp.livello === l.id} aria-pressed={imp.livello === l.id} onClick={() => salva((i) => ({ ...i, livello: l.id as Livello }))}>{l.nome}</button>)}</div>
            <p class="dnota" style="margin-top:8px">{liv.testo}</p>
            <details class="dett"><summary>Modelli usati</summary>
            <div style="display:grid;grid-template-columns:1fr auto;gap:2px 12px;font:var(--f-sec)">
              {([['proponi', 'Costruire l\'itinerario'], ['consulente', 'Consulente'], ['guida', 'Guida'], ['cercatore', 'Cercatore'], ['sentinella', 'Sentinella'], ['sistema', 'Letture e smistamento']] as const).map(([c, n]) => <><span class="mu">{n}</span><b>{nomeBreve(sceltaPer(c, imp.livello).modello)}</b></>)}
            </div></details>
          </div>
          <div class="blk">
            <div style="display:flex;justify-content:space-between;align-items:baseline"><b class="num" style="font-size:22px;letter-spacing:-.02em">{tot.dollari > 0 && tot.dollari < 0.01 ? 'meno di 0,01 $' : dollari(tot.dollari)}</b><span class="mu" style="font-size:13px">del mese, su un tetto di {dollari(imp.tettoMeseDollari)}</span></div>
            <div class={`bar2 ${quota >= 0.8 ? 'alto' : ''}`} role="meter" aria-valuemin={0} aria-valuemax={imp.tettoMeseDollari} aria-valuenow={tot.dollari} aria-label="Spesa del mese"><i style={{ width: `${Math.max(quota * 100, tot.dollari > 0 ? 2 : 0)}%` }} /></div>
            <Seg etichetta="Tetto del mese" valore={String(imp.tettoMeseDollari)} opzioni={[{ id: '10', nome: '10 $' }, { id: '20', nome: '20 $' }, { id: '50', nome: '50 $' }]} onScegli={(v) => salva((i) => ({ ...i, tettoMeseDollari: Number(v) }))} />
          </div>
          <div class="blk">
            <div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:15px;font-weight:600">Oggi</b><span class="mu num" style="font-size:13px">circa {euro2(oggiDollari * EURO_PER_DOLLARO)} su {euro2(imp.tettoGiornoEuro)}</span></div>
            <Seg etichetta="Tetto del giorno" valore={String(imp.tettoGiornoEuro)} opzioni={[{ id: '0.5', nome: '0,50 €' }, { id: '1', nome: '1 €' }, { id: '2', nome: '2 €' }, { id: '5', nome: '5 €' }]} onScegli={(v) => salva((i) => ({ ...i, tettoGiornoEuro: Number(v) }))} />
            <p class="dnota" style="margin-top:8px">Prima di una richiesta che supererebbe un tetto, l'app si ferma e ve lo dice. Anthropic fattura in dollari; un limite rigido si imposta anche nella sua console.</p>
          </div>
        </div>
      </Sez>

      <Sez t="Servizi">
        <div class="grp" style="margin-top:0">
          <ChiaveGoogle imp={imp} salva={salva} />
          {!ANTEPRIMA_COMPLETA && <Servizio imp={imp} salva={salva} />}
          {p.dati.viaggio && <a class="ri" href="#/adesso/avvisi/impostazioni"><span class="c"><b>Avvisi della Sentinella</b><small>Cosa controlla, notifiche, storico</small></span><Icone.avanti /></a>}
        </div>
      </Sez>

      {!ANTEPRIMA_COMPLETA && <Sez t="Telefoni">
        <div class="grp" style="margin-top:0"><TelefoniCollegati imp={imp} dati={p.dati} /></div>
      </Sez>}

      <Sez t="Aspetto">
        <div class="grp" style="margin-top:0"><div class="blk">
          <b style="display:block;font-size:15px;font-weight:600">Tema</b>
          <Seg etichetta="Tema" valore={imp.tema} opzioni={[{ id: 'auto', nome: 'Automatico' }, { id: 'chiaro', nome: 'Chiaro' }, { id: 'notte', nome: 'Notte' }] as { id: SceltaTema; nome: string }[]} onScegli={(v) => salva((i) => ({ ...i, tema: v }))} />
          <p class="dnota" style="margin-top:8px">Automatico: notte dal tramonto all'alba.{oggi && <> Oggi a {dest?.nome ?? 'Budapest'} il sole tramonta alle <b class="num">{oraLocale(oggi.tramonto, dest?.fuso ?? 'Europe/Budapest')}</b>.</>}</p>
        </div></div>
      </Sez>

      <Sez t="Privacy e diario">
        <div class="grp" style="margin-top:0">
          <div class="blk"><details class="dett"><summary>Cosa esce dal telefono, e verso chi</summary>
          {[
            ['Claude (Anthropic)', 'piano, luoghi, domande', 'La zona dell\'alloggio solo se serve, mai l\'indirizzo. Con Claude simulato non parte nulla.'],
            ['Google', 'posizioni di luoghi e tappe', 'Solo con la vostra chiave: per orari, foto e percorsi.'],
            ['Open-Meteo', 'coordinate della città', 'Per il meteo ora per ora.'],
            ['OpenFreeMap', 'le zone di mappa che guardate', 'Per disegnare la mappa.'],
            ['BCE (Frankfurter)', 'nulla di vostro', 'Solo la richiesta del cambio, quando toccate "Aggiorna".'],
            ...(!ANTEPRIMA_COMPLETA ? [['Servizio in rete', 'copia cifrata del viaggio', 'Solo se attivo. La chiave di cifratura resta sui telefoni. Per gli avvisi: città, orari dei trasferimenti, voli, luoghi del giorno.']] : []),
          ].map(([a, b, c]) => <div class="flusso"><b>{a}</b><span class="a">{b}</span><small>{c}</small></div>)}
          <div class="flusso"><b>Mai, a nessuno</b><span class="a" style="color:var(--ok)">restano qui</span><small>Chiavi, codici di prenotazione, documenti e carte d'imbarco, nomi completi, indirizzo esatto.</small></div>
          </details></div>
          {prefs.length > 0 && <a class="ri" href="#/prepara/capito"><span class="c"><b>Preferenze imparate</b><small>{prefs.slice(0, 3).map((x) => x.titolo).join(', ')}{prefs.length > 3 ? '…' : ''}</small></span><Icone.avanti /></a>}
          <DiarioUso imp={imp} salva={salva} />
        </div>
      </Sez>

      {p.dati.viaggio && <Sez t="Viaggio">
        <div class="grp" style="margin-top:0"><div class="blk">
          {!eliminare ? <button class="db ln full" onClick={() => setEliminare(true)}>{ANTEPRIMA_COMPLETA ? 'Elimina il viaggio di questa app' : 'Elimina il viaggio da questo telefono'}</button> : <>
            <b style="display:block;font-size:15px">Eliminare il viaggio, le prenotazioni, la logistica e il piano?</b>
            <p class="dnota" style="margin-top:4px">Non si può annullare. Le impostazioni e le chiavi restano.{ANTEPRIMA_COMPLETA && ' Il viaggio nella vecchia app non viene toccato.'}</p>
            <div class="row2"><button class="db ln" onClick={() => setEliminare(false)}>No, tienilo</button><button class="db ln" style="color:var(--warn);border-color:var(--warn)" onClick={async () => { await eliminaViaggio(); await p.dati.ricarica(); setEliminare(false); location.hash = '#/adesso'; }}>Sì, elimina</button></div>
          </>}
        </div></div>
      </Sez>}

      <Sez t="Info">
        <div class="grp" style="margin-top:0">
          {!UFFICIALE && <div class="blk"><InstallaRiga i={p.installa} /></div>}
          <div class="blk"><details class="dett"><summary>Crediti delle foto</summary>
            <p class="dnota" style="margin-top:0">Benvenuto: aussiegall, CC BY 2.0. Ponte delle Catene: Wilfredo Rodríguez, CC0. Luoghi: autori indicati su Wikimedia Commons. Mappe: OpenFreeMap, © OpenStreetMap.</p></details></div>
        </div>
      </Sez>

      <p class="ver">Viaggio · versione {__VERSIONE__} UTC</p>
    </div>
  </div>;
}

function InstallaRiga(p: { i: Installa }) {
  if (p.i.installata) return <span class="pill ok">Installata sulla schermata Home</span>;
  if (p.i.evento) return <button class="db ln full" onClick={() => p.i.evento!.prompt()}>Aggiungi alla schermata Home</button>;
  if (p.i.ios) return <p style="font-size:14px">Su iPhone: tasto Condividi in Safari, poi "Aggiungi alla schermata Home".</p>;
  return <p style="font-size:14px">Dal menu del browser scegliete "Installa app" o "Aggiungi alla schermata Home".</p>;
}
