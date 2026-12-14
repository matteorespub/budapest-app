// Catalogo simulato di luoghi veri di Budapest: serve alle risposte simulate (Claude simulato, ricerca senza Google).
// Nomi e coordinate sono reali (approssimate al punto d'ingresso); gli orari sono quelli tipici d'inverno,
// scritti a mano e NON verificati: per questo un luogo dal catalogo resta "da verificare".

import type { Luogo, Orario, TipoLuogo } from '../motore/piano';

export interface LuogoCatalogo {
  id: string; nome: string; alias: string[];
  lat: number; lng: number;
  tipo: TipoLuogo; zona: string; durata: number; allAperto: boolean; prenotare: boolean;
  orari: Orario[]; // 0 = domenica, minuti dalla mezzanotte
  nota: string;
  sera?: boolean; // ha senso dopo cena
}

const T = [0, 1, 2, 3, 4, 5, 6];
const h = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
/** stessi orari nei giorni indicati */
const ogni = (apre: string, chiude: string, giorni = T): Orario[] => giorni.map((giorno) => ({ giorno, apre: h(apre), chiude: h(chiude) }));
const sempre = ogni('00:00', '24:00');

export const CATALOGO: LuogoCatalogo[] = [
  { id: 'cat-parlamento', nome: 'Parlamento ungherese', alias: ['parlamento', 'parliament', 'orszaghaz'], lat: 47.5071, lng: 19.0457, tipo: 'monumento', zona: 'Lipótváros', durata: 90, allAperto: false, prenotare: true, orari: ogni('08:00', '18:00'), nota: 'Visita guidata degli interni e della Sacra Corona; biglietti a orario, meglio prenotare.' },
  { id: 'cat-basilica', nome: 'Basilica di Santo Stefano', alias: ['basilica', 'santo stefano', 'szent istvan'], lat: 47.5008, lng: 19.0539, tipo: 'chiesa', zona: 'Lipótváros', durata: 60, allAperto: false, prenotare: false, orari: [...ogni('09:00', '17:45', [1, 2, 3, 4, 5, 6]), ...ogni('13:00', '17:45', [0])], nota: 'La chiesa più grande della città; dalla cupola si vede tutta Pest.' },
  { id: 'cat-bastione', nome: 'Bastione dei Pescatori', alias: ['bastione', 'pescatori', 'halaszbastya'], lat: 47.5022, lng: 19.0348, tipo: 'vista', zona: 'Castello di Buda', durata: 45, allAperto: true, prenotare: false, orari: sempre, nota: 'Terrazze neogotiche con la vista più famosa sul Parlamento; la sera è gratis e quasi vuoto.' },
  { id: 'cat-mattia', nome: 'Chiesa di Mattia', alias: ['mattia', 'matyas', 'matthias'], lat: 47.5019, lng: 19.0342, tipo: 'chiesa', zona: 'Castello di Buda', durata: 40, allAperto: false, prenotare: false, orari: [...ogni('09:00', '17:00', [1, 2, 3, 4, 5, 6]), ...ogni('13:00', '17:00', [0])], nota: 'Tetto di maioliche colorate e interni dipinti; accanto al Bastione.' },
  { id: 'cat-castello', nome: 'Castello di Buda e Galleria Nazionale', alias: ['castello', 'galleria nazionale', 'palazzo reale', 'buda castle'], lat: 47.4962, lng: 19.0396, tipo: 'museo', zona: 'Castello di Buda', durata: 120, allAperto: false, prenotare: false, orari: ogni('10:00', '18:00', [0, 2, 3, 4, 5, 6]), nota: 'Il palazzo reale con la pittura ungherese; i cortili si girano anche senza biglietto. Chiuso il lunedì.' },
  { id: 'cat-ponte', nome: 'Ponte delle Catene', alias: ['ponte delle catene', 'szechenyi lanchid', 'lanchid', 'chain bridge'], lat: 47.4989, lng: 19.0436, tipo: 'monumento', zona: 'Danubio', durata: 30, allAperto: true, prenotare: false, orari: sempre, nota: 'Il ponte simbolo della città; illuminato la sera.' },
  { id: 'cat-szechenyi', nome: 'Terme Széchenyi', alias: ['szechenyi', 'széchenyi'], lat: 47.5186, lng: 19.0823, tipo: 'terme', zona: 'Városliget', durata: 180, allAperto: false, prenotare: false, orari: ogni('07:00', '22:00'), nota: 'Grandi vasche calde all\'aperto anche d\'inverno; affollate nel pomeriggio.' },
  { id: 'cat-gellert', nome: 'Terme Gellért', alias: ['gellert', 'gellért'], lat: 47.4837, lng: 19.0523, tipo: 'terme', zona: 'Gellérthegy', durata: 150, allAperto: false, prenotare: false, orari: ogni('09:00', '19:00'), nota: 'Terme liberty con mosaici, più raccolte e al chiuso.' },
  { id: 'cat-rudas', nome: 'Terme Rudas', alias: ['rudas'], lat: 47.4891, lng: 19.0493, tipo: 'terme', zona: 'Gellérthegy', durata: 120, allAperto: false, prenotare: false, orari: [...ogni('06:00', '22:00'), { giorno: 5, apre: h('22:00'), chiude: 28 * 60 }, { giorno: 6, apre: h('22:00'), chiude: 28 * 60 }], nota: 'Bagno turco del Cinquecento e vasca panoramica sul tetto; venerdì e sabato aperte di notte.', sera: true },
  { id: 'cat-sinagoga', nome: 'Grande Sinagoga', alias: ['sinagoga', 'dohany', 'dohány'], lat: 47.4958, lng: 19.0604, tipo: 'chiesa', zona: 'Erzsébetváros', durata: 90, allAperto: false, prenotare: false, orari: [...ogni('10:00', '16:00', [0, 1, 2, 3, 4]), ...ogni('10:00', '14:00', [5])], nota: 'La sinagoga più grande d\'Europa, con il museo ebraico. Chiusa il sabato.' },
  { id: 'cat-mercato', nome: 'Mercato Centrale', alias: ['mercato centrale', 'nagy vasarcsarnok', 'vasarcsarnok', 'mercato coperto'], lat: 47.4869, lng: 19.0584, tipo: 'mercato', zona: 'Belváros', durata: 60, allAperto: false, prenotare: false, orari: [...ogni('06:00', '17:00', [1]), ...ogni('06:00', '18:00', [2, 3, 4, 5]), ...ogni('06:00', '15:00', [6])], nota: 'Paprika, salumi e lángos al piano di sopra. Chiuso la domenica.' },
  { id: 'cat-eroi', nome: 'Piazza degli Eroi', alias: ['piazza degli eroi', 'hosok tere', 'eroi'], lat: 47.5149, lng: 19.0779, tipo: 'monumento', zona: 'Városliget', durata: 20, allAperto: true, prenotare: false, orari: sempre, nota: 'Il colonnato dei re ungheresi all\'ingresso del parco cittadino.' },
  { id: 'cat-vajdahunyad', nome: 'Castello di Vajdahunyad', alias: ['vajdahunyad'], lat: 47.5153, lng: 19.0817, tipo: 'monumento', zona: 'Városliget', durata: 40, allAperto: true, prenotare: false, orari: sempre, nota: 'Castello da fiaba nel parco; d\'inverno accanto c\'è la pista di pattinaggio.' },
  { id: 'cat-bellearti', nome: 'Museo di Belle Arti', alias: ['belle arti', 'szepmuveszeti', 'fine arts'], lat: 47.5162, lng: 19.0767, tipo: 'museo', zona: 'Városliget', durata: 120, allAperto: false, prenotare: false, orari: ogni('10:00', '18:00', [0, 2, 3, 4, 5, 6]), nota: 'Pittura europea da Raffaello a Goya. Chiuso il lunedì.' },
  { id: 'cat-terrore', nome: 'Casa del Terrore', alias: ['casa del terrore', 'terror haza', 'terrore'], lat: 47.5068, lng: 19.0653, tipo: 'museo', zona: 'Terézváros', durata: 90, allAperto: false, prenotare: false, orari: ogni('10:00', '18:00', [0, 2, 3, 4, 5, 6]), nota: 'Il Novecento ungherese tra nazismo e comunismo; forte, da vedere con calma. Chiuso il lunedì.' },
  { id: 'cat-opera', nome: 'Opera di Stato ungherese', alias: ['opera', 'operahaz', 'opera house'], lat: 47.5025, lng: 19.0583, tipo: 'spettacolo', zona: 'Terézváros', durata: 150, allAperto: false, prenotare: true, orari: ogni('10:00', '22:30'), nota: 'Visite guidate di giorno; a dicembre spettacoli la sera (Lo schiaccianoci), da prenotare.', sera: true },
  { id: 'cat-scarpe', nome: 'Scarpe sul Danubio', alias: ['scarpe', 'cipok', 'shoes'], lat: 47.5045, lng: 19.0449, tipo: 'monumento', zona: 'Lipótváros', durata: 15, allAperto: true, prenotare: false, orari: sempre, nota: 'Memoriale alle vittime del 1944 sulla riva, a due passi dal Parlamento.' },
  { id: 'cat-cittadella', nome: 'Cittadella e Collina Gellért', alias: ['cittadella', 'citadella', 'collina gellert', 'gellerthegy'], lat: 47.4868, lng: 19.047, tipo: 'vista', zona: 'Gellérthegy', durata: 75, allAperto: true, prenotare: false, orari: sempre, nota: 'La vista più ampia sulla città; salita a piedi di 25 minuti.' },
  { id: 'cat-margherita', nome: 'Isola Margherita', alias: ['isola margherita', 'margitsziget', 'margherita'], lat: 47.5268, lng: 19.0465, tipo: 'passeggiata', zona: 'Danubio', durata: 90, allAperto: true, prenotare: false, orari: sempre, nota: 'Parco sull\'isola in mezzo al fiume; d\'inverno tranquillo, poco da fare se piove.' },
  { id: 'cat-szimpla', nome: 'Szimpla Kert', alias: ['szimpla', 'ruin bar', 'romkocsma'], lat: 47.497, lng: 19.0633, tipo: 'locale', zona: 'Erzsébetváros', durata: 90, allAperto: false, prenotare: false, orari: [...ogni('12:00', '28:00', [1, 2, 3, 4, 5, 6]), ...ogni('09:00', '28:00', [0])], nota: 'Il primo "ruin bar": cortili e stanze piene di oggetti recuperati. Vivo fino a tardi.', sera: true },
  { id: 'cat-newyork', nome: 'New York Café', alias: ['new york', 'newyork'], lat: 47.4985, lng: 19.0705, tipo: 'locale', zona: 'Erzsébetváros', durata: 60, allAperto: false, prenotare: true, orari: ogni('08:00', '24:00'), nota: 'Il caffè storico più sontuoso; fila senza prenotazione.' },
  { id: 'cat-vorosmarty', nome: 'Mercatino di Natale in Vörösmarty tér', alias: ['vorosmarty', 'vörösmarty', 'mercatino di natale', 'mercatini'], lat: 47.4965, lng: 19.0508, tipo: 'mercato', zona: 'Belváros', durata: 60, allAperto: true, prenotare: false, orari: ogni('10:00', '22:00'), nota: 'Il mercatino più grande, fino a fine dicembre; vin brulé e kürtőskalács.', sera: true },
  { id: 'cat-avvento', nome: 'Avvento alla Basilica', alias: ['avvento', 'advent', 'mercatino basilica'], lat: 47.5007, lng: 19.0536, tipo: 'mercato', zona: 'Lipótváros', durata: 45, allAperto: true, prenotare: false, orari: ogni('10:00', '22:00'), nota: 'Mercatino davanti alla Basilica con le proiezioni sulla facciata la sera.', sera: true },
  { id: 'cat-siklo', nome: 'Funicolare del Castello', alias: ['funicolare', 'siklo', 'sikló'], lat: 47.4977, lng: 19.0394, tipo: 'vista', zona: 'Castello di Buda', durata: 15, allAperto: true, prenotare: false, orari: ogni('08:00', '22:00'), nota: 'Sale dal Ponte delle Catene al Castello in due minuti.' },
  { id: 'cat-nazionale', nome: 'Museo Nazionale Ungherese', alias: ['museo nazionale', 'nemzeti muzeum'], lat: 47.491, lng: 19.062, tipo: 'museo', zona: 'Józsefváros', durata: 90, allAperto: false, prenotare: false, orari: ogni('10:00', '18:00', [0, 2, 3, 4, 5, 6]), nota: 'La storia del paese dal Medioevo; edificio neoclassico. Chiuso il lunedì.' },
  { id: 'cat-gozsdu', nome: 'Gozsdu udvar', alias: ['gozsdu'], lat: 47.4985, lng: 19.0587, tipo: 'locale', zona: 'Erzsébetváros', durata: 60, allAperto: true, prenotare: false, orari: ogni('10:00', '26:00'), nota: 'Passaggio tra cortili pieno di locali; il cuore della sera nel quartiere ebraico.', sera: true },
  { id: 'cat-gerbeaud', nome: 'Pasticceria Gerbeaud', alias: ['gerbeaud'], lat: 47.497, lng: 19.05, tipo: 'locale', zona: 'Belváros', durata: 45, allAperto: false, prenotare: false, orari: ogni('09:00', '20:00'), nota: 'Pasticceria storica dal 1858, affacciata sul mercatino di Vörösmarty tér.' },
  { id: 'cat-korzo', nome: 'Lungodanubio (Duna korzó)', alias: ['lungodanubio', 'duna korzo', 'lungofiume'], lat: 47.4955, lng: 19.0485, tipo: 'passeggiata', zona: 'Belváros', durata: 40, allAperto: true, prenotare: false, orari: sempre, nota: 'Passeggiata sul fiume con vista sul Castello; più bella al tramonto.', sera: true },
  { id: 'cat-andrassy', nome: 'Viale Andrássy', alias: ['andrassy', 'andrássy'], lat: 47.5055, lng: 19.064, tipo: 'passeggiata', zona: 'Terézváros', durata: 45, allAperto: true, prenotare: false, orari: sempre, nota: 'Il viale dei palazzi dall\'Opera a Piazza degli Eroi; sotto corre la metro M1.' },
  { id: 'cat-mazeltov', nome: 'Mazel Tov', alias: ['mazel tov'], lat: 47.4995, lng: 19.0631, tipo: 'locale', zona: 'Erzsébetváros', durata: 90, allAperto: false, prenotare: true, orari: ogni('12:00', '24:00'), nota: 'Cortile coperto con cucina mediorientale; per cena meglio prenotare.', sera: true },
];

const norma = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const PAROLE_TIPO: Record<string, TipoLuogo> = { terme: 'terme', bagni: 'terme', museo: 'museo', musei: 'museo', chiesa: 'chiesa', chiese: 'chiesa', vista: 'vista', panorama: 'vista', mercato: 'mercato', mercatini: 'mercato', locale: 'locale', locali: 'locale', bar: 'locale', passeggiata: 'passeggiata', spettacolo: 'spettacolo' };

/**
 * Cerca nel catalogo: prima per nome o alias, poi, se il testo è un tipo ("terme", "musei"), tutti i luoghi di quel tipo.
 * Restituisce al massimo `max` risultati; [] se non trova nulla (e allora non si inventa).
 */
export function cercaNelCatalogo(testo: string, max = 3): LuogoCatalogo[] {
  const q = norma(testo);
  if (!q) return [];
  // punteggio: nome identico > il testo contiene il nome > il nome contiene il testo
  const punti = (l: LuogoCatalogo) => Math.max(0, ...[l.nome, ...l.alias].map((a) => { const n = norma(a); return q === n ? 1000 : q.includes(n) ? 100 + n.length : q.length >= 4 && n.includes(q) ? 10 - n.length / 100 : 0; }));
  const perNome = CATALOGO.map((l) => ({ l, p: punti(l) })).filter((x) => x.p > 0).sort((a, b) => b.p - a.p).map((x) => x.l);
  if (perNome.length) return perNome.slice(0, max);
  const tipo = q.split(' ').map((p) => PAROLE_TIPO[p]).find(Boolean);
  if (tipo) return CATALOGO.filter((l) => l.tipo === tipo).slice(0, max);
  if (/sera|notte|notturn|vita/.test(q)) return CATALOGO.filter((l) => l.sera && l.tipo === 'locale').slice(0, max);
  return [];
}

/** Un luogo del catalogo come Luogo del parco: posizione nota ma orari NON verificati. */
export function luogoDalCatalogo(c: LuogoCatalogo, oggi: string): Luogo {
  return { id: c.id, nome: c.nome, lat: c.lat, lng: c.lng, tipo: c.tipo, zona: c.zona, durata: c.durata, orari: c.orari, allAperto: c.allAperto, prenotare: c.prenotare, nota: c.nota, fonte: 'ai', verificato: false, stato: 'parco', aggiunto: oggi };
}
