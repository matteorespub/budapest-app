// Le corse dei mezzi si caricano solo quando si aprono: così il primo avvio dell'app resta leggero.
import { useEffect, useState } from 'preact/hooks';
import type { SoluzioniMezzi as Comp } from './mezzi';

type Props = Parameters<typeof Comp>[0];
let modulo: Promise<typeof import('./mezzi')> | null = null;

export function SoluzioniMezzi(p: Props) {
  const [C, setC] = useState<typeof Comp | null>(null);
  useEffect(() => { (modulo ??= import('./mezzi')).then((m) => setC(() => m.SoluzioniMezzi)); }, []);
  return C ? <C {...p} /> : <p class="u-sec" role="status">Cerco le corse…</p>;
}
