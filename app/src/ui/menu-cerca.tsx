import { useEffect, useRef, useState } from 'preact/hooks';
import { Tasto } from './sistema';
import { cercaMenu, domandaMenu, type LocaleMenu, type MenuVerificato } from '../ai/menu';
import { ErroreAI } from '../ai/errore';
import { euro, fiorini, inEuro } from '../motore/valuta';
import type { CtxPrepara } from '../schermate/prepara';

export type MemoriaMenu = { avviata?: boolean; menu?: MenuVerificato[]; errore?: string };

export function ConfrontoMenu(p: { ctx: CtxPrepara; simulata: boolean; locali?: LocaleMenu[]; domanda?: string; memoria?: MemoriaMenu }) {
  const [menu, setMenu] = useState<MenuVerificato[] | null>(p.memoria?.menu ?? null);
  const [attesa, setAttesa] = useState(false);
  const [errore, setErrore] = useState(p.memoria?.errore ?? '');
  const attiva = useRef<AbortController | null>(null);
  function annulla() { attiva.current?.abort(); attiva.current = null; }
  async function carica() {
    if (attiva.current || p.simulata) return;
    const c = new AbortController();
    attiva.current = c; setAttesa(true); setErrore('');
    if (p.memoria) { p.memoria.avviata = true; delete p.memoria.errore; }
    try {
      const risultato = await cercaMenu({ chiave: p.ctx.imp.chiave ?? '', livello: p.ctx.imp.livello, citta: p.ctx.dest.nome,
        locali: p.locali, domanda: p.domanda, signal: c.signal });
      if (attiva.current === c) { setMenu(risultato); if (p.memoria) p.memoria.menu = risultato; }
    } catch (e) {
      if (attiva.current === c) {
        const messaggio = e instanceof ErroreAI ? e.message : 'Non sono riuscito a verificare i menù. Riprova.';
        setErrore(messaggio); if (p.memoria) p.memoria.errore = messaggio;
      }
    } finally { if (attiva.current === c) { attiva.current = null; setAttesa(false); } }
  }
  useEffect(() => {
    if (p.domanda && !p.memoria?.avviata) void carica();
    return annulla;
  }, []);
  const singolo = p.locali?.length === 1;
  const confrontoLibero = p.domanda && !/\b(?:men[uù]|[eé]tlap) (?:di|del|della|da|dai|dei)\b/i.test(p.domanda) && domandaMenu(p.domanda);
  const ordine = p.locali?.map((l, i) => ({ l, m: menu?.find((x) => x.indice === i) })) ??
    (menu ?? []).map((m) => ({ m, l: { nome: m.nome, indirizzo: m.indirizzo } as LocaleMenu }));
  return <section class="cr-menu" aria-label="Menù e prezzi" aria-busy={attesa}>
    <h3>Menù e prezzi</h3>
    {p.simulata ? <p class="u-sec">Per consultare i menù reali, disattiva Claude simulato in Impostazioni. Il confronto rapido resta disponibile.</p> : <>
      {!menu && !attesa && !errore && <p class="u-sec">{singolo ? 'Leggi i piatti, gli ingredienti e i prezzi dal menù disponibile online.' : 'Confronta piatti, prezzi e contorni dai menù disponibili online.'}</p>}
      {attesa && <p class="u-sec" role="status">Cerco i menù e verifico a quale sede appartengono…</p>}
      {errore && <p class="u-nota warn" role="alert">{errore}</p>}
      {!attesa && menu !== null && menu.length === 0 && <p class="u-nota warn">Non ho trovato menù verificabili. Non indico prezzi a intuito.</p>}
      {!attesa && confrontoLibero && menu?.length === 1 && <p class="u-nota warn">Ho verificato un solo menù. Non posso confrontare i due locali con certezza.</p>}
      <div class="u-fila">
        {attesa ? <Tasto tipo="sec" piccolo onClick={() => { annulla(); setAttesa(false); }}>Annulla ricerca menù</Tasto> :
          (menu === null || !!errore || (p.locali ? menu.length < p.locali.length : menu.length < (confrontoLibero ? 2 : 1))) &&
          <Tasto tipo="sec" piccolo onClick={carica}>{menu !== null || errore ? 'Riprova la verifica' : singolo ? 'Leggi menù e prezzi' : 'Confronta menù e prezzi'}</Tasto>}
      </div>
    </>}
    {(menu !== null || (!!errore && p.locali?.length)) ? <div class="cr-menu-locali">{ordine.map(({ l, m }, i) => <article key={i} class="cr-menu-locale">
      <h4>{l.nome}</h4>
      {(m?.indirizzo || l.indirizzo) && <p class="u-did">{m?.indirizzo ?? l.indirizzo}</p>}
      {m ? <>
        {m.adatto && <p class="cr-menu-scelta"><b>Da scegliere per:</b> {m.adatto}</p>}
        <div class="piatti">{m.piatti.map((x, j) => <div key={j}>
          <span><b>{x.nome}</b><small>{x.spiega}</small>{x.extra && <small>{x.extra}</small>}</span>
          <b class="num">{x.ft !== null ? <>{fiorini(x.ft)}<span class="eu">≈ {euro(inEuro(x.ft, p.ctx.imp.cambio))}</span></> : 'Prezzo non verificato'}</b>
        </div>)}</div>
        {m.nota && <p class="u-did">{m.nota}</p>}
        <p class="u-did"><a href={m.fonte.url} target="_blank" rel="noopener">Apri il menù consultato ↗</a> · {new Date(m.fonte.data + 'T12:00:00').toLocaleDateString('it-IT')}</p>
      </> : <p class="u-sec">Menù non verificato per questa sede.</p>}
      {l.mapsUrl?.startsWith('https://www.google.com/maps') && <a class="u-did" href={l.mapsUrl} target="_blank" rel="noopener">Apri la scheda su Google Maps ↗</a>}
    </article>)}</div> : null}
  </section>;
}
