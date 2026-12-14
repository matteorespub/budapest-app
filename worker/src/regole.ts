// Regole della Sentinella: funzioni pure, senza rete, testate. Il codice calcola, non l'AI.

export interface Citta { nome: string; lat: number; lng: number; fuso: string }
export interface Trasferimento { id: string; quando: string; descrizione: string }
export interface Volo { numero: string; data: string; partenza?: string }
export interface LuogoDelGiorno {
  id: string;
  nome: string;
  lat: number;
  lng: number;
  data: string; // AAAA-MM-GG, giorno in cui è nel piano
  dalle?: string; // HH:MM, orario previsto della visita
  alle?: string;
  apre?: string; // HH:MM, orario di apertura noto
  chiude?: string;
  allAperto: boolean;
}
/** Dati in chiaro che il telefono manda per i controlli (classe "quando serve"). Niente nomi, codici, indirizzo. */
export interface DatiSentinella { citta: Citta; trasferimenti: Trasferimento[]; voli: Volo[]; luoghi: LuogoDelGiorno[] }

export type TipoEvento = 'pioggia' | 'freddo' | 'caldo' | 'trasferimento' | 'riepilogo';
export interface Evento {
  chiave: string; // uguale per lo stesso avviso: non si ripete
  tipo: TipoEvento;
  titolo: string;
  testo: string;
  data: string;
  tocca: string[]; // id dei luoghi o dei trasferimenti toccati
  fonte: 'Open-Meteo';
  previsione: string; // quando è stata letta la previsione (ISO)
}

export interface OraMeteo { ora: string; temp: number; pioggia: number; codice: number } // ora locale "AAAA-MM-GGTHH:MM"

// Soglie (deterministiche, da rivedere con l'uso).
export const SOGLIE = { pioggiaForteMm: 2.5, pioggiaTrasferimentoMm: 5, freddoC: -5, caldoC: 33 } as const;
const CODICI_FORTI = new Set([65, 67, 75, 82, 86, 95, 96, 99]); // pioggia/neve forte, rovesci violenti, temporali
const CODICI_TRASFERIMENTO = new Set([75, 86, 95, 96, 99]); // neve forte e temporali

// ---------- controllo dei dati in arrivo ----------

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const ORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const ID = /^[A-Za-z0-9_.:-]{1,64}$/;

function testoBreve(x: unknown, campo: string, max = 120): string {
  if (typeof x !== 'string' || !x.trim() || x.length > max) throw new Error(`${campo}: testo mancante o troppo lungo (max ${max}).`);
  return x.trim();
}
function numero(x: unknown, campo: string, min: number, max: number): number {
  if (typeof x !== 'number' || !Number.isFinite(x) || x < min || x > max) throw new Error(`${campo}: numero non valido.`);
  return x;
}
function opzionale(x: unknown, re: RegExp, campo: string): string | undefined {
  if (x === undefined || x === null || x === '') return undefined;
  if (typeof x !== 'string' || !re.test(x)) throw new Error(`${campo}: formato non valido.`);
  return x;
}
function obbligatorio(x: unknown, re: RegExp, campo: string): string {
  if (typeof x !== 'string' || !re.test(x)) throw new Error(`${campo}: formato non valido.`);
  return x;
}
function elenco(x: unknown, campo: string, max: number): unknown[] {
  if (x === undefined) return [];
  if (!Array.isArray(x) || x.length > max) throw new Error(`${campo}: elenco non valido (max ${max}).`);
  return x;
}

export function validaSentinella(x: unknown): DatiSentinella {
  if (!x || typeof x !== 'object') throw new Error('Dati della Sentinella mancanti.');
  const d = x as Record<string, unknown>;
  const c = (d.citta ?? {}) as Record<string, unknown>;
  const fuso = testoBreve(c.fuso, 'citta.fuso', 60);
  try { new Intl.DateTimeFormat('en', { timeZone: fuso }); } catch { throw new Error('citta.fuso: fuso orario sconosciuto.'); }
  const citta: Citta = { nome: testoBreve(c.nome, 'citta.nome', 80), lat: numero(c.lat, 'citta.lat', -90, 90), lng: numero(c.lng, 'citta.lng', -180, 180), fuso };
  const trasferimenti = elenco(d.trasferimenti, 'trasferimenti', 20).map((t, i) => {
    const o = (t ?? {}) as Record<string, unknown>;
    const quando = testoBreve(o.quando, `trasferimenti[${i}].quando`, 40);
    if (Number.isNaN(Date.parse(quando))) throw new Error(`trasferimenti[${i}].quando: data e ora non valide.`);
    return { id: obbligatorio(o.id, ID, `trasferimenti[${i}].id`), quando, descrizione: testoBreve(o.descrizione, `trasferimenti[${i}].descrizione`) };
  });
  const voli = elenco(d.voli, 'voli', 10).map((v, i) => {
    const o = (v ?? {}) as Record<string, unknown>;
    return {
      numero: obbligatorio(typeof o.numero === 'string' ? o.numero.replace(/\s+/g, '').toUpperCase() : o.numero, /^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/, `voli[${i}].numero`),
      data: obbligatorio(o.data, DATA, `voli[${i}].data`),
      partenza: opzionale(o.partenza, ORA, `voli[${i}].partenza`),
    };
  });
  const luoghi = elenco(d.luoghi, 'luoghi', 200).map((l, i) => {
    const o = (l ?? {}) as Record<string, unknown>;
    if (typeof o.allAperto !== 'boolean') throw new Error(`luoghi[${i}].allAperto: serve vero o falso.`);
    return {
      id: obbligatorio(o.id, ID, `luoghi[${i}].id`),
      nome: testoBreve(o.nome, `luoghi[${i}].nome`),
      lat: numero(o.lat, `luoghi[${i}].lat`, -90, 90),
      lng: numero(o.lng, `luoghi[${i}].lng`, -180, 180),
      data: obbligatorio(o.data, DATA, `luoghi[${i}].data`),
      dalle: opzionale(o.dalle, ORA, `luoghi[${i}].dalle`),
      alle: opzionale(o.alle, ORA, `luoghi[${i}].alle`),
      apre: opzionale(o.apre, ORA, `luoghi[${i}].apre`),
      chiude: opzionale(o.chiude, ORA, `luoghi[${i}].chiude`),
      allAperto: o.allAperto,
    };
  });
  return { citta, trasferimenti, voli, luoghi };
}

// ---------- tempo locale ----------

/** Data (AAAA-MM-GG) e minuti dalla mezzanotte nel fuso della città. */
export function oraLocale(t: Date, fuso: string): { data: string; minuti: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(t)
      .map((x) => [x.type, x.value]),
  );
  return { data: `${p.year}-${p.month}-${p.day}`, minuti: Number(p.hour) * 60 + Number(p.minute) };
}

export function giornoDopo(data: string): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

const minuti = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hh = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const uno = (n: number) => (Math.round(n * 10) / 10).toLocaleString('it-IT');
const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const nomeGiorno = (data: string) => GIORNI[new Date(`${data}T12:00:00Z`).getUTCDay()];

/** Il 7:30 del mattino nella città (il controllo gira ogni 30 minuti: si prende la mezz'ora 7:30-7:59). */
export function eOraDelRiepilogo(t: Date, fuso: string): boolean {
  const m = oraLocale(t, fuso).minuti;
  return m >= 450 && m < 480;
}

/** Giorni da controllare adesso: oggi e domani (ora locale), solo se nel viaggio c'è qualcosa. */
export function giorniDaControllare(d: DatiSentinella, t: Date): string[] {
  const oggi = oraLocale(t, d.citta.fuso).data;
  const giorni = new Set([...d.luoghi.map((l) => l.data), ...d.trasferimenti.map((x) => oraLocale(new Date(x.quando), d.citta.fuso).data)]);
  return [oggi, giornoDopo(oggi)].filter((g) => giorni.has(g));
}

// ---------- meteo ----------

export interface RispostaOpenMeteo { hourly?: { time?: string[]; temperature_2m?: number[]; precipitation?: number[]; weather_code?: number[] } }

export function oreDaOpenMeteo(r: RispostaOpenMeteo): OraMeteo[] {
  const h = r.hourly;
  if (!h?.time) return [];
  return h.time.map((ora, i) => ({ ora, temp: h.temperature_2m?.[i] ?? NaN, pioggia: h.precipitation?.[i] ?? 0, codice: h.weather_code?.[i] ?? 0 }));
}

export function urlOpenMeteo(c: Citta, dal: string, al: string): string {
  return `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lng}&hourly=temperature_2m,precipitation,weather_code&timezone=${encodeURIComponent(c.fuso)}&start_date=${dal}&end_date=${al}`;
}

/** Finestra della visita: orario previsto, altrimenti orario di apertura, altrimenti 9-18. */
function finestra(l: LuogoDelGiorno): [number, number] {
  const da = l.dalle ?? l.apre ?? '09:00';
  const a = l.alle ?? l.chiude ?? '18:00';
  return [minuti(da), Math.max(minuti(a), minuti(da) + 60)];
}

function oreNellaFinestra(ore: OraMeteo[], data: string, da: number, a: number, dopo: { data: string; minuti: number }): OraMeteo[] {
  return ore.filter((o) => {
    if (o.ora.slice(0, 10) !== data) return false;
    const m = minuti(o.ora.slice(11, 16));
    if (m + 60 <= da || m >= a) return false; // l'ora deve sovrapporsi alla visita
    return data > dopo.data || m + 60 > dopo.minuti; // solo ore non ancora passate
  });
}

/** Avvisi di meteo su luoghi all'aperto e trasferimenti fissati, per i giorni indicati. */
export function valutaMeteo(d: DatiSentinella, ore: OraMeteo[], giorni: string[], t: Date): Evento[] {
  const adesso = oraLocale(t, d.citta.fuso);
  const previsione = t.toISOString();
  const eventi: Evento[] = [];
  for (const l of d.luoghi) {
    if (!l.allAperto || !giorni.includes(l.data)) continue;
    const [da, a] = finestra(l);
    const fin = oreNellaFinestra(ore, l.data, da, a, adesso);
    if (!fin.length) continue;
    const quando = `${nomeGiorno(l.data)} ${Number(l.data.slice(8))}`;
    const forti = fin.filter((o) => o.pioggia >= SOGLIE.pioggiaForteMm || CODICI_FORTI.has(o.codice));
    if (forti.length) {
      const mm = forti.reduce((s, o) => s + o.pioggia, 0);
      const inizio = forti[0].ora.slice(11, 16), fine = hh(minuti(forti[forti.length - 1].ora.slice(11, 16)) + 60);
      eventi.push({
        chiave: `pioggia:${l.id}:${l.data}`, tipo: 'pioggia', data: l.data, tocca: [l.id], fonte: 'Open-Meteo', previsione,
        titolo: `Pioggia forte durante ${l.nome}`,
        testo: `${quando}: previsti circa ${uno(mm)} mm tra le ${inizio} e le ${fine}, mentre siete all'aperto. Conviene pensare a un'alternativa al chiuso o spostare la visita.`,
      });
    }
    const temps = fin.map((o) => o.temp).filter(Number.isFinite);
    if (!temps.length) continue;
    const min = Math.min(...temps), max = Math.max(...temps);
    if (min <= SOGLIE.freddoC) {
      eventi.push({
        chiave: `freddo:${l.id}:${l.data}`, tipo: 'freddo', data: l.data, tocca: [l.id], fonte: 'Open-Meteo', previsione,
        titolo: `Molto freddo durante ${l.nome}`,
        testo: `${quando}: fino a ${uno(min)} °C mentre siete all'aperto. Vestitevi a strati e tenete la visita breve.`,
      });
    }
    if (max >= SOGLIE.caldoC) {
      eventi.push({
        chiave: `caldo:${l.id}:${l.data}`, tipo: 'caldo', data: l.data, tocca: [l.id], fonte: 'Open-Meteo', previsione,
        titolo: `Molto caldo durante ${l.nome}`,
        testo: `${quando}: fino a ${uno(max)} °C mentre siete all'aperto. Acqua, ombra e pause.`,
      });
    }
  }
  for (const x of d.trasferimenti) {
    const loc = oraLocale(new Date(x.quando), d.citta.fuso);
    if (!giorni.includes(loc.data) || (loc.data === adesso.data && loc.minuti < adesso.minuti)) continue;
    const ora = ore.find((o) => o.ora.slice(0, 10) === loc.data && Math.floor(minuti(o.ora.slice(11, 16)) / 60) === Math.floor(loc.minuti / 60));
    if (!ora || !(ora.pioggia >= SOGLIE.pioggiaTrasferimentoMm || CODICI_TRASFERIMENTO.has(ora.codice))) continue;
    eventi.push({
      chiave: `trasferimento:${x.id}`, tipo: 'trasferimento', data: loc.data, tocca: [x.id], fonte: 'Open-Meteo', previsione,
      titolo: `Maltempo all'ora di: ${x.descrizione}`,
      testo: `${nomeGiorno(loc.data)} alle ${hh(loc.minuti)} sono previsti ${CODICI_TRASFERIMENTO.has(ora.codice) ? 'temporali o neve forte' : `${uno(ora.pioggia)} mm di pioggia`}. Partite con più margine.`,
    });
  }
  return eventi;
}

/** Riepilogo del mattino (alle 7:30 nella città), solo nei giorni del viaggio. */
export function riepilogoMattina(d: DatiSentinella, ore: OraMeteo[], t: Date): Evento | null {
  if (!eOraDelRiepilogo(t, d.citta.fuso)) return null;
  const oggi = oraLocale(t, d.citta.fuso).data;
  if (!giorniDaControllare(d, t).includes(oggi)) return null;
  const delGiorno = ore.filter((o) => o.ora.slice(0, 10) === oggi && minuti(o.ora.slice(11, 16)) >= 7 * 60 && minuti(o.ora.slice(11, 16)) < 23 * 60);
  const temps = delGiorno.map((o) => o.temp).filter(Number.isFinite);
  if (!temps.length) return null;
  const piove = delGiorno.filter((o) => o.pioggia >= 0.5);
  const aperto = d.luoghi.filter((l) => l.data === oggi && l.allAperto).length;
  const pioggia = piove.length
    ? `pioggia tra le ${piove[0].ora.slice(11, 16)} e le ${hh(minuti(piove[piove.length - 1].ora.slice(11, 16)) + 60)}`
    : 'niente pioggia prevista';
  return {
    chiave: `riepilogo:${oggi}`, tipo: 'riepilogo', data: oggi, tocca: [], fonte: 'Open-Meteo', previsione: t.toISOString(),
    titolo: `Buongiorno: oggi a ${d.citta.nome}`,
    testo: `Da ${uno(Math.min(...temps))} a ${uno(Math.max(...temps))} °C, ${pioggia}.${aperto ? ` Tappe all'aperto oggi: ${aperto}.` : ''}`,
  };
}

// ---------- voli ----------

/**
 * Punto di estensione per i voli. Oggi non esiste una fonte gratuita e affidabile senza chiave
 * per ritardi e cancellazioni: non inventiamo nulla e restituiamo nessun evento.
 * Quando Matteo sceglierà una fonte (con chiave), il controllo si aggiunge qui.
 */
export async function controllaVoli(_voli: Volo[], _t: Date): Promise<Evento[]> {
  return [];
}
