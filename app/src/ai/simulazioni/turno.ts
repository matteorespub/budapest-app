// Claude simulato per il turno comune: classificatore locale + modelli di risposta per tipo,
// che riprendono la frase dell'utente e i dati veri del contesto (tappe, parco, meteo, avviso).
// Per ciò che non capisce risponde "non_capito" o "domanda": mai una risposta a caso.

import { registraSimulazione, fontiSimulate } from '../simulato';
import { classifica, norma, type Classe } from '../classifica';
import type { ContestoTurno, Turno, TappaContesto, Coppia, Assistente } from '../turno';
import type { Operazione } from '../../motore/operazioni';

const vuoto = (testo: string): Turno => ({ tipo: 'risposta', testo, fonti: [], opzioni: [], operazioni: [], ricerca: null, criterio: null, esempi: [], scelta: null });
const op = (o: Partial<Operazione> & { op: Operazione['op'] }): Operazione => ({ voce_id: null, luogo_id: null, testo: null, data: null, minuti: null, ora: null, ...o });
const GIORNI_IT = ['domenica', 'lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato'];
const GIORNI_EN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const breveData = (d: string, en: boolean) => { const g = new Date(d + 'T12:00:00Z').getUTCDay(); return `${en ? GIORNI_EN[g] : GIORNI_IT[g].replace(/i$/, 'ì')} ${Number(d.slice(8))}`; };

/** La tappa nominata nella frase (anche solo con una parola del nome), oppure il tipo ("il museo"). */
function tappaNominata(t: string, tappe: TappaContesto[]): TappaContesto | undefined {
  const parole = (s: string) => norma(s).split(/[^a-z0-9]+/).filter((p) => p.length >= 4 && !['della', 'delle', 'degli', 'dello', 'piazza', 'ponte'].includes(p));
  return tappe.find((x) => parole(x.nome).some((p) => t.includes(p)))
    ?? tappe.find((x) => x.tipo && (t.includes(norma(x.tipo)) || (x.tipo === 'museo' && /museum/.test(t)) || (x.tipo === 'chiesa' && /church|basilic/.test(t)) || (x.tipo === 'terme' && /term|bath|spa/.test(t))));
}
function giornoNominato(t: string, c: ContestoTurno): string | undefined {
  const gs = c.giorni ?? [];
  if (/domani|tomorrow/.test(t) && c.data) return gs.find((d) => d > c.data!);
  const i = GIORNI_IT.findIndex((g) => t.includes(g)), j = GIORNI_EN.findIndex((g) => t.includes(g));
  const k = i >= 0 ? i : j;
  if (k >= 0) return gs.find((d) => new Date(d + 'T12:00:00Z').getUTCDay() === k);
  return undefined;
}

const VAGHE: Record<Assistente, [string[], string[]]> = {
  guida: [['Una pausa qui vicino', 'Saltiamo la prossima tappa', 'Quanto manca alla prossima?', 'Raccontami questo posto'], ['A break nearby', 'Skip the next stop', 'How long until the next stop?', 'Tell me about this place']],
  consulente: [['Togli una tappa', 'Più tempo libero', 'Sposta qualcosa al chiuso', 'Aggiungi un luogo del parco'], ['Remove a stop', 'More free time', 'Move something indoors', 'Add a place from the list']],
  cercatore: [['Mangiare qui vicino', 'Un caffè con dolci', 'Bere qualcosa stasera', 'Una farmacia'], ['Food nearby', 'Coffee and cake', 'A drink tonight', 'A pharmacy']],
  sentinella: [['Perché succede?', 'Cosa mi consigli?', 'Decido dopo'], ['Why is this happening?', 'What do you suggest?', 'I\'ll decide later']],
};
const ESEMPI: Record<Assistente, [string[], string[]]> = {
  guida: [['Quanto manca alla prossima tappa?', 'Il museo è chiuso, cosa facciamo?'], ['How long until the next stop?', 'The museum is closed, what now?']],
  consulente: [['Sposta le terme a venerdì', 'Togli il museo e lascia tempo libero'], ['Move the baths to Friday', 'Remove the museum and leave free time']],
  cercatore: [['Un posto economico per mangiare', 'Dove si beve un buon vino qui vicino?'], ['A cheap place to eat', 'Where can we get good wine nearby?']],
  sentinella: [['Perché devo cambiare?', 'Va bene la prima proposta?'], ['Why should I change?', 'Is the first option fine?']],
};

export function rispondiSimulato(c: ContestoTurno, frase: string, memoria: Coppia[] = []): Turno {
  const r = rispondi(c, frase, memoria);
  // una domanda ha sempre almeno due risposte toccabili
  if (r.tipo === 'domanda' && r.opzioni.length < 2) r.opzioni = [...r.opzioni, classifica(frase).lingua === 'en' ? 'Leave it as it is' : 'Lascia così', classifica(frase).lingua === 'en' ? 'Something else' : 'Altro'].slice(0, 3);
  return r;
}

function rispondi(c: ContestoTurno, frase: string, memoria: Coppia[]): Turno {
  let k: Classe = classifica(frase);
  // una risposta a una domanda precedente ("Saltiamo la prossima tappa") passa da qui come frase nuova; "sì"/"yes" riprende l'ultima
  if (/^(si|yes|ok|va bene|certo|sure)[.!]?$/.test(norma(frase)) && memoria.length) k = classifica(memoria.at(-1)!.q);
  // risposta breve a una domanda dell'assistente ("Quale tappa togliamo?" → "Isola Margherita"): vale con la richiesta di prima
  else if (memoria.at(-1)?.tipo === 'domanda' && ['vago', 'sconosciuto'].includes(k.intento)) { const k2 = classifica(`${memoria.at(-1)!.q} ${frase}`); if (!['vago', 'sconosciuto', 'senza_senso'].includes(k2.intento)) k = k2; }
  const en = k.lingua === 'en';
  const L = (it: string, eng: string) => (en ? eng : it);
  const a = c.assistente, t = k.testo;
  const tappe = c.tappe ?? [];
  const parco = (c.parco ?? []).filter((l) => !l.nelPiano);
  const prossima = tappe.find((x) => !c.ora || (x.ora ?? '') >= c.ora) ?? tappe[0];
  const bersaglio = tappaNominata(t, tappe) ?? (c.qui ? tappe.find((x) => x.id === c.qui!.id || x.nome === c.qui!.nome) : undefined);
  const chiediQuale = (verbo: string, verboEn: string): Turno => tappe.length >= 2
    ? { ...vuoto(L(`Quale tappa ${verbo}?`, `Which stop should I ${verboEn}?`)), tipo: 'domanda', opzioni: tappe.filter((x) => !x.fissa).slice(0, 4).map((x) => x.nome).concat(tappe.filter((x) => !x.fissa).length < 2 ? [L('Nessuna', 'None')] : []) }
    : vuoto(L('Oggi non ci sono tappe da cambiare.', 'There are no stops to change today.'));

  if (k.intento === 'senza_senso') return { ...vuoto(L('Non ho capito la frase. Potete riformularla? Per esempio:', 'I didn\'t understand that. Could you rephrase? For example:')), tipo: 'non_capito', esempi: ESEMPI[a][en ? 1 : 0] };
  if (k.intento === 'vago' || k.intento === 'sconosciuto') {
    const [it, eng] = VAGHE[a];
    return { ...vuoto(k.intento === 'vago' ? L('Nessun problema. Cosa vi serve di più adesso?', 'No problem. What would help most right now?') : L(`Non sono sicuro di cosa intendete con «${frase.slice(0, 60)}». Intendete una di queste?`, `I'm not sure what you mean by "${frase.slice(0, 60)}". Do you mean one of these?`)), tipo: 'domanda', opzioni: (en ? eng : it).slice(0, 3) };
  }
  if (a === 'sentinella' && c.evento) {
    const pr = c.evento.proposte[0];
    if (/perche|why|come mai|non (mi )?e chiaro|spiega/.test(t)) return vuoto(L(`${c.evento.testo} Tocca: ${c.evento.tappe.join(', ') || 'nessuna tappa'}. Per questo vi propongo di cambiare.`, `${c.evento.testo} It affects: ${c.evento.tappe.join(', ') || 'no stops'}. That's why I suggest a change.`));
    if (pr && /consigli|meglio|suggest|recommend|prima|first|quale/.test(t)) return { ...vuoto(L(`Vi consiglio «${pr.titolo}»: è il cambio più piccolo. Vedete prima cosa cambia.`, `I'd go with "${pr.titolo}": it's the smallest change. Check what changes first.`)), scelta: pr.id };
  }
  switch (k.intento) {
    case 'criterio': {
      const crit = frase.replace(/^(no[,.]?\s*)?(intendevo|i meant)\s+/i, '').trim().replace(/[.!]+$/, '');
      return { ...vuoto(L(`Ho annotato: «${crit}». Lo terrò presente nelle prossime proposte.`, `Noted: "${crit}". I'll keep it in mind.`)), tipo: 'criterio', criterio: (crit[0]?.toUpperCase() ?? '') + crit.slice(1, 100) };
    }
    case 'terme': {
      const nelPiano = tappe.find((x) => x.tipo === 'terme');
      if (nelPiano) return vuoto(L(`${nelPiano.nome} è già nel piano${nelPiano.data ? ` ${breveData(nelPiano.data, en)}` : ''}${nelPiano.ora ? ` alle ${nelPiano.ora}` : ''}${nelPiano.chiude ? `; chiude alle ${nelPiano.chiude}` : ''}. Portate costume, ciabatte e asciugamano (o noleggiatelo all'ingresso).`, `${nelPiano.nome} is already in the plan${nelPiano.ora ? ` at ${nelPiano.ora}` : ''}. Bring a swimsuit, flip-flops and a towel (or rent one there).`));
      const l = parco.find((x) => x.tipo === 'terme');
      if (l && (a === 'guida' || a === 'consulente')) return { ...vuoto(L(`Intendete le terme: ${l.nome} è nel vostro parco${l.minuti !== undefined ? `, a ${l.minuti} min` : ''}. La aggiungo ${c.data ? `a ${breveData(c.data, false)}` : ''}? Vedete prima cosa cambia.`, `You mean the baths: ${l.nome} is on your list. Shall I add it? You'll see what changes first.`)), tipo: 'proposta', operazioni: [op({ op: 'aggiungi', luogo_id: l.id, data: c.data ?? null, minuti: 120 })] };
      return { ...vuoto(L('Intendete le terme. Vi apro una ricerca: orari e prezzi sono da verificare sul sito.', 'You mean the thermal baths. I\'ll look them up: hours and prices to be checked on the official site.')), tipo: 'ricerca', ricerca: { tipo: 'info', testo: 'terme' } };
    }
    case 'sostituisci': {
      // la tappa nominata; altrimenti, nel giorno, quella attuale o la prossima che non ha un orario fisso
      const x = tappaNominata(t, tappe) ?? (a === 'guida' ? [bersaglio, ...tappe.filter((y) => !c.ora || (y.ora ?? '') >= c.ora)].find((y) => y && !y.fissa) : undefined);
      if (!x) return chiediQuale('sostituisco', 'replace');
      if (x.fissa) return vuoto(L(`${x.nome} ha un orario fisso: prima di cambiarlo controllate la prenotazione.`, `${x.nome} has a fixed time: check your booking before changing it.`));
      const alt = [...parco].sort((p, q) => Number(q.alChiuso) - Number(p.alChiuso) || (p.minuti ?? 99) - (q.minuti ?? 99))[0];
      if (!alt) return { ...vuoto(L(`Nel parco non ho un'alternativa a ${x.nome}. Cerco qualcosa qui vicino?`, `I have no alternative to ${x.nome} in your list. Shall I search nearby?`)), tipo: 'domanda', opzioni: [L('Sì, cerca qui vicino', 'Yes, search nearby'), L('Togli la tappa', 'Remove the stop'), L('Lascia così', 'Leave it')] };
      return { ...vuoto(L(`Se ${x.nome} è chiuso, al suo posto c'è ${alt.nome}${alt.alChiuso ? ', al chiuso' : ''}${alt.minuti !== undefined ? `, a ${alt.minuti} min` : ''}. Gli orari sono da verificare. Vedete cosa cambia.`, `If ${x.nome} is closed, you could go to ${alt.nome}${alt.minuti !== undefined ? ` (${alt.minuti} min away)` : ''} instead. Opening hours to be checked.`)), tipo: 'proposta', operazioni: [op({ op: 'sostituisci', voce_id: x.id, luogo_id: alt.id })] };
    }
    case 'togli': {
      const x = bersaglio ?? (a === 'guida' && /prossim|next/.test(t) ? prossima : undefined);
      if (!x) return chiediQuale('togliamo', 'remove');
      if (x.fissa) return vuoto(L(`${x.nome} ha un orario fisso${x.ora ? ` alle ${x.ora}` : ''}: non lo tolgo io. Se va disdetto, fatelo dalla prenotazione.`, `${x.nome} is booked${x.ora ? ` at ${x.ora}` : ''}: I won't remove it myself.`));
      return { ...vuoto(L(`Tolgo ${x.nome}: resta nel parco e il tempo si libera. Vedete prima cosa cambia.`, `I'll remove ${x.nome}: it stays on your list. Check what changes first.`)), tipo: 'proposta', operazioni: [op({ op: 'togli', voce_id: x.id })] };
    }
    case 'sposta': {
      const piove = /piov|pioggia|rain/.test(t);
      const x = bersaglio ?? (piove ? tappe.find((y) => y.alChiuso === false && !y.fissa && (!c.data || y.data === c.data || !y.data)) : undefined);
      if (!x) return chiediQuale('spostiamo', 'move');
      const d = giornoNominato(t, c) ?? (c.giorni ?? []).find((g) => g !== (x.data ?? c.data) && g > (c.giorni?.[0] ?? '') && g < (c.giorni?.at(-1) ?? ''));
      if (!d) return { ...vuoto(L(`In quale giorno spostiamo ${x.nome}?`, `Which day should ${x.nome} go to?`)), tipo: 'domanda', opzioni: (c.giorni ?? []).slice(1, -1).slice(0, 4).map((g) => breveData(g, en)) };
      if (x.fissa) return vuoto(L(`${x.nome} ha un orario fisso: non lo sposto.`, `${x.nome} has a fixed time: I won't move it.`));
      return { ...vuoto(L(`Sposto ${x.nome} a ${breveData(d, false)}${piove ? ', così sotto la pioggia restate al chiuso' : ''}. Vedete cosa cambia nei due giorni.`, `I'll move ${x.nome} to ${breveData(d, true)}. Check what changes on both days.`)), tipo: 'proposta', operazioni: [op({ op: 'sposta', voce_id: x.id, data: d })] };
    }
    case 'durata': {
      const x = bersaglio ?? (c.qui ? tappe.find((y) => y.nome === c.qui!.nome) : undefined) ?? prossima;
      if (!x) return chiediQuale('allunghiamo', 'extend');
      const m = Number(t.match(/(\d+)\s*(min|minuti|minutes)/)?.[1] ?? (/ora|hour/.test(t) && !/mezz|half/.test(t) ? 60 : 30));
      const dur = x.ora && x.fine ? (Number(x.fine.slice(0, 2)) * 60 + Number(x.fine.slice(3))) - (Number(x.ora.slice(0, 2)) * 60 + Number(x.ora.slice(3))) : 60;
      const nuova = Math.max(10, Math.min(600, dur + (k.segno ?? 1) * m));
      return { ...vuoto(L(`${k.segno === -1 ? 'Accorcio' : 'Allungo'} ${x.nome} di ${m} minuti. Vedete cosa cambia nel resto della giornata.`, `I'll make ${x.nome} ${m} minutes ${k.segno === -1 ? 'shorter' : 'longer'}. Check what changes.`)), tipo: 'proposta', operazioni: [op({ op: 'durata', voce_id: x.id, minuti: nuova })] };
    }
    case 'aggiungi': {
      const l = parco.find((y) => norma(y.nome).split(' ').some((p) => p.length >= 4 && t.includes(p))) ?? parco.find((y) => t.includes(norma(y.tipo)));
      if (!l) return parco.length ? { ...vuoto(L('Cosa aggiungo? Dal vostro parco:', 'What should I add? From your list:')), tipo: 'domanda', opzioni: parco.slice(0, 3).map((y) => `${L('Aggiungi', 'Add')} ${y.nome}`) } : { ...vuoto(L('Nel parco non ci sono altri luoghi: cerchiamo qualcosa?', 'There are no other places on your list: shall we search?')), tipo: 'ricerca', ricerca: { tipo: 'info', testo: frase } };
      const d = giornoNominato(t, c) ?? c.data ?? c.giorni?.[1] ?? null;
      return { ...vuoto(L(`Aggiungo ${l.nome}${d ? ` a ${breveData(d, false)}` : ''}. Vedete prima cosa cambia.`, `I'll add ${l.nome}${d ? ` on ${breveData(d, true)}` : ''}. Check what changes first.`)), tipo: 'proposta', operazioni: [op({ op: 'aggiungi', luogo_id: l.id, data: d })] };
    }
    case 'stanchi': {
      const x = tappe.find((y) => !y.fissa && (!c.ora || (y.ora ?? '') > c.ora));
      const fissa = tappe.find((y) => y.fissa && (!c.ora || (y.ora ?? '') > c.ora));
      if (x) return { ...vuoto(L(`Capito, siete stanchi. Propongo di saltare ${x.nome}${fissa ? ` e tenere ${fissa.nome} alle ${fissa.ora}, che ha un orario fisso` : ''}. Vedete cosa cambia.`, `Got it, you're tired. I suggest skipping ${x.nome}${fissa ? ` and keeping ${fissa.nome} at ${fissa.ora} (booked)` : ''}.`)), tipo: 'proposta', operazioni: [op({ op: 'togli', voce_id: x.id })] };
      if (fissa) return { ...vuoto(L(`${fissa.nome} alle ${fissa.ora} ha un orario fisso: conviene tenerlo. Fino ad allora vi cerco un caffè per sedervi.`, `${fissa.nome} at ${fissa.ora} is booked: better keep it. Until then, a café to sit down?`)), tipo: 'ricerca', ricerca: { tipo: 'caffe', testo: 'tranquillo, per sedersi' } };
      return vuoto(L('Per oggi le tappe sono finite: potete rientrare con calma.', 'You\'re done for today: head back whenever you like.'));
    }
    case 'ricerca': {
      const cat = k.categoria!;
      const cosa = { mangiare: L('dove mangiare', 'places to eat'), caffe: L('un caffè', 'a café'), bere: L('dove bere qualcosa', 'a place for a drink'), servizi: L('il servizio più vicino', 'the nearest one') }[cat];
      if (a === 'cercatore' && c.ricerca?.risultati.length && cat !== 'servizi' && /econom|cheap|vicin|close|tranquill|quiet/.test(t)) return { ...vuoto(L(`Rifaccio la ricerca: ${frase}.`, `Searching again: ${frase}.`)), tipo: 'ricerca', ricerca: { tipo: cat, testo: frase } };
      return { ...vuoto(L(`Vi apro Cerca: ${cosa}${c.qui ? ` vicino a ${c.qui.nome}` : ' qui vicino'}, con «${frase.slice(0, 50)}» nei criteri.`, `Opening Search: ${cosa} nearby, with "${frase.slice(0, 50)}" as criteria.`)), tipo: 'ricerca', ricerca: { tipo: cat, testo: frase } };
    }
    case 'domanda': {
      if (/quanto manca|a che ora|che ora|prossima|when|what time|next stop|how long until/.test(t)) return vuoto(prossima ? L(`La prossima tappa è ${prossima.nome}${prossima.ora ? ` alle ${prossima.ora}` : ''}.${prossima.fissa ? ' Ha un orario fisso: arrivate un quarto d\'ora prima.' : ''}`, `Next is ${prossima.nome}${prossima.ora ? ` at ${prossima.ora}` : ''}.${prossima.fissa ? ' It\'s booked: arrive 15 minutes early.' : ''}`) : L('Per oggi le tappe sono finite.', 'No more stops today.'));
      if (/piov|meteo|tempo fa|freddo|ombrell|rain|weather|cold/.test(t)) return vuoto(c.meteo?.length ? L(`Meteo: ${c.meteo.join('; ')}. Se piove, meglio le tappe al chiuso e i mezzi per i tratti lunghi.`, `Weather: ${c.meteo.join('; ')}. If it rains, prefer indoor stops and public transport.`) : L('Non ho il meteo aggiornato: è da verificare quando torna la rete.', 'I don\'t have an updated forecast: to be checked.'));
      const x = tappaNominata(t, tappe) ?? (/raccont|storia|curios|tell me about|questo posto|this place/.test(t) && c.qui ? tappe.find((y) => y.id === c.qui!.id) ?? { id: c.qui.id, nome: c.qui.nome } : undefined);
      if (x && /apert|chiud|orari|open|close|hours/.test(t)) return vuoto(x.chiude ? L(`${x.nome} oggi chiude alle ${x.chiude}, secondo gli orari che ho.`, `${x.nome} closes at ${x.chiude} today, according to my data.`) : L(`Gli orari di ${x.nome} non li ho: sono da verificare sul sito.`, `I don't have opening hours for ${x.nome}: to be checked.`));
      if (x && a === 'guida') return { ...vuoto(L(`Su ${x.nome}: è una tappa del vostro piano${x.ora ? ` alle ${x.ora}` : ''}. Per le curiosità aprite il racconto della Guida.`, `${x.nome} is on your plan${x.ora ? ` at ${x.ora}` : ''}. Open the Guide's story for more.`)), fonti: fontiSimulate(x.nome) };
      if (/mancia|tip\b|tipping/.test(t)) return { ...vuoto(L('Al ristorante si lascia di solito il 10-15% se il servizio non è già nel conto (cercate «szervízdíj»).', 'Tipping is usually 10-15% unless service is already on the bill (look for "szervízdíj").')), fonti: fontiSimulate('Mance') };
      if (/euro|fiorin|forint|pagare|pay|carta|card/.test(t)) return { ...vuoto(L('Quasi ovunque si paga con la carta. Gli euro li prendono in pochi posti e con un cambio sfavorevole: meglio fiorini o carta.', 'Cards work almost everywhere. Euros are accepted in few places at a poor rate.')), fonti: fontiSimulate('Pagamenti') };
      return vuoto(L(`Su «${frase.slice(0, 60)}» non ho dati sicuri nel piano: è da verificare. Se volete, ve lo cerco sul web con la fonte.`, `I don't have reliable data on "${frase.slice(0, 60)}": to be checked. I can look it up with a source.`));
    }
  }
  return vuoto(L('Non sono sicuro di aver capito.', 'I\'m not sure I understood.'));
}

registraSimulazione('turno', (r) => {
  const d = r.dati as { contesto: ContestoTurno; testo: string; memoria?: Coppia[] };
  return rispondiSimulato(d.contesto, d.testo, d.memoria);
});
