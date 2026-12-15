// Risposte simulate della lettura delle prenotazioni (compito "sistema").
// Testo e PDF: si leggono davvero dal testo (date, orari, segnaposto dei codici). Foto: non si può guardare l'immagine,
// quindi si distingue dalla forma: larga = carta d'imbarco, alta = screenshot di una mail (vedi app/e2e/documenti/).

import { registraSimulazione } from '../simulato';
import type { Estratta } from '../../motore/prenotazioni';

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

/** Larghezza e altezza di un JPEG o PNG in base64 (dall'intestazione del file), null se non si capisce. */
export function dimensioni(b64: string): { w: number; h: number } | null {
  const bin = atob(b64.slice(0, 120_000));
  const b = (i: number) => bin.charCodeAt(i);
  if (b(0) === 0x89 && bin.slice(1, 4) === 'PNG') return { w: (b(16) << 24) | (b(17) << 16) | (b(18) << 8) | b(19), h: (b(20) << 24) | (b(21) << 16) | (b(22) << 8) | b(23) };
  if (b(0) !== 0xff || b(1) !== 0xd8) return null;
  let i = 2;
  while (i < bin.length - 9) {
    if (b(i) !== 0xff) { i++; continue; }
    const m = b(i + 1);
    if (m >= 0xc0 && m <= 0xc3) return { h: (b(i + 5) << 8) | b(i + 6), w: (b(i + 7) << 8) | b(i + 8) };
    i += 2 + ((b(i + 2) << 8) | b(i + 3));
  }
  return null;
}

/** Date nel testo: 15/12/2026, 15.12.26, 15 dicembre 2026 → YYYY-MM-DD (anno del viaggio se manca). */
function date(t: string, anno: string): string[] {
  const out: string[] = [];
  for (const m of t.matchAll(/\b(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?\b/g)) {
    const a = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : anno;
    if (Number(m[2]) >= 1 && Number(m[2]) <= 12) out.push(`${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  }
  for (const m of t.toLowerCase().matchAll(new RegExp(`\\b(\\d{1,2}) (${MESI.join('|')})(?: (\\d{4}))?`, 'g'))) out.push(`${m[3] ?? anno}-${String(MESI.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  return out;
}
const orari = (t: string) => [...t.matchAll(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b(?![/.]\d)/g)].map((m) => `${m[1].padStart(2, '0')}:${m[2]}`);
const segnaposto = (t: string) => t.match(/\[CODICE_\d+\]/)?.[0] ?? null;
const ospiti = (t: string) => Number(t.match(/(\d)\s*(?:passegger|ospit|adult|persone|viaggiator)/i)?.[1]) || null;
const prezzo = (t: string) => { const m = t.match(/(?:€\s*(\d+(?:[.,]\d{1,2})?)|(\d+(?:[.,]\d{1,2})?)\s*(?:€|EUR))/); return m ? { importo: Number((m[1] ?? m[2]).replace(',', '.')), valuta: 'EUR' } : null; };

const vuoto = { compagnia: null, numero: null, partenza: null, arrivo: null, alloggio: null, ospiti: null, codice: null, passeggeri: [] as string[], prezzo: null, incerto: [] as string[] };

function daTesto(t: string, anno: string, dal?: string, al?: string): Estratta[] {
  const T = t.toLowerCase();
  // le date del viaggio prima (una conferma contiene anche la data di emissione)
  const tutte = date(t, anno), nelViaggio = dal && al ? tutte.filter((x) => x >= dal && x <= al) : [];
  const d = nelViaggio.length ? nelViaggio : tutte, o = orari(t);
  const oraDopo = (re: RegExp) => { const i = t.search(re); return i < 0 ? null : orari(t.slice(i))[0] ?? null; };
  if (/check-?in|appartament|apartman|alloggio|hotel|soggiorno|notti/.test(T)) {
    const nome = t.match(/(?:[A-ZÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüű]+ ){1,3}(?:Apartman|Apartments?|Hotel|Residence)\b/)?.[0]?.trim() ?? t.match(/(?:Appartamento|Hotel) [A-Z][^\n,.·]{0,30}/)?.[0]?.trim() ?? null;
    const indirizzo = t.match(/\[INDIRIZZO_\d+\]/)?.[0] ?? t.match(/[A-ZÁÉÍÓÖŐÚÜŰ][\wáéíóöőúüű]+(?: [\wáéíóöőúüű]+)? (?:utca|út|tér|körút|krt\.?|u\.)\s*\d+[^\n]{0,30}/)?.[0]?.replace(/^(?:Indirizzo|Address|Cím)\s+/i, '').trim() ?? null;
    const checkout = oraDopo(/check-?out|partenza/i);
    return [{ ...vuoto, tipo: 'alloggio', titolo: nome ?? 'Alloggio', ospiti: ospiti(t), codice: segnaposto(t), prezzo: prezzo(t.slice(Math.max(0, t.search(/totale/i)))),
      alloggio: { nome, indirizzo, checkin_data: d[0] ?? null, checkin_ora: oraDopo(/check-?in|arrivo/i) ?? o[0] ?? null, checkout_data: d.at(-1) !== d[0] ? d.at(-1)! : null, checkout_ora: checkout },
      incerto: [!indirizzo ? 'indirizzo' : '', !checkout ? 'ora del check-out' : ''].filter(Boolean) }];
  }
  if (/treno|trenitalia|regionale|frecc|italo|binario/.test(T)) {
    const staz = [...t.matchAll(/\b([A-Z][a-zà-ù]+(?: (?:del|di|de) [A-Z][a-zà-ù]+| Centrale)?)\b(?=\s*(?:\d{1,2}[:.]\d{2}|›|->|→|-\s*[A-Z]))/g)].map((m) => m[1]);
    const da = staz[0] ?? null, a = staz.find((s) => s !== da) ?? (/bari/i.test(t) ? 'Bari Centrale' : null);
    return [{ ...vuoto, tipo: 'treno', titolo: `Treno ${da ?? '?'} › ${a ?? '?'}`, compagnia: /trenitalia|regionale/.test(T) ? 'Trenitalia' : null, numero: t.match(/(?:regionale|treno|R)\s*(\d{4,5})/i)?.[1] ?? null,
      partenza: { luogo: da, codice: null, data: d[0] ?? null, ora: o[0] ?? null, fuso: 'Europe/Rome' }, arrivo: { luogo: a, codice: null, data: d[0] ?? null, ora: o[1] ?? null, fuso: 'Europe/Rome' },
      ospiti: ospiti(t), codice: segnaposto(t), prezzo: prezzo(t), incerto: !da ? ['stazione di partenza'] : [] }];
  }
  // volo: andata e, se ci sono due date, ritorno
  const num = [...t.matchAll(/\b([A-Z0-9]{2})\s?(\d{3,4})\b/g)].map((m) => `${m[1]} ${m[2]}`).filter((x) => !/^\d+ \d+$/.test(x));
  const comp = /ryanair/.test(T) ? 'Ryanair' : /wizz/.test(T) ? 'Wizz Air' : null;
  const andata = (i: number, da: [string, string, string], a: [string, string, string]): Estratta => ({ ...vuoto, tipo: 'volo', titolo: `Volo ${da[0]} › ${a[0]}`, compagnia: comp, numero: num[i] ?? null,
    partenza: { luogo: da[0], codice: da[1], data: d[i] ?? null, ora: o[i * 2] ?? null, fuso: da[2] }, arrivo: { luogo: a[0], codice: a[1], data: d[i] ?? null, ora: o[i * 2 + 1] ?? null, fuso: a[2] },
    ospiti: ospiti(t), codice: segnaposto(t), passeggeri: [...new Set(t.match(/\[NOME_\d+\]/g) ?? [])], prezzo: i === 0 ? prezzo(t) : null, incerto: o[i * 2 + 1] ? [] : ['orario di arrivo'] });
  const BRI: [string, string, string] = ['Bari', 'BRI', 'Europe/Rome'], BUD: [string, string, string] = ['Budapest', 'BUD', 'Europe/Budapest'];
  const out = [andata(0, BRI, BUD)];
  if (d.length > 1 && d[1] !== d[0]) out.push(andata(1, BUD, BRI));
  return out;
}

const CARTE = ['MS MARTA ROSSINI', 'MR DAVIDE ROSSINI'];
let carteLette = 0;

registraSimulazione('prenotazioni.leggi', (r) => {
  const v = (r.dati as { viaggio?: { dal: string; al: string } } | undefined)?.viaggio;
  const anno = v?.dal.slice(0, 4) ?? '2026';
  if (!r.conAllegato) return { prenotazioni: daTesto(r.testo.replace(/^[\s\S]*?<conferma>/, ''), anno, v?.dal, v?.al) };
  const img = r.contenuto.find((b) => b.type === 'image');
  const dim = img && img.type === 'image' && img.source.type === 'base64' ? dimensioni(img.source.data) : null;
  if (dim && dim.h > dim.w) {
    // screenshot di una mail: la conferma del treno regionale per Bari (app/e2e/documenti/mail-treno.png)
    return { prenotazioni: [{ ...vuoto, tipo: 'treno', titolo: 'Treno Gioia del Colle › Bari Centrale', compagnia: 'Trenitalia', numero: '12671',
      partenza: { luogo: 'Gioia del Colle', codice: null, data: '2026-12-15', ora: '14:10', fuso: 'Europe/Rome' }, arrivo: { luogo: 'Bari Centrale', codice: null, data: '2026-12-15', ora: '14:52', fuso: 'Europe/Rome' },
      ospiti: 2, codice: null, prezzo: { importo: 9.8, valuta: 'EUR' }, incerto: [] }] };
  }
  // carta d'imbarco: un passeggero, l'orario d'arrivo non c'è (lo stima l'app dalla tratta).
  // Le due carte di prova hanno la stessa forma: la simulazione le alterna (prima Marta, poi Davide), come i file di e2e/documenti.
  const nome = CARTE[carteLette++ % CARTE.length];
  return { prenotazioni: [{ ...vuoto, tipo: 'volo', titolo: 'Volo Bari › Budapest', compagnia: 'Ryanair', numero: 'FR 4517',
    partenza: { luogo: 'Bari', codice: 'BRI', data: '2026-12-15', ora: '18:40', fuso: 'Europe/Rome' }, arrivo: { luogo: 'Budapest', codice: 'BUD', data: '2026-12-15', ora: null, fuso: 'Europe/Budapest' },
    ospiti: 1, codice: 'K7QX2M', passeggeri: [nome], prezzo: null, incerto: ['orario di arrivo: sulla carta d\'imbarco non c\'è'] }] };
});
