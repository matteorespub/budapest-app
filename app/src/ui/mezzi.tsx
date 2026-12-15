// Le soluzioni con i mezzi, come in un'app di trasporti: alternative con orari, linee e cambi; toccandone una
// si vedono i passi (fermata di salita, direzione, fermate, discesa, tratti a piedi). Dati di Google Routes.
import { useEffect, useState } from 'preact/hooks';
import { soluzioniMezzi, ErroreGoogle } from '../servizi/google';
import { oraIn } from '../motore/date';
import { NOME_VEICOLO, type Soluzione, type Passo } from '../motore/mezzi';
import './mezzi.css';

type Punto = { lat: number; lng: number };
const COL: Record<string, [string, string]> = { M1: ['#FFD800', '#111'], M2: ['#E41F18', '#fff'], M3: ['#005CA5', '#fff'], M4: ['#4CA22F', '#fff'] };
function colori(p: Extract<Passo, { tipo: 'mezzo' }>): [string, string] {
  if (p.colore) return [p.colore, p.testoColore ?? '#fff'];
  const n = p.linea.toUpperCase().replace(/\s/g, '');
  if (COL[n]) return COL[n];
  return p.veicolo === 'tram' ? ['#FFD800', '#111'] : p.veicolo === 'treno' ? ['#5A5A5A', '#fff'] : ['#009EE3', '#fff'];
}
export function Linea(p: { x: Extract<Passo, { tipo: 'mezzo' }> }) {
  const [bg, fg] = colori(p.x);
  return <span class="mz-linea" style={{ background: bg, color: fg }} aria-label={`${NOME_VEICOLO[p.x.veicolo]} ${p.x.linea}`}>{p.x.linea}</span>;
}
const Piedi = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="13" cy="4" r="2" /><path d="M10 22l2-7-3-3 1-5 4 3 3 1M9 12l-2 4" /></svg>;

/** Link a Google Maps con il percorso coi mezzi, per chi vuole seguirlo lì passo per passo. */
export const linkMaps = (da: Punto, a: Punto) => `https://www.google.com/maps/dir/?api=1&origin=${da.lat},${da.lng}&destination=${a.lat},${a.lng}&travelmode=transit`;

export function SoluzioniMezzi(p: { chiave?: string; da: Punto; a: Punto; daNome: string; aNome: string; fuso: string; quando: { parti?: Date; arriva?: Date };
  scegli?: { testo: string; fn: (s: Soluzione) => void } }) {
  const [quando, setQuando] = useState(p.quando);
  const [lista, setLista] = useState<Soluzione[] | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [aperta, setAperta] = useState<number | null>(null);
  const ora = (iso: string) => oraIn(new Date(iso), p.fuso);
  const t = quando.arriva ?? quando.parti ?? new Date();
  useEffect(() => {
    if (!p.chiave) return;
    setLista(null); setErrore(null); setAperta(null);
    soluzioniMezzi(p.chiave, p.da, p.a, quando).then((x) => { setLista(x); setAperta(x.length ? 0 : null); })
      .catch((e) => setErrore(e instanceof ErroreGoogle ? e.message : 'Non riesco a leggere gli orari dei mezzi.'));
  }, [p.chiave, quando.parti?.getTime(), quando.arriva?.getTime()]);
  const sposta = (min: number) => setQuando(quando.arriva ? { arriva: new Date(t.getTime() + min * 60000) } : { parti: new Date(t.getTime() + min * 60000) });
  return (
    <div class="mz">
      <div class="mz-da"><span><b>{p.daNome}</b> → <b>{p.aNome}</b></span>
        <span class="u-sec num">{quando.arriva ? `per arrivare entro le ${ora(t.toISOString())}` : `partenza dalle ${ora(t.toISOString())}`}</span></div>
      {!p.chiave && <p class="u-sec">Con la chiave di Google (Impostazioni) qui vedete linee, fermate e orari veri. Intanto potete aprire il percorso su Google Maps.</p>}
      {p.chiave && !lista && !errore && <p class="u-sec" role="status">Cerco le corse…</p>}
      {errore && <p class="u-sec" role="alert">{errore}</p>}
      {lista && !lista.length && <p class="u-sec">Nessuna corsa trovata a quest'ora. Provate più tardi o con il taxi.</p>}
      <div class="mz-lista">
        {lista?.map((s, i) => (
          <div class={`mz-sol ${aperta === i ? 'on' : ''}`}>
            <button class="mz-testa" aria-expanded={aperta === i} onClick={() => setAperta(aperta === i ? null : i)}>
              <span class="mz-ore num"><b>{ora(s.parte)} → {ora(s.arriva)}</b><span>{s.minuti} min</span></span>
              <span class="mz-catena">{s.passi.map((x, k) => <>{k > 0 && <span class="mz-sep">›</span>}{x.tipo === 'mezzo' ? <Linea x={x} /> : <span class="mz-piedi"><Piedi />{x.minuti}</span>}</>)}</span>
              <span class="u-did">{s.cambi ? `${s.cambi} ${s.cambi === 1 ? 'cambio' : 'cambi'}` : 'senza cambi'} · {s.piedi} min a piedi{s.passi.find((x) => x.tipo === 'mezzo' && x.ogniMin) ? ` · ogni ${(s.passi.find((x) => x.tipo === 'mezzo' && x.ogniMin) as Extract<Passo, { tipo: 'mezzo' }>).ogniMin} min` : ''}</span>
            </button>
            {aperta === i && <ol class="mz-passi">
              {s.passi.map((x) => x.tipo === 'piedi'
                ? <li class="pd"><span class="ic"><Piedi /></span><span>A piedi {x.minuti} min{x.metri ? ` · ${x.metri >= 1000 ? (x.metri / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(x.metri / 10) * 10 + ' m'}` : ''}</span></li>
                : <li><span class="ic"><Linea x={x} /></span><span>
                    <b class="num">{ora(x.parte)}</b> {NOME_VEICOLO[x.veicolo]} {x.linea}{x.direzione ? ` direzione ${x.direzione}` : ''}
                    <small>sale a {x.da}{x.fermate ? ` · ${x.fermate} ${x.fermate === 1 ? 'fermata' : 'fermate'}` : ''}</small>
                    <small><b class="num">{ora(x.arriva)}</b> scendete a {x.a}</small>
                  </span></li>)}
            </ol>}
            {aperta === i && p.scegli && <button class="u-tasto pri largo" style="margin-top:10px" onClick={() => p.scegli!.fn(s)}>{p.scegli.testo}</button>}
          </div>
        ))}
      </div>
      <div class="mz-az">
        {p.chiave && <><button class="u-tasto sec" onClick={() => sposta(-30)}>30 min prima</button><button class="u-tasto sec" onClick={() => sposta(30)}>30 min dopo</button></>}
        <a class="u-tasto ter" href={linkMaps(p.da, p.a)} target="_blank" rel="noopener">Apri in Google Maps</a>
      </div>
      {p.chiave && <p class="u-did">Orari di Google: seguono gli orari pubblicati; ritardi e lavori non sempre ci sono.</p>}
    </div>
  );
}
