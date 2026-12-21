import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import '@fontsource-variable/geist';
import './ui/stile.css';
import './ui/sistema.css';
import { Icone } from './ui/icone';
import { pigro } from './ui/pigro';
import { Prepara } from './schermate/prepara';
import { Adesso, Benvenuto } from './schermate/adesso';
import { Unisciti, StatoInsieme, ConflittiInsieme } from './schermate/insieme';
import { SentinellaDiFondo } from './schermate/avvisi';
import { avviaInsieme } from './servizi/insieme';
import { registraEvento, impostaDiario, nomeSchermata } from './servizi/diario';
import { Crea, PASSI } from './schermate/crea';
import type { Installa } from './schermate/impostazioni';
// Cerca, Strumenti e Impostazioni si caricano quando si aprono (fetta 7: primo avvio più leggero)
const CercaSchermata = pigro(() => import('./schermate/cerca').then((m) => m.CercaSchermata));
const Strumenti = pigro(() => import('./schermate/strumenti').then((m) => m.Strumenti));
const SchermataImpostazioni = pigro(() => import('./schermate/impostazioni').then((m) => m.Impostazioni));
import { ANTEPRIMA_CERCA, ANTEPRIMA_COMPLETA, UFFICIALE, leggiImpostazioni, salvaImpostazioni, leggiViaggio, leggiPrenotazioni, leggiTratte, type Impostazioni, type Viaggio } from './dati/db';
import type { Prenotazione } from './motore/prenotazioni';
import type { Tratta } from './motore/logistica';

export type Salva = (cambia: (i: Impostazioni) => Impostazioni) => void;
export interface Dati { viaggio: Viaggio | null; prenotazioni: Prenotazione[]; tratte: Tratta[]; ricarica: () => Promise<void> }
import { temaDa } from './motore/tema';
import { AggiornaApp } from './ui/aggiorna';
import { impostaModoSimulato, simulatoAttivo } from './ai/simulato';
import { BUDAPEST } from './motore/tramonto';

type Rotta = 'adesso' | 'prepara' | 'cerca' | 'strumenti' | 'impostazioni' | 'crea' | 'unisciti';
const AREE: { id: Exclude<Rotta, 'impostazioni' | 'crea' | 'unisciti'>; nome: string; sub: string }[] = [
  { id: 'adesso', nome: 'Adesso', sub: 'Il viaggio, in questo momento' },
  { id: 'prepara', nome: 'Prepara', sub: 'Idee e itinerario' },
  { id: 'cerca', nome: 'Cerca', sub: 'Posti, menu, informazioni' },
  { id: 'strumenti', nome: 'Strumenti', sub: 'Valuta, documenti, sicurezza' },
];

function rottaDaHash(): Rotta {
  if (ANTEPRIMA_CERCA) return location.hash === '#/impostazioni' ? 'impostazioni' : 'cerca';
  if (location.hash.startsWith('#unisciti=')) return 'unisciti'; // link mandato dall'altro telefono (fetta 5)
  const h = location.hash.replace('#/', '').split('/')[0] as Rotta;
  return ['adesso', 'prepara', 'cerca', 'strumenti', 'impostazioni', 'crea', 'unisciti'].includes(h) ? h : 'adesso';
}
const passoDaHash = () => Math.min(Math.max(Number(location.hash.split('/')[2]) || 1, 1), PASSI.length);

function App() {
  const [imp, setImp] = useState<Impostazioni | null>(null);
  const [guasto, setGuasto] = useState<string | null>(null);
  const [daDove, setDaDove] = useState<Rotta>('adesso');
  const [rotta, setRotta] = useState<Rotta>(rottaDaHash());
  const [passo, setPasso] = useState(passoDaHash());
  const [hash, setHash] = useState(location.hash);
  const [dati, setDati] = useState<Omit<Dati, 'ricarica'> | null>(null);
  const ricarica = async () => {
    const [viaggio, prenotazioni, tratte] = await Promise.all([leggiViaggio(), leggiPrenotazioni(), leggiTratte()]);
    setDati({ viaggio, prenotazioni, tratte });
  };
  const [, battito] = useState(0);
  const [installa, setInstalla] = useState<Installa>({
    evento: null,
    installata: matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
    ios: /iPhone|iPad|iPod/.test(navigator.userAgent),
  });

  useEffect(() => {
    const NON_LEGGO = 'Non riesco a leggere i dati salvati su questo telefono. Se state usando la navigazione privata, apritela in una finestra normale.';
    ricarica().catch(() => setGuasto(NON_LEGGO));
    // un salvataggio non riuscito non deve passare in silenzio
    const errore = () => setGuasto('Qualcosa non è stato salvato: riprovate. Se succede ancora, riavviate l\'app.');
    addEventListener('unhandledrejection', errore);
    const bloccato = () => setGuasto("C'è un'altra scheda aperta con una versione vecchia dell'app: chiudetela e questa si aggiorna.");
    document.addEventListener('db-bloccato', bloccato);
    leggiImpostazioni().then(setImp).catch(() => setGuasto(NON_LEGGO));
    // due telefoni (fetta 5): avvia la sincronizzazione se c'è un collegamento; i cambi arrivati ricaricano i dati
    if (!ANTEPRIMA_CERCA && !ANTEPRIMA_COMPLETA) avviaInsieme().catch(() => {});
    const aggiornato = () => { ricarica().catch(() => {}); };
    addEventListener('viaggio-aggiornato', aggiornato);
    const errJs = (e: ErrorEvent) => registraEvento('errore', `js: ${(e.message || '').slice(0, 60)}`);
    addEventListener('error', errJs);
    return () => { removeEventListener('unhandledrejection', errore); removeEventListener('viaggio-aggiornato', aggiornato); removeEventListener('error', errJs); document.removeEventListener('db-bloccato', bloccato); };
  }, []);
  useEffect(() => { if (rotta !== 'impostazioni') setDaDove(rotta); }, [rotta]);
  const [hashCompleto, setHashCompleto] = useState(location.hash);
  useEffect(() => { if (rotta !== 'impostazioni') setHashCompleto(location.hash || '#/adesso'); }, [rotta, passo, hash]);
  useEffect(() => {
    const f = () => { registraEvento('schermata', nomeSchermata(location.hash)); setRotta(rottaDaHash()); setPasso(passoDaHash()); setHash(location.hash); scrollTo(0, 0); };
    addEventListener('hashchange', f);
    const t = setInterval(() => battito((n) => n + 1), 60_000); // il tema automatico si ricontrolla ogni minuto
    const ev = (e: Event) => { e.preventDefault(); setInstalla((i) => ({ ...i, evento: e as unknown as Installa['evento'] })); };
    addEventListener('beforeinstallprompt', ev);
    return () => { removeEventListener('hashchange', f); clearInterval(t); removeEventListener('beforeinstallprompt', ev); };
  }, []);

  if (imp) impostaModoSimulato(simulatoAttivo(imp)); // etichetta "simulato" negli assistenti
  if (imp) impostaDiario(!ANTEPRIMA_COMPLETA && !imp.diarioSpento);
  const tema = imp ? temaDa(imp.tema, new Date(), BUDAPEST) : 'A';
  useEffect(() => {
    document.documentElement.className = tema;
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg);
  }, [tema]);

  if (guasto && (!imp || !dati)) return <div class="app"><main><div class="stato"><h2>Qualcosa non va.</h2><p>{guasto}</p></div></main></div>;
  if (!imp || !dati) return null;
  const tutto: Dati = { ...dati, ricarica };
  // aggiornamento "funzionale": parte sempre dal valore più recente, così due modifiche ravvicinate non si cancellano
  const salva: Salva = (cambia) => setImp((prima) => {
    const nuove = cambia(prima!);
    salvaImpostazioni(nuove).then(() => setGuasto(null)).catch(() => setGuasto('Modifica non salvata: il telefono non ha permesso di scrivere i dati.'));
    return nuove;
  });
  const area = AREE.find((a) => a.id === rotta);
  if (rotta === 'adesso' && !dati.viaggio) return <Benvenuto provaCompleta={ANTEPRIMA_COMPLETA} />;
  if (rotta === 'unisciti' && ANTEPRIMA_COMPLETA) return <div class="app"><main><p>Il collegamento tra telefoni non è attivo nella prova.</p><a href="#/adesso">Torna ad Adesso</a></main></div>;
  if (rotta === 'unisciti') return <div class="app"><main class="senza-schede"><Unisciti dati={tutto} imp={imp} /></main></div>;
  const cartolina = rotta === 'adesso' && !!dati.viaggio;
  const giornoPrep = rotta === 'prepara'; // Prepara ha la sua testata, con le quattro tappe
  const propriaTesta = giornoPrep || (['crea', 'strumenti', 'impostazioni', 'cerca'] as Rotta[]).includes(rotta); // anche Crea (dal prototipo "nuovo"), Strumenti e Impostazioni (fetta 3), Cerca (fetta 4)
  const mappaPiena = rotta === 'prepara' && hash.includes('/mappa/');
  // sottopagine di Prepara (giorno, mappa, domande, "ecco cosa ho capito"): come nel prototipo, senza le quattro schede
  const sottopagina = rotta === 'prepara' && /^#\/prepara\/(giorno|mappa|domanda|capito)\b/.test(hash);
  const titolo = rotta === 'crea' ? (dati.viaggio ? 'Il viaggio' : 'Nuovo viaggio') : area ? area.nome : 'Impostazioni';
  const sub = rotta === 'crea' ? 'Si salva a ogni passo' : area ? area.sub : 'Chiave, livello, spesa, tema';

  return (
    <div class="app" style="position:relative">
      {!cartolina && !propriaTesta && <header class="barra">
        {rotta === 'impostazioni' && (
          <button class="tondo" aria-label="Indietro" onClick={() => { location.hash = hashCompleto.startsWith('#/impostazioni') ? `#/${daDove}` : hashCompleto; }}><Icone.indietro /></button>
        )}
        <div class="tit">
          <h1>{titolo}</h1>
          <div class="sub">{sub}</div>
        </div>
        {rotta !== 'impostazioni' && (
          <a class="tondo" href="#/impostazioni" aria-label="Impostazioni"><Icone.impostazioni /></a>
        )}
      </header>}
      {(ANTEPRIMA_CERCA || (ANTEPRIMA_COMPLETA && !UFFICIALE)) && <div class="u-did" style="padding:8px 16px;text-align:center;border-bottom:1px solid var(--line)">
        {ANTEPRIMA_COMPLETA ? "Anteprima completa" : "Anteprima Cerca"} · modifiche separate dall’app installata · <a href="#/impostazioni">Impostazioni</a>
      </div>}
      <main class={rotta === 'impostazioni' || rotta === 'crea' || sottopagina ? 'senza-schede' : cartolina ? 'con-cartolina' : undefined}>
        {cartolina && false && <a class="tondo" href="#/impostazioni" aria-label="Impostazioni" style="position:absolute;z-index:5;top:calc(env(safe-area-inset-top) + 44px);right:16px;background:rgba(0,0,0,.3);color:#fff;border-color:rgba(255,255,255,.25);box-shadow:none"><Icone.impostazioni /></a>}
        {guasto && <div class="esito warn" role="alert" style="margin:4px 2px 8px;position:relative;z-index:6"><i />{guasto}</div>}
        {!ANTEPRIMA_CERCA && rotta === 'adesso' && dati.viaggio && <Adesso dati={tutto} salva={salva} imp={imp} percorso={hash} />}
        {!ANTEPRIMA_CERCA && rotta === 'crea' && <Crea passo={passo} dati={tutto} imp={imp} salva={salva} />}
        {!ANTEPRIMA_CERCA && rotta === 'prepara' && <Prepara dati={tutto} imp={imp} percorso={hash} />}
        {rotta === 'cerca' && <CercaSchermata dati={tutto} imp={imp} salva={salva} hash={hash} />}
        {!ANTEPRIMA_CERCA && rotta === 'strumenti' && <Strumenti dati={tutto} imp={imp} salva={salva} percorso={hash} />}
        {rotta === 'impostazioni' && <SchermataImpostazioni imp={imp} salva={salva} installa={installa} dati={tutto} indietro={hashCompleto.startsWith('#/impostazioni') ? `#/${daDove}` : hashCompleto} />}
      </main>
      {!ANTEPRIMA_CERCA && !ANTEPRIMA_COMPLETA && dati.viaggio && <SentinellaDiFondo dati={tutto} imp={imp} />}
      {!ANTEPRIMA_CERCA && <AggiornaApp />}
      {!ANTEPRIMA_CERCA && !ANTEPRIMA_COMPLETA && <><StatoInsieme />{dati.viaggio && <ConflittiInsieme dati={tutto} imp={imp} />}</>}
      {!ANTEPRIMA_CERCA && rotta !== 'impostazioni' && rotta !== 'crea' && !mappaPiena && !sottopagina && (
        <div class="schede">
          <nav aria-label="Sezioni">
            {AREE.map((a) => {
              const I = Icone[a.id];
              return (
                <a href={`#/${a.id}`} aria-current={rotta === a.id ? 'page' : undefined}>
                  <span class="seg"><I /></span>{a.nome}
                </a>
              );
            })}
          </nav>
        </div>
      )}
    </div>
  );
}

render(<App />, document.getElementById('app')!);
