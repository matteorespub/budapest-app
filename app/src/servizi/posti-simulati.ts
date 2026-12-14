// Posti simulati per Cerca (fetta 4), usati SENZA la chiave di Google e con Claude simulato.
// Nomi di locali veri di Budapest, posizioni approssimate; orari, prezzi, voti e recensioni sono STIME scritte a mano
// e NON verificate: in app compaiono come "catalogo simulato, da verificare". Con la chiave di Google arrivano i dati veri.

import type { Orario } from '../motore/piano';
import type { Posto, TipoCerca } from '../motore/cerca';

const T = [0, 1, 2, 3, 4, 5, 6], FER = [1, 2, 3, 4, 5], LS = [1, 2, 3, 4, 5, 6];
const h = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const ogni = (apre: string, chiude: string, giorni = T): Orario[] => giorni.map((giorno) => ({ giorno, apre: h(apre), chiude: h(chiude) }));

type P = Omit<Posto, 'id' | 'cat' | 'fonte'> & { id: string };
const M = (x: P): Posto => ({ ...x, cat: 'mangiare', fonte: 'catalogo' });
const C = (x: P): Posto => ({ ...x, cat: 'caffe', fonte: 'catalogo' });
const B = (x: P): Posto => ({ ...x, cat: 'bere', fonte: 'catalogo' });
const S = (x: P): Posto => ({ ...x, cat: 'servizi', fonte: 'catalogo' });

export const POSTI_SIMULATI: Posto[] = [
  // ---------- mangiare ----------
  M({ id: 's-kisharang', nome: 'Kisharang Étkezde', genere: 'Trattoria ungherese', lat: 47.5013, lng: 19.0512, tag: ['ung', 'zuppe', 'tipico', 'veloce'], cucina: ['ungherese'], fascia: 1, ft: 3200, voto: 4.5, recensioni: 2100, orari: [...ogni('11:30', '20:00', FER), ...ogni('11:30', '16:30', [0, 6])], attesa: 'tavoli in condivisione, si aspetta poco',
    pro: ['Cucina di casa, porzioni abbondanti', 'Il menù del giorno costa poco', 'A pranzo ci sono gli impiegati della zona'], contro: ['Sala piccola, si divide il tavolo', 'Niente di elegante'],
    piatti: [['Gulyásleves (zuppa gulasch)', 1950], ['Pörkölt di manzo con nokedli', 3400], ['Főzelék di piselli', 1600]], nota: 'A pranzo il menù del giorno (zuppa e secondo) costa circa 2.900 Ft.' }),
  M({ id: 's-hungarikum', nome: 'Hungarikum Bisztró', genere: 'Cucina ungherese', lat: 47.5052, lng: 19.0478, tag: ['ung', 'tranq'], cucina: ['ungherese'], fascia: 2, ft: 6500, voto: 4.8, recensioni: 3400, orari: ogni('11:30', '22:00'), attesa: 'meglio prenotare',
    pro: ['Il gulasch è citato in quasi tutte le recensioni recenti', 'Sala calda, servizio gentile'], contro: ['Pochi tavoli: senza prenotazione si rischia'], piatti: [['Gulyásleves', 3200], ['Pörkölt di manzo', 5900], ['Somlói galuska', 2200]] }),
  M({ id: 's-borkonyha', nome: 'Borkonyha Winekitchen', genere: 'Ungherese moderna', lat: 47.4995, lng: 19.0525, tag: ['ung', 'tranq'], cucina: ['ungherese'], fascia: 3, ft: 15000, voto: 4.6, recensioni: 2800, orari: ogni('12:00', '24:00', LS), attesa: 'meglio prenotare',
    pro: ['Piatti ungheresi rifatti con cura', 'Carta dei vini ungheresi molto ampia'], contro: ['Il più caro della zona', 'A pranzo serve almeno un\'ora'], piatti: [['Pörkölt di guancia', 8900], ['Foie gras alla Tokaji', 7900]] }),
  M({ id: 's-duran', nome: 'Duran Sandwich Bar', genere: 'Tartine ungheresi', lat: 47.5011, lng: 19.0516, tag: ['street', 'ung', 'veloce', 'veg'], cucina: ['ungherese'], fascia: 1, ft: 2200, voto: 4.5, recensioni: 1200, orari: [...ogni('08:00', '18:00', FER), ...ogni('09:00', '15:00', [6])], attesa: 'subito',
    pro: ['Tartine colorate, veloci', 'Spendete poco e ripartite presto'], contro: ['Pochi posti a sedere'], piatti: [['Tartina al salame di Szeged', 450], ['Tartina all\'uovo e paprika', 420]] }),
  M({ id: 's-kor', nome: 'Café Kör', genere: 'Cucina ungherese e internazionale', lat: 47.5007, lng: 19.0522, tag: ['ung', 'tranq'], cucina: ['ungherese'], fascia: 2, ft: 6800, voto: 4.4, recensioni: 3900, turistico: true, orari: ogni('10:00', '22:00', LS), attesa: 'tavolo subito a pranzo',
    pro: ['Proprio dietro la Basilica'], contro: ['Molte recensioni recenti parlano di prezzi da turisti', 'Servizio del 12% già nel conto'], piatti: [['Gulyásleves', 3600], ['Paprikás csirke', 5900]] }),
  M({ id: 's-pomodoro', nome: "Trattoria Pomo d'Oro", genere: 'Cucina italiana', lat: 47.5027, lng: 19.0517, tag: ['mondo', 'tranq'], cucina: ['italiana'], fascia: 2, ft: 7000, voto: 4.5, recensioni: 2600, orari: ogni('12:00', '24:00'), attesa: 'tavolo subito',
    pro: ['Pasta fatta in casa'], contro: ['Cucina italiana: la mangiate anche a casa'], piatti: [['Tagliatelle al ragù', 4900], ['Pizza margherita', 3900]] }),
  M({ id: 's-retro', nome: 'Retró Lángos Büfé', genere: 'Lángos e street food', lat: 47.5035, lng: 19.0546, tag: ['street', 'ung', 'veloce'], cucina: ['ungherese'], fascia: 1, ft: 1800, voto: 4.6, recensioni: 1700, orari: [...ogni('08:00', '19:00', FER), ...ogni('09:00', '15:00', [6])], attesa: 'coda di 5-10 minuti',
    pro: ['Lángos fritto al momento', 'Il più economico della zona'], contro: ['Si mangia in piedi', 'Fuori fa freddo'], piatti: [['Lángos con panna acida e formaggio', 1500], ['Lángos all\'aglio', 1100]] }),
  M({ id: 's-hold', nome: 'Belvárosi Piac (mercato di Hold utca)', genere: 'Mercato coperto con banchi', lat: 47.5040, lng: 19.0515, tag: ['street', 'ung', 'zuppe', 'tipico', 'veloce'], cucina: ['ungherese'], fascia: 1, ft: 3000, voto: 4.4, recensioni: 2300, orari: ogni('11:00', '17:00', LS), attesa: 'banchi self-service',
    pro: ['Tanti banchi: zuppe, főzelék, lángos', 'Ci mangia chi lavora in zona'], contro: ['Rumoroso all\'ora di pranzo'], piatti: [['Főzelék con polpette', 2400], ['Zuppa di fagioli', 1800]] }),
  M({ id: 's-kispiac', nome: 'Kispiac Bisztró', genere: 'Bistrot ungherese', lat: 47.5042, lng: 19.0520, tag: ['ung', 'tipico', 'tranq'], cucina: ['ungherese'], fascia: 2, ft: 6200, voto: 4.6, recensioni: 1500, orari: ogni('12:00', '22:00', LS), attesa: 'meglio prenotare la sera',
    pro: ['Carne e salumi del mercato accanto', 'Porzioni grandi'], contro: ['Locale piccolo'], piatti: [['Stinco di maiale', 5600], ['Lecsó', 3200]] }),
  M({ id: 's-vegan', nome: 'Vegan Garden', genere: 'Street food vegano', lat: 47.4983, lng: 19.0565, tag: ['veg', 'street', 'veloce', 'mondo'], cucina: ['vegana'], fascia: 1, ft: 3000, voto: 4.5, recensioni: 900, orari: ogni('12:00', '22:00'), attesa: 'subito',
    pro: ['Burger e bowl vegani in un cortile coperto'], contro: ['D\'inverno si sta al chiuso solo in parte'], piatti: [['Burger di ceci', 2900]] }),
  M({ id: 's-frici', nome: 'Frici Papa Kifőzdéje', genere: 'Trattoria ungherese', lat: 47.5015, lng: 19.0628, tag: ['ung', 'tipico', 'veloce'], cucina: ['ungherese'], fascia: 1, ft: 2800, voto: 4.3, recensioni: 2500, orari: ogni('11:00', '23:00', LS), attesa: 'tavolo subito',
    pro: ['Prezzi bassi, cucina di casa'], contro: ['Arredo spartano'], piatti: [['Pörkölt con nokedli', 2600], ['Gulyásleves', 1500]] }),
  M({ id: 's-koleves', nome: 'Kőleves Vendéglő', genere: 'Cucina ungherese ed ebraica', lat: 47.4981, lng: 19.0619, tag: ['ung', 'zuppe', 'veg', 'tranq'], cucina: ['ungherese', 'ebraica'], fascia: 2, ft: 5500, voto: 4.5, recensioni: 3100, orari: ogni('12:00', '23:00'), attesa: 'tavolo subito a pranzo',
    pro: ['Zuppe ottime, piatti vegetariani'], contro: ['Un po\' lontano dalla Basilica'], piatti: [['Zuppa di gulasch', 2400], ['Sólet (stufato di fagioli)', 3900]] }),
  M({ id: 's-bors', nome: 'Bors GasztroBár', genere: 'Street food creativo', lat: 47.4963, lng: 19.0612, tag: ['street', 'zuppe', 'veloce', 'mondo'], cucina: ['internazionale'], fascia: 1, ft: 2500, voto: 4.7, recensioni: 2900, orari: ogni('11:30', '21:00'), attesa: 'coda breve',
    pro: ['Zuppe e panini caldi inventivi'], contro: ['Pochissimi posti a sedere'], piatti: [['Zuppa del giorno', 1400], ['Panino caldo', 2100]] }),
  M({ id: 's-mazeltov', nome: 'Mazel Tov', genere: 'Cucina mediorientale', lat: 47.4995, lng: 19.0631, tag: ['mondo', 'veg', 'tranq'], cucina: ['mediorientale', 'ebraica'], fascia: 2, ft: 6500, voto: 4.6, recensioni: 6800, turistico: true, orari: ogni('12:00', '24:00'), attesa: 'la sera meglio prenotare',
    pro: ['Cortile coperto pieno di piante', 'Hummus e shakshuka'], contro: ['Affollato la sera'], piatti: [['Hummus con pita', 2900], ['Shakshuka', 3600]] }),
  M({ id: 's-indigo', nome: 'Indigo', genere: 'Cucina indiana', lat: 47.5050, lng: 19.0590, tag: ['mondo', 'veg', 'tranq'], cucina: ['indiana'], fascia: 2, ft: 6000, voto: 4.6, recensioni: 1900, orari: ogni('12:00', '23:00'), attesa: 'tavolo subito',
    pro: ['Curry speziati, scaldano d\'inverno'], contro: ['Piccante anche quando dicono di no'], piatti: [['Chicken tikka masala', 4200], ['Dal makhani', 3200]] }),
  M({ id: 's-menza', nome: 'Menza', genere: 'Ungherese, stile anni \'70', lat: 47.5052, lng: 19.0634, tag: ['ung', 'tipico'], cucina: ['ungherese'], fascia: 2, ft: 5200, voto: 4.4, recensioni: 5200, turistico: true, orari: ogni('11:30', '24:00'), attesa: 'tavolo subito',
    pro: ['Arredamento curioso', 'Menù del giorno conveniente'], contro: ['Rumoroso'], piatti: [['Gulyásleves', 2700], ['Rántott csirke', 4600]] }),
  M({ id: 's-stand', nome: 'Stand Étterem', genere: 'Alta cucina ungherese', lat: 47.4985, lng: 19.0592, tag: ['ung', 'tranq'], cucina: ['ungherese'], fascia: 3, ft: 25000, voto: 4.8, recensioni: 800, orari: ogni('18:00', '23:00', [2, 3, 4, 5, 6]), attesa: 'solo su prenotazione', pro: ['Per una cena speciale'], contro: ['A pranzo è chiuso'], piatti: [] }),

  // ---------- caffè e dolci ----------
  C({ id: 's-gerbeaud', nome: 'Gerbeaud', genere: 'Pasticceria storica', lat: 47.4969, lng: 19.0501, tag: ['storico', 'dolci', 'tranq'], fascia: 2, ft: 4500, voto: 4.3, recensioni: 21000, turistico: true, orari: ogni('09:00', '20:00'), attesa: 'coda nel pomeriggio',
    pro: ['Sale dell\'Ottocento sul mercatino di Natale'], contro: ['Caro per un caffè'], piatti: [['Cappuccino', 1900], ['Torta Dobos', 3400], ['Gerbeaud szelet', 2900]] }),
  C({ id: 's-szamos', nome: 'Szamos Gourmet Ház', genere: 'Pasticceria', lat: 47.4963, lng: 19.0507, tag: ['dolci', 'tranq'], fascia: 1, ft: 1900, voto: 4.4, recensioni: 3600, orari: ogni('10:00', '20:00'), attesa: 'subito',
    pro: ['Marzapane e torte della tradizione'], contro: ['Sala al piano di sopra, poco luminosa'], piatti: [['Esterházy torta', 1450], ['Cioccolata calda', 1600]] }),
  C({ id: 's-embassy', nome: 'Espresso Embassy', genere: 'Caffè specialty', lat: 47.5026, lng: 19.0525, tag: ['spec', 'veloce', 'tranq'], fascia: 1, ft: 1500, voto: 4.7, recensioni: 1900, orari: [...ogni('07:30', '18:00', FER), ...ogni('09:00', '18:00', [0, 6])], attesa: 'subito',
    pro: ['Il caffè migliore della zona'], contro: ['Pochi dolci'], piatti: [['Flat white', 1350], ['Cornetto', 900]] }),
  C({ id: 's-muvesz', nome: 'Művész Kávéház', genere: 'Caffè storico', lat: 47.5023, lng: 19.0590, tag: ['storico', 'dolci', 'tranq'], fascia: 2, ft: 3200, voto: 4.3, recensioni: 2400, orari: ogni('09:00', '21:00'), attesa: 'subito',
    pro: ['Di fronte all\'Opera, sala d\'epoca'], contro: ['Servizio lento'], piatti: [['Melange', 1500], ['Rigó Jancsi', 1900]] }),
  C({ id: 's-retes', nome: 'Rétesház (Strudel House)', genere: 'Strudel e dolci', lat: 47.5022, lng: 19.0509, tag: ['dolci', 'veloce'], fascia: 1, ft: 1400, voto: 4.5, recensioni: 2700, orari: ogni('10:00', '22:00'), attesa: 'subito',
    pro: ['Strudel caldo appena sfornato'], contro: ['Pochi tavolini'], piatti: [['Rétes al papavero', 990], ['Rétes alle ciliegie', 990]] }),
  C({ id: 's-newyork', nome: 'New York Café', genere: 'Caffè storico', lat: 47.4985, lng: 19.0705, tag: ['storico', 'tranq'], fascia: 2, ft: 7500, voto: 4.4, recensioni: 39000, turistico: true, orari: ogni('08:00', '24:00'), attesa: 'fila senza prenotazione',
    pro: ['Il caffè più sontuoso della città'], contro: ['Prezzi alti, servizio aggiunto'], piatti: [['Cappuccino', 2900], ['New York torta', 4900]] }),
  C({ id: 's-central', nome: 'Centrál Kávéház', genere: 'Caffè storico', lat: 47.4915, lng: 19.0573, tag: ['storico', 'dolci', 'tranq'], fascia: 2, ft: 3800, voto: 4.4, recensioni: 5300, orari: ogni('08:00', '22:00'), attesa: 'subito',
    pro: ['Caffè letterario del 1887'], contro: ['Un po\' fuori dal vostro giro'], piatti: [['Melange', 1600], ['Somlói galuska', 2400]] }),
  C({ id: 's-melbourne', nome: 'My Little Melbourne', genere: 'Caffè specialty', lat: 47.4975, lng: 19.0568, tag: ['spec', 'veloce'], fascia: 1, ft: 1600, voto: 4.6, recensioni: 1400, orari: ogni('08:00', '19:00'), attesa: 'subito', pro: ['Caffè da portare via ottimo'], contro: ['Locale minuscolo'], piatti: [['Flat white', 1400]] }),

  // ---------- bere la sera ----------
  B({ id: 's-divino', nome: 'DiVino Borbár', genere: 'Enoteca', lat: 47.5003, lng: 19.0543, tag: ['vino', 'vivace'], fascia: 2, ft: 3500, voto: 4.6, recensioni: 2900, turistico: true, orari: [...ogni('16:00', '24:00', [0, 1, 2, 3, 4]), ...ogni('16:00', '26:00', [5, 6])], attesa: '',
    pro: ['Solo vini ungheresi, anche al bicchiere', 'Sulla piazza della Basilica'], contro: ['Affollato e rumoroso dopo le 21'], piatti: [['Calice di Furmint', 1900], ['Calice di Egri Bikavér', 1700]] }),
  B({ id: 's-doblo', nome: 'Doblo Wine & Champagne Bar', genere: 'Enoteca', lat: 47.4975, lng: 19.0610, tag: ['vino', 'tranq'], fascia: 2, ft: 3800, voto: 4.7, recensioni: 1800, orari: ogni('14:00', '26:00'), attesa: '',
    pro: ['Mattoni a vista e musica dal vivo leggera', 'Vi consigliano il vino'], contro: ['Pochi posti seduti'], piatti: [['Calice di Tokaji Szamorodni', 2200], ['Tagliere di formaggi', 3900]] }),
  B({ id: 's-kadarka', nome: 'Kadarka', genere: 'Enoteca', lat: 47.5007, lng: 19.0605, tag: ['vino', 'tipico', 'tranq'], fascia: 2, ft: 3500, voto: 4.6, recensioni: 1300, orari: ogni('16:00', '24:00'), attesa: '', pro: ['Vini di piccoli produttori'], contro: ['Si riempie presto'], piatti: [['Calice di Kadarka', 1600]] }),
  B({ id: 's-szimpla', nome: 'Szimpla Kert', genere: 'Ruin bar', lat: 47.4970, lng: 19.0633, tag: ['birra', 'vivace'], fascia: 1, ft: 2200, voto: 4.5, recensioni: 52000, turistico: true, orari: [...ogni('12:00', '28:00', LS), ...ogni('09:00', '28:00', [0])], attesa: '',
    pro: ['Il primo ruin bar, da vedere una volta'], contro: ['Pieno di turisti e molto rumoroso'], piatti: [['Birra 0,5 l', 1400], ['Fröccs (vino e soda)', 900]] }),
  B({ id: 's-instant', nome: 'Instant-Fogas', genere: 'Locale con più sale', lat: 47.4993, lng: 19.0634, tag: ['birra', 'cocktail', 'vivace'], fascia: 1, ft: 2500, voto: 4.2, recensioni: 14000, turistico: true, orari: ogni('18:00', '29:00'), attesa: '', pro: ['Tante sale diverse'], contro: ['Si balla, non si parla'], piatti: [['Birra 0,5 l', 1500]] }),
  B({ id: 's-boutiq', nome: "Boutiq'Bar", genere: 'Cocktail bar', lat: 47.4987, lng: 19.0553, tag: ['cocktail', 'tranq'], fascia: 3, ft: 6000, voto: 4.7, recensioni: 1500, orari: ogni('18:00', '26:00', [2, 3, 4, 5, 6]), attesa: 'meglio prenotare',
    pro: ['Cocktail con distillati ungheresi'], contro: ['Caro'], piatti: [['Cocktail alla pálinka', 4200]] }),
  B({ id: 's-hopaholic', nome: 'Hopaholic', genere: 'Birreria artigianale', lat: 47.4995, lng: 19.0625, tag: ['birra', 'tranq'], fascia: 1, ft: 2400, voto: 4.6, recensioni: 1100, orari: ogni('16:00', '24:00'), attesa: '', pro: ['Birre ungheresi alla spina'], contro: ['Piccolo'], piatti: [['Birra artigianale 0,4 l', 1600]] }),
  B({ id: 's-eleszto', nome: 'Élesztőház', genere: 'Birreria artigianale', lat: 47.4842, lng: 19.0727, tag: ['birra', 'tipico'], fascia: 1, ft: 2200, voto: 4.6, recensioni: 5400, orari: ogni('15:00', '27:00'), attesa: '',
    pro: ['Venti spine di birre ungheresi', 'Ci vanno gli studenti, pochi turisti'], contro: ['Lontano dal centro: si va col tram'], piatti: [['Birra artigianale 0,3 l', 1100]] }),
  B({ id: 's-360', nome: '360 Bar', genere: 'Bar sul tetto', lat: 47.5035, lng: 19.0610, tag: ['cocktail', 'vivace'], fascia: 3, ft: 5500, voto: 4.3, recensioni: 6200, turistico: true, orari: ogni('14:00', '24:00'), attesa: 'coda per l\'ascensore',
    pro: ['D\'inverno igloo riscaldati sul tetto'], contro: ['Caro, molti turisti'], piatti: [['Vin brulé', 2500], ['Cocktail', 4500]] }),

  // ---------- servizi ----------
  S({ id: 's-farm1', nome: 'Farmacia (Gyógyszertár), Október 6. utca', genere: 'Farmacia', lat: 47.5014, lng: 19.0519, tag: ['farmacia'], fascia: 0, voto: 4.5, recensioni: 120, orari: [...ogni('08:00', '20:00', FER), ...ogni('08:00', '14:00', [6])], pro: ['Parlano inglese'], nota: 'Per il mal di gola chiedete "torokfájásra"; per il raffreddore "náthára".' }),
  S({ id: 's-farm24', nome: 'Teréz Patika (aperta 24 ore)', genere: 'Farmacia di turno', lat: 47.5075, lng: 19.0610, tag: ['farmacia'], fascia: 0, voto: 4.2, recensioni: 400, orari: ogni('00:00', '24:00'), pro: ['Aperta anche di notte'], nota: 'Di notte si suona il campanello e si serve dallo sportello.' }),
  S({ id: 's-atm1', nome: 'Bancomat di una banca, Nádor utca', genere: 'Bancomat', lat: 47.5005, lng: 19.0500, tag: ['atm'], fascia: 0, orari: ogni('00:00', '24:00'), pro: ['Sportello di una banca: commissioni più basse'], nota: 'Rifiutate la "conversione in euro" proposta dallo sportello: conviene il cambio della vostra banca.' }),
  S({ id: 's-atm2', nome: 'Bancomat, Bajcsy-Zsilinszky út', genere: 'Bancomat', lat: 47.5025, lng: 19.0545, tag: ['atm'], fascia: 0, orari: ogni('00:00', '24:00'), nota: 'Evitate i bancomat Euronet (gialli e blu): commissioni alte.' }),
  S({ id: 's-wc', nome: 'Bagni pubblici di Deák tér', genere: 'Bagno pubblico, a pagamento', lat: 47.4975, lng: 19.0545, tag: ['wc'], fascia: 0, orari: ogni('08:00', '20:00'), nota: 'Si paga circa 300 Ft, anche con la carta. In alternativa i bagni dei centri commerciali sono gratis.' }),
  S({ id: 's-spar', nome: 'Supermercato SPAR, Bajcsy-Zsilinszky út', genere: 'Supermercato', lat: 47.5018, lng: 19.0545, tag: ['spesa'], fascia: 0, orari: [...ogni('07:00', '22:00', LS), ...ogni('08:00', '20:00', [0])], pro: ['Acqua, snack, souvenir alimentari'], nota: 'La domenica molti negozi chiudono: questo resta aperto.' }),
];

/** Posti che SOLO la ricerca web del Cercatore trova (non sono nel catalogo): usati dalla simulazione. Da verificare. */
export const SOLO_WEB_POSTI: (Omit<Posto, 'fonte' | 'fonteWeb'> & { chiavi: string[] })[] = [
  { id: 'w-tbiliszi', chiavi: ['georgian', 'gruz', 'grúz'], nome: 'Tbiliszi Grúz Étterem', cat: 'mangiare', genere: 'Cucina georgiana', lat: 47.5039, lng: 19.0561, tag: ['mondo', 'tranq'], cucina: ['georgiana'], fascia: 2, ft: 5500, orari: null,
    pro: ['Khachapuri e khinkali fatti a mano, citati in molte recensioni'], contro: ['Orari da verificare: online sono diversi tra un sito e l\'altro'], piatti: [['Khachapuri adjaruli', 3900], ['Khinkali (5 pezzi)', 3200]] },
  { id: 'w-kartuli', chiavi: ['georgian', 'gruz', 'grúz'], nome: 'Kartuli Bisztró', cat: 'mangiare', genere: 'Cucina georgiana', lat: 47.4925, lng: 19.0690, tag: ['mondo', 'tipico'], cucina: ['georgiana'], fascia: 1, ft: 4200, orari: null,
    pro: ['Piccolo, gestito da una famiglia georgiana'], contro: ['Fuori dal centro: 25 minuti a piedi'], piatti: [['Khinkali (5 pezzi)', 2900], ['Badrijani (melanzane alle noci)', 2400]] },
];

export function postiSimulati(cat: TipoCerca): Posto[] {
  return POSTI_SIMULATI.filter((p) => p.cat === cat);
}
