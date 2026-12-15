// Piccolo classificatore locale a parole chiave (italiano e inglese).
// Serve a due cose: (1) far rispondere "Claude simulato" in modo plausibile a frasi qualsiasi;
// (2) dire alle barre quando una frase è un tipo chiaro (es. "farmacia") e quando va passata all'assistente.
// Non sostituisce Claude: con Claude vero decide il modello; qui si sceglie la strada più prudente.

export type Intento = 'senza_senso' | 'vago' | 'togli' | 'sposta' | 'sostituisci' | 'durata' | 'aggiungi' | 'stanchi' | 'criterio' | 'ricerca' | 'terme' | 'domanda' | 'sconosciuto';
export type Categoria = 'mangiare' | 'caffe' | 'bere' | 'servizi';
export interface Classe { intento: Intento; lingua: 'it' | 'en'; categoria?: Categoria; segno?: 1 | -1; correzione: boolean; testo: string }

export const norma = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();

const EN = /\b(the|is|are|what|where|when|how|why|which|can|could|we|you|our|do|does|please|want|need|some|this|that|tomorrow|today|instead|closed|meant|let's|lets|i'm|im|tired|museum|eat|drink|coffee)\b/g;
const IT = /\b(il|lo|la|gli|le|che|non|per|con|una|uno|del|della|dove|come|quando|perche|cosa|siamo|vorrei|possiamo|domani|oggi|chiuso|intendevo|stanchi|stanca|stanco|museo|mangiare|bere|caffe|piu|meno|ci|di|e)\b/g;
const TASTIERA = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

function senzaSenso(t: string): boolean {
  const lettere = t.replace(/[^a-z]/g, '');
  if (!lettere.length) return !/^\?+$/.test(t);
  if (lettere.length < t.replace(/\s/g, '').length / 2) return true; // quasi solo simboli o cifre
  const parole = t.split(' ').filter((p) => p.length >= 4);
  if (!parole.length) return false;
  const strane = parole.filter((p) => /[bcdfghjklmnpqrstvwxz]{5,}/.test(p) || !/[aeiouy]/.test(p) || /(.)\1{3,}/.test(p) || TASTIERA.some((r) => [...Array(Math.max(0, r.length - 4))].some((_, i) => p.includes(r.slice(i, i + 5)))));
  return strane.length / parole.length >= 0.5;
}

export function lingua(s: string): 'it' | 'en' {
  const t = norma(s);
  return (t.match(EN)?.length ?? 0) > (t.match(IT)?.length ?? 0) ? 'en' : 'it';
}

export function classifica(frase: string): Classe {
  let t = norma(frase);
  const lin = lingua(frase);
  // le correzioni ("no aspetta, intendevo…", "I meant…") valgono per ciò che viene dopo
  const corr = t.match(/^(?:no[,.!]?\s*)?(?:aspetta[,.]?\s*)?(?:intendevo|volevo dire|cioe|i meant|i mean|sorry,? i meant|no,? i meant)\s+(.*)$/);
  const correzione = !!corr;
  if (corr) t = corr[1];
  const c = (intento: Intento, x: Partial<Classe> = {}): Classe => ({ intento, lingua: lin, correzione, testo: t, ...x });
  if (!t || senzaSenso(t)) return c('senza_senso');
  if (/^(boh+|bho|mah+|mboh|non so|non lo so|vedi tu|fai tu|decidi tu|qualcosa|idk|dunno|no idea|whatever|anything|hmm+|uhm+|ok|\?+|aiuto|help)[.!?]*$/.test(t)) return c('vago');
  // modifiche al piano
  if (/(e|era|sono|e') chius|is closed|are closed|closed today|it's closed|al posto d|invece d|instead of|sostitu|rimpiazz|replace|cambia(mo)? con|swap/.test(t)) return c('sostituisci');
  if (/\b(togli|toglia|toglie|togliamo|elimina|cancella|salt(a|iamo|are)|skip|remove|drop|cancel|non andiamo|lasciamo perdere)\b/.test(t)) return c('togli');
  if (/\b(spost|rimand|anticip|posticip|move|postpone|reschedule)|piov.*(spost|domani|altro giorno)|\bdomani invece\b/.test(t)) return c('sposta');
  // il bagno termale non è il WC
  if (/term(e|ale|ali)|bagno termal|bagni termal|\bspa\b|thermal|bath(s)?\b(?! ?room)|szechenyi|gellert|rudas|piscin/.test(t)) return c('terme');
  if (/\b(restiamo|rimaniamo|piu tempo|ancora (mezz|un'ora|\d)|allung|stay longer|more time|longer)/.test(t)) return c('durata', { segno: 1 });
  if (/\b(meno tempo|accorc|piu breve|shorter|less time|di fretta|in a hurry)/.test(t)) return c('durata', { segno: -1 });
  if (/\b(aggiung|inserisc|mettiamo|metti anche|add\b|include|vorremmo vedere|vogliamo vedere|we want to see)/.test(t)) return c('aggiungi');
  if (/piu leggero|meno pien|troppo pien|lighter|less packed|too packed/.test(t) || /\b(stanc|sfinit|riposar|riposo|pausa|tired|exhausted|rest\b|break\b|mal di piedi)/.test(t)) return c('stanchi');
  // preferenze vere
  if (/\b(preferiamo|preferisco|ci piace|ci piacciono|non ci piac|amiamo|odiamo|evitiamo|evitare|niente musei|senza musei|siamo vegetarian|siamo vegan|vegetarian|vegan|senza glutine|gluten|budget|spendere poco|economic|non troppo car|we prefer|we like|we love|we hate|we don't like|we avoid|no more museums|ritmo lento|con calma)\b/.test(t)
    && !/\?$/.test(t) && !/^(perche|why|come mai)/.test(t)) return c('criterio');
  // cercare posti
  if (/\b(farmac|pharmac|medicin|bancomat|\batm\b|contanti|cash|bagno|bagni|toilet|restroom|\bwc\b|supermerc|giacca|jacket|ombrell|umbrella|negozi|shop|comprar|buy|souvenir)/.test(t)) return c('ricerca', { categoria: 'servizi' });
  if (/\b(caff|dolc|torta|pasticc|strudel|coffee|cake|dessert|pastry|cioccolat)/.test(t)) return c('ricerca', { categoria: 'caffe' });
  if (/\b(bere|birr|vino|cocktail|aperitiv|\bpub\b|\bbar\b|drink|beer|wine|nightlife|vita notturna|locale stasera)/.test(t)) return c('ricerca', { categoria: 'bere' });
  if (/\b(mangi|fame|pranzo|cena|ristorant|gulasch|langos|\beat\b|food|hungry|lunch|dinner|restaurant)/.test(t)) return c('ricerca', { categoria: 'mangiare' });
  // domande di informazione
  if (/\b(ho|abbiamo|fa) (freddo|caldo)\b|\b(i'm|we're|im) (cold|hot)\b/.test(t)) return c('domanda');
  if (/\?$/.test(t) || /raccont|storia|curiosit|tell me about/.test(t) || /^(cosa|che|come|quando|quanto|quanti|dove|perche|chi|qual|quale|si puo|posso|possiamo|c'e|ce|e vero|what|where|when|how|why|which|who|is|are|can|could|do|does|should|tell me)\b/.test(t)) return c('domanda');
  if (t.split(' ').length <= 3) return c('vago');
  return c('sconosciuto');
}

/** La frase in Cerca è un tipo chiaro (si apre la ricerca senza assistente)? */
export function tipoChiaro(frase: string): boolean {
  const k = classifica(frase);
  return k.intento === 'ricerca' && !k.correzione;
}
