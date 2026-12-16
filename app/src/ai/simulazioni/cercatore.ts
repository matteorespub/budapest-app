// Risposte simulate del Cercatore (Cerca, fetta 4): come risponderebbe davvero Claude, usando i dati ricevuti.
// 'cercatore.parere' (perché per voi, posti dal web se il catalogo non basta), 'cercatore.foto' (un menu ungherese),
// 'cercatore.domanda' (mance, euro, Basilica, abbonamento, farmacie, acqua).

import { registraSimulazione, fontiSimulate } from '../simulato';
import { SOLO_WEB_POSTI } from '../../servizi/posti-simulati';
import type { Criteri, Risultato, TipoCerca, Momento } from '../../motore/cerca';
import { cucinaDa } from '../../motore/cerca';
import type { Parere } from '../cercatore';

const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
// "dell'Opera", "della Basilica", "del Parlamento"
const di = (n: string) => (/^[AEIOU]/i.test(n) ? `dell'${n}` : /^(Basilica|Crociera|Chiesa|Grande|Sinagoga|Casa)/.test(n) ? `della ${n}` : /^(Parlamento|Mercato|Museo|Castello|Bastione|Teatro)/.test(n) ? `del ${n}` : `di ${n}`);
const ft = (n: number) => n.toLocaleString('it-IT') + ' Ft';

function perche(x: Risultato, cat: TipoCerca, c: Criteri, m: Momento): string {
  const p0 = x.piatti?.[0];
  const pro = x.pro?.[0];
  if (cat === 'servizi') return `${x.min} minuti ${x.modo === 'mezzi' ? 'coi mezzi' : 'a piedi'}${x.chiude !== undefined ? `, aperto fino alle ${hm(x.chiude)}` : ''}.${x.nota ? ' ' + x.nota : ''}`;
  if (c.noTur && x.turistico) return `Zona turistica: lo tengo in fondo, come mi avete chiesto. ${x.contro?.[0] ?? ''}`.trim();
  const parti: string[] = [];
  if (cat === 'mangiare' && /gulyás|gulasch/i.test(p0?.[0] ?? '') && !x.turistico) parti.push(`il gulasch qui costa ${ft(p0![1])} ed è quello di casa`);
  else if (pro) parti.push(pro.charAt(0).toLowerCase() + pro.slice(1));
  if (x.modo === 'mezzi') parti.push(`ci arrivate in ${x.min} minuti con il tram, a piedi sarebbero ${x.piedi}`);
  if (cat === 'mangiare' && x.aTavola !== undefined && m.dopo) parti.push(x.aTavola >= 45 ? `ci state comodi prima ${di(m.dopo.nome)}` : `tempi stretti: ${x.aTavola} minuti a tavola prima ${di(m.dopo.nome)}`);
  if (c.sorpresa && !x.tag.includes('ung')) parti.push('non è la solita cucina ungherese: vale la deviazione');
  if (x.orariIgnoti) parti.push('gli orari non li ho trovati sicuri, meglio chiamare');
  const t = parti.join('; ') || 'buone recensioni recenti';
  return t.charAt(0).toUpperCase() + t.slice(1) + '.';
}

registraSimulazione('cercatore.parere', (r) => {
  const d = r.dati as { totale?: number; cat: TipoCerca; criteri: Criteri; risultati: Risultato[]; esclusi: { nome: string; motivo: string }[]; conWeb: boolean; momento: Momento };
  const { cat, criteri: c, risultati, esclusi, momento: m } = d;
  const cucina = cucinaDa(c.testo);
  const nuovi: Parere['nuovi'] = [];
  if (d.conWeb && r.ricercaWeb && risultati.length < 3 && cucina) {
    const q = c.testo.toLowerCase();
    for (const w of SOLO_WEB_POSTI.filter((x) => x.cat === cat && x.chiavi.some((k) => q.includes(k)))) {
      nuovi.push({ nome: w.nome, genere: w.genere, lat: w.lat, lng: w.lng, fascia: w.fascia, ft: w.ft ?? null, piatti: (w.piatti ?? []).map(([nome, f]) => ({ nome, ft: f })),
        perche: `${w.pro?.[0] ?? 'Trovato sul web'}. ${w.contro?.[0] ?? ''}`.trim(), fonte: fontiSimulate(w.nome)[0] });
    }
  }
  const pareri = risultati.map((x) => ({ id: x.id, perche: perche(x, cat, c, m) }));
  const turistici = esclusi.length;
  let intro: string;
  if (nuovi.length) intro = `Nel catalogo dell'app non c'era cucina ${cucina}: l'ho cercata sul web e ho trovato ${nuovi.length} posti. Posizione e orari sono da verificare.`;
  else if (!risultati.length) intro = 'Con questi criteri non resta nessun posto aperto. Provate ad allargare: anche con i mezzi, o un prezzo diverso.';
  else if (c.sorpresa) intro = `Vi propongo ${d.totale ?? risultati.length} posti diversi tra loro, uno per genere: cucine che di solito non si cercano a Budapest, tutte aperte quando arrivate.`;
  else if (cat === 'bere') intro = `Dopo cena, verso le ${hm(m.ora)}: ${d.totale ?? risultati.length} posti aperti${c.arrivo === 'mezzi' ? ', anche un paio raggiungibili col tram' : ''}. ${turistici ? `Ne ho tolti ${turistici}: chiusi o troppo lontani.` : ''}`.trim();
  else if (cat === 'servizi') intro = `Il più vicino è ${risultati[0].nome}, a ${risultati[0].min} minuti.`;
  else intro = `Il mio preferito è ${risultati[0].nome}. ${turistici ? `Ho escluso ${turistici} posti: chiusi all'ora in cui arrivate, troppo lontani o fuori dai criteri.` : ''}`.trim();
  return { intro, pareri, nuovi } satisfies Parere;
});

registraSimulazione('cercatore.foto', (r) => {
  const d = r.dati as { domanda?: string } | undefined;
  if (!/men[ùu]/i.test(d?.domanda ?? '')) return {
    tipo: 'altro', titolo: 'Foto non analizzata in modalità prova',
    spiegazione: 'Questa è una simulazione: non ho identificato la foto. Attiva la guida reale per analizzarla e verificare ciò che si vede.',
    piatti: [], consiglio: null, dubbi: [], fonti: [],
  };
  return ({
  tipo: 'menu', titolo: 'Menu del giorno (Napi menü)',
  spiegazione: 'È il menu di una trattoria ungherese: zuppe (levesek), secondi (főételek) e dolci (desszertek). In fondo c\'è scritto "Felszolgálási díj 12%": il servizio del 12% viene aggiunto al conto, quindi la mancia è già compresa.',
  piatti: [
    { originale: 'Gulyásleves', italiano: 'Zuppa gulasch', descrizione: 'brodo di manzo con paprika, patate e carote: è il gulasch vero, una zuppa', ft: 2490 },
    { originale: 'Halászlé', italiano: 'Zuppa del pescatore', descrizione: 'zuppa di pesce di fiume (carpa) molto piccante, rossa di paprika', ft: 3290 },
    { originale: 'Töltött káposzta', italiano: 'Involtini di cavolo', descrizione: 'foglie di cavolo acido ripiene di carne di maiale e riso, con panna acida', ft: 3590 },
    { originale: 'Paprikás csirke galuskával', italiano: 'Pollo alla paprika con gnocchetti', descrizione: 'pollo in salsa di paprika e panna, con nokedli (piccoli gnocchi)', ft: 3890 },
    { originale: 'Túrós csusza', italiano: 'Pasta con ricotta e pancetta', descrizione: 'tagliatelle con ricotta fresca, panna acida e ciccioli', ft: 2290 },
    { originale: 'Somlói galuska', italiano: 'Dolce Somló', descrizione: 'pan di spagna con crema, noci, cioccolato e panna', ft: 1690 },
  ],
  consiglio: 'Se è la prima volta: Gulyásleves e Somlói galuska. Attenzione all\'Halászlé se non amate il piccante.',
  dubbi: ['Il prezzo del Túrós csusza è scritto a mano: controllatelo sul menu.'],
  fonti: [],
}); });

const RISPOSTE: [RegExp, string, string][] = [
  [/manc/, 'Di solito si lascia il 10-15%. Guardate però il conto: molti ristoranti aggiungono già il servizio ("szervízdíj" o "felszolgálási díj", 10-15%). Se c\'è, non serve altro. Al bar si arrotonda.', 'Mance in Ungheria'],
  [/euro|pagare|carta/, 'Molti posti accettano euro, ma con un cambio sfavorevole e il resto in fiorini. Conviene pagare con la carta in fiorini, e rifiutare la "conversione in euro" quando il POS la propone.', 'Pagare a Budapest'],
  [/stefano|basilica/, 'È dedicata a Santo Stefano, primo re d\'Ungheria, incoronato nell\'anno 1000. Nella cappella a sinistra dell\'altare è conservata la sua mano destra, la "Sacra Destra". La cupola è alta 96 metri, come il Parlamento: nessun edificio di Pest può superarli.', 'Basilica di Santo Stefano'],
  [/abbonament|tram|bigliett|metro|bus/, 'Sì: i pass a tempo (24 o 72 ore) valgono su metro, tram, bus, filobus e sulla funicolare no. Il biglietto singolo va convalidato a ogni cambio. I controlli sono frequenti, soprattutto in metro.', 'Trasporti BKK'],
  [/farmac|domenic|negoz/, 'La domenica molti negozi chiudono per legge; restano aperti i supermercati più grandi e le farmacie di turno. Per la farmacia aperta 24 ore cercate "ügyeletes gyógyszertár".', 'Orari dei negozi'],
  [/acqua|rubinett/, 'Sì, l\'acqua del rubinetto a Budapest è potabile e controllata. Al ristorante potete chiedere "csapvíz" (acqua del rubinetto): spesso è gratis, a volte costa poco.', 'Acqua del rubinetto'],
];
registraSimulazione('cercatore.domanda', (r) => {
  const d = (r.dati ?? {}) as { domanda?: string; citta?: string };
  const frase = String(d.domanda ?? r.testo).trim();
  const q = frase.toLowerCase();
  const citta = d.citta ?? 'Budapest';
  // le risposte registrate parlano dell'Ungheria: valgono solo per Budapest
  const x = citta === 'Budapest' ? RISPOSTE.find(([re]) => re.test(q)) : undefined;
  if (x) return { risposta: x[1], fonti: fontiSimulate(x[2]).slice(0, 1) };
  if (/fredd|gel|congel|neve/.test(q)) return { risposta: `Con questo freddo conviene una pausa al chiuso: un caffè, una pasticceria o un museo vicino a voi. Vi mostro i posti caldi aperti adesso in «Caffè e dolci». Se vi manca qualcosa (guanti, cappello), i grandi magazzini del centro di ${citta} sono aperti fino a sera.`, fonti: [] };
  if (/stanc|riposa|sedere|sedersi|pausa/.test(q)) return { risposta: `Una pausa seduti, al caldo: in «Caffè e dolci» vi mostro i posti a pochi minuti da voi, aperti adesso. Se volete rientrare in alloggio, ditelo alla Guida in Adesso: ricalcola il resto della giornata.`, fonti: [] };
  return { risposta: `«${frase}»: in prova non ho una risposta registrata. Con Claude vero cerco sul web per ${citta} e vi rispondo con la fonte e la data. Se cercate un posto, scegliete un tipo qui sotto: mangiare, caffè, bere o servizi.`, fonti: [] };
});
