// Aggiornamento dell'app (fetta 7). Il service worker scarica la versione nuova e la attiva (registerType 'autoUpdate');
// invece di ricaricare la pagina sotto le dita, qui compare un avviso discreto "Nuova versione pronta · Aggiorna".
// Si ricontrolla ogni ora e quando l'app torna in primo piano, così il telefono non resta sulla versione vecchia.
import { useEffect, useState } from 'preact/hooks';
import { registerSW } from 'virtual:pwa-register';

let pronta = false;
const ascoltatori = new Set<() => void>();

if ('serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    // la versione nuova è attiva: la pagina aperta è ancora quella vecchia finché non si ricarica
    onNeedReload() { pronta = true; ascoltatori.forEach((f) => f()); },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const controlla = () => { if (navigator.onLine) reg.update().catch(() => {}); };
      setInterval(controlla, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') controlla(); });
    },
  });
}

export function AggiornaApp() {
  const [vis, setVis] = useState(pronta);
  const [inCorso, setInCorso] = useState(false);
  useEffect(() => { const f = () => setVis(true); ascoltatori.add(f); if (pronta) f(); return () => { ascoltatori.delete(f); }; }, []);
  if (!vis) return null;
  return <div class="agg-chip" role="status">
    <span>Nuova versione pronta</span>
    <button type="button" disabled={inCorso} onClick={() => { setInCorso(true); location.reload(); }}>{inCorso ? 'Aggiorno…' : 'Aggiorna'}</button>
  </div>;
}
