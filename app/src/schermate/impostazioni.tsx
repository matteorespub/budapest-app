import { useEffect, useState } from 'preact/hooks';
import { Segmenti } from '../ui/componenti';
import { LIVELLI, sceltaPer, nomeBreve, type Livello } from '../motore/modelli';
import { totaleDelMese, totaleDelGiorno, giornoDi, dollari, EURO_PER_DOLLARO, type VoceSpesa } from '../motore/spesa';
import { simulatoAttivo } from '../ai/simulato';
import { albaTramonto, oraLocale, BUDAPEST } from '../motore/tramonto';
import type { SceltaTema } from '../motore/tema';
import { leggiSpese, type Impostazioni, type EsitoChiave } from '../dati/db';
import { formaValida, verificaChiave, pulisciChiave, problemaForma } from '../ai/chiave';
import type { Salva, Dati } from '../main';
import { eliminaViaggio } from '../dati/db';
import { verificaChiaveGoogle } from '../servizi/google';

/** Chiave di Google per luoghi veri (Places) e percorsi veri (Routes). Facoltativa: senza, l'app usa stime e lo dice. */
function ChiaveGoogle(p: { imp: Impostazioni; salva: Salva }) {
  const { imp, salva } = p;
  const [bozza, setBozza] = useState('');
  const [inCorso, setInCorso] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function verifica(chiave: string) {
    setInCorso(true); setMsg(null);
    try {
      const r = await verificaChiaveGoogle(chiave);
      const quando = new Date().toISOString();
      if (r.esito === 'non-valida' && imp.chiaveGoogle !== chiave) { setMsg(`${r.messaggio ?? 'Google non accetta questa chiave.'} Non l'ho salvata.`); return; }
      salva((i) => ({ ...i, chiaveGoogle: chiave, chiaveGoogleEsito: { esito: r.esito, quando } }));
      setBozza('');
      setMsg(r.esito === 'verificata' ? 'Luoghi e percorsi funzionano.' : r.messaggio ?? null);
    } finally { setInCorso(false); }
  }
  const e = imp.chiaveGoogleEsito;
  return (
    <>
      <div class="etq">Google · luoghi e percorsi</div>
      <div class="card">
        {imp.chiaveGoogle ? (
          <>
            <div class="t1">Chiave di Google</div><div class="t2 num">…{imp.chiaveGoogle.slice(-4)}</div>
            {e && <div class={`esito ${e.esito === 'verificata' ? 'ok' : 'warn'}`} role="status"><i />{e.esito === 'verificata' ? 'Chiave verificata' : e.esito === 'senza-rete' ? 'Non ancora verificata: nessuna rete' : 'Funziona solo in parte'}</div>}
            {msg && <p class="nota">{msg}</p>}
            <div class="az" style="display:flex;gap:8px;margin-top:14px">
              <button class="pic" disabled={inCorso} onClick={() => verifica(imp.chiaveGoogle!)}>{inCorso ? 'Verifico…' : 'Verifica di nuovo'}</button>
              <button class="pic" onClick={() => salva(({ chiaveGoogle: _c, chiaveGoogleEsito: _e, ...resto }) => resto)}>Togli la chiave</button>
            </div>
          </>
        ) : (
          <>
            <label class="nome" for="chiaveg">Chiave di Google (facoltativa)</label>
            <input id="chiaveg" class="campo" type="password" autoComplete="off" spellcheck={false} placeholder="AIza…" value={bozza} onInput={(ev) => setBozza((ev.target as HTMLInputElement).value)} />
            <p class="t2" style="margin-top:8px">Serve per posizioni, orari e foto veri dei luoghi e per i percorsi a piedi e con i mezzi. Senza, l'app usa stime e le segna come tali. Resta su questo telefono e non va mai all'AI.</p>
            {msg && <div class="esito warn" role="alert"><i />{msg}</div>}
            <button class="btn pri" style="margin-top:14px" disabled={bozza.trim().length < 30 || inCorso} onClick={() => verifica(bozza.trim())}>{inCorso ? 'Verifico…' : 'Salva e verifica'}</button>
          </>
        )}
      </div>
    </>
  );
}

const euro2 = (n: number) => new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + ' €';

/** Claude simulato: risposte registrate e gratis. Senza chiave è sempre attivo. */
function ClaudeSimulato(p: { imp: Impostazioni; salva: Salva }) {
  const attivo = simulatoAttivo(p.imp);
  const bloccato = !p.imp.chiave;
  return (
    <div class="card" style="margin-top:12px">
      <label class="riga interruttore" style="gap:12px">
        <span class="cresce"><span class="t1" style="display:block">Claude simulato</span><span class="t2" style="display:block">Prove gratis, risposte registrate.</span></span>
        <input type="checkbox" role="switch" aria-label="Claude simulato" checked={attivo} disabled={bloccato}
          onChange={(e) => { const v = (e.target as HTMLInputElement).checked; p.salva((i) => ({ ...i, claudeSimulato: v })); }} />
      </label>
      <p class="t2" style="margin-top:8px">{bloccato
        ? 'Senza la chiave di Claude le risposte sono sempre simulate: servono a provare l\'app, non sono consigli veri.'
        : attivo ? 'Attivo: Claude non viene chiamato e non si spende nulla. Le risposte sono segnate "simulato".' : 'Spento: risponde Claude vero, con la vostra chiave.'}</p>
    </div>
  );
}

const TESTO_ESITO: Record<EsitoChiave, [string, string]> = {
  verificata: ['ok', 'Chiave verificata'],
  'non-valida': ['warn', 'Claude non accetta questa chiave. Controllate di averla copiata intera.'],
  'senza-rete': ['mu', 'Nessuna rete: chiave salvata ma non ancora verificata. Riprovate quando torna la connessione.'],
  errore: ['warn', 'Claude non ha risposto. Riprovate tra poco.'],
};

export function Impostazioni(p: { imp: Impostazioni; salva: Salva; installa: Installa; dati: Dati }) {
  const [eliminare, setEliminare] = useState(false);
  const { imp, salva } = p;
  const [bozza, setBozza] = useState('');
  const [inCorso, setInCorso] = useState(false);
  const [spese, setSpese] = useState<VoceSpesa[]>([]);
  useEffect(() => { leggiSpese().then(setSpese); }, []);

  const [rifiuto, setRifiuto] = useState<EsitoChiave | null>(null);
  const [dettaglio, setDettaglio] = useState<string | null>(null);
  async function verifica(testo: string) {
    const chiave = pulisciChiave(testo);
    setInCorso(true); setRifiuto(null); setDettaglio(null);
    let esito: EsitoChiave = 'errore';
    try { const r = await verificaChiave(chiave); esito = r.esito; setDettaglio(r.dettaglio ?? null); } catch (e) { esito = 'errore'; setDettaglio(String(e).slice(0, 160)); } finally { setInCorso(false); }
    const quando = new Date().toISOString();
    if (esito === 'verificata' || esito === 'senza-rete' || imp.chiave === chiave) {
      // si salva solo una chiave buona (o non verificabile ora); una già salvata aggiorna solo l'esito
      // una chiave nuova: si passa a Claude vero (l'interruttore "simulato" torna al suo valore predefinito)
      salva((i) => ({ ...i, chiave, chiaveEsito: { esito, quando }, ...(i.chiave !== chiave ? { claudeSimulato: undefined } : {}) }));
      setBozza('');
    } else setRifiuto(esito);
  }

  const mese = new Date().toISOString().slice(0, 7);
  const tot = totaleDelMese(spese, mese);
  const quota = Math.min(1, tot.dollari / imp.tettoMeseDollari);
  const oggiDollari = totaleDelGiorno(spese, giornoDi(new Date()));
  const oggi = albaTramonto(new Date(), BUDAPEST);
  const esito = imp.chiaveEsito ? TESTO_ESITO[imp.chiaveEsito.esito] : null;
  const bozzaOk = formaValida(bozza);

  return (
    <>
      <div class="etq" style="margin-top:12px">Claude</div>
      <div class="card">
        {imp.chiave ? (
          <>
            <div class="riga">
              <div class="cresce"><div class="t1">Chiave di Claude</div><div class="t2 num">sk-ant-…{imp.chiave.slice(-4)}</div></div>
            </div>
            {esito && <div class={`esito ${esito[0]}`} role="status"><i />{esito[1]}{imp.chiaveEsito && imp.chiaveEsito.esito === 'verificata' && <span class="mu" style="font-weight:500">· {new Date(imp.chiaveEsito.quando).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>}</div>}
            {dettaglio && <p class="nota">{dettaglio}</p>}
            <div class="az" style="display:flex;gap:8px;margin-top:14px">
              <button class="pic" disabled={inCorso} onClick={() => verifica(imp.chiave!)}>{inCorso ? 'Verifico…' : 'Verifica di nuovo'}</button>
              <button class="pic" onClick={() => salva(({ chiave: _c, chiaveEsito: _e, ...resto }) => resto)}>Togli la chiave</button>
            </div>
          </>
        ) : (
          <>
            <label class="nome" for="chiave">Chiave di Claude</label>
            <input id="chiave" class="campo" type="password" autoComplete="off" spellcheck={false} placeholder="sk-ant-…"
              value={bozza} onInput={(e) => setBozza((e.target as HTMLInputElement).value)} onChange={(e) => setBozza((e.target as HTMLInputElement).value)} onPaste={(e) => { const t = e.clipboardData?.getData('text'); if (t) { e.preventDefault(); setBozza(t); } }} />
            <p class="t2" style="margin-top:8px">La create nella console di Anthropic, alla voce API keys. Resta su questo telefono: non va mai all'AI come dato e non finisce nel repository.</p>
            {bozza && !bozzaOk && !rifiuto && <div class="esito mu"><i />{problemaForma(bozza) ?? 'Non sembra la forma solita di una chiave: provate comunque, la verifica dirà se va.'}</div>}
            {rifiuto && <div class={`esito ${TESTO_ESITO[rifiuto][0]}`} role="alert"><i />{TESTO_ESITO[rifiuto][1]} Non l'ho salvata.</div>}
            {rifiuto && dettaglio && <p class="nota">{dettaglio}</p>}
            <button class="btn pri" style="margin-top:14px" disabled={!bozza.trim() || inCorso} onClick={() => verifica(bozza.trim())}>
              {inCorso ? 'Verifico…' : 'Salva e verifica'}
            </button>
          </>
        )}
      </div>

      <ClaudeSimulato imp={imp} salva={salva} />

      <ChiaveGoogle imp={imp} salva={salva} />

      <div class="etq">Livello dell'AI</div>
      <div role="radiogroup" aria-label="Livello dell'AI">
        {LIVELLI.map((l) => (
          <button class="opz" role="radio" aria-checked={imp.livello === l.id} onClick={() => salva((i) => ({ ...i, livello: l.id as Livello }))}>
            <span class="pall" />
            <span><span class="t1">{l.nome}</span><span class="t2" style="display:block">{l.testo}</span></span>
          </button>
        ))}
      </div>
      <div class="card" style="margin-top:8px">
        <div class="t2" style="margin:0 0 6px">Con questo livello l'app usa:</div>
        {([['proponi', 'Costruire l\'itinerario'], ['consulente', 'Consulente'], ['guida', 'Guida'], ['cercatore', 'Cercatore'], ['sentinella', 'Sentinella'], ['sistema', 'Letture e smistamento']] as const).map(([c, n]) => (
          <div class="riga" style="padding:3px 0"><span class="cresce">{n}</span><b>{nomeBreve(sceltaPer(c, imp.livello).modello)}</b></div>
        ))}
      </div>

      <div class="etq">Spesa del mese</div>
      <div class="card">
        <div class="riga"><div class="cresce"><div class="t1 num" style="font-size:22px">{tot.dollari > 0 && tot.dollari < 0.01 ? 'meno di 0,01 $' : dollari(tot.dollari)}</div><div class="t2">su un tetto di {dollari(imp.tettoMeseDollari)}</div></div></div>
        <div class={`misura ${quota >= 0.8 ? 'alto' : ''}`} role="meter" aria-valuemin={0} aria-valuemax={imp.tettoMeseDollari} aria-valuenow={tot.dollari} aria-label="Spesa del mese"><i style={{ width: `${Math.max(quota * 100, tot.dollari > 0 ? 2 : 0)}%` }} /></div>
        <p class="t2" style="margin-top:10px">{tot.dollari === 0 ? 'Nessuna chiamata a pagamento questo mese. La verifica della chiave è gratuita.' : 'Calcolata dall\'app sui token di ogni risposta. Anthropic fattura in dollari.'}</p>
        <div style="margin-top:12px">
          <Segmenti etichetta="Tetto del mese" valore={String(imp.tettoMeseDollari)}
            opzioni={[{ id: '10', nome: '10 $' }, { id: '20', nome: '20 $' }, { id: '50', nome: '50 $' }]}
            onScegli={(v) => salva((i) => ({ ...i, tettoMeseDollari: Number(v) }))} />
        </div>
        <p class="t2" style="margin-top:8px">Prima di una richiesta che supererebbe un tetto, l'app si ferma e ve lo dice. Un limite rigido si imposta anche nella console di Anthropic.</p>
        <div class="riga" style="margin-top:14px"><div class="cresce"><div class="t1">Oggi</div><div class="t2">circa {euro2(oggiDollari * EURO_PER_DOLLARO)} su un tetto di {euro2(imp.tettoGiornoEuro)} al giorno</div></div></div>
        <div style="margin-top:8px">
          <Segmenti etichetta="Tetto del giorno" valore={String(imp.tettoGiornoEuro)}
            opzioni={[{ id: '0.5', nome: '0,50 €' }, { id: '1', nome: '1 €' }, { id: '2', nome: '2 €' }, { id: '5', nome: '5 €' }]}
            onScegli={(v) => salva((i) => ({ ...i, tettoGiornoEuro: Number(v) }))} />
        </div>
      </div>

      <div class="etq">Tema</div>
      <div class="card">
        <Segmenti etichetta="Tema" valore={imp.tema}
          opzioni={[{ id: 'auto', nome: 'Automatico' }, { id: 'chiaro', nome: 'Chiaro' }, { id: 'notte', nome: 'Notte' }] as { id: SceltaTema; nome: string }[]}
          onScegli={(v) => salva((i) => ({ ...i, tema: v }))} />
        <p class="t2" style="margin-top:10px">Automatico: notte dal tramonto all'alba. {oggi && <>Oggi a Budapest il sole tramonta alle <b class="num">{oraLocale(oggi.tramonto, 'Europe/Budapest')}</b>.</>}</p>
      </div>

      <div class="etq">Cosa sa l'AI</div>
      <div class="card">
        {[
          ['Sempre', 'piano, luoghi, orari, meteo, gusti generali'],
          ['Solo se serve', 'zona dell\'alloggio, posizione approssimata, nomi'],
          ['Mai', 'chiave, documenti, codici di prenotazione, contatti'],
        ].map(([n, t]) => <div class="prossimo"><span class="n" style="min-width:96px">{n}</span><span class="mu">{t}</span></div>)}
      </div>

      {p.dati.viaggio && (
        <>
          <div class="etq">Viaggio</div>
          <div class="card">
            {!eliminare ? <button class="pic" onClick={() => setEliminare(true)}>Elimina il viaggio da questo telefono</button> : (
              <>
                <div class="t1">Eliminare il viaggio, le prenotazioni e la logistica?</div>
                <div class="t2">Non si può annullare. Le impostazioni e la chiave restano.</div>
                <div class="riga" style="gap:10px;margin-top:12px">
                  <button class="pic" onClick={() => setEliminare(false)}>No, tienilo</button>
                  <button class="pic" style="color:var(--warn);border-color:var(--warn)" onClick={async () => { await eliminaViaggio(); await p.dati.ricarica(); setEliminare(false); location.hash = '#/adesso'; }}>Sì, elimina</button>
                </div>
              </>
            )}
          </div>
        </>
      )}

      <div class="etq">App sul telefono</div>
      <div class="card"><InstallaRiga i={p.installa} /></div>

      <p class="piede">In arrivo: telefoni collegati e diario d'uso (fetta 5), preferenze imparate (fetta 2).<br />Viaggio · fetta 2, anteprima · versione {__VERSIONE__} UTC.</p>
    </>
  );
}

export interface Installa { evento: { prompt: () => Promise<unknown> } | null; installata: boolean; ios: boolean }

function InstallaRiga(p: { i: Installa }) {
  if (p.i.installata) return <div class="esito ok" style="margin:0"><i />Installata sulla schermata Home</div>;
  if (p.i.evento) return <button class="btn sec" onClick={() => p.i.evento!.prompt()}>Aggiungi alla schermata Home</button>;
  if (p.i.ios) return <p class="t2" style="margin:0">Su iPhone: tasto Condividi in Safari, poi "Aggiungi alla schermata Home".</p>;
  return <p class="t2" style="margin:0">Dal menu del browser scegliete "Installa app" o "Aggiungi alla schermata Home".</p>;
}
