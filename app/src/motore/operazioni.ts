// Operazioni sul piano proposte da un assistente (turno di tipo "proposta").
// Le applica il codice, con controlli: id che non esistono, orari fissi, luoghi già nel piano, giorni fuori dal viaggio.
// Il risultato è una BOZZA: chi chiama mostra "cosa cambia" (piano.cosaCambia) e salva solo dopo la conferma.

import { controllaPiano, hm, type Giorno, type Luogo, type Piano, type Voce } from './piano';

export interface Operazione {
  op: 'togli' | 'aggiungi' | 'sposta' | 'durata' | 'sostituisci' | 'orario' | 'riordina';
  voce_id: string | null; luogo_id: string | null; testo: string | null; data: string | null; minuti: number | null; ora: string | null; dopo_id?: string | null;
}
export interface EsitoOperazioni { giorni: Giorno[]; descrizioni: string[]; errori: string[] }

const nuovoId = () => Math.random().toString(36).slice(2, 10);
const oraMin = (s: string | null) => { const m = s?.match(/^(\d{1,2}):(\d{2})$/); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };

/** Applica le operazioni su una copia dei giorni. Se una sola non è valida, nessuna è applicata (meglio niente che metà). */
export function applicaOperazioni(giorni0: Giorno[], ops: Operazione[], o: { luoghi: Record<string, Luogo>; giorniViaggio: string[]; oggi?: string; criteri?: Piano['criteri'] }): EsitoOperazioni {
  const giorni: Giorno[] = giorni0.map((g) => ({ ...g, voci: g.voci.map((v) => ({ ...v })) }));
  const descrizioni: string[] = [], errori: string[] = [];
  const nome = (v: Voce) => (v.luogoId ? o.luoghi[v.luogoId]?.nome ?? 'la tappa' : v.testo ?? 'la tappa');
  const trova = (id: string | null) => { for (const g of giorni) { const i = g.voci.findIndex((v) => v.id === id || (!!v.luogoId && v.luogoId === id)); if (i >= 0) return { g, i, v: g.voci[i] }; } return null; };
  const nelPiano = (luogoId: string) => giorni.some((g) => g.voci.some((v) => v.luogoId === luogoId));
  const giorno = (d: string | null) => { const data = d ?? o.oggi ?? null; if (!data || !o.giorniViaggio.includes(data)) return null; let g = giorni.find((x) => x.data === data); if (!g) { g = { data, titolo: 'Giornata libera', voci: [] }; giorni.push(g); } return g; };
  const inserisci = (g: Giorno, v: Voce, dopo?: string | null) => {
    const k = dopo ? g.voci.findIndex((x) => x.id === dopo || x.luogoId === dopo) : -1;
    if (k >= 0) g.voci.splice(k + 1, 0, v);
    else { const s = v.sera ? g.voci.length : g.voci.findIndex((x) => x.sera); g.voci.splice(s < 0 ? g.voci.length : s, 0, v); }
  };
  for (const op of ops) {
    const x = op.op === 'aggiungi' ? null : trova(op.voce_id);
    if (op.op !== 'aggiungi' && !x) { errori.push('Una tappa indicata non è nel piano.'); continue; }
    const fisso = x?.v.luogoId ? o.luoghi[x.v.luogoId]?.fisso : undefined;
    if (fisso && ['togli', 'sposta', 'riordina', 'sostituisci', 'orario', 'durata'].includes(op.op)) {
      errori.push(`${nome(x!.v)} è già prenotato: non cambio la prenotazione.`); continue;
    }
    switch (op.op) {
      case 'riordina': {
        const dopo = op.dopo_id ? trova(op.dopo_id) : null;
        if (op.dopo_id && (!dopo || dopo.g !== x!.g || dopo.i === x!.i || !!dopo.v.sera !== !!x!.v.sera)) { errori.push('Riordino non valido: scegliete un’altra tappa della stessa fascia e dello stesso giorno.'); break; }
        if (x!.v.bloccata !== undefined) { errori.push(`${nome(x!.v)} ha un orario fisso: non lo sposto.`); break; }
        const g = x!.g;
        g.voci.splice(x!.i, 1);
        if (dopo) inserisci(g, x!.v, dopo.v.id);
        else if (x!.v.sera) {
          const i = g.voci.findIndex((v) => v.sera);
          g.voci.splice(i < 0 ? g.voci.length : i, 0, x!.v);
        } else g.voci.unshift(x!.v);
        descrizioni.push(`Riordinare ${nome(x!.v)}`); break;
      }
      case 'togli':
        if (x!.v.bloccata !== undefined) { errori.push(`${nome(x!.v)} ha un orario fisso: lo tolgo solo se lo fate voi dal giorno.`); break; }
        x!.g.voci.splice(x!.i, 1); descrizioni.push(`Togliere ${nome(x!.v)}`); break;
      case 'sposta': {
        const g = giorno(op.data);
        if (!g) { errori.push('Il giorno indicato non è nel viaggio.'); break; }
        if (x!.v.bloccata !== undefined) { errori.push(`${nome(x!.v)} ha un orario fisso: non lo sposto.`); break; }
        if (g === x!.g) { errori.push(`${nome(x!.v)} è già in quel giorno.`); break; }
        x!.g.voci.splice(x!.i, 1); inserisci(g, { ...x!.v, nonPrima: undefined }); descrizioni.push(`Spostare ${nome(x!.v)} al ${g.data}`); break;
      }
      case 'durata': {
        if (x!.v.bloccata !== undefined) { errori.push(`${nome(x!.v)} ha un orario fisso: non lo modifico.`); break; }
        const m = op.minuti ?? 0;
        if (!(m >= 10 && m <= 600)) { errori.push('Durata non valida.'); break; }
        descrizioni.push(`${nome(x!.v)}: ${m} min invece di ${x!.v.durata}`); x!.v.durata = Math.round(m); break;
      }
      case 'orario': {
        if (x!.v.bloccata !== undefined) { errori.push(`${nome(x!.v)} ha un orario fisso: non lo modifico.`); break; }
        const m = op.ora === null ? undefined : oraMin(op.ora);
        if (m === null) { errori.push('Orario non valido.'); break; }
        x!.v.bloccata = m; x!.v.nonPrima = undefined; descrizioni.push(m === undefined ? `${nome(x!.v)} senza orario fisso` : `${nome(x!.v)} alle ${hm(m)}`); break;
      }
      case 'sostituisci': {
        const l = op.luogo_id ? o.luoghi[op.luogo_id] : undefined;
        if (!l || l.stato === 'scartato' || l.fisso) { errori.push('Il luogo proposto non è nel parco.'); break; }
        if (nelPiano(l.id)) { errori.push(`${l.nome} è già nel piano.`); break; }
        if (x!.v.bloccata !== undefined) { errori.push(`${nome(x!.v)} ha un orario fisso: non lo sostituisco.`); break; }
        descrizioni.push(`${l.nome} al posto di ${nome(x!.v)}`);
        x!.g.voci[x!.i] = { id: nuovoId(), luogoId: l.id, durata: op.minuti && op.minuti >= 10 && op.minuti <= 600 ? op.minuti : l.durata, ...(l.tipo === 'locale' && x!.v.sera ? { sera: true } : {}) };
        break;
      }
      case 'aggiungi': {
        const g = giorno(op.data);
        if (!g) { errori.push('Il giorno indicato non è nel viaggio.'); break; }
        const l = op.luogo_id ? o.luoghi[op.luogo_id] : undefined;
        if (op.luogo_id && (!l || l.stato === 'scartato')) { errori.push('Il luogo proposto non è nel parco.'); break; }
        if (l?.fisso && (l.fisso.data !== g.data || (op.ora !== null && oraMin(op.ora) !== l.fisso.ora))) { errori.push('Il giorno o l’orario non corrisponde alla prenotazione.'); break; }
        if (op.voce_id && trova(op.voce_id)?.g !== g) { errori.push('La tappa di riferimento non è in quel giorno.'); break; }
        if (l && nelPiano(l.id)) { errori.push(`${l.nome} è già nel piano.`); break; }
        if (!l && !op.testo?.trim()) { errori.push('Manca cosa aggiungere.'); break; }
        const durata = op.minuti && op.minuti >= 10 && op.minuti <= 600 ? Math.round(op.minuti) : l?.durata ?? 60;
        const v: Voce = l ? { id: nuovoId(), luogoId: l.id, durata } : { id: nuovoId(), testo: op.testo!.trim().slice(0, 80), durata };
        const fissa = l?.fisso?.ora ?? oraMin(op.ora); if (fissa !== null) v.bloccata = fissa;
        if (!op.voce_id && g.cambiSulPosto?.length && !v.sera && v.bloccata === undefined) {
          const ora = g.cambiSulPosto.at(-1)!.ora;
          const i = g.voci.findIndex((v) => v.bloccata === undefined || v.bloccata + v.durata > ora);
          g.voci.splice(i < 0 ? g.voci.length : i, 0, v);
        } else inserisci(g, v, op.voce_id);
        descrizioni.push(`Aggiungere ${nome(v)} al ${g.data}`); break;
      }
    }
  }
  if (!errori.length) {
    giorni.sort((a, b) => a.data.localeCompare(b.data));
    const p: Piano = { giorni, criteri: o.criteri ?? { inizio: 570, limitePiedi: 20, pranzo: true, cena: true }, confermati: [], note: [], aggiornato: '' };
    const prima = new Set(controllaPiano({ ...p, giorni: giorni0 }, o.luoghi, o.giorniViaggio));
    errori.push(...controllaPiano(p, o.luoghi, o.giorniViaggio).filter((e) => !prima.has(e)));
  }
  return errori.length ? { giorni: giorni0, descrizioni: [], errori } : { giorni, descrizioni, errori };
}
