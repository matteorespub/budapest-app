// Risposte simulate del Consulente (scheda luogo, Chiarisci, Proponi, Rivedi).
// Ragionano sui dati veri ricevuti (parco, giorni, meteo, risposte), come farebbe Claude, ma con regole semplici.

import { registraSimulazione, fontiSimulate } from '../simulato';
import { cercaNelCatalogo, CATALOGO } from '../../servizi/catalogo-simulato';
import { NOMI_GIORNO, giornoSettimana, orariDel, type Luogo, type Piano, type TipoLuogo } from '../../motore/piano';
import type { Quadro } from '../consulente';

const nomeGiorno = (d: string) => `${NOMI_GIORNO[giornoSettimana(d)]} ${Number(d.slice(8))}`;
const apertoIl = (l: Luogo, data: string) => { const o = orariDel(l, giornoSettimana(data)); return o === null || o.length > 0; };
const piove = (q: Quadro, data: string) => { const m = q.giorni.find((g) => g.data === data)?.meteo; return !!m && (m.sintesi === 'pioggia' || m.pioggia.length >= 3); };
const orarioIn = (t?: string) => { const m = t?.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// ---------- scheda di un luogo ----------

/** La città del viaggio, scritta nel messaggio ("Città: Lisbona."). Il catalogo simulato conosce solo Budapest. */
const cittaDi = (testo: string) => testo.match(/Città: ([^.\n]+)/)?.[1]?.trim() ?? 'Budapest';
const aBudapest = (testo: string) => /^budapest$/i.test(cittaDi(testo));

registraSimulazione('consulente.scheda', (r) => {
  const d = r.dati as { nome: string; daGoogle: boolean };
  const c = aBudapest(r.testo) ? cercaNelCatalogo(d.nome, 1)[0] : undefined;
  if (!c) return { trovato: false, nome: d.nome, lat: null, lng: null, tipo: 'altro', durata: 60, all_aperto: false, prenotare: false, zona: null, nota: 'Non sono sicuro di quale luogo si tratti: provate con il nome completo o un link di Google Maps.' };
  return { trovato: true, nome: c.nome, lat: d.daGoogle ? null : c.lat, lng: d.daGoogle ? null : c.lng, tipo: c.tipo, durata: c.durata, all_aperto: c.allAperto, prenotare: c.prenotare, zona: c.zona, nota: c.nota };
});

// ---------- Raccogli: capire cosa avete scritto (luogo, tipo, idea) ----------

/** Posti che nel catalogo non ci sono e che solo la ricerca web "trova" (posizione approssimata, da confermare sulla mappa). */
const SOLO_WEB: { chiavi: string[]; risultati: { nome: string; lat: number; lng: number; tipo: TipoLuogo; zona: string; durata: number; prenotare: boolean; nota: string; differenza: string; url: string; titolo: string; orari: { giorno: number; apre: string; chiude: string }[] | null }[] }[] = [
  { chiavi: ['zoo cafe', 'zoo café', 'zoocafe'], risultati: [
    { nome: 'Zoo Café', lat: 47.4999, lng: 19.0627, tipo: 'locale', zona: 'Erzsébetváros', durata: 90, prenotare: true, nota: 'Caffè con animali esotici nel quartiere ebraico; ingresso a fasce orarie.', differenza: 'Il caffè con gli animali: è quello che si prenota a orario.', url: 'https://www.tripadvisor.it/', titolo: 'Zoo Café Budapest · Tripadvisor',
      orari: [0, 1, 2, 3, 4, 5, 6].map((giorno) => ({ giorno, apre: '10:00', chiude: '20:00' })) },
    { nome: 'Zoo di Budapest (Állatkert)', lat: 47.5185, lng: 19.0776, tipo: 'altro', zona: 'Városliget', durata: 180, prenotare: false, nota: 'Lo zoo storico nel parco cittadino, con il padiglione liberty degli elefanti.', differenza: 'È lo zoo vero, non un caffè: mezza giornata, in gran parte all\'aperto.', url: 'https://www.zoobudapest.com/', titolo: 'Fővárosi Állat- és Növénykert',
      orari: [0, 1, 2, 3, 4, 5, 6].map((giorno) => ({ giorno, apre: '09:00', chiude: '16:00' })) },
  ] },
];
const PAROLE_IDEA = /\b(qualcosa|una vista|vedere|mangiare|atmosfera|di sera|romantic|tipico|vero|bello|rilass|natalizi|giro|esperienza)/;
const oggi = () => new Date().toISOString().slice(0, 10);
const ore = (o: { giorno: number; apre: number; chiude: number }[]) => o.map((x) => ({ giorno: x.giorno, apre: hhmm(x.apre % (24 * 60)), chiude: hhmm(x.chiude % (24 * 60)) }));

registraSimulazione('consulente.capisci', (r) => {
  const { testo, parco } = r.dati as { testo: string; parco: string[] };
  const t = testo.toLowerCase().trim();
  const citta = cittaDi(r.testo);
  // fuori da Budapest le risposte registrate non hanno posti: niente terme di Budapest a Lisbona
  if (!aBudapest(r.testo)) {
    return t.split(/\s+/).length >= 3
      ? { genere: 'idea', risposta: `Non è un luogo preciso: l'ho messo tra le idee da chiarire per ${citta}. Ne parliamo nelle domande.`, risultati: [] }
      : { genere: 'nessuno', risposta: `Con le risposte registrate conosco solo posti di Budapest: «${testo}» a ${citta} lo cerco sul web quando usate Claude vero. Intanto potete incollare il link di Google Maps.`, risultati: [] };
  }
  const web = SOLO_WEB.find((x) => x.chiavi.some((k) => t.includes(k)));
  if (web) {
    return { genere: 'luogo', risposta: `«${testo}» non è tra i posti più noti: l'ho cercato sul web e ho trovato ${web.risultati.length} posti con questo nome. Scegliete quello giusto, poi controllate la posizione sulla mappa.`,
      risultati: web.risultati.map((x) => ({ nome: x.nome, lat: x.lat, lng: x.lng, tipo: x.tipo, zona: x.zona, durata: x.durata, all_aperto: x.tipo === 'altro', prenotare: x.prenotare, nota: x.nota, differenza: x.differenza, orari: x.orari, fonte: { titolo: x.titolo, url: x.url, data: oggi() } })) };
  }
  const parole = t.split(/\s+/).filter(Boolean);
  const cat = cercaNelCatalogo(t, 4);
  const tipo = parole.length <= 3 && /\b(terme|bagni|musei|museo|chiese|locali|bar|vita notturna|mercatini|panorami|viste|passeggiate)\b/.test(t);
  const comeRisultato = (c: (typeof cat)[number], differenza: string | null) => ({ nome: c.nome, lat: c.lat, lng: c.lng, tipo: c.tipo, zona: c.zona, durata: c.durata, all_aperto: c.allAperto, prenotare: c.prenotare, nota: c.nota, differenza, orari: ore(c.orari), fonte: fontiSimulate(c.nome)[0] });
  if (tipo && cat.length > 1) {
    const nuovi = cat.filter((c) => !parco.includes(c.nome));
    return { genere: 'tipo', risposta: `«${testo}» è un tipo di posto, non un posto preciso. A Budapest le scelte sono diverse tra loro: ve ne mostro ${nuovi.length || cat.length}, con cosa le distingue. Prendete quelle che vi somigliano.`,
      risultati: (nuovi.length ? nuovi : cat).slice(0, 3).map((c) => comeRisultato(c, c.nota)) };
  }
  if (parole.length >= 3 && (PAROLE_IDEA.test(t) || !cat.length)) {
    return { genere: 'idea', risposta: `Non è un luogo preciso: l'ho messo tra le idee da chiarire.${cat.length ? ` Mi fa pensare a ${cat.slice(0, 2).map((c) => c.nome).join(' o ')}: ne parliamo nelle domande.` : ' Ne parliamo nelle domande.'}`, risultati: [] };
  }
  if (cat.length) {
    const forte = cat.filter((c) => [c.nome, ...c.alias].some((a) => t.includes(a.toLowerCase()) || a.toLowerCase().includes(t)));
    const lista = (forte.length ? forte : cat).slice(0, 3);
    return { genere: 'luogo', risposta: lista.length === 1 ? `Trovato: ${lista[0].nome}, ${lista[0].zona}. Controllate la posizione sulla mappa e aggiungetelo.` : `Con «${testo}» trovo ${lista.length} posti diversi: scegliete quello giusto.`,
      risultati: lista.map((c) => comeRisultato(c, lista.length > 1 ? c.nota : null)) };
  }
  return { genere: 'nessuno', risposta: `Ho cercato «${testo}» sul web e tra i posti che conosco, ma non trovo niente di sicuro a ${citta}. Provate con il nome completo, o incollate il link di Google Maps.`, risultati: [] };
});

// ---------- Chiarisci ----------

registraSimulazione('consulente.chiarisci', (r) => {
  const q = r.dati as Quadro;
  const L = q.luoghi.filter((l) => l.stato !== 'scartato');
  const tipi = (t: TipoLuogo[]) => L.filter((l) => t.includes(l.tipo));
  const terme = tipi(['terme']);
  const pieni = q.giorni.filter((g) => !g.nota).length;
  const breve = (n: string) => n.split(/[;.]/)[0].replace(/^./, (x) => x.toLowerCase());
  const idee = q.idee.map((i) => {
    const c = cercaNelCatalogo(i.testo, 3);
    const lettura = !c.length ? `«${i.testo}» non mi è ancora chiaro: è un posto preciso o un tipo di esperienza? Ve lo chiedo tra le domande.`
      : c.length === 1 ? `Leggo «${i.testo}» come ${c[0].nome}: ${breve(c[0].nota)}.`
      : `Leggo «${i.testo}» come un tipo di esperienza, non un posto preciso: ${c.map((x) => x.nome).join(', ')}. Ditemi quale vi somiglia di più.`;
    return { id: i.id, lettura };
  });
  const criteri: { titolo: string; sotto: string }[] = [];
  const arch = tipi(['monumento', 'chiesa', 'vista']);
  if (arch.length >= 2) criteri.push({ titolo: 'Architettura e vedute', sotto: arch.slice(0, 4).map((l) => l.nome.split(' ').slice(0, 2).join(' ')).join(', ') });
  if (terme.length) criteri.push({ titolo: 'Terme e relax', sotto: terme.length > 1 ? `${terme.length} terme nel parco` : terme[0].nome });
  if (tipi(['museo']).length) criteri.push({ titolo: 'Musei', sotto: tipi(['museo']).map((l) => l.nome).join(', ') });
  if (L.some((l) => /natale|mercatin|vörösmarty|avvento/i.test(l.nome)) || q.idee.some((i) => /natal/i.test(i.testo))) criteri.push({ titolo: 'Atmosfera di Natale', sotto: 'mercatini e luci' });
  if (tipi(['locale', 'spettacolo']).length) criteri.push({ titolo: 'Le sere', sotto: tipi(['locale', 'spettacolo']).map((l) => l.nome).join(', ') });
  if (L.some((l) => l.fisso)) criteri.push({ titolo: 'Orari già presi', sotto: L.filter((l) => l.fisso).map((l) => l.nome).join(', ') });
  const sintesi = L.length === 0 ? 'Il parco è ancora vuoto: posso proporre un giro classico della città, ma prima mi servono le vostre risposte.'
    : `${L.length} ${L.length === 1 ? 'luogo' : 'luoghi'} e ${q.idee.length ? `${q.idee.length} ${q.idee.length === 1 ? 'idea' : 'idee'}` : 'nessuna idea vaga'} per ${pieni} giorni pieni. Prima di proporre il piano mi servono cinque risposte.`;
  const domande = [
    terme.length >= 2
      ? { id: 'terme', testo: `${terme.slice(0, 2).map((t) => t.nome.replace(/^Terme /, '')).join(' o ')}?`, perche: `Sono ${["", "", "due", "tre", "quattro"][terme.length] ?? terme.length} mezze giornate simili. Se ne tenete una, guadagnate un pomeriggio per altro.`, multipla: false, opzioni: [...terme.slice(0, 3).map((t) => ({ id: t.id, testo: t.nome.replace(/^Terme /, ''), sotto: breve(t.nota ?? '') || null })), { id: 'tutte', testo: 'Tutte', sotto: 'le terme sono un motivo del viaggio' }] }
      : { id: 'interessi', testo: 'Cosa vi interessa di più?', perche: 'Mi aiuta a scegliere cosa aggiungere e cosa lasciare fuori.', multipla: true, opzioni: [{ id: 'storia', testo: 'Storia e monumenti', sotto: null }, { id: 'musei', testo: 'Musei', sotto: null }, { id: 'terme', testo: 'Terme', sotto: 'mezza giornata' }, { id: 'passeggiate', testo: 'Passeggiate e viste', sotto: null }] },
    { id: 'ritmo', testo: 'Che ritmo volete tenere?', perche: `Con ${L.length} luoghi per ${pieni} giorni pieni: a ritmo medio entrano quasi tutti, a ritmo tranquillo circa la metà.`, multipla: false, opzioni: [{ id: 'calmo', testo: 'Tranquillo', sotto: 'due cose al giorno, pause lunghe' }, { id: 'medio', testo: 'Medio', sotto: 'tre cose al giorno e una sera' }, { id: 'pieno', testo: 'Pieno', sotto: 'tutto quello che ci sta' }] },
    { id: 'mattina', testo: 'A che ora uscite la mattina?', perche: 'Decide quanto entra prima di pranzo. I musei aprono alle 10, il mercato alle 6.', multipla: false, opzioni: [{ id: 'presto', testo: 'Presto', sotto: 'verso le 9' }, { id: 'normale', testo: 'Normale', sotto: 'verso le 10' }, { id: 'tardi', testo: 'Con calma', sotto: 'dopo le 11' }] },
    { id: 'cibo', testo: 'A tavola, cosa cercate?', perche: 'Non fisso i ristoranti ora: lascio i pasti liberi e preparo la ricerca giusta per quando siete lì.', multipla: true, opzioni: [{ id: 'trad', testo: 'Osteria tradizionale', sotto: 'étkezde: semplice, piatti di casa' }, { id: 'curato', testo: 'Ristorante curato', sotto: 'cucina ungherese rivisitata, da prenotare' }, { id: 'street', testo: 'Mercato e street food', sotto: 'lángos e dolci, al volo' }] },
    { id: 'sere', testo: 'Come volete passare le sere?', perche: 'A dicembre fa buio verso le 16: la sera è lunga e conta molto.', multipla: true, opzioni: [{ id: 'fiume', testo: 'Il Danubio illuminato', sotto: 'passeggiata dopo cena' }, { id: 'mercatini', testo: 'Mercatini di Natale', sotto: 'vin brulé e luci' }, { id: 'notte', testo: 'Locali e vita notturna', sotto: 'ruin bar nel quartiere ebraico' }, { id: 'riposo', testo: 'Riposo', sotto: 'rientro dopo cena' }] },
  ];
  return { sintesi, idee, criteri, domande };
});

// ---------- Proponi ----------

interface DatiProponi { quadro: Quadro; giorniViaggio: string[]; risposte: string; correzioni?: string[]; cercaSere?: boolean }

registraSimulazione('consulente.proponi', (r) => {
  const { quadro: q, giorniViaggio: giorni, risposte, cercaSere } = r.dati as DatiProponi;
  const R = risposte.toLowerCase();
  const capienza = /tranquillo/.test(R) ? 240 : /pieno/.test(R) ? 420 : 330;
  const inizio = /presto|verso le 9/.test(R) ? '09:00' : /con calma|dopo le 11/.test(R) ? '11:00' : /normale|verso le 10/.test(R) ? '10:00' : '09:30';
  const sere = /danubio illuminato|mercatini|vita notturna|locali/.test(R);
  const notte = /vita notturna|locali/.test(R);
  const note: string[] = [];
  const fuori: { luogo_id: string; motivo: string }[] = [];
  let L = q.luoghi.filter((l) => l.stato !== 'scartato');

  // doppioni di terme: si tiene quella scelta (o la prima), le altre restano fuori con il motivo
  const terme = L.filter((l) => l.tipo === 'terme');
  if (terme.length > 1 && !/→ tutte/.test(R)) {
    const scelta = terme.find((t) => R.includes(t.nome.toLowerCase().replace('terme ', ''))) ?? terme[0];
    for (const t of terme) if (t !== scelta) fuori.push({ luogo_id: t.id, motivo: `Piano B se piove forte: due terme si somigliano e ho tenuto ${scelta.nome}.` });
    L = L.filter((l) => l.tipo !== 'terme' || l === scelta);
    note.push(/decidete voi/.test(R.split('\n')[0] ?? '') ? `Terme: ho tenuto ${scelta.nome}, più particolare col freddo. ${terme.filter((t) => t !== scelta).map((t) => t.nome).join(' e ')} resta nel parco come piano per la pioggia.` : `Terme: solo ${scelta.nome}, come avete scelto.`);
  }

  // giorni d'arrivo e di partenza: quanto tempo resta davvero
  const tempo = new Map<string, number>(giorni.map((d) => [d, capienza]));
  const primo = giorni[0], ultimo = giorni.at(-1)!;
  const arrivo = orarioIn(q.giorni.find((g) => g.data === primo)?.nota), partenza = orarioIn(q.giorni.find((g) => g.data === ultimo)?.nota);
  if (giorni.length > 1) {
    tempo.set(primo, arrivo === null ? 120 : Math.max(0, 19 * 60 - arrivo));
    tempo.set(ultimo, partenza === null ? 90 : Math.max(0, partenza - 10 * 60 - 60));
  }
  type V = { luogo_id: string | null; testo: string | null; durata: number; ora_fissa: string | null; sera: boolean };
  const voci = new Map<string, V[]>(giorni.map((d) => [d, []]));
  const zoneDi = new Map<string, Set<string>>(giorni.map((d) => [d, new Set()]));
  const metti = (d: string, l: Luogo, ora: string | null = null) => {
    voci.get(d)!.push({ luogo_id: l.id, testo: null, durata: l.durata, ora_fissa: ora, sera: false });
    tempo.set(d, tempo.get(d)! - l.durata - 20); if (l.zona) zoneDi.get(d)!.add(l.zona);
  };

  // 1. ciò che è già prenotato entra con l'orario fisso
  const resto: Luogo[] = [];
  for (const l of L) {
    if (l.fisso && giorni.includes(l.fisso.data)) { metti(l.fisso.data, l, hhmm(l.fisso.ora)); note.push(`${l.nome} è già prenotato ${nomeGiorno(l.fisso.data)} alle ${hhmm(l.fisso.ora)}: il giorno gli gira intorno.`); }
    else resto.push(l);
  }

  // 2. gli altri: prima i più vincolati (pochi giorni aperti, da prenotare), vicino a ciò che è già nel giorno
  const alChiuso = new Map<string, string[]>();
  const giorniPieni = giorni.length > 2 ? giorni.slice(1, -1) : giorni;
  const aperti = (l: Luogo) => giorni.filter((d) => apertoIl(l, d)).length;
  resto.sort((a, b) => aperti(a) - aperti(b) || Number(b.prenotare) - Number(a.prenotare) || (a.zona ?? '').localeCompare(b.zona ?? ''));
  const serali = (l: Luogo) => l.tipo === 'locale' && /bar|sera|notte|tardi/i.test(l.nota ?? '');
  for (const l of resto) {
    if (sere && serali(l)) continue; // i locali serali vanno la sera, sotto
    const candidati = [...giorniPieni, ...(giorni.length > 2 ? [primo, ultimo] : [])].filter((d) => apertoIl(l, d) && tempo.get(d)! >= l.durata);
    if (!candidati.length) { fuori.push({ luogo_id: l.id, motivo: aperti(l) ? (/tranquillo/.test(R) ? 'Fuori per tenere il ritmo tranquillo.' : 'Non c\'era spazio senza correre: disponibile se c\'è spazio.') : 'È chiuso in tutti i giorni del viaggio.' }); continue; }
    const punti = (d: string) => (l.zona && zoneDi.get(d)!.has(l.zona) ? 100 : 0) + (piove(q, d) ? (l.allAperto ? -80 : 40) : 0) + tempo.get(d)! / 10;
    const d = candidati.sort((a, b) => punti(b) - punti(a))[0];
    metti(d, l);
    if (piove(q, d) && !l.allAperto) alChiuso.set(d, [...(alChiuso.get(d) ?? []), l.nome]);
    const chiusi = giorni.filter((x) => !apertoIl(l, x));
    if (chiusi.length) note.push(`${l.nome} è chiuso ${chiusi.map(nomeGiorno).join(' e ')}: l'ho messo ${nomeGiorno(d)}.`);
  }
  for (const [d, nomi] of alChiuso) note.push(`${nomeGiorno(d)} è prevista pioggia: lì ho messo ${nomi.join(' e ')}, al chiuso.`);

  // 3. le sere: dopo cena, come avete chiesto; se mancano i locali li cerco
  const nuovi_luoghi: { id: string; nome: string; lat: number; lng: number; tipo: TipoLuogo; zona: string | null; durata: number; nota: string; fonte_url: string | null }[] = [];
  if (sere) {
    const locali: { id: string; durata: number }[] = L.filter((l) => serali(l)).map((l) => ({ id: l.id, durata: l.durata }));
    if (notte && !locali.length && cercaSere && aBudapest(r.testo)) {
      for (const c of CATALOGO.filter((x) => x.sera && x.tipo === 'locale' && !/new york/i.test(x.nome)).slice(0, 2)) {
        nuovi_luoghi.push({ id: `web-${c.id.replace('cat-', '')}`, nome: c.nome, lat: c.lat, lng: c.lng, tipo: c.tipo, zona: c.zona, durata: c.durata, nota: c.nota, fonte_url: 'https://www.budapestinfo.hu/' });
        locali.push({ id: `web-${c.id.replace('cat-', '')}`, durata: c.durata });
      }
      if (nuovi_luoghi.length) note.push(`Nel parco non c'erano locali per la sera: ho cercato e propongo ${nuovi_luoghi.map((x) => x.nome).join(' e ')}, a pochi minuti dall'alloggio.`);
    }
    const passeggiate = !aBudapest(r.testo) ? ['Passeggiata serale in centro'] : notte ? ['Passeggiata sul Danubio illuminato'] : /mercatini/.test(R) ? ['Mercatino di Natale con vin brulé', 'Passeggiata sul Danubio illuminato'] : ['Passeggiata sul Danubio illuminato'];
    let k = 0;
    giorniPieni.forEach((d, i) => {
      if (notte && locali[k] && i % 2 === 0) { voci.get(d)!.push({ luogo_id: locali[k].id, testo: null, durata: locali[k].durata, ora_fissa: null, sera: true }); k++; }
      else voci.get(d)!.push({ luogo_id: null, testo: passeggiate[i % passeggiate.length], durata: 60, ora_fissa: null, sera: true });
    });
    note.push(notte ? 'Le sere: dopo cena un locale a giorni alterni, negli altri una passeggiata sul fiume. Il rientro lo calcola l\'app.' : 'Le sere sono leggere: una passeggiata dopo cena, il rientro lo calcola l\'app.');
  }
  for (const l of L.filter((x) => sere && serali(x))) if (![...voci.values()].flat().some((v) => v.luogo_id === l.id)) fuori.push({ luogo_id: l.id, motivo: 'Le sere erano già piene: potete metterlo al posto di una passeggiata.' });

  const nomi = new Map(L.map((l) => [l.id, l]));
  return {
    inizio, limite_piedi: /il meno possibile/.test(R) ? 10 : 20,
    giorni: giorni.map((d) => {
      const v = voci.get(d)!;
      const ls = v.map((x) => (x.luogo_id ? nomi.get(x.luogo_id) : undefined)).filter((x): x is Luogo => !!x);
      const titolo = d === primo && giorni.length > 1 && !ls.length ? 'Arrivo e prima sera' : d === ultimo && giorni.length > 1 && !ls.length ? 'Partenza' : ls.length ? ls.slice(0, 2).map((l) => l.nome.replace(/^(Terme|Chiesa di|Museo di|Grande) /, '').replace(/ ungherese$/, '')).join(' e ') : 'Giornata libera';
      const zone = [...zoneDi.get(d)!];
      const tema = d === primo && arrivo !== null && arrivo > 17 * 60 ? 'si arriva la sera: cena vicino all\'alloggio e riposo' : d === ultimo && partenza !== null ? 'mattina corta, solo il necessario per arrivare in aeroporto con calma' : piove(q, d) ? 'al chiuso, perché è prevista pioggia' : zone.length ? `luoghi vicini tra ${zone.join(' e ')}` : 'senza programmi: decidete sul momento';
      return { data: d, titolo, tema, voci: v };
    }),
    fuori, nuovi_luoghi,
    note: [...new Set(note)].slice(0, 7).map((n) => n[0].toUpperCase() + n.slice(1)),
  };
});

// ---------- Rivedi a parole ----------

interface DatiRivedi { quadro: Quadro; piano: Piano; richiesta: string; giorno?: string }

registraSimulazione('consulente.rivedi', (r) => {
  const { quadro: q, piano, richiesta, giorno } = r.dati as DatiRivedi;
  const t = richiesta.toLowerCase();
  const luoghi = new Map(q.luoghi.map((l) => [l.id, l]));
  const g = piano.giorni.find((x) => x.data === giorno) ?? piano.giorni[0];
  const comeAI = (v: (typeof g.voci)[number]) => ({ luogo_id: v.luogoId ?? null, testo: v.luogoId ? null : v.testo ?? '', durata: v.durata, ora_fissa: v.bloccata !== undefined ? hhmm(v.bloccata) : null, sera: !!v.sera });
  const nomeV = (v: (typeof g.voci)[number]) => (v.luogoId ? luoghi.get(v.luogoId)?.nome ?? 'una tappa' : v.testo ?? 'una voce');
  if (!g) return { capito: 'Non c\'è ancora un piano da cambiare.', domanda: 'Volete che prepari prima una proposta?', giorni: [], spiegazione: '' };

  if (/legger|meno|stanc|calm|riposo/.test(t)) {
    const togliibili = g.voci.filter((v) => v.bloccata === undefined);
    if (!togliibili.length) return { capito: `Volete un ${nomeGiorno(g.data)} più leggero.`, domanda: 'Le tappe di questo giorno hanno tutte un orario fisso: quale spostiamo a un altro giorno?', giorni: [], spiegazione: '' };
    const via = [...togliibili].sort((a, b) => a.durata - b.durata)[0];
    return { capito: `Volete un ${nomeGiorno(g.data)} più leggero.`, domanda: null,
      giorni: [{ data: g.data, titolo: g.titolo, tema: 'più leggero, con una pausa', voci: [...g.voci.filter((v) => v !== via).map(comeAI), { luogo_id: null, testo: 'Pausa in un caffè storico', durata: 45, ora_fissa: null, sera: false }] }],
      spiegazione: `Tolgo ${nomeV(via)}, la tappa più breve e facile da recuperare, e metto una pausa seduti. Il resto del giorno resta com'era.` };
  }
  const nuovo = q.luoghi.find((l) => t.includes(l.nome.toLowerCase()) || l.nome.toLowerCase().split(' ').some((p) => p.length > 4 && t.includes(p)));
  if (/aggiung|metti|inserisc|anche/.test(t) && nuovo && !g.voci.some((v) => v.luogoId === nuovo.id)) {
    const altrove = piano.giorni.find((x) => x.data !== g.data && x.voci.some((v) => v.luogoId === nuovo.id));
    const cambiati = [{ data: g.data, titolo: g.titolo, tema: g.tema ?? '', voci: [...g.voci.map(comeAI), { luogo_id: nuovo.id, testo: null, durata: nuovo.durata, ora_fissa: null, sera: false }] }];
    if (altrove) cambiati.push({ data: altrove.data, titolo: altrove.titolo, tema: altrove.tema ?? '', voci: altrove.voci.filter((v) => v.luogoId !== nuovo.id).map(comeAI) });
    return { capito: `Volete ${nuovo.nome} ${nomeGiorno(g.data)}.`, domanda: null, giorni: cambiati,
      spiegazione: `Aggiungo ${nuovo.nome} in fondo al giorno${altrove ? ` e lo tolgo da ${nomeGiorno(altrove.data)}, così non c'è due volte` : ''}. Gli orari li ricalcola l'app.` };
  }
  if (/togli|elimina|salta|via /.test(t)) {
    const via = g.voci.find((v) => nomeV(v).toLowerCase().split(' ').some((p) => p.length > 3 && t.includes(p)));
    if (via) return { capito: `Volete togliere ${nomeV(via)}.`, domanda: null, giorni: [{ data: g.data, titolo: g.titolo, tema: g.tema ?? '', voci: g.voci.filter((v) => v !== via).map(comeAI) }], spiegazione: `Tolgo ${nomeV(via)}: resta nel parco, potete rimetterlo quando volete.` };
  }
  return { capito: `Chiedete: "${richiesta}".`, domanda: `Non sono sicuro di cosa cambiare ${nomeGiorno(g.data)}: volete togliere qualcosa, aggiungere un luogo del parco o cambiare l'ordine?`, giorni: [], spiegazione: '' };
});

// ---------- Correggere il parco a parole ----------
// Regole semplici: frasi separate da punto o virgola; per ognuna si cerca un luogo del parco per nome,
// una prenotazione ("prenotato … il 17 alle 11:30"), un "da fuori", un "da valutare/scegliere" o un desiderio nuovo.
registraSimulazione('consulente.aggiorna', (r) => {
  const { quadro, testo } = r.dati as { quadro: Quadro; testo: string };
  const frasi = testo.split(/(?<=[.;])\s+|,\s+(?=(?:poi|infine|invece|e |per quanto|vorremmo|sono))/i).map((f) => f.trim()).filter(Boolean);
  const mods: Record<string, unknown>[] = [];
  const vuota = { luogo_id: null, testo: null, data: null, ora: null, durata: null, prenotare: null };
  const trova = (f: string) => quadro.luoghi.find((l) => f.toLowerCase().includes(l.nome.toLowerCase().split(/[ ,(]/)[0]) && l.nome.length > 2);
  for (const f of frasi) {
    const l = trova(f);
    const giorno = f.match(/\b(\d{1,2})\s+dicembre/i)?.[1];
    const ora = orarioIn(f);
    if (l && /prenotat/i.test(f) && giorno && ora !== null) {
      const data = quadro.giorni.find((g) => Number(g.data.slice(8)) === Number(giorno))?.data;
      if (data) { mods.push({ ...vuota, op: 'prenotato', luogo_id: l.id, data, ora: hhmm(ora), durata: /ora e mezza|un'ora e mezzo|90/i.test(f) ? 90 : null }); continue; }
    }
    if (l && /da fuori|senza biglietto/i.test(f)) { mods.push({ ...vuota, op: 'nota', luogo_id: l.id, testo: 'solo da fuori, senza biglietto', prenotare: false, durata: 45 }); continue; }
    if (l && /valutare|scegliere|in generale|sedi/i.test(f)) { mods.push({ ...vuota, op: 'diventa_idea', luogo_id: l.id, testo: `${l.tipo === 'terme' ? 'Terme' : l.nome}: da scegliere la più adatta` }); continue; }
    for (const d of ['mercato centrale', 'mercati', 'mercatini', 'musei', 'museo', 'opzioni che non']) if (f.toLowerCase().includes(d)) mods.push({ ...vuota, op: 'idea', testo: d === 'opzioni che non' ? 'Proposte che non avete considerato' : d.replace(/^./, (x) => x.toUpperCase()) });
  }
  const n = mods.length;
  return { risposta: n ? `Ho letto ${n} ${n === 1 ? 'cosa' : 'cose'} da cambiare nel parco. Controllate l'elenco e applicate quelle giuste.` : 'Non ho trovato modifiche da fare al parco. Se volete aggiungere un posto, scrivetene il nome.', modifiche: mods.slice(0, 12) };
});
