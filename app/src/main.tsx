import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import '@fontsource-variable/geist';
import './ui/stile.css';
import { Icone } from './ui/icone';
import { Adesso, Prepara, Cerca, Strumenti } from './schermate/aree';
import { Impostazioni as SchermataImpostazioni, type Installa } from './schermate/impostazioni';
import { leggiImpostazioni, salvaImpostazioni, type Impostazioni } from './dati/db';

export type Salva = (cambia: (i: Impostazioni) => Impostazioni) => void;
import { temaDa } from './motore/tema';
import { BUDAPEST } from './motore/tramonto';

type Rotta = 'adesso' | 'prepara' | 'cerca' | 'strumenti' | 'impostazioni';
const AREE: { id: Exclude<Rotta, 'impostazioni'>; nome: string; sub: string }[] = [
  { id: 'adesso', nome: 'Adesso', sub: 'Il viaggio, in questo momento' },
  { id: 'prepara', nome: 'Prepara', sub: 'Idee e itinerario' },
  { id: 'cerca', nome: 'Cerca', sub: 'Posti, menu, informazioni' },
  { id: 'strumenti', nome: 'Strumenti', sub: 'Valuta, documenti, sicurezza' },
];

function rottaDaHash(): Rotta {
  const h = location.hash.replace('#/', '') as Rotta;
  return ['adesso', 'prepara', 'cerca', 'strumenti', 'impostazioni'].includes(h) ? h : 'adesso';
}

function App() {
  const [imp, setImp] = useState<Impostazioni | null>(null);
  const [guasto, setGuasto] = useState<string | null>(null);
  const [daDove, setDaDove] = useState<Rotta>('adesso');
  const [rotta, setRotta] = useState<Rotta>(rottaDaHash());
  const [, battito] = useState(0);
  const [installa, setInstalla] = useState<Installa>({
    evento: null,
    installata: matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
    ios: /iPhone|iPad|iPod/.test(navigator.userAgent),
  });

  useEffect(() => {
    leggiImpostazioni().then(setImp).catch(() =>
      setGuasto('Non riesco a leggere i dati salvati su questo telefono. Se state usando la navigazione privata, apritela in una finestra normale.'));
  }, []);
  useEffect(() => { if (rotta !== 'impostazioni') setDaDove(rotta); }, [rotta]);
  useEffect(() => {
    const f = () => { setRotta(rottaDaHash()); scrollTo(0, 0); };
    addEventListener('hashchange', f);
    const t = setInterval(() => battito((n) => n + 1), 60_000); // il tema automatico si ricontrolla ogni minuto
    const ev = (e: Event) => { e.preventDefault(); setInstalla((i) => ({ ...i, evento: e as unknown as Installa['evento'] })); };
    addEventListener('beforeinstallprompt', ev);
    return () => { removeEventListener('hashchange', f); clearInterval(t); removeEventListener('beforeinstallprompt', ev); };
  }, []);

  const tema = imp ? temaDa(imp.tema, new Date(), BUDAPEST) : 'A';
  useEffect(() => {
    document.documentElement.className = tema;
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg);
  }, [tema]);

  if (guasto && !imp) return <div class="app"><main><div class="stato"><h2>Qualcosa non va.</h2><p>{guasto}</p></div></main></div>;
  if (!imp) return null;
  // aggiornamento "funzionale": parte sempre dal valore più recente, così due modifiche ravvicinate non si cancellano
  const salva: Salva = (cambia) => setImp((prima) => {
    const nuove = cambia(prima!);
    salvaImpostazioni(nuove).then(() => setGuasto(null)).catch(() => setGuasto('Modifica non salvata: il telefono non ha permesso di scrivere i dati.'));
    return nuove;
  });
  const area = AREE.find((a) => a.id === rotta);

  return (
    <div class="app">
      <header class="barra">
        {rotta === 'impostazioni' && (
          <button class="tondo" aria-label="Indietro" onClick={() => { location.hash = `#/${daDove}`; }}><Icone.indietro /></button>
        )}
        <div class="tit">
          <h1>{area ? area.nome : 'Impostazioni'}</h1>
          <div class="sub">{area ? area.sub : 'Chiave, livello, spesa, tema'}</div>
        </div>
        {rotta !== 'impostazioni' && (
          <a class="tondo" href="#/impostazioni" aria-label="Impostazioni"><Icone.impostazioni /></a>
        )}
      </header>
      <main class={rotta === 'impostazioni' ? 'senza-schede' : undefined}>
        {rotta === 'adesso' && <Adesso />}
        {rotta === 'prepara' && <Prepara />}
        {rotta === 'cerca' && <Cerca />}
        {guasto && <div class="esito warn" role="alert" style="margin:4px 2px 8px"><i />{guasto}</div>}
        {rotta === 'strumenti' && <Strumenti key={imp.cambio.ftPerEuro} imp={imp} onCambio={(n) => salva((i) => ({ ...i, cambio: { ftPerEuro: n, data: new Date().toISOString().slice(0, 10), fonte: 'inserito a mano' } }))} />}
        {rotta === 'impostazioni' && <SchermataImpostazioni imp={imp} salva={salva} installa={installa} />}
      </main>
      {rotta !== 'impostazioni' && (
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
