import { hm, type Giorno, type Luogo, type Punto } from './piano';

export interface CambioSulPosto { ora: number; fatto?: string; rinviata?: { id: string; nome: string; luogoId?: string; durata?: number }; pranzoFatto?: boolean }
export interface PosizioneSulPosto { punto: Punto; precisione: number; scade: number }

const corrente = new Map<string, PosizioneSulPosto>();
const chiave = (viaggio: string, data: string) => viaggio + '/' + data;
// La posizione vive nella memoria della scheda, mai in DB, URL o chat. Scade mentre si cammina.
export function posizioneSulPosto(viaggio: string, data: string, ora = Date.now()): PosizioneSulPosto | undefined {
  const k = chiave(viaggio, data), x = corrente.get(k);
  if (x && x.scade > ora) return x;
  corrente.delete(k); return undefined;
}
export function azzeraPosizione() { corrente.clear(); }
export function impostaPosizione(viaggio: string, data: string, p: Punto, precisione: number, ora = Date.now()) {
  if (!Number.isFinite(p.lat) || Math.abs(p.lat) > 90 || !Number.isFinite(p.lng) || Math.abs(p.lng) > 180 || !Number.isFinite(precisione) || precisione < 0 || precisione > 600) return false;
  corrente.clear();
  corrente.set(chiave(viaggio, data), { punto: p, precisione, scade: ora + 10 * 60_000 });
  return true;
}
export function registraCambio(g: Giorno, c: { ora: number; fatto?: string; rinvia?: string; pranzoFatto?: boolean }, luoghi: Record<string, Luogo>): Giorno | null {
  const fatto = c.fatto?.trim().slice(0, 240);
  if (!Number.isInteger(c.ora) || c.ora < 0 || c.ora > 1439 || (!fatto && !c.rinvia && !c.pranzoFatto)) return null;
  const voce = c.rinvia ? g.voci.find((v) => v.id === c.rinvia) : undefined;
  const luogo = voce?.luogoId ? luoghi[voce.luogoId] : undefined;
  if (c.rinvia && (!voce || voce.bloccata !== undefined || luogo?.fisso)) return null;
  return { ...g, voci: voce ? g.voci.filter((v) => v.id !== voce.id) : g.voci,
    cambiSulPosto: [...(g.cambiSulPosto ?? []), { ora: c.ora, ...(fatto ? { fatto } : {}),
      ...(c.pranzoFatto ? { pranzoFatto: true } : {}),
      ...(voce ? { rinviata: { id: voce.id, nome: luogo?.nome ?? voce.testo ?? 'Tappa', luogoId: luogo?.id, durata: voce.durata } } : {}) }].slice(-12) };
}
export function cambiInChiaro(g?: Giorno | null) {
  return (g?.cambiSulPosto ?? []).slice(-5).map((c) => [
    c.fatto && `già fatto: ${c.fatto}`, c.rinviata && `non svolta: ${c.rinviata.nome}`, c.pranzoFatto && 'pranzo già fatto',
  ].filter(Boolean).join(' · ')).map((r, i, a) => `Alle ${hm(g!.cambiSulPosto![g!.cambiSulPosto!.length - a.length + i].ora)}: ${r}`);
}
export const cercaDaCambio = (data: string) => `#/cerca/cambio/${data}`;
export const cercaDestinazione = (data: string, id: string) => `#/cerca/destinazione/${data}/${encodeURIComponent(id)}`;
