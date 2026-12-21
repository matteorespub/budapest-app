// Componenti condivisi del sistema di design (regole in app/docs/design.md). Ogni schermata li usa invece di ridefinirli.
import './sistema.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, JSX } from 'preact';
import { Icone } from './icone';

export type Ruolo = 'consulente' | 'guida' | 'cercatore' | 'sentinella';
const NOMI: Record<Ruolo, string> = { consulente: 'Consulente', guida: 'Guida', cercatore: 'Cercatore', sentinella: 'Sentinella' };

// ---------- tastiera su iOS: quanto copre lo schermo (per fogli e avvisi) ----------
if (typeof window !== 'undefined' && window.visualViewport) {
  const vv = window.visualViewport;
  const aggiorna = () => {
    const k = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
    document.documentElement.style.setProperty('--tastiera', `${k > 80 ? k : 0}px`);
  };
  vv.addEventListener('resize', aggiorna); vv.addEventListener('scroll', aggiorna);
}

/** Testata di pagina: titolo + UNA riga che dice a cosa serve la pagina (o il suo stato). A destra al massimo un'icona. */
export function Testata(p: { titolo: string; sotto?: ComponentChildren; indietro?: string | (() => void); azione?: ComponentChildren; ombra?: boolean }) {
  const back = p.indietro === undefined ? null : typeof p.indietro === 'string'
    ? <a class="u-icona" href={p.indietro} aria-label="Indietro"><Icone.indietro /></a>
    : <button type="button" class="u-icona" aria-label="Indietro" onClick={p.indietro}><Icone.indietro /></button>;
  return <header class={`u-testata ${p.ombra ? 'con-ombra' : ''}`}>
    {back}
    <div class="u-tt"><h1>{p.titolo}</h1>{p.sotto && <div class="u-sotto">{p.sotto}</div>}</div>
    {p.azione}
  </header>;
}

type TastoP = { tipo?: 'pri' | 'sec' | 'ter'; piccolo?: boolean; largo?: boolean; icona?: () => JSX.Element; children: ComponentChildren } & Omit<preact.ButtonHTMLAttributes<HTMLButtonElement>, 'icon'>;
/** Tasto: primario (uno per schermata), secondario neutro, terziario solo testo. Etichette di 1-3 parole. */
export function Tasto({ tipo = 'pri', piccolo, largo, icona: I, children, class: c, ...resto }: TastoP) {
  return <button type="button" class={`u-tasto ${tipo} ${piccolo ? 'piccolo' : ''} ${largo ? 'largo' : ''} ${c ?? ''}`} {...resto}>{I && <I />}{children}</button>;
}

/** Firma dell'assistente: icona del ruolo (16 px, nel suo colore) + nome in grigio. Niente sfondo colorato. */
export function Firma(p: { ruolo: Ruolo; testo?: string }) {
  const I = Icone[p.ruolo];
  return <span class={`u-firma ${p.ruolo}`}><I />{p.testo ?? NOMI[p.ruolo]}</span>;
}

/** Barra dell'assistente: campo da 48 px con l'icona del ruolo e l'invio; sopra, suggerimenti sottili facoltativi. */
export function BarraAssistente(p: { ruolo: Ruolo; segnaposto: string; etichetta?: string; onInvia: (testo: string) => void; suggerimenti?: string[]; extra?: ComponentChildren; autofocus?: boolean; occupato?: boolean }) {
  const [t, setT] = useState('');
  const I = Icone[p.ruolo];
  const rif = useRef<HTMLInputElement>(null);
  useEffect(() => { if (p.autofocus) rif.current?.focus(); }, []);
  const invia = (x: string) => { const q = x.trim(); if (!q || p.occupato) return; setT(''); p.onInvia(q); };
  return <div>
    <form class={`u-ass ${p.ruolo}`} onSubmit={(e) => { e.preventDefault(); invia(t); }}>
      <span class="u-ruolo" aria-hidden="true"><I /></span>
      <input ref={rif} value={t} aria-label={p.etichetta ?? p.segnaposto} placeholder={p.segnaposto} autocomplete="off" enterkeyhint="send" onInput={(e) => setT((e.target as HTMLInputElement).value)} />
      {p.extra}
      <button type="submit" aria-label="Invia" disabled={p.occupato || !t.trim()}><Icone.invia /></button>
    </form>
    {p.suggerimenti && p.suggerimenti.length > 0 && <div class="u-suggerimenti">{p.suggerimenti.map((s) => <button type="button" onClick={() => invia(s)}>{s}</button>)}</div>}
  </div>;
}

/** Riga di una lista (luogo, posto, voce): media 72 px (foto o icona, mai iniziali), nome, una riga di metadati, al massimo una nota. */
export function RigaLuogo(p: { nome: ComponentChildren; meta?: ComponentChildren; nota?: ComponentChildren; foto?: string; icona?: () => JSX.Element; numero?: number;
  attiva?: boolean; piccola?: boolean; onApri?: () => void; href?: string; destra?: ComponentChildren; dati?: Record<string, string>; etichetta?: string }) {
  const media = p.foto || p.icona ? <div class="u-media" aria-hidden="true">{p.foto ? <img src={p.foto} alt="" loading="lazy" /> : p.icona && <p.icona />}{p.numero !== undefined && <span class="u-n">{p.numero}</span>}</div> : null;
  const corpo = <>{media}<div class="u-corpo"><div class="u-nome">{p.nome}</div>{p.meta && <div class="u-meta">{p.meta}</div>}{p.nota && <div class="u-nota">{p.nota}</div>}</div>{p.destra && <div class="u-destra">{p.destra}</div>}</>;
  const cls = `u-riga ${media ? '' : 'senza-media'} ${p.piccola ? 'piccola' : ''} ${p.attiva ? 'attiva' : ''}`;
  if (p.href) return <a class={cls} href={p.href} {...p.dati}>{corpo}</a>;
  return <div class={cls} role="button" tabindex={0} aria-label={p.etichetta} onClick={p.onApri} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); p.onApri?.(); } }} {...p.dati}>{corpo}</div>;
}

/** Stato vuoto che insegna: titolo + una frase + un'azione + esempi toccabili. */
export function Vuoto(p: { titolo: string; testo: ComponentChildren; icona?: () => JSX.Element; children?: ComponentChildren }) {
  return <div class="u-vuoto" role="status">
    {p.icona && <div class="u-icona-vuoto" aria-hidden="true"><p.icona /></div>}
    <h2>{p.titolo}</h2><p>{p.testo}</p>
    {p.children && <div class="u-azioni">{p.children}</div>}
  </div>;
}

/** Foglio dal basso: uno alla volta, maniglia, titolo, corpo che scorre, azione in fondo fissa nel foglio. Blocca lo scorrimento della pagina. */
export function Foglio(p: { chiudi: () => void; titolo?: ComponentChildren; etichetta: string; children: ComponentChildren; piede?: ComponentChildren; classe?: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') p.chiudi(); };
    addEventListener('keydown', k);
    document.documentElement.classList.add('u-bloccato');
    return () => { removeEventListener('keydown', k); if (!document.querySelector('.u-foglio + .u-foglio, .u-foglio ~ .u-foglio')) document.documentElement.classList.remove('u-bloccato'); };
  }, []);
  return <>
    <div class="u-velo" onClick={p.chiudi} />
    <div class={`u-foglio ${p.classe ?? ''}`} role="dialog" aria-modal="true" aria-label={p.etichetta}>
      <div class="u-maniglia" aria-hidden="true" />
      <div class="u-testa">{p.titolo ? <h2>{p.titolo}</h2> : <span style="flex:1" />}<button type="button" class="u-icona" aria-label="Chiudi" onClick={p.chiudi}><Icone.chiudi /></button></div>
      <div class="u-corpo-foglio">{p.children}</div>
      {p.piede && <div class="u-piede-foglio">{p.piede}</div>}
    </div>
  </>;
}

/** Piede della pagina: l'azione principale (e/o la barra dell'assistente) appoggiata sopra la barra a schede. Unico strato. */
export function Piede(p: { children: ComponentChildren }) {
  return <div class="u-piede">{p.children}</div>;
}

/** Riquadro di prova (solo in anteprima / Claude simulato): una riga richiudibile, chiusa di partenza. */
export function Prova(p: { riassunto: ComponentChildren; children: ComponentChildren; classe?: string }) {
  return <details class={`u-prova ${p.classe ?? ''}`}><summary>Prova · {p.riassunto}</summary>{p.children}</details>;
}

/** Avviso a comparsa, sopra la barra a schede (e sopra la tastiera). Uno alla volta. */
export function avvisa(testo: string) {
  document.querySelectorAll('.u-toast').forEach((e) => e.remove());
  const e = document.createElement('div'); e.className = 'u-toast'; e.setAttribute('role', 'status'); e.textContent = testo;
  // sopra le barre appoggiate in fondo (schede, piede, barre delle schermate non ancora migrate)
  const barre = [...document.querySelectorAll('nav[aria-label="Sezioni"], .u-piede, .foot, .cta')].map((x) => x.getBoundingClientRect()).filter((r) => r.height > 0 && r.bottom >= innerHeight - 2);
  const alto = barre.length ? Math.min(...barre.map((r) => r.top)) : innerHeight;
  e.style.bottom = `${Math.max(16, innerHeight - alto + 12)}px`;
  document.body.append(e); setTimeout(() => e.remove(), 2800);
}
