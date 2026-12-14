import type { ComponentChildren } from 'preact';
import { Icone } from './icone';
import { euro, fiorini, inEuro, type Cambio } from '../motore/valuta';
import { modoSimulato } from '../ai/simulato';

export type TipoAssistente = 'consulente' | 'guida' | 'cercatore' | 'sentinella';

const NOMI: Record<TipoAssistente, string> = {
  consulente: 'Il Consulente', guida: 'La Guida', cercatore: 'Il Cercatore', sentinella: 'La Sentinella',
};

/** Contenitore dell'assistente: simbolo, colore, forma e tono propri (tavola di stile 3). */
export function Assistente(p: { tipo: TipoAssistente; ruolo: string; children: ComponentChildren; azioni?: ComponentChildren }) {
  const Sim = Icone[p.tipo];
  return (
    <section class={`ass ${p.tipo}`} aria-label={NOMI[p.tipo]}>
      <div class="chi">
        <div class="sim" aria-hidden="true"><Sim /></div>
        <div><div class="nome">{NOMI[p.tipo]}</div><div class="ruolo">{p.ruolo}</div></div>
        {modoSimulato() && <span class="sim-tag" title="Claude simulato: risposte registrate, nessuna spesa">simulato</span>}
      </div>
      <div class="msg">{p.children}</div>
      {p.azioni && <div class="az">{p.azioni}</div>}
    </section>
  );
}

/** Prezzo in fiorini con l'euro accanto, calcolato dal codice. */
export function Prezzo(p: { ft: number; cambio: Cambio }) {
  return (
    <span class="prezzo num"><b>{fiorini(p.ft)}</b><span>≈ {euro(inEuro(p.ft, p.cambio))}</span></span>
  );
}

export function Segmenti<T extends string>(p: { valore: T; opzioni: { id: T; nome: string }[]; onScegli: (v: T) => void; etichetta: string }) {
  return (
    <div class="segm" role="group" aria-label={p.etichetta}>
      {p.opzioni.map((o) => (
        <button type="button" aria-pressed={o.id === p.valore} onClick={() => p.onScegli(o.id)}>{o.nome}</button>
      ))}
    </div>
  );
}
