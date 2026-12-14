// Risposte simulate della Sentinella: proposte verosimili costruite sui dati ricevuti (il giorno toccato, gli altri
// giorni con il loro meteo, i luoghi del parco), come farebbe Claude, con regole semplici.
import { registraSimulazione } from '../simulato';
import type { Quadro } from '../sentinella';
import { distanzaKm } from '../../motore/mappe';
import { nomeGiorno } from '../../motore/sentinella';

type V = Quadro['giorni'][number]['voci'][number];
const az = (x: Partial<Record<'tipo' | 'voce' | 'data' | 'dopo' | 'luogo' | 'minuti' | 'verso' | 'scelta', unknown>>) =>
  ({ voce: null, data: null, dopo: null, luogo: null, minuti: null, verso: null, scelta: null, ...x });
const ora = (s: string) => Number(s.slice(0, 2));
/** il posto lasciato libero: il luogo al chiuso ci deve stare, senza spingere il resto della giornata */
const durataDi = (v: V) => { const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); return Math.max(45, m(v.fine) - m(v.ora)); };

registraSimulazione('sentinella.proposte', (r) => {
  const q = r.dati as Quadro;
  const a = q.avviso;
  const g = q.giorni.find((x) => x.data === a.data);
  const v: V | undefined = g?.voci.find((x) => a.tocca.includes(x.id));
  const premessa = q.testo ? `Avete scritto «${q.testo}»: ne tengo conto. ` : '';

  if (a.tipo === 'mezzi' || a.tipo === 'trasferimento') {
    const verso = a.verso ?? 'ritorno';
    return {
      ragionamento: `${premessa}Cambia solo il modo di arrivare in aeroporto, non le tappe. Il 100E fa una strada più lunga finché dura la deviazione: contate un quarto d'ora in più. Il taxi costa di più ma non dipende dalla deviazione.`,
      proposte: [
        { titolo: 'Uscite 20 minuti prima', descrizione: 'Stesso bus 100E, dalla fermata provvisoria', consiglio: true, pro: ['Stesso costo', 'Margine per il volo invariato'], contro: ['Venti minuti in meno all\'alloggio'], azioni: [], esito: 'Ricordato: uscite 20 minuti prima per il 100E' },
        { titolo: 'Taxi invece del bus', descrizione: 'Circa 11.000 Ft (27 €), 30 minuti', consiglio: false, pro: ['Più comodo con le valigie', 'Non dipende dalla deviazione'], contro: ['Costa circa 23 € in più'], azioni: [az({ tipo: 'trasferimento', verso, scelta: 'taxi' })], esito: 'Trasferimento cambiato: taxi' },
      ],
    };
  }
  if (!g || !v) {
    return { ragionamento: `${premessa}Non trovo nel piano la tappa toccata: forse è già cambiato. Il piano resta com'è.`, proposte: [
      { titolo: 'Lascia così', descrizione: 'Il piano non cambia', consiglio: true, pro: ['Nessun cambio'], contro: [], azioni: [], esito: 'Lasciato com\'era' },
      { titolo: 'Ci penso dopo', descrizione: 'L\'avviso resta tra quelli da decidere', consiglio: false, pro: ['Decidete con calma'], contro: [], azioni: [], esito: 'Resta tra le decisioni' }] };
  }
  const prima = g.voci[g.voci.indexOf(v) - 1];
  // un altro giorno senza pioggia, non quello d'arrivo o di partenza, con meno tappe
  const altri = q.giorni.filter((x) => x.data !== g.data && x.voci.length > 0 && !x.pioggia.some((h) => h >= 9 && h <= 18)).sort((x, y) => x.voci.length - y.voci.length || x.data.localeCompare(y.data));
  const altro = altri[0];
  // un luogo al chiuso del parco, vicino
  const chiusi = q.parco.filter((l) => !l.allAperto).map((l) => ({ l, km: v.lat ? distanzaKm({ lat: v.lat, lng: v.lng! }, l) : 1 })).sort((x, y) => x.km - y.km);
  const dentro = chiusi[0];
  const minPiedi = dentro ? Math.max(3, Math.round(dentro.km * 1.3 / 4.5 * 60)) : 0;

  if (a.tipo === 'meteo') {
    const inizio = g.pioggia.length ? Math.min(...g.pioggia) : 12;
    const proposte = [];
    if (altro) proposte.push({
      titolo: `Scambia ${v.nome} con ${nomeGiorno(altro.data)}`, descrizione: dentro ? `${nomeGiorno(g.data)} al suo posto ${dentro.l.nome}, a ${minPiedi} minuti a piedi` : `${nomeGiorno(altro.data)} è previsto sereno`,
      consiglio: true, pro: [`${v.nome} si fa con il sereno`, ...(dentro ? [`${dentro.l.nome} è al coperto e vicino`] : [])], contro: [`${nomeGiorno(altro.data)} diventa un po' più pieno`],
      azioni: [az({ tipo: 'sposta', voce: v.id, data: altro.data, dopo: null }), ...(dentro ? [az({ tipo: 'aggiungi', luogo: dentro.l.id, data: g.data, dopo: prima?.id ?? null, minuti: Math.min(dentro.l.durata, durataDi(v)) })] : [])],
      esito: `${v.nome} spostato a ${nomeGiorno(altro.data)}${dentro ? `, ${nomeGiorno(g.data)} ${dentro.l.nome}` : ''}`,
    });
    if (inizio >= 12 && g.voci[0]?.id !== v.id) proposte.push({
      titolo: `Anticipa ${v.nome} al mattino`, descrizione: `Prima della pioggia, che arriva verso le ${inizio}`, consiglio: !altro,
      pro: ['Nessun cambio negli altri giorni'], contro: ['Le altre tappe della mattina slittano'], azioni: [az({ tipo: 'sposta', voce: v.id, data: g.data, dopo: null })], esito: `${v.nome} anticipato al mattino`,
    });
    proposte.push({ titolo: 'Lascia così', descrizione: 'Ci pensate domani: vi ricordo l\'ombrello la mattina', consiglio: proposte.length === 0, pro: ['Il piano non cambia'], contro: [`${v.nome} probabilmente sotto la pioggia`], azioni: [], esito: 'Lasciato com\'era. Ricordatevi l\'ombrello' });
    return {
      ragionamento: `${premessa}${v.nome} è all'aperto e la pioggia arriva proprio a quell'ora. Le altre tappe del giorno sono al chiuso e vanno bene comunque.${altro ? ` ${nomeGiorno(altro.data)} invece è previsto sereno e c'è spazio.` : ''}`,
      proposte: proposte.slice(0, 3),
    };
  }
  // chiusura (anticipata, o orari che non tornano)
  const proposte = [];
  if (g.voci[0]?.id !== v.id) proposte.push({ titolo: `Anticipa ${v.nome}`, descrizione: `A inizio giornata, quando è ancora aperto`, consiglio: true, pro: ['Tutto resta nello stesso giorno'], contro: ['Le altre tappe slittano un po\''], azioni: [az({ tipo: 'sposta', voce: v.id, data: g.data, dopo: null })], esito: `${v.nome} anticipato` });
  if (altro) proposte.push({ titolo: `Sposta a ${nomeGiorno(altro.data)}`, descrizione: `${nomeGiorno(altro.data)} avete meno tappe`, consiglio: !proposte.length, pro: [`${nomeGiorno(g.data)} resta un pomeriggio più calmo`], contro: [`${nomeGiorno(altro.data)} diventa più pieno`], azioni: [az({ tipo: 'sposta', voce: v.id, data: altro.data, dopo: altro.voci[altro.voci.length - 1]?.id ?? null })], esito: `${v.nome} spostato a ${nomeGiorno(altro.data)}` });
  proposte.push({ titolo: 'Saltalo', descrizione: 'Torna nel parco delle idee', consiglio: !proposte.length, pro: ['Tempo libero in più'], contro: ['Non lo vedete'], azioni: [az({ tipo: 'togli', voce: v.id })], esito: `${v.nome} tolto dal piano, resta nel parco` });
  return { ragionamento: `${premessa}${v.nome} chiude prima dell'orario previsto per la vostra visita${ora(v.ora) ? ` (alle ${v.ora})` : ''}. Anticipandolo resta tutto nello stesso giorno; in alternativa c'è un giorno più libero.`, proposte: proposte.slice(0, 3) };
});
