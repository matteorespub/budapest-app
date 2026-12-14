// Date e orari del viaggio, sempre nel fuso della destinazione o di partenza indicato.

/** "2026-12-15" -> numero di notti tra due date (calendario). */
export function notti(dal: string, al: string): number {
  return Math.round((Date.UTC(+al.slice(0, 4), +al.slice(5, 7) - 1, +al.slice(8, 10)) - Date.UTC(+dal.slice(0, 4), +dal.slice(5, 7) - 1, +dal.slice(8, 10))) / 86400000);
}

/** Istante assoluto da data e ora locali in un fuso ("2026-12-15", "18:40", "Europe/Budapest"). */
export function istante(data: string, ora: string, fuso: string): Date {
  const [y, m, d] = data.split('-').map(Number);
  const [h, mi] = ora.split(':').map(Number);
  let t = Date.UTC(y, m - 1, d, h, mi);
  // correzione per lo scarto del fuso (due passaggi bastano anche a cavallo dell'ora legale)
  for (let i = 0; i < 2; i++) t = Date.UTC(y, m - 1, d, h, mi) - scarto(new Date(t), fuso);
  return new Date(t);
}

function scarto(d: Date, fuso: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(d).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - d.getTime() + d.getMilliseconds();
}

export function oraIn(d: Date, fuso: string): string {
  return new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: fuso }).format(d);
}

export function giornoIn(d: Date, fuso: string): string {
  return new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: fuso }).format(d);
}

export function dataBreve(iso: string): string {
  return new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'long' }).format(new Date(iso + 'T12:00:00Z'));
}

/** Conto alla rovescia leggibile: "tra 3 giorni", "domani", "tra 5 ore", "tra 20 minuti", "adesso". */
export function contoAllaRovescia(adesso: Date, quando: Date, fuso: string): { numero: string; unita: string } | null {
  const ms = quando.getTime() - adesso.getTime();
  if (ms <= 0) return null;
  const min = Math.round(ms / 60000);
  if (min < 60) return { numero: String(min), unita: min === 1 ? 'minuto' : 'minuti' };
  const ore = Math.round(min / 60);
  const giorni = notti(new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(adesso), new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(quando));
  if (giorni <= 0 || ore < 24) return { numero: String(ore), unita: ore === 1 ? 'ora' : 'ore' };
  if (giorni === 1) return { numero: '1', unita: 'giorno' };
  return { numero: String(giorni), unita: 'giorni' };
}

/** Il giorno di calendario dopo (o prima, con n negativo) una data YYYY-MM-DD. */
export function sposta(data: string, n: number): string {
  const d = new Date(data + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
