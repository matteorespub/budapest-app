// Correggere il parco a parole: un messaggio lungo diventa un elenco di modifiche (note, idee aperte, prenotazioni)
// che vedete prima di confermare. Usato in Raccogli e Chiarisci quando il messaggio contiene più cose.
import { useState } from 'preact/hooks';
import { Firma } from './sistema';
import { aggiornaParco, type Aggiornamento, type ModificaParco } from '../ai/consulente';
import { ErroreAI } from '../ai/errore';
import { claudeDisponibile } from '../ai/simulato';
import { salvaLuogo, salvaIdea } from '../dati/db';
import { annotaCriterio } from './turno';
import { durataTesto } from '../motore/piano';
import { nomeGiorno } from '../motore/osservazioni';
import type { CtxPrepara } from '../schermate/prepara';

const nuovoId = () => Math.random().toString(36).slice(2, 10);
const minuti = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

/** Messaggi lunghi o con più frasi: vanno letti come correzioni del parco, non come un nome da cercare. */
export const eMessaggioLungo = (t: string) => t.trim().split(/\s+/).length > 12 || (t.match(/[.;]\s+\S/g) ?? []).length >= 1 && t.length > 60;

/** Una riga leggibile per ogni modifica. */
export function descrivi(m: ModificaParco, ctx: CtxPrepara): { titolo: string; sotto: string } {
  const nome = 'luogo_id' in m ? ctx.mappa[m.luogo_id]?.nome ?? 'luogo' : '';
  switch (m.op) {
    case 'nota': return { titolo: nome, sotto: `Nota: ${m.testo}${m.prenotare === false && !/bigliett/i.test(m.testo) ? ' · niente biglietto' : ''}${m.durata ? ` · ${durataTesto(m.durata)}` : ''}` };
    case 'diventa_idea': return { titolo: `${nome} diventa un'idea aperta`, sotto: `${m.testo} · il Consulente sceglie l'opzione migliore quando propone il piano` };
    case 'idea': return { titolo: `Nuova idea: ${m.testo}`, sotto: 'la trasformo in luoghi veri quando propongo il piano' };
    case 'prenotato': return { titolo: `${nome}: già prenotato`, sotto: `${nomeGiorno(m.data)} alle ${m.ora}${m.durata ? `, ${durataTesto(m.durata)}` : ''} · orario fisso nel piano` };
    case 'togli': return { titolo: `Togli ${nome}`, sotto: 'lo sposto tra gli scartati' };
    case 'criterio': return { titolo: `Criterio: ${m.testo}`, sotto: 'ne tengo conto nel piano' };
  }
}

/** Applica le modifiche scelte. Il codice controlla ogni dato; niente viene indovinato. */
export async function applica(ctx: CtxPrepara, mods: ModificaParco[]): Promise<string[]> {
  const fatte: string[] = [];
  for (const m of mods) {
    const l = 'luogo_id' in m ? ctx.mappa[m.luogo_id] : undefined;
    if (m.op === 'nota' && l) {
      await salvaLuogo({ ...l, nota: m.testo, ...(m.prenotare !== null ? { prenotare: m.prenotare } : {}), ...(m.durata && m.durata >= 15 && m.durata <= 480 ? { durata: m.durata } : {}) });
    } else if (m.op === 'diventa_idea' && l) {
      await salvaIdea({ id: nuovoId(), testo: m.testo, aggiunta: new Date().toISOString(), nota: `prima nel parco come ${l.nome}: è una delle opzioni` });
      await salvaLuogo({ ...l, stato: 'scartato', nota: `diventato idea: ${m.testo}` });
    } else if (m.op === 'idea') {
      await salvaIdea({ id: nuovoId(), testo: m.testo, aggiunta: new Date().toISOString(), nota: 'da trasformare in luoghi veri nella proposta' });
    } else if (m.op === 'prenotato' && l) {
      await salvaLuogo({ ...l, fisso: { data: m.data, ora: minuti(m.ora) }, prenotare: false, ...(m.durata && m.durata >= 15 && m.durata <= 480 ? { durata: m.durata } : {}) });
    } else if (m.op === 'togli' && l) {
      await salvaLuogo({ ...l, stato: 'scartato' });
    } else if (m.op === 'criterio') {
      await annotaCriterio(ctx, m.testo);
    } else continue;
    fatte.push(descrivi(m, ctx).titolo);
  }
  await ctx.ricarica();
  return fatte;
}

/** Stato di un aggiornamento in corso. */
export function useAggiorna(ctx: CtxPrepara) {
  const [stato, setStato] = useState<{ q: string; r?: Aggiornamento; err?: string; scelte?: boolean[]; fatte?: string[] } | null>(null);
  async function invia(q: string) {
    setStato({ q });
    if (!claudeDisponibile(ctx.imp)) { setStato({ q, err: 'Serve la chiave di Claude: la trovate in Impostazioni.' }); return; }
    try {
      const r = await aggiornaParco({ chiave: ctx.imp.chiave ?? '', livello: ctx.imp.livello, quadro: ctx.quadro(), testo: q, giorniViaggio: ctx.giorni });
      setStato({ q, r, scelte: r.modifiche.map(() => true) });
    } catch (e) { setStato({ q, err: e instanceof ErroreAI ? e.message : 'Non ci sono riuscito. Riprovate.' }); }
  }
  return { stato, setStato, invia };
}

export function VistaAggiorna(p: { ctx: CtxPrepara; a: ReturnType<typeof useAggiorna>; chiudi: () => void }) {
  const { stato, setStato } = p.a;
  const [inCorso, setInCorso] = useState(false);
  if (!stato) return null;
  const n = stato.scelte?.filter(Boolean).length ?? 0;
  return (
    <div class="conv">
      <div class="me">{stato.q}</div>
      {!stato.r && !stato.err && <div class="pensa" role="status">Leggo il messaggio…</div>}
      {stato.err && <div class="say"><Firma ruolo="consulente" /><p>{stato.err}</p></div>}
      {stato.r && <div class="say"><Firma ruolo="consulente" /><p>{stato.r.risposta}</p></div>}
      {stato.fatte ? <p class="pnota" role="status">Fatto: {stato.fatte.join('; ')}.</p> : stato.r && stato.r.modifiche.length > 0 && <>
        <div class="u-etichetta" style="margin-top:14px">Cosa cambio nel parco</div>
        <div class="az" role="group" aria-label="Modifiche">
          {stato.r.modifiche.map((m, i) => {
            const d = descrivi(m, p.ctx); const on = !!stato.scelte?.[i];
            return <button class={`ris mod ${on ? 'on' : ''}`} role="checkbox" aria-checked={on} onClick={() => setStato({ ...stato, scelte: stato.scelte!.map((x, k) => (k === i ? !x : x)) })}>
              <span class="spunta" aria-hidden="true">{on ? '✓' : ''}</span>
              <span><b>{d.titolo}</b><span class="d">{d.sotto}</span></span>
            </button>;
          })}
        </div>
        <div style="display:flex;gap:10px;margin-top:14px">
          <button class="pb ln" style="flex:1" onClick={p.chiudi}>Annulla</button>
          <button class="pb tx" style="flex:2" disabled={!n || inCorso} onClick={async () => {
            setInCorso(true);
            try { const fatte = await applica(p.ctx, stato.r!.modifiche.filter((_, i) => stato.scelte![i])); setStato({ ...stato, fatte }); } finally { setInCorso(false); }
          }}>{n === 1 ? 'Applica 1 modifica' : `Applica ${n} modifiche`}</button>
        </div>
      </>}
      {(stato.fatte || stato.err || (stato.r && !stato.r.modifiche.length)) && <button class="pb gh full" style="margin-top:10px" onClick={p.chiudi}>Chiudi</button>}
    </div>
  );
}

