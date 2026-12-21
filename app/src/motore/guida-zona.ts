import { distanzaKm } from './mappe';
import type { Luogo, Punto } from './piano';

type TappaGuida = { id: string; nome: string; lat: number; lng: number; minuti: number; cosa: string; tipo?: Luogo['tipo'] };
type Zona = {
  id: string; nome: string; nomi: string[]; centro: Punto; raggio: number; descrizione: string;
  guarda: string; passeggiata: string; fonti: { titolo: string; url: string }[]; tappe: TappaGuida[];
};
const sito = 'https://budapestinfo.hu/en/';
const fonte = (titolo: string, slug: string) => ({ titolo, url: sito + slug });
const tappa = (id: string, nome: string, lat: number, lng: number, minuti: number, cosa: string, tipo: Luogo['tipo'] = 'vista'): TappaGuida =>
  ({ id, nome, lat, lng, minuti, cosa, tipo });

export const ZONE: Zona[] = [
  {
    id: 'castello', nome: 'Quartiere del Castello di Buda', nomi: ['Várnegyed','Castello di Buda','Bastione dei Pescatori','Szentháromság','Dísz tér','Labirinto','Mátyás','Tóth Árpád','Úri utca'],
    centro: { lat:47.50155, lng:19.03230 }, raggio:0.72,
    descrizione: 'Sulla collina di Buda il palazzo reale occupa la parte meridionale; a nord si trova il quartiere civile, con case basse, vie lastricate e la chiesa di Mattia. Dísz tér fa da cerniera fra queste due parti: per conoscere il quartiere non è necessario entrare nel palazzo.',
    guarda: 'Dal Bastione guarda verso il Parlamento, sull’altra riva. Nella stessa piazza osserva il tetto colorato della chiesa di Mattia; per un panorama diverso, spostati sul lato occidentale della collina.',
    passeggiata: 'Da Szentháromság tér attraversa Úri utca verso Dísz tér. Se preferisci un tratto più tranquillo, imbocca la passeggiata Tóth Árpád sul lato ovest.',
    fonti: [fonte('Budapest Info · itinerario del patrimonio di Buda','the-world-heritage-tour-of-buda'),fonte('Budapest Info · passeggiate nel quartiere del Castello','love-above-the-city-romantic-programmes-in-the-buda-castle-district')],
    tappe: [
      tappa('trinita','Szentháromság tér e chiesa di Mattia (esterno)',47.50197,19.03386,10,'Osserva il tetto della chiesa e la colonna della Trinità, poi guarda le arcate del Bastione.','monumento'),
      tappa('bastione','Bastione dei Pescatori (esterno)',47.50269,19.03450,10,'Cerca la vista del Parlamento fra le arcate. Alcune terrazze possono avere condizioni di accesso diverse.'),
      tappa('toth','Passeggiata Tóth Árpád',47.50230,19.02903,15,'Cammina sul lato ovest della collina, con una prospettiva sulle zone residenziali di Buda.','passeggiata'),
      tappa('disz','Dísz tér',47.49905,19.03602,10,'Punto di passaggio fra il palazzo reale e le vie del quartiere civile.','monumento'),
    ],
  },
  {
    id: 'acqua', nome: 'Víziváros e riva di Buda', nomi: ['Víziváros','Batthyány','Clark Ádám','Szilágyi Dezső','Ponte delle Catene Buda'],
    centro: { lat:47.50310, lng:19.03845 }, raggio:0.67,
    descrizione: 'Víziváros è la parte bassa di Buda tra il Danubio e il pendio del Castello. Sei sul lato opposto a Pest: dal fiume si legge meglio la differenza tra la collina fortificata e la città piatta sull’altra riva.',
    guarda: 'Da Batthyány tér la facciata del Parlamento si vede quasi frontalmente, con il Danubio davanti.',
    passeggiata: 'Segui il percorso pedonale alto lungo il Danubio fra Batthyány tér e Clark Ádám tér. Evita il tratto basso vicino all’acqua se l’accesso è chiuso.',
    fonti: [fonte('Budapest Info · patrimonio mondiale a Budapest','world-heritage-sites-in-budapest')],
    tappe: [tappa('batthyany','Batthyány tér',47.50609,19.03898,10,'Fermati sul lato del fiume per vedere il Parlamento di fronte.'),tappa('clark','Clark Ádám tér',47.49802,19.04015,10,'Osserva l’imbocco del Ponte delle Catene e la funicolare della collina del Castello.')],
  },
  {
    id: 'parlamento', nome: 'Lipótváros e Parlamento', nomi: ['Lipótváros','Parlamento','Kossuth','Szabadság','Scarpe sul Danubio','Jászai'],
    centro: { lat:47.50706, lng:19.04915 }, raggio:0.69,
    descrizione: 'È la parte di Pest affacciata sul Danubio attorno al Parlamento. Le piazze ampie e i grandi edifici pubblici danno a questa zona un carattere diverso dalle strade più strette del quartiere ebraico.',
    guarda: 'Dalla piazza Kossuth osserva la cupola e il profilo neogotico del Parlamento; verso il Danubio, il memoriale delle Scarpe ricorda vittime dell’Olocausto uccise sulla riva.',
    passeggiata: 'Parti da Kossuth Lajos tér e dirigiti verso Szabadság tér, oppure resta sul lato alto del lungofiume.',
    fonti: [fonte('Budapest Info · visita del centro di Pest','budapests-inner-city-the-heart-of-the-city'),fonte('Budapest Info · patrimonio ebraico di Budapest','tracing-jewish-heritage-in-budapest')],
    tappe: [tappa('kossuth','Kossuth Lajos tér',47.50696,19.04752,10,'Gira sul lato della piazza per osservare la facciata e la cupola del Parlamento.','monumento'),tappa('liberta','Szabadság tér',47.50387,19.05062,10,'Una pausa nella piazza alberata, tra gli edifici monumentali del quartiere.','passeggiata'),tappa('scarpe','Scarpe sulla riva del Danubio',47.50393,19.04504,10,'Una breve sosta raccolta davanti al memoriale, se l’argine è accessibile.','monumento')],
  },
  {
    id: 'centro', nome: 'Centro di Pest e lungodanubio', nomi: ['Belváros','Vörösmarty','Váci','Vigadó','Danube Corso','Erzsébet tér','Deák Ferenc','Basilica','Szent István tér'],
    centro: { lat:47.49788, lng:19.05085 }, raggio:0.66,
    descrizione: 'Qui le vie commerciali di Pest incontrano le piazze del centro e il Danubio. Le strade pedonali e il lungofiume permettono di passare in poco spazio dalle facciate della città alla vista del Castello.',
    guarda: 'Dal Danube Corso guarda verso la riva di Buda e il palazzo reale; vicino a Szent István tér osserva come la basilica chiude la prospettiva di Zrínyi utca.',
    passeggiata: 'Da Vörösmarty tér passa in Vigadó tér fino al lungodanubio; oppure da Erzsébet tér raggiungi la basilica.',
    fonti: [fonte('Budapest Info · il centro della città','budapests-inner-city-the-heart-of-the-city'),fonte('Budapest Info · passeggiate sul Danubio','romantic-walks-in-budapest-5-places-to-go-to-rekindle-the-fire')],
    tappe: [tappa('basilica','Szent István tér e Basilica (esterno)',47.50083,19.05389,10,'Un colpo d’occhio sulla facciata della basilica, poi la prospettiva verso il fiume.','monumento'),tappa('vigado','Vigadó tér e Danube Corso',47.49492,19.04911,15,'Raggiungi il lungodanubio dal Vigadó e guarda verso il Castello.','passeggiata'),tappa('vorosmarty','Vörösmarty tér',47.49663,19.05039,10,'Piazza pedonale all’estremità di Váci utca, a due passi dal lungofiume.')],
  },
  {
    id: 'ebraico', nome: 'Quartiere ebraico di Pest', nomi: ['Erzsébetváros','Quartiere ebraico','Dohány','Kazinczy','Gozsdu','Király','Dob utca','Rumbach'],
    centro: { lat:47.49795, lng:19.06130 }, raggio:0.85,
    descrizione: 'Lo storico quartiere ebraico si sviluppò intorno a Király utca. Oggi sinagoghe e luoghi della memoria convivono con passaggi interni, cortili, caffè e locali. Vale la pena leggere le facciate e le targhe, non soltanto cercare i ruin pub.',
    guarda: 'Confronta l’esterno della grande sinagoga di Dohány con le strade e i cortili più piccoli attorno a Kazinczy utca.',
    passeggiata: 'Dalla sinagoga di Dohány raggiungi Kazinczy utca e poi il passaggio Gozsdu, se aperto. Puoi fare tutto dall’esterno senza programmare una visita a pagamento.',
    fonti: [fonte('Budapest Info · quartiere ebraico storico','the-historical-jewish-quarter')],
    tappe: [tappa('dohany','Sinagoga di Dohány utca (esterno)',47.49593,19.06063,10,'Osserva le due torri e i motivi della facciata senza contare sull’ingresso.','monumento'),tappa('gozsdu','Gozsdu udvar',47.49839,19.05904,10,'Il passaggio collega cortili e strade del quartiere. Verifica sul posto se è aperto.','passeggiata'),tappa('kazinczy','Kazinczy utca',47.49725,19.06276,10,'Un tratto adatto a guardare le facciate e orientarsi fra la sinagoga, i cortili e i locali.','passeggiata')],
  },
  {
    id: 'parco', nome: 'Városliget e Piazza degli Eroi', nomi: ['Városliget','City Park','Piazza degli Eroi','Hősök','Vajdahunyad','Széchenyi'],
    centro: { lat:47.51619, lng:19.08402 }, raggio:0.97,
    descrizione: 'L’asse di Andrássy út termina a Piazza degli Eroi e da lì si apre Városliget, il parco cittadino. Il contrasto fra la piazza monumentale e i viali del parco è il tratto più riconoscibile della zona.',
    guarda: 'Al centro della piazza c’è il Monumento del Millennio. Più avanti, nel parco, il complesso del Vajdahunyad accosta forme architettoniche di epoche diverse.',
    passeggiata: 'Dalla piazza entra nel parco e cammina verso il lago e l’esterno del Vajdahunyad; se hai pochi minuti, fermati fra la piazza e l’ingresso al parco.',
    fonti: [fonte('Budapest Info · patrimonio mondiale a Budapest','world-heritage-sites-in-budapest'),fonte('Budapest Info · passeggiate e City Park','romantic-walks-in-budapest-5-places-to-go-to-rekindle-the-fire')],
    tappe: [tappa('eroi','Piazza degli Eroi (Hősök tere)',47.51495,19.07795,10,'Guarda il colonnato del monumento al centro della piazza.','monumento'),tappa('vajda','Vajdahunyad (esterno)',47.51502,19.08308,15,'Passeggia verso il lago e il complesso del castello, senza contare sull’ingresso.','passeggiata')],
  },
  {
    id: 'isola', nome: 'Isola Margherita', nomi: ['Margitsziget','Isola Margherita','Margaret Island','Fontana musicale'],
    centro: { lat:47.52718, lng:19.04471 }, raggio:1.13,
    descrizione: 'L’Isola Margherita è un parco nel Danubio fra i ponti Margherita e Árpád. Qui la città si vede dalle due rive ma la passeggiata sull’isola resta lontana dalla trama delle strade.',
    guarda: 'La fontana musicale è verso l’ingresso sud. Non fare affidamento su uno spettacolo o su orari stagionali senza controllare.',
    passeggiata: 'Se arrivi dal ponte Margherita, cammina fino alla fontana e rientra dallo stesso lato per non allungare la pausa.',
    fonti: [fonte('Budapest Info · esplorare l’Isola Margherita','a-green-oasis-in-budapest-exploring-margaret-island')],
    tappe: [tappa('fontana','Fontana musicale dell’Isola Margherita',47.51942,19.04598,10,'Una passeggiata breve vicino all’imbocco sud, senza dare per scontato che la fontana sia in funzione.','passeggiata')],
  },
];

const normalizza = (t: string) => t.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function riconosciZona(citta: string, punto?: Punto, indicazione = '', precisione = 0): { zona: Zona; modo: 'gps' | 'indicata' } | undefined {
  if (citta !== 'budapest') return;
  const query = ' ' + normalizza(indicazione) + ' ';
  const scelte = ZONE.filter((z) => [z.nome, ...z.nomi].some((n) => query.includes(' ' + normalizza(n) + ' ')));
  if (scelte.length === 1) return { zona: scelte[0], modo: 'indicata' };
  if (!punto || precisione > 250) return;
  const near = ZONE.map((zona) => ({ zona, km: distanzaKm(punto,zona.centro) })).filter(({zona,km}) => km <= zona.raggio).sort((a,b) => a.km-b.km);
  if (!near[0] || (near[1] && near[1].km - near[0].km < .08)) return;
  return { zona: near[0].zona, modo: 'gps' };
}

export function luogoGuida(t: TappaGuida, z: Zona): Luogo {
  return { id:'zona-'+t.id, nome:t.nome, lat:t.lat, lng:t.lng, tipo:t.tipo ?? 'vista', durata:t.minuti,
    nota:t.cosa, zona:z.nome, allAperto:true, orari:null, prenotare:false, fonte:'maps', verificato:false,
    stato:'parco', aggiunto:new Date().toISOString(), fonteWeb:{ ...z.fonti[0], data:'2026-12-16' } };
}
