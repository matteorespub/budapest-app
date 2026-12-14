// Adesso: prima della partenza la Home con la cartolina (fetta 1); durante il viaggio la giornata, uno stato alla volta (fetta 3).
import { HomePrima, primaDellaPartenza } from './home';
import { Giornata, leggiProva, Selettore } from './giornata';
import { useCtx } from './prepara';
import { simulatoAttivo } from '../ai/simulato';
import { Avvisi } from './avvisi';
import type { Salva, Dati } from '../main';
import type { Impostazioni } from '../dati/db';
export { Benvenuto } from './home';

export function Adesso(p: { dati: Dati; salva: Salva; imp: Impostazioni; percorso?: string }) {
  const hash = p.percorso ?? location.hash;
  const anteprima = simulatoAttivo(p.imp);
  if (hash.startsWith('#/adesso/avvisi')) return <Avvisi dati={p.dati} imp={p.imp} salva={p.salva} hash={hash} />; // fetta 6
  // il selettore d'ora di prova (solo anteprima/simulato) porta nella giornata anche prima di partire
  if ((!anteprima || !leggiProva(hash)) && primaDellaPartenza(p.dati)) {
    return <>
      <HomePrima dati={p.dati} salva={p.salva} imp={p.imp} />
      {anteprima && <ProvaPrima dati={p.dati} imp={p.imp} />}
    </>;
  }
  return <Giornata dati={p.dati} imp={p.imp} salva={p.salva} hash={hash} />;
}

/** In anteprima, sotto la Home: provate la giornata scegliendo giorno e ora. */
function ProvaPrima(p: { dati: Dati; imp: Impostazioni }) {
  const ctx = useCtx(p.dati, p.imp);
  if (!ctx) return null;
  return <div class="gd" style="margin:0 -16px;padding-bottom:12px"><Selettore v={ctx.v} ctx={ctx} data={ctx.v.dal} t={0} prova={false} /></div>;
}
