// Risposte simulate del Consulente (scheda luogo, Chiarisci, Proponi, Rivedi).
// Ragionano sui dati veri ricevuti (parco, giorni, meteo, risposte), come farebbe Claude, ma con regole semplici.

import { registraSimulazione } from '../simulato';
import { cercaNelCatalogo } from '../../servizi/catalogo-simulato';
import { NOMI_GIORNO, giornoSettimana, orariDel, type Luogo, type Piano, type TipoLuogo } from '../../motore/piano';
import type { Quadro } from '../consulente';

const SIGLA = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
const nomeGiorno = (d: string) => `${NOMI_GIORNO[giornoSettimana(d)]} ${Number(d.slice(8))}`;
const apertoIl = (l: Luogo, data: string) => { const o = orariDel(l, giornoSettimana(data)); return o === null || o.length > 0; };
const piove = (q: Quadro, data: string) => { const m = q.giorni.find((g) => g.data === data)?.meteo; return !!m && (m.sintesi === 'pioggia' || m.pioggia.length >= 3); };
const orarioIn = (t?: string) => { const m = t?.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// ---------- scheda di un luogo ----------

registraSimulazione('consulente.scheda', (r) => {
  const d = r.dati as { nome: string; daGoogle: boolean };
  const c = cercaNelCatalogo(d.nome, 1)[0];
  if (!c) return { trovato: false, nome: d.nome, lat: null, lng: null, tipo: 'altro', durata: 60, all_aperto: false, prenotare: false, zona: null, nota: 'Non sono sicuro di quale luogo si tratti: provate con il nome completo o un link di Google Maps.' };
  return { trovato: true, nome: c.nome, lat: d.daGoogle ? null : c.lat, lng: d.daGoogle ? null : c.lng, tipo: c.tipo, durata: c.durata, all_aperto: c.allAperto, prenotare: c.prenotare, zona: c.zona, nota: c.nota };
});

// ---------- Chiarisci ----------

const TIPI_PLURALE: Partial<Record<TipoLuogo, string>> = { terme: 'terme', chiesa: 'chiese', museo: 'musei', vista: 'punti panoramici', mercato: 'mercati' };

registraSimulazione('consulente.chiarisci', (r) => {
  const q = r.dati as Quadro;
  const L = q.luoghi.filter((l) => l.stato !== 'scartato');
  const perZona = new Map<string, Luogo[]>();
  for (const l of L) perZona.set(l.zona ?? 'Altro', [...(perZona.get(l.zona ?? 'Altro') ?? []), l]);
  const gruppi = [...perZona].map(([zona, ls]) => ({ titolo: zona, luoghi: ls.map((l) => l.id) }));
  const perTipo = new Map<TipoLuogo, Luogo[]>();
  for (const l of L) perTipo.set(l.tipo, [...(perTipo.get(l.tipo) ?? []), l]);
  const doppioni = [...perTipo].filter(([t, ls]) => (t === 'terme' && ls.length >= 2) || (t !== 'terme' && TIPI_PLURALE[t] && ls.length >= 3)).map(([t, ls]) => ({
    luoghi: ls.map((l) => l.id),
    nota: t === 'terme' ? `Avete ${ls.length} terme: con il freddo un pomeriggio basta, l'altra la terrei come piano per la pioggia.` : `${ls.length} ${TIPI_PLURALE[t]} in pochi giorni rischiano di somigliarsi: sceglierei le due che vi incuriosiscono di più.`,
  }));
  const lacune: string[] = [];
  for (const l of L) {
    const chiuso = q.giorni.filter((g) => !apertoIl(l, g.data)).map((g) => nomeGiorno(g.data));
    if (chiuso.length && chiuso.length < q.giorni.length) lacune.push(`${l.nome} è chiuso ${chiuso.join(' e ')}: lo metto in un altro giorno.`);
  }
  for (const g of q.giorni) if (piove(q, g.data)) lacune.push(`${nomeGiorno(g.data)} è prevista pioggia${g.meteo?.pioggia.length ? ` (${g.meteo.pioggia[0]}-${g.meteo.pioggia.at(-1)! + 1})` : ''}: lì metterei le cose al chiuso.`);
  const prenotare = L.filter((l) => l.prenotare).map((l) => l.nome);
  if (prenotare.length) lacune.push(`Da prenotare prima: ${prenotare.join(', ')}.`);
  const serali = L.filter((l) => l.tipo === 'locale' || l.tipo === 'spettacolo');
  if (!serali.length) lacune.push('Per le sere non c\'è ancora niente: a dicembre fa buio verso le 16, conviene pensarci.');
  if (q.giorni.some((g) => g.meteo === undefined)) lacune.push('Il meteo per alcuni giorni non è ancora disponibile: lo ricontrollo più vicino alla partenza.');
  const idee = q.idee.map((i) => {
    const c = cercaNelCatalogo(i.testo, 3);
    const breve = (n: string) => n.split(/[;.]/)[0].replace(/^./, (x) => x.toLowerCase());
    const lettura = !c.length ? `"${i.testo}" non mi è ancora chiaro: è un posto preciso o un tipo di esperienza? Ve lo chiedo tra le domande.`
      : c.length === 1 ? `Leggo "${i.testo}" come ${c[0].nome}: ${breve(c[0].nota)}.`
      : `Leggo "${i.testo}" come un tipo di esperienza, non un posto preciso. Le scelte principali: ${c.map((x) => `${x.nome} (${breve(x.nota)})`).join('; ')}. Ditemi quale vi somiglia di più.`;
    return { id: i.id, lettura };
  });
  const terme = perTipo.get('terme') ?? [];
  const n = L.length;
  const zone = [...perZona.keys()].slice(0, 3).join(', ');
  const sintesi = n === 0
    ? 'Il parco è ancora vuoto: posso proporre un giro classico della città, ma prima mi servono le vostre risposte.'
    : `Avete ${n} ${n === 1 ? 'luogo' : 'luoghi'}, soprattutto tra ${zone}. ${doppioni.length ? 'Ci sono doppioni da sciogliere' : 'Non vedo doppioni'}${serali.length ? '' : ' e manca qualcosa per le sere'}. In ${q.giorni.length} giorni c'è spazio per un ritmo tranquillo.`;
  const domande = [
    { id: 'ritmo', testo: 'Che ritmo vi piace?', perche: 'Decide quante cose mettere in ogni giorno.', multipla: false, opzioni: [{ id: 'calmo', testo: 'Tranquillo', sotto: 'due o tre cose, pause lunghe' }, { id: 'medio', testo: 'Equilibrato', sotto: 'mattina e pomeriggio pieni, sera libera' }, { id: 'pieno', testo: 'Pieno', sotto: 'vedere il più possibile' }] },
    { id: 'mattina', testo: 'A che ora uscite la mattina?', perche: 'Sposta tutta la giornata e l\'ordine dei luoghi.', multipla: false, opzioni: [{ id: 'presto', testo: 'Verso le 9', sotto: null }, { id: 'normale', testo: 'Verso le 10', sotto: null }, { id: 'tardi', testo: 'Dopo le 11', sotto: 'con calma' }] },
    terme.length >= 2
      ? { id: 'terme', testo: 'Quali terme tenete?', perche: 'Sono simili e occupano mezza giornata ciascuna.', multipla: false, opzioni: [...terme.slice(0, 3).map((t) => ({ id: t.id, testo: t.nome, sotto: t.nota ? t.nota.split(';')[0].split('.')[0] : null })), { id: 'tutte', testo: 'Tutte', sotto: 'una al giorno' }] }
      : { id: 'interessi', testo: 'Cosa vi interessa di più?', perche: 'Mi aiuta a scegliere cosa aggiungere e cosa lasciare fuori.', multipla: true, opzioni: [{ id: 'storia', testo: 'Storia e monumenti', sotto: null }, { id: 'musei', testo: 'Musei', sotto: null }, { id: 'terme', testo: 'Terme', sotto: 'mezza giornata' }, { id: 'passeggiate', testo: 'Passeggiate e viste', sotto: null }] },
    { id: 'cibo', testo: 'Cosa cercate a tavola?', perche: 'Per pranzi e cene vicino alle tappe.', multipla: true, opzioni: [{ id: 'trad', testo: 'Cucina ungherese', sotto: 'gulasch, lángos, paprikás' }, { id: 'street', testo: 'Street food e mercati', sotto: null }, { id: 'curato', testo: 'Un ristorante curato', sotto: 'una sera speciale' }, { id: 'dolci', testo: 'Caffè storici e dolci', sotto: null }] },
    { id: 'sere', testo: 'Come passate le sere?', perche: 'A dicembre fa buio presto: la sera conta molto.', multipla: true, opzioni: [{ id: 'fiume', testo: 'Il Danubio illuminato', sotto: 'passeggiata dopo cena' }, { id: 'mercatini', testo: 'Mercatini di Natale', sotto: null }, { id: 'notte', testo: 'Locali e vita notturna', sotto: 'ruin bar nel quartiere ebraico' }, { id: 'riposo', testo: 'Riposo', sotto: 'rientro dopo cena' }] },
  ];
  return { sintesi, gruppi, doppioni, lacune: lacune.slice(0, 6), idee, domande };
});

// ---------- Proponi ----------

interface DatiProponi { quadro: Quadro; giorniViaggio: string[]; risposte: string; correzioni?: string[] }

registraSimulazione('consulente.proponi', (r) => {
  const { quadro: q, giorniViaggio: giorni, risposte } = r.dati as DatiProponi;
  const R = risposte.toLowerCase();
  const capienza = /tranquillo/.test(R) ? 240 : /pieno/.test(R) ? 420 : 330;
  const inizio = /verso le 9/.test(R) ? '09:00' : /dopo le 11/.test(R) ? '11:00' : /verso le 10/.test(R) ? '10:00' : '09:30';
  const sere = /danubio illuminato|mercatini|vita notturna|locali/.test(R);
  const notte = /vita notturna|locali/.test(R);
  const note: string[] = [];
  const fuori: { luogo_id: string; motivo: string }[] = [];
  let L = q.luoghi.filter((l) => l.stato !== 'scartato');

  // doppioni di terme: si tiene quella scelta (o la prima), le altre restano fuori con il motivo
  const terme = L.filter((l) => l.tipo === 'terme');
  if (terme.length > 1 && !/tutte/.test(R)) {
    const scelta = terme.find((t) => R.includes(t.nome.toLowerCase().replace('terme ', ''))) ?? terme[0];
    for (const t of terme) if (t !== scelta) fuori.push({ luogo_id: t.id, motivo: `Tengo ${scelta.nome}: due terme si somigliano e ${t.nome} resta come piano per la pioggia.` });
    L = L.filter((l) => l.tipo !== 'terme' || l === scelta);
    note.push(`Tengo solo ${scelta.nome}, come avete scelto; ${terme.filter((t) => t !== scelta).map((t) => t.nome).join(' e ')} resta fuori come alternativa.`);
  }

  // giorni d'arrivo e di partenza: quanto tempo resta davvero
  const tempo = new Map<string, number>(giorni.map((d) => [d, capienza]));
  const primo = giorni[0], ultimo = giorni.at(-1)!;
  const notaPrimo = q.giorni.find((g) => g.data === primo)?.nota, notaUltimo = q.giorni.find((g) => g.data === ultimo)?.nota;
  const arrivo = orarioIn(notaPrimo), partenza = orarioIn(notaUltimo);
  if (giorni.length > 1) {
    tempo.set(primo, arrivo === null ? 120 : Math.max(0, 19 * 60 - arrivo));
    tempo.set(ultimo, partenza === null ? 90 : Math.max(0, partenza - 10 * 60 - 60));
  }

  const voci = new Map<string, { luogo_id: string | null; testo: string | null; durata: number; ora_fissa: string | null }[]>(giorni.map((d) => [d, []]));
  const zoneDi = new Map<string, Set<string>>(giorni.map((d) => [d, new Set()]));
  const metti = (d: string, l: Luogo, ora: string | null = null) => {
    voci.get(d)!.push({ luogo_id: l.id, testo: null, durata: l.durata, ora_fissa: ora });
    tempo.set(d, tempo.get(d)! - l.durata - 20); if (l.zona) zoneDi.get(d)!.add(l.zona);
  };

  // 1. ciò che è già prenotato in un giorno e a un'ora ("prenotato giovedì alle 15") entra con l'orario fisso
  const resto: Luogo[] = [];
  for (const l of L) {
    const t = `${l.nome} ${l.nota ?? ''}`.toLowerCase();
    const g = SIGLA.findIndex((s) => new RegExp(`\\b${s}`).test(t.replace(/prenotat\w*/, '')) && /prenotat/.test(t));
    const ora = t.match(/alle (\d{1,2})(?:[:.](\d{2}))?/);
    const d = g >= 0 ? giorni.find((x) => giornoSettimana(x) === g) : undefined;
    if (d && ora) { metti(d, l, hhmm(Number(ora[1]) * 60 + Number(ora[2] ?? 0))); note.push(`${l.nome} è già prenotato ${nomeGiorno(d)} alle ${hhmm(Number(ora[1]) * 60 + Number(ora[2] ?? 0))}: l'ho bloccato a quell'ora.`); }
    else resto.push(l);
  }

  // 2. gli altri: prima i più vincolati (pochi giorni aperti, da prenotare), vicino a ciò che è già nel giorno
  const alChiuso = new Map<string, string[]>();
  const giorniPieni = giorni.length > 2 ? giorni.slice(1, -1) : giorni;
  const aperti = (l: Luogo) => giorni.filter((d) => apertoIl(l, d)).length;
  resto.sort((a, b) => aperti(a) - aperti(b) || Number(b.prenotare) - Number(a.prenotare) || (a.zona ?? '').localeCompare(b.zona ?? ''));
  for (const l of resto) {
    if (l.tipo === 'locale' && sere) continue; // i locali vanno la sera, sotto
    const candidati = [...giorniPieni, ...(giorni.length > 2 ? [primo, ultimo] : [])].filter((d) => apertoIl(l, d) && tempo.get(d)! >= l.durata);
    if (!candidati.length) { fuori.push({ luogo_id: l.id, motivo: aperti(l) ? 'Non c\'era spazio senza correre: potete scambiarlo con un altro luogo in Rivedi.' : 'È chiuso in tutti i giorni del viaggio.' }); continue; }
    const punti = (d: string) => (l.zona && zoneDi.get(d)!.has(l.zona) ? 100 : 0) + (piove(q, d) ? (l.allAperto ? -80 : 40) : 0) + tempo.get(d)! / 10;
    const d = candidati.sort((a, b) => punti(b) - punti(a))[0];
    metti(d, l, l.prenotare && l.tipo === 'monumento' && !voci.get(d)!.some((v) => v.ora_fissa) ? (inizio < '10:00' ? '10:00' : '11:00') : null);
    if (piove(q, d) && !l.allAperto) alChiuso.set(d, [...(alChiuso.get(d) ?? []), l.nome]);
    const chiusi = giorni.filter((x) => !apertoIl(l, x));
    if (chiusi.length) note.push(`${l.nome} è chiuso ${chiusi.map(nomeGiorno).join(' e ')}: l'ho messo ${nomeGiorno(d)}.`);
  }

  for (const [d, nomi] of alChiuso) note.push(`${nomeGiorno(d)} è prevista pioggia: lì ho messo ${nomi.join(' e ')}, al chiuso.`);

  // 3. le sere: dopo cena, dove avete chiesto
  if (sere) {
    const locali = L.filter((l) => l.tipo === 'locale' && !voci.get(primo)!.some((v) => v.luogo_id === l.id) && ![...voci.values()].flat().some((v) => v.luogo_id === l.id));
    const proposte = notte ? ['Serata nei ruin bar del quartiere ebraico', 'Passeggiata sul Danubio illuminato'] : ['Passeggiata sul Danubio illuminato', 'Mercatino di Natale con vin brulé'];
    giorniPieni.forEach((d, i) => {
      const loc = locali[i];
      if (loc) voci.get(d)!.push({ luogo_id: loc.id, testo: null, durata: loc.durata, ora_fissa: null });
      else if (i % 2 === 0 || notte) voci.get(d)!.push({ luogo_id: null, testo: proposte[i % proposte.length], durata: 60, ora_fissa: null });
    });
    note.push(notte ? 'Ho lasciato una sera vera dopo cena in quasi tutti i giorni pieni, con i locali del quartiere ebraico.' : 'Le sere sono leggere: una passeggiata dopo cena, il rientro lo calcola l\'app.');
  }
  for (const l of L.filter((x) => x.tipo === 'locale' && sere)) if (![...voci.values()].flat().some((v) => v.luogo_id === l.id)) fuori.push({ luogo_id: l.id, motivo: 'Le sere erano già piene: potete metterlo al posto di una passeggiata.' });

  const nomi = new Map(L.map((l) => [l.id, l]));
  return {
    inizio, limite_piedi: 20,
    giorni: giorni.map((d) => {
      const v = voci.get(d)!;
      const ls = v.map((x) => (x.luogo_id ? nomi.get(x.luogo_id) : undefined)).filter((x): x is Luogo => !!x);
      const titolo = d === primo && giorni.length > 1 && !ls.length ? 'Arrivo' : d === ultimo && giorni.length > 1 && !ls.length ? 'Partenza' : ls.length ? ls.slice(0, 2).map((l) => l.nome.replace(/^(Terme|Chiesa di|Museo di) /, '')).join(' e ') : 'Giornata libera';
      const zone = [...zoneDi.get(d)!];
      const tema = d === primo && arrivo !== null && arrivo > 17 * 60 ? 'si arriva la sera: cena e riposo' : d === ultimo && partenza !== null ? 'colazione con calma, poi l\'aeroporto' : piove(q, d) ? 'al chiuso, perché è prevista pioggia' : zone.length ? `a piedi tra ${zone.join(' e ')}` : 'senza programmi: decidete sul momento';
      return { data: d, titolo, tema, voci: v };
    }),
    fuori,
    note: [...new Set(note)].slice(0, 5).map((n) => n[0].toUpperCase() + n.slice(1)),
  };
});

// ---------- Rivedi a parole ----------

interface DatiRivedi { quadro: Quadro; piano: Piano; richiesta: string; giorno?: string }

registraSimulazione('consulente.rivedi', (r) => {
  const { quadro: q, piano, richiesta, giorno } = r.dati as DatiRivedi;
  const t = richiesta.toLowerCase();
  const luoghi = new Map(q.luoghi.map((l) => [l.id, l]));
  const g = piano.giorni.find((x) => x.data === giorno) ?? piano.giorni[0];
  const comeAI = (v: (typeof g.voci)[number]) => ({ luogo_id: v.luogoId ?? null, testo: v.luogoId ? null : v.testo ?? '', durata: v.durata, ora_fissa: v.bloccata !== undefined ? hhmm(v.bloccata) : null });
  const nomeV = (v: (typeof g.voci)[number]) => (v.luogoId ? luoghi.get(v.luogoId)?.nome ?? 'una tappa' : v.testo ?? 'una voce');
  if (!g) return { capito: 'Non c\'è ancora un piano da cambiare.', domanda: 'Volete che prepari prima una proposta?', giorni: [], spiegazione: '' };

  if (/legger|meno|stanc|calm|riposo/.test(t)) {
    const togliibili = g.voci.filter((v) => v.bloccata === undefined);
    if (!togliibili.length) return { capito: `Volete un ${nomeGiorno(g.data)} più leggero.`, domanda: 'Le tappe di questo giorno hanno tutte un orario fisso: quale spostiamo a un altro giorno?', giorni: [], spiegazione: '' };
    const via = [...togliibili].sort((a, b) => a.durata - b.durata)[0];
    return { capito: `Volete un ${nomeGiorno(g.data)} più leggero.`, domanda: null,
      giorni: [{ data: g.data, titolo: g.titolo, tema: 'più leggero, con una pausa', voci: [...g.voci.filter((v) => v !== via).map(comeAI), { luogo_id: null, testo: 'Pausa in un caffè storico', durata: 45, ora_fissa: null }] }],
      spiegazione: `Tolgo ${nomeV(via)}, la tappa più breve e facile da recuperare, e metto una pausa seduti. Il resto del giorno resta com'era.` };
  }
  const nuovo = q.luoghi.find((l) => t.includes(l.nome.toLowerCase()) || l.nome.toLowerCase().split(' ').some((p) => p.length > 4 && t.includes(p)));
  if (/aggiung|metti|inserisc|anche/.test(t) && nuovo && !g.voci.some((v) => v.luogoId === nuovo.id)) {
    const altrove = piano.giorni.find((x) => x.data !== g.data && x.voci.some((v) => v.luogoId === nuovo.id));
    const cambiati = [{ data: g.data, titolo: g.titolo, tema: g.tema ?? '', voci: [...g.voci.map(comeAI), { luogo_id: nuovo.id, testo: null, durata: nuovo.durata, ora_fissa: null }] }];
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
