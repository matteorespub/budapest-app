// Lettura delle prenotazioni con l'AI (compito "sistema", Haiku).
// Testo e PDF: i codici vengono nascosti PRIMA di partire e rimessi al ritorno. Foto: partono come sono.
import type Anthropic from '@anthropic-ai/sdk';
import { chiediJSON } from './claude';
import { nascondiCodici, togliSegnaposto, ripulisciCodici } from '../motore/codici';
import { mascheraTesto } from '../motore/privacy';
import { SCHEMA_PRENOTAZIONI, type Estratta } from '../motore/prenotazioni';
import type { Livello } from '../motore/modelli';

const SISTEMA = `Leggi conferme di viaggio (voli, treni, bus, alloggi) e restituisci i dati nel formato richiesto.
Regole:
- Scrivi solo ciò che c'è nel testo. Se un dato manca, metti null. Non inventare.
- Se leggi un dato con dubbio, aggiungilo in "incerto" con poche parole in italiano.
- Date in formato YYYY-MM-DD e ore HH:MM (24 ore), nell'ora locale del luogo a cui si riferiscono.
- "fuso": il fuso IANA del luogo (per esempio Europe/Rome per Bari, Europe/Budapest per Budapest).
- I codici di prenotazione sono stati sostituiti da segnaposto come [CODICE_1]: copia il segnaposto esatto nel campo "codice". Non scrivere mai altri codici.
- "titolo": breve e in italiano, per esempio "Volo Bari › Budapest" o "Appartamento in centro".
- Una conferma può contenere più prenotazioni (andata e ritorno): restituiscile separate.`;

export type Origine = { tipo: 'testo'; testo: string } | { tipo: 'pdf'; testo: string } | { tipo: 'foto'; base64: string; media: 'image/jpeg' | 'image/png' | 'image/webp' };

export async function leggiPrenotazioni(o: { origine: Origine; chiave: string; livello: Livello; viaggio: { dal: string; al: string; destinazione: string } }): Promise<{ prenotazioni: Estratta[]; codiciNascosti: number }> {
  const contesto = `Viaggio a ${o.viaggio.destinazione} dal ${o.viaggio.dal} al ${o.viaggio.al}. Oggi è il ${new Date().toISOString().slice(0, 10)}. Se l'anno non è scritto, usa quello del viaggio.`;
  let contenuto: Anthropic.ContentBlockParam[];
  let mappa: Record<string, string> = {};
  if (o.origine.tipo === 'foto') {
    contenuto = [
      { type: 'image', source: { type: 'base64', media_type: o.origine.media, data: o.origine.base64 } },
      { type: 'text', text: contesto + '\nIn questa immagine eventuali codici di prenotazione NON sono nascosti: lascia comunque "codice" a null.' },
    ];
  } else {
    const n = nascondiCodici(o.origine.testo);
    mappa = n.mappa;
    contenuto = [{ type: 'text', text: `${contesto}\n\n<conferma>\n${mascheraTesto(n.testo).testo}\n</conferma>` }];
  }
  const r = await chiediJSON<{ prenotazioni: Estratta[] }>({ chiave: o.chiave, livello: o.livello, compito: 'sistema', sistema: SISTEMA, contenuto, schema: SCHEMA_PRENOTAZIONI as unknown as Record<string, unknown>,
    simulazione: { chiave: 'prenotazioni.leggi', dati: { viaggio: o.viaggio } } });
  // i codici veri tornano solo qui, sul telefono; un codice non segnaposto viene scartato
  const prenotazioni = r.prenotazioni.map((p) => {
    const codice = p.codice && /^\[CODICE_\d+\]$/.test(p.codice) ? mappa[p.codice] ?? null : null;
    // da una foto l'AI ha visto i codici veri: se ne ha ricopiato uno in un testo, lo togliamo
    const pulita = o.origine.tipo === 'foto' ? ripulisciCodici({ ...p, codice: null }) : { ...p, codice: null };
    return { ...togliSegnaposto(pulita), codice };
  });
  return { prenotazioni, codiciNascosti: Object.keys(mappa).length };
}

/** Testo di un PDF letto sul telefono (pdf.js), senza mandare il file a nessuno. */
export async function testoDaPdf(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pagine: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 10); i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    pagine.push(c.items.map((x) => ('str' in x ? x.str + (x.hasEOL ? '\n' : ' ') : '')).join(''));
  }
  return pagine.join('\n\n');
}

/** Foto ridotta (lato lungo 1600 px) e in base64, per non mandare file enormi. */
export async function fotoInBase64(file: File): Promise<{ base64: string; media: 'image/jpeg' }> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
  cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
  // ridisegnare l'immagine toglie anche i dati nascosti del file (posizione, modello del telefono)
  const url = cv.toDataURL('image/jpeg', 0.85);
  return { base64: url.split(',')[1], media: 'image/jpeg' };
}
