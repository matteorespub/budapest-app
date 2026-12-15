// Schermate caricate solo quando si aprono (fetta 7, prestazioni): il primo avvio scarica meno codice.
// I pezzi sono comunque nella cache del service worker, quindi si aprono anche senza rete.
import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';

export function pigro<P extends object>(carica: () => Promise<ComponentType<P>>): ComponentType<P> {
  let C: ComponentType<P> | null = null;
  let attesa: Promise<ComponentType<P>> | null = null;
  return function Pigro(p: P) {
    const [, pronto] = useState(0);
    const [errore, setErrore] = useState(false);
    useEffect(() => {
      if (C) return;
      attesa ??= carica();
      attesa.then((c) => { C = c; pronto(1); }).catch(() => { attesa = null; setErrore(true); });
    }, []);
    if (C) return <C {...p} />;
    return <p class="dnota" role="status" style="padding:16px">{errore ? 'Questa schermata non si è caricata. Controllate la rete e riprovate.' : 'Carico…'}</p>;
  };
}
