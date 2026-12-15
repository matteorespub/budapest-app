// Soluzioni con i mezzi pubblici tra due punti, come in un'app di trasporti: più alternative, ognuna con
// orari, linee, fermate, cambi e tratti a piedi. I dati vengono da Google Routes (modo TRANSIT);
// qui c'è solo la lettura della risposta e i conti, che si possono provare senza rete.

export type Veicolo = 'bus' | 'tram' | 'metro' | 'treno' | 'filobus' | 'nave' | 'altro';
export type Passo =
  | { tipo: 'piedi'; minuti: number; metri: number }
  | { tipo: 'mezzo'; veicolo: Veicolo; linea: string; colore?: string; testoColore?: string; direzione?: string; da: string; a: string; parte: string; arriva: string; fermate?: number; ogniMin?: number; gestore?: string };
export interface Soluzione { parte: string; arriva: string; minuti: number; cambi: number; piedi: number; passi: Passo[] }

interface DettaglioG {
  stopDetails?: { departureStop?: { name?: string }; arrivalStop?: { name?: string }; departureTime?: string; arrivalTime?: string };
  headsign?: string; headway?: string; stopCount?: number;
  transitLine?: { name?: string; nameShort?: string; color?: string; textColor?: string; vehicle?: { type?: string }; agencies?: { name?: string }[] };
}
interface PassoG { travelMode?: string; staticDuration?: string; distanceMeters?: number; transitDetails?: DettaglioG }
export interface RouteMezziG { duration?: string; legs?: { steps?: PassoG[] }[] }

const sec = (d?: string) => (d ? Number(d.replace('s', '')) : NaN);
const VEICOLI: Record<string, Veicolo> = { BUS: 'bus', INTERCITY_BUS: 'bus', TROLLEYBUS: 'filobus', TRAM: 'tram', LIGHT_RAIL: 'tram', SUBWAY: 'metro', METRO_RAIL: 'metro', RAIL: 'treno', HEAVY_RAIL: 'treno', COMMUTER_TRAIN: 'treno', HIGH_SPEED_TRAIN: 'treno', LONG_DISTANCE_TRAIN: 'treno', FERRY: 'nave' };

/** Una soluzione dalla risposta di Google. I tratti a piedi consecutivi si sommano. Senza orari dei mezzi: scartata. */
export function soluzioneDaGoogle(r: RouteMezziG, partenzaRichiesta: Date): Soluzione | null {
  const passi: Passo[] = [];
  for (const leg of r.legs ?? []) for (const s of leg.steps ?? []) {
    const t = s.transitDetails;
    if (s.travelMode === 'TRANSIT' && t?.stopDetails?.departureTime && t.stopDetails.arrivalTime) {
      const l = t.transitLine ?? {};
      passi.push({ tipo: 'mezzo', veicolo: VEICOLI[l.vehicle?.type ?? ''] ?? 'altro', linea: l.nameShort || l.name || 'linea', colore: l.color, testoColore: l.textColor,
        direzione: t.headsign, da: t.stopDetails.departureStop?.name ?? '', a: t.stopDetails.arrivalStop?.name ?? '', parte: t.stopDetails.departureTime, arriva: t.stopDetails.arrivalTime,
        fermate: t.stopCount, ogniMin: Number.isFinite(sec(t.headway)) ? Math.round(sec(t.headway) / 60) : undefined, gestore: l.agencies?.[0]?.name });
    } else {
      const m = Math.max(0, sec(s.staticDuration) / 60 || 0), metri = s.distanceMeters ?? 0;
      const prec = passi.at(-1);
      if (prec?.tipo === 'piedi') { prec.minuti += m; prec.metri += metri; } else passi.push({ tipo: 'piedi', minuti: m, metri });
    }
  }
  const mezzi = passi.filter((p): p is Extract<Passo, { tipo: 'mezzo' }> => p.tipo === 'mezzo');
  const tot = sec(r.duration);
  if (!mezzi.length || !Number.isFinite(tot)) return null;
  for (const p of passi) if (p.tipo === 'piedi') p.minuti = Math.round(p.minuti);
  const piediPrima = passi[0].tipo === 'piedi' ? passi[0].minuti : 0;
  // l'ora d'uscita è quella del primo mezzo meno il primo tratto a piedi; l'arrivo è l'ultimo mezzo più l'ultimo tratto a piedi
  const parte = new Date(new Date(mezzi[0].parte).getTime() - piediPrima * 60000);
  const ultimo = passi.at(-1)!;
  const arriva = new Date(new Date(mezzi.at(-1)!.arriva).getTime() + (ultimo.tipo === 'piedi' ? ultimo.minuti : 0) * 60000);
  const minuti = Math.round((arriva.getTime() - parte.getTime()) / 60000);
  // una soluzione che parte prima dell'ora chiesta (più di 5 minuti) non serve
  if (parte.getTime() < partenzaRichiesta.getTime() - 5 * 60000) return null;
  return { parte: parte.toISOString(), arriva: arriva.toISOString(), minuti: Math.max(1, minuti), cambi: mezzi.length - 1,
    piedi: passi.reduce((s, p) => s + (p.tipo === 'piedi' ? p.minuti : 0), 0), passi: passi.filter((p) => p.tipo === 'mezzo' || p.minuti > 0) };
}

/** Le soluzioni in ordine di arrivo, senza doppioni (stesse linee alla stessa ora). */
export function ordina(s: Soluzione[]): Soluzione[] {
  const visti = new Set<string>();
  return [...s].sort((a, b) => a.arriva.localeCompare(b.arriva) || a.minuti - b.minuti).filter((x) => {
    const k = x.passi.map((p) => (p.tipo === 'mezzo' ? `${p.linea}@${p.parte}` : '')).join('|');
    if (visti.has(k)) return false; visti.add(k); return true;
  });
}

/** Riassunto in una riga, per il piano: "Bus 100E 17:42 → Deák Ferenc tér, poi M2". */
export function riassunto(s: Soluzione, ora: (iso: string) => string): string {
  const m = s.passi.filter((p): p is Extract<Passo, { tipo: 'mezzo' }> => p.tipo === 'mezzo');
  return `${m.map((p, i) => `${i ? 'poi ' : ''}${NOME_VEICOLO[p.veicolo]} ${p.linea}${i === 0 ? ` alle ${ora(p.parte)}` : ''}`).join(', ')}; arrivo ${ora(s.arriva)}`;
}
export const NOME_VEICOLO: Record<Veicolo, string> = { bus: 'bus', tram: 'tram', metro: 'metro', treno: 'treno', filobus: 'filobus', nave: 'battello', altro: 'linea' };
