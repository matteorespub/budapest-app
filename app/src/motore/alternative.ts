import { type Operazione } from './operazioni';
import { calcolaGiorno, giornoSettimana, nomeVoce, orariDel, stima, tipoPasto, type ContestoGiorno, type Giorno, type Luogo, type Piano, type Punto, type Riga, type Voce } from './piano';

export type GenereAlternativa = 'pasto' | 'visita' | 'passeggiata' | 'bar' | 'simile';
export const normalizzaLuogo = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const parole = (s: string) => normalizzaLuogo(s).replace(/\b(budapest|the|ristorante|restaurant|etterem|piazza|ter|square|christmas|natale|mercatini|mercatino)\b/g, '').replace(/ +/g, ' ').trim();
const dentro = (testo: string, parte: string) => !!parte && ` ${testo} `.includes(` ${parte} `);
export function stessoLuogo(a: string, b: string): boolean {
  const x = parole(a), y = parole(b);
  return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 5 && (dentro(x, y) || dentro(y, x))));
}

export function esclusiViaggio(giorni: Giorno[], luoghi: Record<string, Luogo>, giaFatto: string[] = []) {
  const ids = new Set(giorni.flatMap(g => g.voci.map(v => v.luogoId).filter((id): id is string => !!id)));
  const nomi = giorni.flatMap(g => g.voci.map(v => nomeVoce(v, luoghi)));
  const fatti = [...giaFatto];
  for (const g of giorni) for (const c of g.cambiSulPosto ?? []) {
    if (c.fatto) fatti.push(c.fatto);
    if (c.rinviata?.luogoId) ids.add(c.rinviata.luogoId);
    if (c.rinviata?.nome) nomi.push(c.rinviata.nome);
  }
  for (const l of Object.values(luoghi)) if (l.stato === 'scartato') { ids.add(l.id); nomi.push(l.nome); }
  const google = new Set([...ids].flatMap(id => luoghi[id]?.googleId ? [luoghi[id].googleId!] : []));
  return {
    nomi: [...new Set(nomi.filter(x => x && x !== 'Voce libera'))],
    fatti: [...new Set(fatti)],
    esclude: (l: Pick<Luogo, 'id' | 'nome' | 'googleId'>) => ids.has(l.id) || (!!l.googleId && google.has(l.googleId)) || nomi.some(n => stessoLuogo(n, l.nome)) || fatti.some(n => stessoLuogo(n, l.nome)),
  };
}

export function richiestaAlternative(t: string): boolean {
  const q = normalizzaLuogo(t);
  if (/\b(quando|come) (possiamo |posso )?(recuperare|spostare|rimettere)\b/.test(q)) return false;
  return /\b(alternativ[ae]|altro posto|altri posti|altre idee|altre proposte|in alternativa|cosa (possiamo|potremmo) fare (invece|al posto)|(?:consigli|suggerisci|proponi).{0,55}(?:invece|al posto|nuov[aeio]|divers[aeio])|(?:non andiamo|non si prenota|non (?:e |si puo )?possibile prenotare|salt[ia]mo).{0,65}(?:dove|ide[ae]|sugger|propon|cosa facciamo)|(?:rimpiazz|sostituisc)\w* .{1,45}con (?:un |una |qualcosa|altro))\b/.test(q);
}
export function fattoNelTesto(t: string): string[] {
  return t.split(/[.!?;\n]+/).filter(s => /\b(gia (?:vist[oaie]|fatt[oaie]|visitato|stat[io]|andat[io])|abbiamo (?:vist[oa]|fatt[oa]|visitat[oa]) (?:ieri|oggi)|(?:vist[oa]|visitat[oa]|fatt[oa]) ieri|abbiamo (?:vist[oa]|fatt[oa]|visitat[oa]).{1,90}\bieri)\b/.test(normalizzaLuogo(s))).map(x => x.trim().slice(0, 250)).filter(Boolean);
}
export function genereAlternativa(testo: string, l?: Luogo, v?: Voce): GenereAlternativa | undefined {
  const t = normalizzaLuogo(testo);
  if (/\b(passeggiat\w*|camminat\w*|all aperto|parchi|parco)\b/.test(t)) return 'passeggiata';
  if (/\b(muse[oi]|attrazion[ei]|visit[ae]|monument[oi]|al chiuso)\b/.test(t)) return 'visita';
  if (/\b(bere|drink|cocktail|aperitivo|pub|bar)\b/.test(t)) return 'bar';
  if (/\b(mangiare|pranz\w*|cen\w*|ristorant\w*)\b/.test(t) || (v && tipoPasto(v)) || l?.tipo === 'locale') return 'pasto';
  return l ? 'simile' : undefined;
}

export type Alternativa = { l: Luogo; giorni: Giorno[]; ora: number; fine: number; minuti: number; sposta: number; orariNoti: boolean };
const giornoRiga = (r: Riga): r is Extract<Riga, { t: 'voce' }> => r.t === 'voce';
export function alternativeFattibili(o: {
  piano: Piano; giorno: Giorno; contesto: ContestoGiorno; candidati: Luogo[]; origine: Punto; voce?: Voce; ora?: number;
  genere: GenereAlternativa; limitePiedi: number; fatti?: string[]; confrontoOrarioFisso?: boolean; soloConfronto?: boolean; qualita?: (l: Luogo) => number;
}): Alternativa[] {
  const { piano, giorno, contesto, origine, voce, ora } = o;
  const esclusi = esclusiViaggio(piano.giorni, contesto.luoghi, o.fatti);
  const base = calcolaGiorno(giorno.voci, contesto);
  const prenotata = !!(voce?.luogoId && contesto.luoghi[voce.luogoId]?.fisso);
  if ((prenotata && !o.soloConfronto) || (voce?.bloccata !== undefined && !o.confrontoOrarioFisso)) return [];
  const tipoOriginale = voce?.luogoId ? contesto.luoghi[voce.luogoId]?.tipo : undefined;
  const indiceOriginale = voce ? giorno.voci.findIndex(x => x.id === voce.id) : -1;
  if (voce && indiceOriginale < 0) return [];
  const altre = giorno.voci.filter(v => v.id !== voce?.id);
  const target = voce && base.orari[voce.id];
  const ultimoPassato = altre.reduce((indice, v, i) => ora !== undefined && (base.orari[v.id] ?? Infinity) < ora ? i : indice, -1);
  const avvisiBase = new Set(base.avvisi.filter(a => a.grave).map(a => a.testo));
  const arrivo = (l: Luogo) => stima(origine, l).piedi;
  const punteggio = (l: Luogo) => arrivo(l) - (o.qualita?.(l) ?? 0);
  const candidati = [...o.candidati].sort((a, b) => punteggio(a) - punteggio(b));
  const risultati: Alternativa[] = [];
  for (const l of candidati) {
    if (l.stato !== 'parco' || l.fisso || l.prenotare || esclusi.esclude(l) || risultati.some(r => r.l.id === l.id || stessoLuogo(r.l.nome, l.nome))) continue;
    if (o.genere === 'simile' && tipoOriginale && l.tipo !== tipoOriginale) continue;
    if (o.genere === 'passeggiata' && !(['passeggiata', 'vista', 'monumento'].includes(l.tipo) && l.allAperto)) continue;
    if ((o.genere === 'pasto' || o.genere === 'bar') && l.tipo !== 'locale') continue;
    if (o.genere === 'visita' && !['museo', 'chiesa', 'monumento', 'mercato', 'vista'].includes(l.tipo)) continue;
    if (arrivo(l) > o.limitePiedi) continue;
    const orari = orariDel(l, giornoSettimana(giorno.data));
    if (orari?.length === 0) continue;
    const pasto = voce && tipoPasto(voce);
    // Non perdere un pasto esplicito sostituendolo con un museo o una passeggiata.
    if (pasto && o.genere !== 'pasto' && !(o.genere === 'simile' && l.tipo === 'locale')) continue;
    const id = `alternativa:${l.id}`;
    const nuovaVoce: Voce = { id, luogoId: l.id, durata: l.durata, ...(pasto ? { pasto } : {}),
      ...(voce?.sera ? { sera: true } : {}), ...(ora === undefined ? {} : { nonPrima: ora + arrivo(l) }) };
    const ordine = Array.from({ length: altre.length + 1 }, (_, i) => i).filter(i => i > ultimoPassato);
    if (indiceOriginale >= 0) ordine.sort((a, b) => Math.abs(a - indiceOriginale) - Math.abs(b - indiceOriginale));
    for (const indice of ordine) {
      // Non anticipare una tappa preesistente scambiandola per una nuova alternativa: preserva il resto dell'ordine.
      if (nuovaVoce.sera && altre.slice(indice).some(v => !v.sera && v.bloccata === undefined)) continue;
      if (!nuovaVoce.sera && altre.slice(0, indice).some(v => v.sera)) continue;
      const voci = [...altre.slice(0, indice), nuovaVoce, ...altre.slice(indice)];
      const conLuogo = { ...contesto, luoghi: { ...contesto.luoghi, [l.id]: l } };
      const calcolo = calcolaGiorno(voci, conLuogo);
      if (calcolo.avvisi.some(a => a.grave && (a.voceId === id || !avvisiBase.has(a.testo)))) continue;
      const r = calcolo.righe.filter(giornoRiga).find(r => r.voce.id === id);
      if (!r || r.fine > 24 * 60 || (target !== undefined && Math.abs(r.ora - Math.max(target, ora ?? 0)) > 180)) continue;
      const prossimo = calcolo.righe.filter(giornoRiga).find(x => x.ora >= r.fine && (x.voce.bloccata !== undefined || x.luogo?.fisso));
      if (prossimo) {
        const tratto = calcolo.righe.find(x => x.t === 'spost' && x.ora >= r.fine && x.ora < prossimo.ora);
        if (prossimo.ora - r.fine - (tratto?.t === 'spost' ? tratto.s.minuti : 0) < 10) continue;
      }
      risultati.push({ l, giorni: piano.giorni.map(x => x.data === giorno.data ? { ...giorno, voci } : x), ora: r.ora, fine: r.fine,
        minuti: arrivo(l), sposta: indiceOriginale >= 0 ? Math.abs(indiceOriginale - indice) : 0, orariNoti: !!orari });
      break;
    }
  }
  return risultati.sort((a, b) => a.sposta - b.sposta || +b.orariNoti - +a.orariNoti || punteggio(a.l) - punteggio(b.l)).slice(0, 5);
}

/** Per i cambi in chat: anche alias, tappe libere e attività realmente fatte contano. */
export function controllaNuoveAlternative(giorni: Giorno[], luoghi: Record<string, Luogo>, ops: Operazione[], frase: string) {
  const esclusi = esclusiViaggio(giorni, luoghi, fattoNelTesto(frase));
  for (const op of ops) if (op.op === 'aggiungi' || op.op === 'sostituisci') {
    const l = op.luogo_id ? luoghi[op.luogo_id] : null;
    if (l ? esclusi.esclude(l) : op.testo && esclusi.esclude({ id: '', nome: op.testo }))
      return 'Quel luogo è già nell’itinerario oppure è stato segnato come fatto, saltato o scartato.';
  }
  return null;
}
