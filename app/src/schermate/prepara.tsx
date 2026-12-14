// Prepara: un solo Consulente, quattro tappe visibili (Raccogli, Chiarisci, Proponi, Rivedi).
import { claudeDisponibile } from '../ai/simulato';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Assistente } from '../ui/componenti';
import { Mappa, type Segnaposto } from '../ui/mappa';
import { DESTINAZIONI, type Destinazione } from '../motore/destinazioni';
import { catena } from '../motore/catena';
import { oraIn } from '../motore/date';
import { leggiLinkMappe, distanzaKm } from '../motore/mappe';
import { CRITERI_BASE, giorniDelViaggio, durataTesto, NOMI_GIORNO, giornoSettimana, type Luogo, type Idea, type Piano, type Risposta, type ContestoGiorno, type TipoLuogo, type PercorsiNoti, type Punto } from '../motore/piano';
import { leggiLuoghi, salvaLuogo, leggiIdee, salvaIdea, togliIdea, leggiPiano, ricorda, memorizza, leggiFoto, type Impostazioni, type Viaggio } from '../dati/db';
import { cercaLuoghi, scaricaFoto, chiavePercorso, ErroreGoogle, type Trovato } from '../servizi/google';
import { meteo as leggiMeteo, type Meteo } from '../servizi/meteo';
import { schedaLuogo, chiarisci, proponi, testoRisposte, type Chiarimento, type Proposta, type Quadro, type GiornoContesto } from '../ai/consulente';
import { ErroreAI } from '../ai/claude';
import type { Dati } from '../main';
import { Proponi, GiornoPiano } from './giorno';

const nuovoId = () => Math.random().toString(36).slice(2, 10);
export const DURATE: Record<TipoLuogo, number> = { monumento: 60, vista: 45, museo: 120, chiesa: 45, terme: 180, mercato: 75, passeggiata: 60, spettacolo: 150, locale: 90, altro: 60 };
export const NOMI_TIPO: Record<TipoLuogo, string> = { monumento: 'monumento', vista: 'punto panoramico', museo: 'museo', chiesa: 'luogo di culto', terme: 'terme', mercato: 'mercato', passeggiata: 'passeggiata o parco', spettacolo: 'spettacolo', locale: 'locale', altro: 'altro' };

export interface CtxPrepara {
  dati: Dati; imp: Impostazioni; v: Viaggio; dest: Destinazione;
  luoghi: Luogo[]; mappa: Record<string, Luogo>; idee: Idea[]; piano: Piano | null;
  chiar: Chiarimento | null; chiarParco: string; risposte: Record<string, Risposta>; bozza: Proposta | null; meteo: Meteo | null;
  giorni: string[]; alloggio: Punto & { nome: string }; alloggioStimato: boolean;
  finestre: Record<string, { da?: number; a?: number; nota?: string }>;
  contesto: (data: string, percorsi?: Map<string, PercorsiNoti>, piano?: Piano | null) => ContestoGiorno;
  quadro: () => Quadro;
  firmaParco: string;
  ricarica: () => Promise<void>;
}

const minuti = (d: Date, fuso: string) => { const [h, m] = oraIn(d, fuso).split(':').map(Number); return h * 60 + m; };
const giornoDi = (d: Date, fuso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(d);

function useCtx(dati: Dati, imp: Impostazioni): CtxPrepara | null {
  const [s, setS] = useState<Omit<CtxPrepara, 'dati' | 'imp' | 'v' | 'dest' | 'giorni' | 'alloggio' | 'alloggioStimato' | 'finestre' | 'contesto' | 'quadro' | 'firmaParco' | 'mappa' | 'ricarica'> | null>(null);
  const v = dati.viaggio;
  const dest = v ? DESTINAZIONI.find((d) => d.id === v.destinazione) ?? null : null;
  const ricarica = async () => {
    if (!v || !dest) return;
    const [luoghi, idee, piano, ch, ri, bo] = await Promise.all([leggiLuoghi(), leggiIdee(), leggiPiano(), ricorda<{ chiar: Chiarimento; parco: string }>('chiarimento'), ricorda<Record<string, Risposta>>('risposte'), ricorda<Proposta>('bozza')]);
    luoghi.sort((a, b) => a.aggiunto.localeCompare(b.aggiunto));
    idee.sort((a, b) => a.aggiunta.localeCompare(b.aggiunta));
    setS((x) => ({ luoghi, idee, piano, chiar: ch?.valore.chiar ?? null, chiarParco: ch?.valore.parco ?? '', risposte: ri?.valore ?? {}, bozza: bo?.valore ?? null, meteo: x?.meteo ?? null }));
  };
  useEffect(() => { ricarica(); }, [v?.id]);
  useEffect(() => {
    if (!v || !dest) return;
    leggiMeteo(dest, v.dal, v.al).then((m) => setS((x) => (x ? { ...x, meteo: m } : x))).catch(() => {});
  }, [v?.id, v?.dal, v?.al, s !== null]);
  return useMemo(() => {
    if (!s || !v || !dest) return null;
    const giorni = giorniDelViaggio(v.dal, v.al);
    const alloggioStimato = !(v.alloggio?.lat && v.alloggio?.lng);
    const alloggio = { lat: v.alloggio?.lat ?? dest.lat, lng: v.alloggio?.lng ?? dest.lng, nome: v.alloggio?.nome || 'Alloggio' };
    // finestre dei giorni d'arrivo e di partenza, dalla catena della fetta 1
    const c = catena(v, dest, dati.prenotazioni, dati.tratte);
    const finestre: CtxPrepara['finestre'] = {};
    const andata = c.filter((t) => t.verso === 'andata' && giornoDi(new Date(t.arrivo), dest.fuso) === v.dal);
    if (andata.length) {
      const ult = andata.reduce((a, b) => (a.arrivo > b.arrivo ? a : b));
      const da = Math.min(minuti(new Date(ult.arrivo), dest.fuso) + (ult.id === 'arrivo-trasf' ? 0 : 60), 24 * 60 - 1);
      finestre[v.dal] = { da, nota: `arrivo in alloggio verso le ${String(Math.floor(da / 60) % 24).padStart(2, '0')}:${String(da % 60).padStart(2, '0')}` };
    }
    const ritorno = c.filter((t) => t.verso === 'ritorno' && giornoDi(new Date(t.partenza), dest.fuso) === v.al);
    if (ritorno.length) {
      const pri = ritorno.reduce((a, b) => (a.partenza < b.partenza ? a : b));
      const a = Math.max(minuti(new Date(pri.partenza), dest.fuso) - (pri.id === 'ritorno-trasf' ? 0 : 150), 0);
      finestre[v.al] = { ...finestre[v.al], a, nota: [finestre[v.al]?.nota, `lasciate l'alloggio alle ${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')} per tornare a casa`].filter(Boolean).join(' · ') };
    }
    const mappa = Object.fromEntries(s.luoghi.map((l) => [l.id, l]));
    const parco = s.luoghi.filter((l) => l.stato === 'parco');
    const contesto = (data: string, percorsi?: Map<string, PercorsiNoti>, piano?: Piano | null): ContestoGiorno => ({
      data, alloggio, luoghi: mappa, criteri: (piano ?? s.piano)?.criteri ?? CRITERI_BASE, finestra: finestre[data],
      pioggia: s.meteo?.giorni.find((g) => g.data === data)?.pioggia,
      percorsi: percorsi ? (a, b) => percorsi.get(chiavePercorso(a, b)) : undefined,
    });
    const quadro = (): Quadro => ({
      citta: dest.nome, persone: v.persone,
      zonaAlloggio: alloggioStimato ? 'non indicata (centro città)' : `vicino a ${alloggio.lat.toFixed(2)}, ${alloggio.lng.toFixed(2)}`,
      giorni: giorni.map((d): GiornoContesto => ({ data: d, nota: finestre[d]?.nota, meteo: s.meteo?.giorni.find((g) => g.data === d) })),
      luoghi: parco, idee: s.idee,
    });
    const firmaParco = parco.map((l) => `${l.id}:${l.durata}`).join(',') + '|' + s.idee.map((i) => i.id).join(',');
    return { ...s, dati, imp, v, dest, giorni, alloggio, alloggioStimato, finestre, mappa, contesto, quadro, firmaParco, ricarica };
  }, [s, v, dest, dati.prenotazioni, dati.tratte, imp]);
}

const TAPPE = [['raccogli', 'Raccogli'], ['chiarisci', 'Chiarisci'], ['proponi', 'Proponi'], ['rivedi', 'Rivedi']] as const;

function Tappe(p: { attiva: number; ctx: CtxPrepara }) {
  const fatte = [p.ctx.luoghi.some((l) => l.stato === 'parco'), !!p.ctx.chiar && Object.keys(p.ctx.risposte).length > 0, !!p.ctx.piano, (p.ctx.piano?.confermati.length ?? 0) === p.ctx.giorni.length];
  return (
    <nav class="tappe" aria-label="Le quattro tappe">
      {TAPPE.map(([id, nome], i) => (
        <a href={`#/prepara/${id}`} aria-current={i === p.attiva ? 'step' : undefined} class={fatte[i] ? 'fatta' : ''}>
          <span class="n">{fatte[i] ? '✓' : i + 1}</span>{nome}
        </a>
      ))}
    </nav>
  );
}

export function Prepara(p: { dati: Dati; imp: Impostazioni; percorso: string }) {
  const ctx = useCtx(p.dati, p.imp);
  if (!p.dati.viaggio) return <div class="stato"><h2>Prima il viaggio.</h2><p>Create il viaggio da Adesso, poi tornate qui.</p></div>;
  if (!ctx) return <p class="nota" role="status">Carico…</p>;
  const parti = p.percorso.replace('#/prepara', '').split('/').filter(Boolean);
  const [sez, arg] = parti;
  if (sez === 'raccogli') return <><Tappe attiva={0} ctx={ctx} /><Raccogli ctx={ctx} /></>;
  if (sez === 'chiarisci') return <><Tappe attiva={1} ctx={ctx} /><Chiarisci ctx={ctx} /></>;
  if (sez === 'domanda') return <><Tappe attiva={1} ctx={ctx} /><DomandaSchermo ctx={ctx} n={Number(arg) || 1} /></>;
  if (sez === 'capito') return <><Tappe attiva={1} ctx={ctx} /><Capito ctx={ctx} /></>;
  if (sez === 'proponi' || sez === 'rivedi') return <><Tappe attiva={sez === 'proponi' ? 2 : 3} ctx={ctx} /><Proponi ctx={ctx} rivedi={sez === 'rivedi'} /></>;
  if (sez === 'giorno' && arg) return <GiornoPiano ctx={ctx} data={arg} mappaIntera={parti[2] === 'mappa'} />;
  // panoramica: si riparte dalla prima tappa non fatta
  const prossima = !ctx.luoghi.some((l) => l.stato === 'parco') ? 'raccogli' : !ctx.piano && !ctx.bozza ? 'chiarisci' : ctx.bozza && !ctx.piano ? 'proponi' : 'rivedi';
  location.replace(`#/prepara/${prossima}`);
  return null;
}

// ---------- foto dei luoghi, tenute sul telefono ----------

export function useFoto(id?: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let u: string | null = null;
    leggiFoto(id).then((b) => { if (b) { u = URL.createObjectURL(b); setUrl(u); } }).catch(() => {});
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [id]);
  return url;
}

function Miniatura(p: { l: Luogo }) {
  const url = useFoto(p.l.foto?.id);
  return url ? <img class="mini" src={url} alt="" /> : <div class="mini vuota" aria-hidden="true">{p.l.nome.slice(0, 1)}</div>;
}

// ---------- 1. Raccogli ----------

function Raccogli(p: { ctx: CtxPrepara }) {
  const { ctx } = p;
  const [testo, setTesto] = useState('');
  const [trovati, setTrovati] = useState<Trovato[] | null>(null);
  const [inCorso, setInCorso] = useState<string | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [idea, setIdea] = useState('');
  const [aperto, setAperto] = useState<string | null>(null);
  const parco = ctx.luoghi.filter((l) => l.stato === 'parco');
  const scartati = ctx.luoghi.filter((l) => l.stato === 'scartato');
  const g = ctx.imp.chiaveGoogle;

  async function aggiungi(t: Partial<Luogo> & { nome: string }, tipiGoogle?: string[], fotoNome?: string, fotoAutore?: string) {
    if (ctx.luoghi.some((l) => l.stato === 'parco' && (t.googleId ? l.googleId === t.googleId : l.nome.toLowerCase() === t.nome.toLowerCase()))) { setErrore(`${t.nome} è già nel parco.`); return; }
    setInCorso(`Aggiungo ${t.nome}…`); setErrore(null);
    try {
      let l: Luogo = { id: nuovoId(), nome: t.nome, tipo: t.tipo ?? 'altro', lat: t.lat ?? NaN, lng: t.lng ?? NaN, indirizzo: t.indirizzo, durata: DURATE[t.tipo ?? 'altro'], orari: t.orari ?? null,
        allAperto: t.tipo === 'passeggiata' || t.tipo === 'vista', prenotare: false, fonte: t.fonte ?? 'mano', verificato: !!t.verificato, controllato: t.controllato, googleId: t.googleId, stato: 'parco', aggiunto: new Date().toISOString() };
      const daCompletare = claudeDisponibile(ctx.imp) && !(t.nome === 'Luogo dal link' && !Number.isNaN(l.lat));
      if (daCompletare) {
        // il Consulente completa la scheda: durata, aperto/chiuso, prenotazione, zona; senza Google anche la posizione.
        // Se Claude non risponde ma la posizione c'è già (Google o link), si salva con le durate di base.
        const s = await schedaLuogo({ chiave: ctx.imp.chiave ?? '', livello: ctx.imp.livello, citta: ctx.dest.nome, nome: t.nome, tipiGoogle, indirizzo: t.indirizzo })
          .catch((e) => { if (Number.isNaN(l.lat)) throw e; return null; });
        if (s) {
          if (!tipiGoogle && Number.isNaN(l.lat)) {
            if (!s.trovato || s.lat === null || s.lng === null || distanzaKm({ lat: s.lat, lng: s.lng }, ctx.dest) > 60) { setErrore(`Non sono sicuro di quale sia "${t.nome}". Provate con il nome completo o con il link di Google Maps.`); return; }
            l = { ...l, nome: s.nome, lat: s.lat, lng: s.lng, fonte: 'ai', verificato: false };
          }
          l = { ...l, tipo: tipiGoogle ? (l.tipo === 'altro' ? s.tipo : l.tipo) : s.tipo, durata: s.durata >= 15 && s.durata <= 480 ? Math.round(s.durata / 15) * 15 : DURATE[s.tipo], allAperto: s.all_aperto, prenotare: s.prenotare, zona: s.zona ?? undefined, nota: s.nota };
        }
      } else if (Number.isNaN(l.lat)) { setErrore('Senza la chiave di Claude o di Google posso aggiungere solo luoghi da un link di Google Maps.'); return; }
      if (g && fotoNome && await scaricaFoto(g, fotoNome, l.id)) l.foto = { id: l.id, autore: fotoAutore };
      await salvaLuogo(l);
      setTesto(''); setTrovati(null);
      await ctx.ricarica();
    } catch (e) {
      setErrore(e instanceof ErroreAI || e instanceof ErroreGoogle ? e.message : 'Non sono riuscito ad aggiungerlo. Riprovate.');
    } finally { setInCorso(null); }
  }

  async function cerca() {
    const t = testo.trim();
    if (!t) return;
    setErrore(null); setTrovati(null);
    const link = leggiLinkMappe(t);
    if (link === 'breve') { setErrore('Questo è un link breve: apritelo, poi copiate il link lungo dalla barra del browser. Oppure scrivete il nome.'); return; }
    if (link) { await aggiungi({ nome: link.nome ?? 'Luogo dal link', lat: link.lat, lng: link.lng, fonte: 'maps', verificato: true }); return; }
    if (g) {
      setInCorso('Cerco su Google…');
      try { setTrovati(await cercaLuoghi(g, `${t} ${ctx.dest.nome}`, ctx.dest)); }
      catch (e) { setErrore(e instanceof ErroreGoogle ? e.message : 'Ricerca non riuscita.'); }
      finally { setInCorso(null); }
      return;
    }
    await aggiungi({ nome: t, fonte: 'ai' });
  }

  async function cambia(l: Luogo, c: Partial<Luogo>) { await salvaLuogo({ ...l, ...c }); await ctx.ricarica(); }
  async function nuovaIdea() {
    if (!idea.trim()) return;
    await salvaIdea({ id: nuovoId(), testo: idea.trim(), aggiunta: new Date().toISOString() });
    setIdea(''); await ctx.ricarica();
  }
  const punti: Segnaposto[] = [{ ...ctx.alloggio, testo: 'Alloggio', casa: true }, ...parco.filter((l) => !Number.isNaN(l.lat)).map((l, i) => ({ lat: l.lat, lng: l.lng, testo: String(i + 1), titolo: l.nome, colore: 'var(--cons)' }))];

  return (
    <>
      <div class="stato"><h2>Raccogli</h2><p>Luoghi che vi interessano e idee, anche vaghe. Non serve ordine.</p></div>
      {parco.length > 0 && <Mappa punti={punti} etichetta={`Mappa del parco: ${parco.length} luoghi`} altezza="190px" />}
      <div class="etq">Aggiungi un luogo</div>
      <div class="card">
        <label class="nome" for="cercaluogo">Nome, oppure link di Google Maps</label>
        <div class="riga">
          <input id="cercaluogo" class="campo cresce" value={testo} placeholder="Per esempio: Bastione dei Pescatori" onInput={(e) => setTesto((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') cerca(); }} />
          <button class="btn pri" style="width:auto" disabled={!testo.trim() || !!inCorso} onClick={cerca}>{g ? 'Cerca' : 'Aggiungi'}</button>
        </div>
        <p class="nota">{g ? 'Posizione, orari e foto arrivano da Google.' : 'Senza la chiave di Google la posizione la stima il Consulente: la segno "da verificare". Con un link di Google Maps è esatta.'}</p>
        {inCorso && <div class="esito mu" role="status"><i />{inCorso}</div>}
        {errore && <div class="avviso grave" role="alert"><i />{errore}</div>}
        {trovati && (trovati.length === 0 ? <p class="nota">Nessun risultato: provate con un altro nome.</p> : (
          <div style="margin-top:10px">
            {trovati.map((t) => (
              <div class="trovato">
                <div class="cresce"><div class="t1">{t.nome}</div><div class="t2">{NOMI_TIPO[t.tipo]}{t.indirizzo ? ` · ${t.indirizzo}` : ''}</div></div>
                <button class="pic" disabled={!!inCorso} onClick={() => aggiungi(t, t.tipiGoogle, t.fotoNome, t.fotoAutore)}>Aggiungi</button>
              </div>
            ))}
          </div>
        ))}
      </div>

      <div class="etq">Il parco · {parco.length}</div>
      {parco.length === 0 && <p class="nota">Ancora vuoto. Aggiungete i posti della vostra lista.</p>}
      {parco.map((l) => (
        <div class="card luogo">
          <button class="riga testa" aria-expanded={aperto === l.id} onClick={() => setAperto(aperto === l.id ? null : l.id)}>
            <Miniatura l={l} />
            <div class="cresce">
              <div class="t1">{l.nome}</div>
              <div class="t2">{NOMI_TIPO[l.tipo]} · {durataTesto(l.durata)}{l.zona ? ` · ${l.zona}` : ''}</div>
              <div class={`fonte ${l.verificato ? 'ok' : ''}`}>{l.fonte === 'google' ? `verificato su Google, ${l.controllato ?? ''}` : l.fonte === 'maps' ? 'posizione dal link di Google Maps' : l.fonte === 'ai' ? 'posizione stimata, da verificare' : 'aggiunto a mano'}</div>
            </div>
          </button>
          {aperto === l.id && (
            <div class="dettagli">
              {l.nota && <p class="t2" style="margin:0 0 10px">{l.nota}</p>}
              <label class="nome" for={`d-${l.id}`}>Quanto tempo</label>
              <select id={`d-${l.id}`} class="campo piccolo" value={l.durata} onChange={(e) => cambia(l, { durata: Number((e.target as HTMLSelectElement).value) })}>
                {[30, 45, 60, 90, 120, 150, 180, 240].concat(l.durata).filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => a - b).map((m) => <option value={m}>{durataTesto(m)}</option>)}
              </select>
              <div class="chips">
                <button class="chip" aria-pressed={l.allAperto} onClick={() => cambia(l, { allAperto: !l.allAperto })}>{l.allAperto ? '✓ ' : ''}All'aperto</button>
                <button class="chip" aria-pressed={l.prenotare} onClick={() => cambia(l, { prenotare: !l.prenotare })}>{l.prenotare ? '✓ ' : ''}Da prenotare</button>
              </div>
              {l.orari && <p class="nota">Orari abituali (nei festivi possono cambiare): {[1, 2, 3, 4, 5, 6, 0].map((gs) => { const o = l.orari!.filter((x) => x.giorno === gs); return `${NOMI_GIORNO[gs].slice(0, 3)} ${o.length ? o.map((x) => `${Math.floor(x.apre / 60)}-${Math.floor(x.chiude / 60)}`).join(',') : 'chiuso'}`; }).join(' · ')}</p>}
              {l.foto?.autore && <p class="nota">Foto: {l.foto.autore}, da Google</p>}
              {(() => {
                // un luogo già nel piano si toglie dal giorno, dove si vede cosa cambia; qui non si scarta di nascosto
                const gp = ctx.piano?.giorni.find((x) => x.voci.some((v) => v.luogoId === l.id));
                return gp
                  ? <p class="nota" style="margin-top:10px">È nel piano di {NOMI_GIORNO[giornoSettimana(gp.data)]} {Number(gp.data.slice(8))}: per scartarlo, <a href={`#/prepara/giorno/${gp.data}`}>toglietelo prima da quel giorno</a>.</p>
                  : <button class="pic" style="margin-top:10px" onClick={() => cambia(l, { stato: 'scartato' })}>Scarta</button>;
              })()}
            </div>
          )}
        </div>
      ))}
      {scartati.length > 0 && (
        <details class="scartati"><summary>Scartati · {scartati.length}</summary>
          {scartati.map((l) => <div class="riga" style="padding:8px 0"><span class="cresce">{l.nome}</span><button class="pic" onClick={() => cambia(l, { stato: 'parco' })}>Rimetti</button></div>)}
        </details>
      )}

      <div class="etq">Idee, anche vaghe · {ctx.idee.length}</div>
      <div class="card">
        {ctx.idee.map((i) => <div class="riga idea"><span class="cresce">{i.testo}</span><button class="pic" aria-label={`Togli l'idea ${i.testo}`} onClick={async () => { await togliIdea(i.id); await ctx.ricarica(); }}>Togli</button></div>)}
        <label class="nome" for="idea" style={ctx.idee.length ? 'margin-top:12px' : ''}>Scrivete come parlate</label>
        <div class="riga">
          <input id="idea" class="campo cresce" value={idea} placeholder="Una vista sulla città di sera" onInput={(e) => setIdea((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') nuovaIdea(); }} />
          <button class="pic" disabled={!idea.trim()} onClick={nuovaIdea}>Aggiungi</button>
        </div>
      </div>

      <div style="margin-top:18px">
        <Assistente tipo="consulente" ruolo="organizza il viaggio con voi">
          {parco.length < 3 ? 'Mettete dentro tutto quello che vi incuriosisce: poi lo leggo io, trovo doppioni e lacune e vi faccio poche domande.' : `Ho ${parco.length} luoghi${ctx.idee.length ? ` e ${ctx.idee.length} idee` : ''}. Quando volete, li leggo e vi faccio cinque domande.`}
        </Assistente>
      </div>
      <div class="fondo"><a class={`btn pri ${parco.length ? '' : 'spento'}`} href="#/prepara/chiarisci" style="text-decoration:none" aria-disabled={!parco.length} onClick={(e) => { if (!parco.length) e.preventDefault(); }}>Avanti: Chiarisci</a></div>
    </>
  );
}

// ---------- 2. Chiarisci ----------

const METEO_ICONA: Record<string, string> = { sereno: '☀', nuvoloso: '☁', pioggia: '☂', neve: '❄', nebbia: '≈' };

export function StrisciaMeteo(p: { ctx: CtxPrepara }) {
  const m = p.ctx.meteo;
  return (
    <div class="meteo" aria-label="Meteo dei giorni del viaggio">
      {p.ctx.giorni.map((d) => {
        const g = m?.giorni.find((x) => x.data === d);
        return <div><span class="gg">{NOMI_GIORNO[giornoSettimana(d)].slice(0, 3)} {Number(d.slice(8))}</span><b aria-hidden="true">{g ? METEO_ICONA[g.sintesi] : '–'}</b><span class="num">{g ? `${g.min}°/${g.max}°` : 'presto'}</span></div>;
      })}
      <p class="fonte-meteo">{m ? `Open-Meteo, aggiornato alle ${new Date(m.quando).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : 'Le previsioni arrivano fino a 16 giorni prima.'}</p>
    </div>
  );
}

function Lavoro(p: { voci: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => Math.min(x + 1, p.voci.length - 1)), 2500); return () => clearInterval(t); }, []);
  return (
    <div class="card lavoro" role="status" aria-live="polite">
      {p.voci.map((v, k) => <div class={k < i ? 'fatto' : k === i ? 'ora' : ''}><span aria-hidden="true">{k < i ? '✓' : k === i ? '…' : '○'}</span>{v}</div>)}
    </div>
  );
}

function Chiarisci(p: { ctx: CtxPrepara }) {
  const { ctx } = p;
  const [inCorso, setInCorso] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const c = ctx.chiar;
  const vecchio = c && ctx.chiarParco !== ctx.firmaParco;
  const nome = (id: string) => ctx.mappa[id]?.nome ?? '?';
  async function leggi() {
    if (!claudeDisponibile(ctx.imp)) { setErrore('Serve la chiave di Claude: la trovate in Impostazioni.'); return; }
    setInCorso(true); setErrore(null);
    try {
      const r = await chiarisci({ chiave: ctx.imp.chiave ?? '', livello: ctx.imp.livello, quadro: ctx.quadro() });
      await memorizza('chiarimento', { chiar: r, parco: ctx.firmaParco });
      await memorizza('risposte', {});
      await ctx.ricarica();
    } catch (e) { setErrore(e instanceof ErroreAI ? e.message : 'Non sono riuscito a leggere il parco. Riprovate.'); }
    finally { setInCorso(false); }
  }
  return (
    <>
      <div class="stato"><h2>Chiarisci</h2><p>Leggo il parco come farebbe un agente esperto, poi vi chiedo solo ciò che serve.</p></div>
      <StrisciaMeteo ctx={ctx} />
      {inCorso ? <Lavoro voci={['Leggo i luoghi e le idee', 'Cerco doppioni e lacune', 'Guardo chiusure, meteo e vincoli', 'Preparo cinque domande']} /> : !c || vecchio ? (
        <div style="margin-top:14px">
          <Assistente tipo="consulente" ruolo="legge il parco">
            {vecchio ? 'Il parco è cambiato da quando l\'ho letto. Lo rileggo?' : `Leggo i ${ctx.luoghi.filter((l) => l.stato === 'parco').length} luoghi e le idee, poi vi faccio cinque domande con il loro perché.`}
          </Assistente>
          <button class="btn pri" style="margin-top:14px" onClick={leggi}>{vecchio ? 'Rileggi il parco' : 'Leggi il parco'}</button>
          {vecchio && <a class="btn sec" href="#/prepara/domanda/1" style="text-decoration:none">Tieni la lettura di prima</a>}
        </div>
      ) : (
        <>
          <div style="margin-top:14px"><Assistente tipo="consulente" ruolo="cosa emerge">{c.sintesi}</Assistente></div>
          {c.gruppi.length > 0 && <><div class="etq">Per tema e zona</div>{c.gruppi.map((g) => <div class="card gruppo"><div class="t1">{g.titolo}</div><div class="chips">{g.luoghi.map((id) => <span class="chip fermo">{nome(id)}</span>)}</div></div>)}</>}
          {c.doppioni.length > 0 && <><div class="etq">Doppioni</div><div class="card">{c.doppioni.map((d) => <div class="avviso"><i />{d.luoghi.map(nome).join(' e ')}: {d.nota}</div>)}</div></>}
          {c.lacune.length > 0 && <><div class="etq">Da tenere a mente</div><div class="card">{c.lacune.map((x) => <div class="avviso"><i />{x}</div>)}</div></>}
          {c.idee.length > 0 && <><div class="etq">Le vostre idee, come le leggo</div><div class="card">{c.idee.map((x) => <div class="prossimo"><span class="cresce"><b>{ctx.idee.find((i) => i.id === x.id)?.testo ?? ''}</b><br /><span class="mu">{x.lettura}</span></span></div>)}</div></>}
          <div class="fondo"><a class="btn pri" href="#/prepara/domanda/1" style="text-decoration:none">Rispondi a {c.domande.length} domande</a></div>
        </>
      )}
      {errore && <div class="avviso grave" role="alert"><i />{errore}</div>}
    </>
  );
}

function DomandaSchermo(p: { ctx: CtxPrepara; n: number }) {
  const { ctx } = p;
  const c = ctx.chiar;
  if (!c) { location.replace('#/prepara/chiarisci'); return null; }
  const d = c.domande[p.n - 1];
  if (!d) { location.replace('#/prepara/capito'); return null; }
  const r: Risposta = ctx.risposte[d.id] ?? { scelte: [] };
  const salva = async (nuova: Risposta) => { await memorizza('risposte', { ...ctx.risposte, [d.id]: nuova }); await ctx.ricarica(); };
  const tocca = (id: string) => {
    const scelte = d.multipla ? (r.scelte.includes(id) ? r.scelte.filter((x) => x !== id) : [...r.scelte, id]) : [id];
    salva({ ...r, scelte, decidiTu: false });
  };
  const ok = r.decidiTu || r.scelte.length > 0 || !!r.testo?.trim();
  const ultimo = p.n === c.domande.length;
  return (
    <>
      <div class="passo-tit" style="margin-top:14px">Domanda {p.n} di {c.domande.length}</div>
      <div class="passi" aria-hidden="true">{c.domande.map((_, i) => <i class={i < p.n ? 'fatto' : ''} />)}</div>
      <h2 class="domanda">{d.testo}</h2>
      <p class="perche"><b>Perché lo chiedo:</b> {d.perche}</p>
      <div role={d.multipla ? 'group' : 'radiogroup'} aria-label={d.testo}>
        {d.opzioni.map((o) => (
          <button class={`opz ${d.multipla ? 'multi' : ''}`} role={d.multipla ? 'checkbox' : 'radio'} aria-checked={r.scelte.includes(o.id) && !r.decidiTu} onClick={() => tocca(o.id)}>
            <span class="pall" /><span><span class="t1">{o.testo}</span>{o.sotto && <span class="t2" style="display:block">{o.sotto}</span>}</span>
          </button>
        ))}
        <button class={`opz ${d.multipla ? 'multi' : ''}`} role={d.multipla ? 'checkbox' : 'radio'} aria-checked={!!r.decidiTu} onClick={() => salva({ scelte: [], testo: r.testo, decidiTu: !r.decidiTu })}>
          <span class="pall" /><span><span class="t1">Decidete voi</span><span class="t2" style="display:block">scelgo io e ve lo dico</span></span>
        </button>
      </div>
      {d.multipla && <p class="nota">Potete sceglierne più di una.</p>}
      <label class="nome" for="commento" style="margin-top:16px">Volete aggiungere qualcosa?</label>
      <textarea id="commento" class="campo" style="min-height:80px" value={r.testo ?? ''} placeholder="Scrivete come parlate" onChange={(e) => salva({ ...r, testo: (e.target as HTMLTextAreaElement).value })} />
      <div class="fondo"><div class="riga">
        <a class="btn sec" style="width:auto;text-decoration:none" href={p.n === 1 ? '#/prepara/chiarisci' : `#/prepara/domanda/${p.n - 1}`}>Indietro</a>
        <a class={`btn pri cresce ${ok ? '' : 'spento'}`} style="text-decoration:none" aria-disabled={!ok} onClick={(e) => { if (!ok) e.preventDefault(); }} href={ultimo ? '#/prepara/capito' : `#/prepara/domanda/${p.n + 1}`}>{ultimo ? 'Fatto' : 'Avanti'}</a>
      </div></div>
    </>
  );
}

function Capito(p: { ctx: CtxPrepara }) {
  const { ctx } = p;
  const [inCorso, setInCorso] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const c = ctx.chiar;
  if (!c) { location.replace('#/prepara/chiarisci'); return null; }
  const righe = testoRisposte(c.domande, ctx.risposte).split('\n');
  async function prepara() {
    if (!claudeDisponibile(ctx.imp)) { setErrore('Serve la chiave di Claude: la trovate in Impostazioni.'); return; }
    setInCorso(true); setErrore(null);
    try {
      const r = await proponi({ chiave: ctx.imp.chiave ?? '', livello: ctx.imp.livello, quadro: ctx.quadro(), risposte: testoRisposte(c!.domande, ctx.risposte), giorniViaggio: ctx.giorni });
      await memorizza('bozza', r);
      await ctx.ricarica();
      location.hash = '#/prepara/proponi';
    } catch (e) { setErrore(e instanceof ErroreAI ? e.message : 'Non sono riuscito a preparare la proposta. Riprovate.'); }
    finally { setInCorso(false); }
  }
  return (
    <>
      <div class="stato"><h2>Ecco cosa ho capito.</h2><p>Se qualcosa non torna, correggetelo prima che prepari la proposta.</p></div>
      <div class="card">
        {c.domande.map((d, i) => (
          <a class="prossimo capito" href={`#/prepara/domanda/${i + 1}`}><span class="cresce"><span class="mu" style="font-size:13px">{d.testo}</span><br /><b>{righe[i]?.split(' → ')[1] ?? '—'}</b></span><span class="mu" aria-hidden="true">›</span></a>
        ))}
      </div>
      {inCorso ? <Lavoro voci={['Vincoli fissi: arrivo, partenza, orari', 'Orari dei luoghi e giorni di chiusura', 'Zone vicine insieme, al chiuso quando piove', 'Un giorno per copertina', 'Controllo le regole fisse']} /> : (
        <div class="fondo"><button class="btn pri" onClick={prepara}>{ctx.piano ? 'Prepara una nuova proposta' : 'Prepara la proposta'}</button></div>
      )}
      {errore && <div class="avviso grave" role="alert"><i />{errore}</div>}
      <p class="nota">Il Consulente sceglie cosa fare e in che ordine; orari, spostamenti e pasti li calcola l'app. Il piano cambia solo quando lo confermate.</p>
    </>
  );
}
