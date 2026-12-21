import { UFFICIALE } from '../dati/db';
// Primo avvio (benvenuto, unisciti) e Home PRIMA della partenza: cartolina, conto alla rovescia, il primo passo,
// al massimo due avvisi, accesso al viaggio completo. Nasce dal prototipo "nuovo" (benvenuto e cartolina finale)
// e da "giornata" (stato grande, "Da sapere"). Niente doppioni con Prepara: le idee e il piano stanno là.
import './crea.css';
import { contoAllaRovescia, istante } from '../motore/date';
import { Cartolina, Riepilogo, PrimoPasso, datiCatena, IC } from './crea';
import { Testata, RigaLuogo } from '../ui/sistema';
import { Icone } from '../ui/icone';
import { DaSapere } from './avvisi';
import type { Dati, Salva } from '../main';
import type { Impostazioni } from '../dati/db';
import type { Nodo } from '../motore/catena';

const BASE = import.meta.env.BASE_URL;

export function Benvenuto(p: { provaCompleta?: boolean }) {
  return (
    <div class="nv">
      <div class="ben">
        <img src={`${BASE}foto/benvenuto.jpg`} alt="" />
        <div class="sh" />
        <div class="brand">{p.provaCompleta && !UFFICIALE ? "VIAGGIO · ANTEPRIMA COMPLETA" : "VIAGGIO"}</div>
        <a class="ib ing" href="#/impostazioni" aria-label="Impostazioni"><Icone.impostazioni /></a>
        <div class="tx">
          <h1>Il vostro viaggio, tutto in un posto.</h1>
          <ul class="prom2">
            <li><IC.chk />Il piano cambia solo se volete</li>
            <li><IC.lock />I dati restano sul telefono</li>
            <li><IC.chk />Funziona senza rete</li>
          </ul>
          {p.provaCompleta ? <>
            <a class="nb w" href="#/impostazioni">Copia il viaggio dall’app installata</a>
            <a class="nb g" href="#/crea/1">{UFFICIALE ? 'Crea un viaggio' : 'Crea un viaggio di prova'}</a>
          </> : <>
            <a class="nb w" href="#/crea/1">Crea il viaggio</a>
            <a class="nb g" href="#/unisciti">Unisciti a un viaggio</a>
          </>}
        </div>
      </div>
    </div>
  );
}

/** Siamo prima della partenza? (dal primo tratto della catena, o dalla data di partenza) */
export function primaDellaPartenza(dati: Dati, adesso = new Date()): boolean {
  if (!dati.viaggio) return false;
  const { c, dest, v } = datiCatena(dati);
  const t = c.andata.find((n): n is Extract<Nodo, { k: 'tratta' }> => n.k === 'tratta');
  const inizio = t ? new Date(t.t.partenza) : istante(v.dal, '08:00', dest.fuso);
  return adesso < inizio;
}

/** Al massimo due avvisi, ognuno con la sua azione: buchi della catena, margini stretti, alloggio, chiave. */
function avvisi(dati: Dati, haChiave: boolean): { tipo: 'warn' | 'info'; titolo: string; testo: string; az: string; href: string }[] {
  const { c, v } = datiCatena(dati);
  const out: ReturnType<typeof avvisi> = [];
  const nodi = [...c.andata, ...c.ritorno];
  const buchi = nodi.filter((n): n is Extract<Nodo, { k: 'buco' }> => n.k === 'buco');
  const stretti = nodi.filter((n): n is Extract<Nodo, { k: 'tratta' }> => n.k === 'tratta' && !!n.nota && !n.nota.ok);
  if (stretti[0]) out.push({ tipo: 'warn', titolo: 'Margine stretto', testo: stretti[0].nota!.testo, az: 'Apri la logistica', href: '#/crea/3' });
  if (buchi.length) out.push({ tipo: 'warn', titolo: buchi.length === 1 ? 'Manca un pezzo del viaggio' : `Mancano ${buchi.length} pezzi del viaggio`, testo: buchi.slice(0, 2).map((b) => b.testo).join('; ') + (buchi.length > 2 ? '…' : '.'), az: 'Completa la catena', href: '#/crea/3' });
  if (!v.alloggio?.confermata) out.push({ tipo: 'warn', titolo: "Manca l'alloggio", testo: 'Nome e indirizzo bastano: la posizione la trovo io e la confermate sulla mappa.', az: "Aggiungi l'alloggio", href: '#/crea/2' });
  const scelte = nodi.filter((n) => n.k === 'scelta').length;
  if (scelte && !(v.trasferimento?.andata && v.trasferimento?.ritorno)) out.push({ tipo: 'info', titolo: "Aeroporto-alloggio da scegliere", testo: 'Bus, taxi o transfer: scegliete come arrivare in città e come tornare in aeroporto.', az: 'Scegli', href: '#/crea/3' });
  if (!haChiave) out.push({ tipo: 'info', titolo: 'Assistenti in prova', testo: "Senza chiave di Claude le risposte sono simulate. La inserite quando volete.", az: 'Inserisci la chiave', href: '#/crea/4' });
  return out.slice(0, 2);
}

export function HomePrima(p: { dati: Dati; salva: Salva; imp: Impostazioni }) {
  const haChiave = !!p.imp.chiave;
  const { v, dest, c } = datiCatena(p.dati);
  const t = c.andata.find((n): n is Extract<Nodo, { k: 'tratta' }> => n.k === 'tratta');
  const inizio = t ? new Date(t.t.partenza) : istante(v.dal, '08:00', dest.fuso);
  const conto = contoAllaRovescia(new Date(), inizio, dest.fuso);
  const lista = avvisi(p.dati, haChiave);
  const conf = p.dati.prenotazioni.filter((x) => x.confermata);
  const nodi = [...c.andata, ...c.ritorno];
  const buchi = nodi.filter((n) => n.k === 'buco').length;
  const pezzi = nodi.filter((n) => n.k === 'tratta').length;
  return (
    <div class="nv">
      <Testata titolo="Adesso" sotto={conto ? `Prima della partenza · si parte tra ${conto.numero} ${conto.unita}` : 'Prima della partenza'}
        azione={<a class="u-icona" href="#/impostazioni" aria-label="Impostazioni"><Icone.impostazioni /></a>} />
      <div class="pg">
        <Cartolina viaggio={v} sopra={conto ? `Si parte tra ${conto.numero} ${conto.unita}` : 'Si parte'} />
        <Riepilogo dati={p.dati} />
        <h2 class="u-sezione">Il primo passo</h2>
        <PrimoPasso dati={p.dati} />
        <DaSapere oggi={new Intl.DateTimeFormat('en-CA', { timeZone: dest.fuso }).format(new Date())} altri={lista} Ic={IC} />{/* con gli avvisi della Sentinella (fetta 6), al massimo due */}
        <h2 class="u-sezione">Il viaggio completo</h2>
        <div class="u-lista">
          <RigaLuogo piccola href="#/crea/2" icona={IC.plane} nome="Prenotazioni" meta={conf.length ? `${conf.length} ${conf.length === 1 ? 'cosa fissata' : 'cose fissate'}` : 'Nessuna ancora'} destra={<Icone.avanti />} />
          <RigaLuogo piccola href="#/crea/3" icona={IC.casa} nome="Da casa all'alloggio" meta={`${pezzi} ${pezzi === 1 ? 'pezzo' : 'pezzi'}${buchi ? `, ${buchi} da completare` : ', tutto collegato'}`} destra={<Icone.avanti />} />
          <RigaLuogo piccola href="#/crea/1" icona={IC.info} nome="Date e persone" meta={`${v.persone} ${v.persone === 1 ? 'persona' : 'persone'} · ${dest.nome}`} destra={<Icone.avanti />} />
        </div>
        <div style="height:var(--s6)" />
      </div>
    </div>
  );
}
