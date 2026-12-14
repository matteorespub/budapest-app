// Risposte simulate della Guida: racconti dei luoghi più noti e risposte pratiche legate al momento.
// Usano i dati ricevuti (dove siete, cosa viene dopo), come farebbe Claude, con regole semplici.

import { registraSimulazione, fontiSimulate } from '../simulato';
import type { Momento } from '../guida';

const RACCONTI: [RegExp, [string, string][]][] = [
  [/parlament/i, [['Lo stesso numero, due volte', 'La cupola è alta 96 metri, come la Basilica di Santo Stefano: nessun edificio di Budapest deve superarli. Il 96 ricorda l\'896, anno in cui la tradizione colloca l\'arrivo degli ungari.'], ['La Sacra Corona', 'Sotto la cupola è custodita la corona di Santo Stefano, simbolo dello Stato ungherese. Durante la visita la vedrete sorvegliata dalla guardia d\'onore.'], ['Un cantiere lungo', 'Progettato da Imre Steindl, fu completato nei primi anni del Novecento. È l\'edificio più grande dell\'Ungheria.']]],
  [/basilica/i, [['La mano del santo', 'Nella cappella a sinistra dell\'altare è conservata la mano destra di Santo Stefano, il primo re d\'Ungheria.'], ['La cupola crollata', 'Durante la costruzione, nell\'Ottocento, la cupola crollò e i lavori ripresero quasi da capo. Oggi dalla terrazza panoramica si vede tutta Pest.']]],
  [/opera/i, [['Un architetto, molti edifici', 'Il teatro è opera di Miklós Ybl, lo stesso architetto di parti del Castello di Buda.'], ['Un direttore famoso', 'Gustav Mahler ne fu direttore per qualche anno alla fine dell\'Ottocento.']]],
  [/crociera|danubio|catene|vigad/i, [['Il primo ponte', 'Il Ponte delle Catene è stato il primo ponte stabile tra Buda e Pest, a metà Ottocento. Prima si attraversava su ponti di barche o sul ghiaccio.'], ['Le luci', 'Di sera Parlamento, Castello e ponti sono illuminati: il tratto più bello è tra il Ponte delle Catene e il Parlamento.']]],
  [/bastion/i, [['Non è una fortezza', 'Fu costruito tra il 1895 e il 1902 come terrazza panoramica: le sette torri ricordano le sette tribù magiare.'], ['Il nome', 'Prende il nome dalla corporazione dei pescatori che nel Medioevo difendeva questo tratto di mura.']]],
  [/sinagog/i, [['La più grande d\'Europa', 'Può accogliere circa tremila persone. Lo stile moresco ricorda le sinagoghe spagnole.'], ['Il giardino della memoria', 'Nel cortile il salice di metallo porta sulle foglie i nomi delle vittime della Shoah.']]],
  [/mercato centrale|vásárcsarnok/i, [['Un tetto famoso', 'Il tetto di maioliche colorate viene dalla manifattura Zsolnay di Pécs, come quello della Chiesa di Mattia.'], ['Cosa assaggiare', 'Al piano di sopra si mangia il lángos, pane fritto con panna acida e formaggio.']]],
];

registraSimulazione('guida.racconto', (r) => {
  const d = r.dati as { nome: string; nota?: string };
  const f = RACCONTI.find(([re]) => re.test(d.nome))?.[1];
  const fatti = f ? f.map(([titolo, testo]) => ({ titolo, testo })) : [
    { titolo: 'Cosa guardare', testo: d.nota ?? `Non ho notizie sicure su ${d.nome}: ve lo dico invece di inventare. Chiedete alla cassa se c'è un foglio con la storia del posto.` },
  ];
  return { fatti, fonti: fontiSimulate(d.nome) };
});

registraSimulazione('guida.chiedi', (r) => {
  const { domanda, momento: m } = r.dati as { domanda: string; momento: Momento };
  const t = domanda.toLowerCase();
  const qui = m.qui, nx = m.prossima;
  if (/bagn|toilet|wc/.test(t)) return { risposta: qui ? `Al ${qui.nome} i servizi sono vicino all'ingresso o alla cassa. Altrimenti i caffè qui intorno: basta una consumazione.` : 'Il più comodo è in un caffè o in un centro commerciale della zona: con Cerca ve lo mostro sulla mappa.', azione: null, luogo_id: null, bottone: null };
  if (/stanc|riposa|pausa|basta|salt/.test(t)) {
    if (nx && !nx.fissa) return { risposta: `Possiamo saltare ${nx.nome}: guadagnate tempo per riposare. Prima vi mostro cosa cambia nel resto della giornata.`, azione: 'salta', luogo_id: nx.id, bottone: 'Vedi cosa cambia' };
    if (nx?.fissa) return { risposta: `${nx.nome} alle ${nx.ora} ha un orario fisso: conviene tenerlo. Fino ad allora potete sedervi in un caffè qui vicino.`, azione: 'cerca', luogo_id: null, bottone: 'Cerca un caffè' };
    return { risposta: 'Per oggi le tappe sono finite: potete rientrare con calma.', azione: null, luogo_id: null, bottone: null };
  }
  if (/cosa|storia|curios|raccont|chi l/.test(t) && (qui || nx)) { const l = qui ?? nx!; return { risposta: `Vi racconto ${l.nome} in tre curiosità, da leggere in un minuto.`, azione: 'racconto', luogo_id: l.id, bottone: 'Leggi il racconto' }; }
  if (/quanto manca|arriv|quando|che ora/.test(t)) return { risposta: nx ? `La prossima tappa è ${nx.nome} alle ${nx.ora}.${nx.fissa ? ' Ha un orario fisso: arrivate un quarto d\'ora prima.' : ''}` : 'Per oggi le tappe sono finite.', azione: null, luogo_id: null, bottone: null };
  if (/mangi|fame|pranzo|cena|caff|bere/.test(t)) return { risposta: 'Vi apro Cerca con i criteri pronti: vicino, aperto adesso, cucina ungherese.', azione: 'cerca', luogo_id: null, bottone: 'Apri Cerca' };
  if (/piov|ombrell|meteo|freddo/.test(t)) return { risposta: m.meteo ? `Oggi: ${m.meteo}. Se piove, le tappe al chiuso vanno benissimo; i tratti lunghi a piedi conviene farli con i mezzi.` : 'Non ho il meteo aggiornato: lo riprovo quando torna la rete.', azione: null, luogo_id: null, bottone: null };
  if (/rest|ancora|di più|piace/.test(t) && qui) return { risposta: `Se vi piace, restate di più al ${qui.nome}: vi mostro prima cosa cambia nel resto della giornata.`, azione: 'resta', luogo_id: qui.id, bottone: 'Restiamo di più' };
  return { risposta: `Siete nel momento "${m.stato}".${nx ? ` Dopo c'è ${nx.nome} alle ${nx.ora}.` : ''} Chiedetemi pure: dove andare, cosa vedere qui, quanto manca, se saltare qualcosa.`, azione: null, luogo_id: null, bottone: null };
});
