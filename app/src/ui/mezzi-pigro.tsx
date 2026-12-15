// Le corse dei mezzi e le indicazioni a piedi si caricano solo quando si aprono: così il primo avvio resta leggero.
import { useEffect, useState } from 'preact/hooks';
import type { SoluzioniMezzi as CompM, IndicazioniPiedi as CompP } from './mezzi';

let modulo: Promise<typeof import('./mezzi')> | null = null;
const carica = () => (modulo ??= import('./mezzi'));
const Attesa = () => <p class="u-sec" role="status">Cerco le corse…</p>;

export function SoluzioniMezzi(p: Parameters<typeof CompM>[0]) {
  const [C, setC] = useState<typeof CompM | null>(null);
  useEffect(() => { carica().then((m) => setC(() => m.SoluzioniMezzi)); }, []);
  return C ? <C {...p} /> : <Attesa />;
}
export function IndicazioniPiedi(p: Parameters<typeof CompP>[0]) {
  const [C, setC] = useState<typeof CompP | null>(null);
  useEffect(() => { carica().then((m) => setC(() => m.IndicazioniPiedi)); }, []);
  return C ? <C {...p} /> : <Attesa />;
}
