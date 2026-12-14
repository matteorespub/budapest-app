// Cosa nota il Consulente leggendo il parco: lo calcola il codice, sui dati veri (tipi, doppioni, lacune,
// chiusure nei vostri giorni, pioggia contro luoghi all'aperto, zone e distanze). Nessuna frase preimpostata:
// se una cosa non c'è, non si dice.

import { NOMI_GIORNO, giornoSettimana, orariDel, hm, type Luogo, type Idea, type TipoLuogo, type Punto } from './piano';
import { distanzaKm } from './mappe';
import type { MeteoGiorno } from './servizi';

export interface GiornoOss { data: string; finestra?: { da?: number; a?: number }; meteo?: MeteoGiorno }
export interface Nota { k: 'doppione' | 'buco' | 'vincolo' | 'meteo' | 'zone' | 'fisso' | 'prenotare' | 'idee'; titolo: string; testo: string }
export interface Osservazioni {
  perTipo: { tipo: TipoLuogo; nome: string; n: number; doppio: boolean }[];
  note: Nota[];
  giorniPieni: number;
  /** quanti luoghi entrano, a ritmo medio, nei giorni che avete */
  entrano: number;
  zone: string[];
}

export const GRUPPI: Record<TipoLuogo, string> = { monumento: 'Monumenti', chiesa: 'Chiese e sinagoghe', museo: 'Musei', vista: 'Panorami', terme: 'Terme', mercato: 'Mercati e cibo', passeggiata: 'Passeggiate e parchi', spettacolo: 'Spettacoli', locale: 'Locali e caffè', altro: 'Altro' };
const PLURALE: Partial<Record<TipoLuogo, string>> = { terme: 'terme', chiesa: 'chiese', museo: 'musei', vista: 'panorami', monumento: 'monumenti' };
const NUMERI = ['zero', 'un', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci'];
const numero = (n: number) => NUMERI[n] ?? String(n);
const maiusc = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const nomeGiorno = (d: string) => `${NOMI_GIORNO[giornoSettimana(d)]} ${Number(d.slice(8))}`;
const elenco = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}`);

/** Un posto per la sera: uno spettacolo, o un locale aperto fino a tardi (o di cui non si sanno gli orari). */
export const eSerale = (l: Luogo) => l.tipo === 'spettacolo' || (l.tipo === 'locale' && (l.orari === null || l.orari.some((o) => o.chiude >= 22 * 60)));

/** Minuti utili di un giorno: dalla prima uscita possibile al rientro possibile. */
function utili(g: GiornoOss): number {
  const da = Math.max(g.finestra?.da ?? 9 * 60 + 30, 9 * 60 + 30);
  const a = Math.min(g.finestra?.a ?? 22 * 60, 22 * 60);
  return Math.max(0, a - da);
}
const piove = (m?: MeteoGiorno) => !!m && (m.sintesi === 'pioggia' || m.pioggia.length >= 3);

export function osserva(o: { luoghi: Luogo[]; idee: Idea[]; giorni: GiornoOss[]; alloggio?: Punto }): Osservazioni {
  const L = o.luoghi.filter((l) => l.stato === 'parco');
  const note: Nota[] = [];

  // per tipo
  const conta = new Map<TipoLuogo, Luogo[]>();
  for (const l of L) conta.set(l.tipo, [...(conta.get(l.tipo) ?? []), l]);
  const doppio = (t: TipoLuogo, n: number) => (t === 'terme' ? n >= 2 : !!PLURALE[t] && t !== 'monumento' && n >= 3);
  const perTipo = [...conta].map(([tipo, ls]) => ({ tipo, nome: GRUPPI[tipo], n: ls.length, doppio: doppio(tipo, ls.length) })).sort((a, b) => b.n - a.n);

  for (const t of perTipo.filter((x) => x.doppio)) {
    const ls = conta.get(t.tipo)!;
    note.push({ k: 'doppione', titolo: `${maiusc(numero(ls.length))} ${PLURALE[t.tipo]}`, testo: t.tipo === 'terme'
      ? `${elenco(ls.map((l) => l.nome))} sono mezze giornate molto simili. Una basta; tutte e due solo se le terme sono un motivo del viaggio.`
      : `${elenco(ls.map((l) => l.nome))}: in pochi giorni rischiano di somigliarsi. Vi chiedo quali tenere.` });
  }

  // chiusure e orari corti nei giorni del viaggio (solo se gli orari si conoscono)
  const vincoli: string[] = [];
  for (const l of L) {
    if (l.fisso) continue;
    const chiusi: string[] = [], corti: string[] = [];
    for (const g of o.giorni) {
      const or = orariDel(l, giornoSettimana(g.data));
      if (or === null) continue;
      if (or.length === 0) chiusi.push(nomeGiorno(g.data));
      else { const ch = Math.max(...or.map((x) => x.chiude)); if (ch <= 15 * 60) corti.push(`${nomeGiorno(g.data)} chiude alle ${hm(ch)}`); }
    }
    const parti = [chiusi.length ? `è chiuso ${elenco(chiusi)}` : '', ...corti].filter(Boolean);
    if (parti.length && chiusi.length < o.giorni.length) vincoli.push(`${l.nome} ${parti.join(', ')}`);
  }
  if (vincoli.length) note.push({ k: 'vincolo', titolo: vincoli.length === 1 ? 'Un orario da rispettare' : `${maiusc(numero(vincoli.length))} orari da rispettare`, testo: `${vincoli.join('; ')}.` });

  // già prenotati
  const fissi = L.filter((l) => l.fisso);
  if (fissi.length) note.push({ k: 'fisso', titolo: fissi.length === 1 ? 'Un orario fisso' : `${maiusc(numero(fissi.length))} orari fissi`, testo: `${fissi.map((l) => `${l.nome} ${nomeGiorno(l.fisso!.data)} alle ${hm(l.fisso!.ora)}`).join('; ')}: resta bloccato a quell'ora, il resto del giorno gli gira intorno.` });

  // meteo contro luoghi all'aperto
  const pioggia = o.giorni.filter((g) => piove(g.meteo));
  if (pioggia.length) {
    const aperti = L.filter((l) => l.allAperto);
    const quando = pioggia.map((g) => `${nomeGiorno(g.data)}${g.meteo!.pioggia.length ? ` (${g.meteo!.pioggia[0]}-${g.meteo!.pioggia.at(-1)! + 1})` : ''}`);
    note.push({ k: 'meteo', titolo: `Pioggia ${elenco(pioggia.map((g) => nomeGiorno(g.data)))}`, testo: `Previsione per ${elenco(quando)}. ${aperti.length ? `${aperti.length === 1 ? 'Un luogo del parco è' : `${maiusc(numero(aperti.length))} luoghi del parco sono`} all'aperto (${elenco(aperti.slice(0, 4).map((l) => l.nome))}): quei giorni li evito.` : 'Il parco è quasi tutto al chiuso: va bene anche con la pioggia.'}` });
  }

  // lacune: le sere e il mangiare
  const serali = L.filter(eSerale);
  if (L.length >= 3 && !serali.length) note.push({ k: 'buco', titolo: 'Niente per le sere', testo: 'A dicembre fa buio verso le 16: nel parco non c\'è un locale né uno spettacolo. Vi chiedo come volete passarle.' });
  const cibo = L.filter((l) => l.tipo === 'mercato' || l.tipo === 'locale');
  if (L.length >= 3 && !cibo.length) note.push({ k: 'buco', titolo: 'Nessun posto per mangiare', testo: 'I pasti restano liberi negli orari giusti, vicino a dove siete. Se avete un posto in mente, scrivetelo.' });

  // zone e distanze dall'alloggio
  const perZona = new Map<string, Luogo[]>();
  for (const l of L) if (l.zona) perZona.set(l.zona, [...(perZona.get(l.zona) ?? []), l]);
  const zone = [...perZona.keys()];
  if (zone.length >= 2) {
    const lontani = o.alloggio ? L.filter((l) => !Number.isNaN(l.lat) && distanzaKm(l, o.alloggio!) > 3) : [];
    const gruppi = [...perZona].sort((a, b) => b[1].length - a[1].length).slice(0, 3).map(([z, ls]) => `${z} (${ls.length})`);
    note.push({ k: 'zone', titolo: `${maiusc(numero(zone.length))} zone`, testo: `${elenco(gruppi)}${zone.length > 3 ? ' e altre' : ''}: metto insieme i luoghi vicini.${lontani.length ? ` ${elenco(lontani.map((l) => l.nome))} ${lontani.length === 1 ? 'è' : 'sono'} a più di 3 km dall'alloggio: lì servono i mezzi.` : ''}` });
  }

  const daPrenotare = L.filter((l) => l.prenotare && !l.fisso);
  if (daPrenotare.length) note.push({ k: 'prenotare', titolo: 'Da prenotare', testo: `${elenco(daPrenotare.map((l) => l.nome))}: quando il giorno è deciso ve lo ricordo.` });

  if (o.idee.length) note.push({ k: 'idee', titolo: o.idee.length === 1 ? 'Un\'idea da chiarire' : `${maiusc(numero(o.idee.length))} idee da chiarire`, testo: `${o.idee.map((i) => `«${i.testo}»`).join(', ')}: ve le chiarisco nelle domande.` });

  const giorniPieni = o.giorni.filter((g) => utili(g) >= 6 * 60).length;
  const parziali = o.giorni.filter((g) => utili(g) >= 3 * 60 && utili(g) < 6 * 60).length;
  return { perTipo, note, giorniPieni, entrano: giorniPieni * 3 + parziali, zone };
}

/** Il messaggio del Consulente in Raccogli: solo cose vere, sul viaggio e sul parco. */
export function messaggioRaccogli(o: Osservazioni, n: { luoghi: number; idee: number; arrivo?: string }): string {
  if (!n.luoghi && !n.idee) return `Conosco già date, voli e alloggio${n.arrivo ? ` (arrivate ${n.arrivo})` : ''}. Ditemi cosa volete vedere o fare, anche in modo vago: ogni luogo lo cerco e lo verifico sulla mappa, le idee le chiariamo insieme dopo.`;
  const parti = [`Nel parco ${n.luoghi === 1 ? 'c\'è un luogo' : `ci sono ${n.luoghi} luoghi`}${o.zone.length > 1 ? ` in ${o.zone.length} zone` : ''}${n.idee ? ` e ${n.idee === 1 ? 'un\'idea' : `${n.idee} idee`} da chiarire` : ''}.`];
  if (o.giorniPieni) parti.push(`Avete ${o.giorniPieni} ${o.giorniPieni === 1 ? 'giorno pieno' : 'giorni pieni'}: a ritmo medio ne entrano circa ${o.entrano}.`);
  const salienti = o.note.filter((x) => x.k === 'doppione' || x.k === 'buco' || x.k === 'fisso').slice(0, 2);
  if (salienti.length) parti.push(`Noto: ${salienti.map((x) => x.titolo.toLowerCase()).join(', ')}.`);
  parti.push(n.luoghi < 3 ? 'Aggiungete altro: luoghi, tipi di posto o idee.' : 'Quando avete finito, chiariamo insieme.');
  return parti.join(' ');
}
