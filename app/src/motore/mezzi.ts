// Soluzioni con i mezzi pubblici tra due punti, come in un'app di trasporti: più alternative, ognuna con
// orari, linee, fermate, cambi e tratti a piedi. I dati vengono da Google Routes (modo TRANSIT);
// qui c'è solo la lettura della risposta e i conti, che si possono provare senza rete.

export type Veicolo = 'bus' | 'tram' | 'metro' | 'treno' | 'filobus' | 'nave' | 'altro';
export type Passo =
  | { tipo: 'piedi'; minuti: number; metri: number; istruzioni?: Istruzione[]; poly?: string[] }
  | { tipo: 'mezzo'; veicolo: Veicolo; linea: string; poly?: string; daPos?: [number, number]; aPos?: [number, number]; colore?: string; testoColore?: string; direzione?: string; da: string; a: string; parte: string; arriva: string; fermate?: number; ogniMin?: number; gestore?: string };
/** Un'indicazione a piedi di Google ("Svolta a destra in Andrássy út"), con i metri del pezzo. */
export interface Istruzione { testo: string; metri: number }
export interface Soluzione { parte: string; arriva: string; minuti: number; cambi: number; piedi: number; passi: Passo[] }

interface DettaglioG {
  stopDetails?: { departureStop?: { name?: string; location?: PosG }; arrivalStop?: { name?: string; location?: PosG }; departureTime?: string; arrivalTime?: string };
  headsign?: string; headway?: string; stopCount?: number;
  transitLine?: { name?: string; nameShort?: string; color?: string; textColor?: string; vehicle?: { type?: string }; agencies?: { name?: string }[] };
}
type PosG = { latLng?: { latitude?: number; longitude?: number } };
interface PassoG { travelMode?: string; staticDuration?: string; distanceMeters?: number; transitDetails?: DettaglioG; polyline?: { encodedPolyline?: string }; navigationInstruction?: { instructions?: string } }
const pos = (x?: PosG): [number, number] | undefined => (x?.latLng?.latitude != null && x.latLng.longitude != null ? [x.latLng.latitude, x.latLng.longitude] : undefined);
const istruzione = (s: PassoG): Istruzione | null => (s.navigationInstruction?.instructions ? { testo: s.navigationInstruction.instructions.replace(/\s*\n\s*/g, ' · '), metri: s.distanceMeters ?? 0 } : null);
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
        fermate: t.stopCount, ogniMin: Number.isFinite(sec(t.headway)) ? Math.round(sec(t.headway) / 60) : undefined, gestore: l.agencies?.[0]?.name,
        poly: s.polyline?.encodedPolyline, daPos: pos(t.stopDetails.departureStop?.location), aPos: pos(t.stopDetails.arrivalStop?.location) });
    } else {
      const m = Math.max(0, sec(s.staticDuration) / 60 || 0), metri = s.distanceMeters ?? 0;
      const ist = istruzione(s), pl = s.polyline?.encodedPolyline;
      let prec = passi.at(-1);
      if (prec?.tipo === 'piedi') { prec.minuti += m; prec.metri += metri; } else { prec = { tipo: 'piedi', minuti: m, metri }; passi.push(prec); }
      if (ist) (prec.istruzioni ??= []).push(ist);
      if (pl) (prec.poly ??= []).push(pl);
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
    const k = x.passi.map((p) => (p.tipo === 'mezzo' ? `${p.linea}@${p.parte.slice(0, 16)}` : '')).join('|') + `>${x.arriva.slice(0, 16)}`;
    if (visti.has(k)) return false; visti.add(k); return true;
  });
}

/** Riassunto in una riga, per il piano: "Bus 100E 17:42 → Deák Ferenc tér, poi M2". */
export function riassunto(s: Soluzione, ora: (iso: string) => string): string {
  const m = s.passi.filter((p): p is Extract<Passo, { tipo: 'mezzo' }> => p.tipo === 'mezzo');
  return `${m.map((p, i) => `${i ? 'poi ' : ''}${NOME_VEICOLO[p.veicolo]} ${p.linea}${i === 0 ? ` alle ${ora(p.parte)}` : ''}`).join(', ')}; arrivo ${ora(s.arriva)}`;
}
export const NOME_VEICOLO: Record<Veicolo, string> = { bus: 'bus', tram: 'tram', metro: 'metro', treno: 'treno', filobus: 'filobus', nave: 'battello', altro: 'linea' };

type Mezzo = Extract<Passo, { tipo: 'mezzo' }>;
const minTra = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000);

/** I cambi di una soluzione: quanto tempo c'è tra un mezzo e il successivo, tolto il tratto a piedi. */
export function cambiDi(s: Soluzione): { dove: string; margine: number; piedi: number }[] {
  const out: { dove: string; margine: number; piedi: number }[] = [];
  let prec: Mezzo | null = null, piedi = 0;
  for (const p of s.passi) {
    if (p.tipo === 'piedi') { piedi += p.minuti; continue; }
    if (prec) out.push({ dove: prec.a, margine: minTra(prec.arriva, p.parte) - piedi, piedi });
    prec = p; piedi = 0;
  }
  return out;
}

/** Avvisi da leggere prima di scegliere: cambi stretti, attese lunghe, tanta strada a piedi, corse di notte. */
export function avvisiSoluzione(s: Soluzione, richiesta: Date, ora: (iso: string) => string): string[] {
  const a: string[] = [];
  const attesa = minTra(richiesta.toISOString(), s.parte);
  if (attesa > 20) a.push(`Si parte alle ${ora(s.parte)}, ${attesa} minuti dopo l'ora indicata.`);
  for (const c of cambiDi(s)) if (c.margine < 3) a.push(`Cambio stretto a ${c.dove}: ${Math.max(0, c.margine)} min di margine${c.piedi ? ` oltre ai ${c.piedi} a piedi` : ''}. Se il primo mezzo ritarda si perde la coincidenza: la corsa dopo arriva più tardi.`);
  if (s.piedi > 15) a.push(`In tutto ${s.piedi} minuti a piedi: con le valigie pesano.`);
  const h = Number(ora(s.arriva).slice(0, 2));
  if (h >= 23 || h < 5) a.push('Corsa di notte: alcune linee non circolano o cambiano percorso. Controllate alla fermata.');
  return a;
}

/** La soluzione consigliata: conta l'arrivo, ma un cambio, un cambio stretto e la strada a piedi pesano. */
export function consigliata(lista: Soluzione[]): { indice: number; motivo: string } | null {
  if (!lista.length) return null;
  const voto = (s: Soluzione) => new Date(s.arriva).getTime() / 60000 + 8 * s.cambi + 0.5 * s.piedi + 15 * cambiDi(s).filter((c) => c.margine < 3).length;
  let i = 0;
  lista.forEach((s, k) => { if (voto(s) < voto(lista[i])) i = k; });
  const s = lista[i], prima = lista.reduce((m, x) => (x.arriva < m.arriva ? x : m), lista[0]);
  const motivo = s === prima ? (s.cambi === 0 ? 'arriva prima e senza cambi' : 'arriva prima')
    : s.cambi < prima.cambi ? `${prima.cambi - s.cambi === 1 ? 'un cambio' : `${prima.cambi - s.cambi} cambi`} in meno, ${minTra(prima.arriva, s.arriva)} min più tardi`
    : 'meno strada a piedi e cambi più comodi';
  return { indice: i, motivo };
}

/** Un percorso tutto a piedi, con le indicazioni passo passo. */
export interface APiedi { minuti: number; metri: number; poly?: string; istruzioni: Istruzione[] }
export function aPiediDaGoogle(r: { duration?: string; distanceMeters?: number; polyline?: { encodedPolyline?: string }; legs?: { steps?: PassoG[] }[] } | undefined): APiedi | null {
  const tot = sec(r?.duration);
  if (!r || !Number.isFinite(tot)) return null;
  const istruzioni = (r.legs ?? []).flatMap((l) => l.steps ?? []).map(istruzione).filter((x): x is Istruzione => !!x);
  return { minuti: Math.max(1, Math.round(tot / 60)), metri: r.distanceMeters ?? 0, poly: r.polyline?.encodedPolyline, istruzioni };
}
