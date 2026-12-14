// Primo avvio (benvenuto, unisciti) e Home PRIMA della partenza: cartolina, conto alla rovescia, il primo passo,
// al massimo due avvisi, accesso al viaggio completo. Nasce dal prototipo "nuovo" (benvenuto e cartolina finale)
// e da "giornata" (stato grande, "Da sapere"). Niente doppioni con Prepara: le idee e il piano stanno là.
import './crea.css';
import { contoAllaRovescia, istante } from '../motore/date';
import { Cartolina, Riepilogo, PrimoPasso, datiCatena, IC, BottoneTema } from './crea';
import { Icone } from '../ui/icone';
import type { Dati, Salva } from '../main';
import type { Impostazioni } from '../dati/db';
import type { Nodo } from '../motore/catena';

const BASE = import.meta.env.BASE_URL;

export function Benvenuto() {
  return (
    <div class="nv">
      <div class="ben">
        <img src={`${BASE}foto/benvenuto.jpg`} alt="" />
        <div class="sh" />
        <div class="brand">VIAGGIO</div>
        <a class="ib ing" href="#/impostazioni" aria-label="Impostazioni"><Icone.impostazioni /></a>
        <div class="tx">
          <h1>Il vostro viaggio, tutto in un posto.</h1>
          <p>Voli, alloggio, idee e piano di ogni giorno. Un assistente lo prepara con voi e vi accompagna sul posto.</p>
          <ul class="prom2">
            <li><IC.chk />Il piano cambia solo se lo decidete voi.</li>
            <li><IC.lock />Codici, documenti e chiavi restano sul telefono.</li>
            <li><IC.chk />Funziona anche senza rete.</li>
          </ul>
          <a class="nb w" href="#/crea/1">Crea il viaggio</a>
          <a class="nb g" href="#/unisciti">Unisciti a un viaggio</a>
          <div class="cr">Foto: aussiegall, CC BY 2.0, Wikimedia Commons</div>
        </div>
      </div>
    </div>
  );
}

/** Unisciti: inquadrare il QR del primo telefono. Il collegamento vero arriva con il servizio in rete (fetta 5). */
export function Unisciti() {
  return (
    <div class="nv">
      <div class="ntop" style="border:0">
        <a class="ib" href="#/adesso" aria-label="Indietro"><IC.back /></a>
        <div class="tt"><div class="sub">Unisciti a un viaggio</div></div>
      </div>
      <div class="pg">
        <h1 class="h1x">Inquadrate il codice dell'altro telefono</h1>
        <div class="lead">Sul telefono che ha già il viaggio aprite Impostazioni › Telefoni collegati: compare un codice QR. Inquadratelo qui e vedrete lo stesso viaggio.</div>
        <div class="qr-box" aria-hidden="true"><span /><span /><span /><span /></div>
        <div class="avv info"><span class="ic"><IC.info /></span><span><b>Non ancora attivo</b>Il collegamento tra due telefoni arriva con il servizio in rete. Per ora create il viaggio su questo telefono.</span></div>
        <div style="height:110px" />
      </div>
      <div class="cta"><a class="nb tx" href="#/crea/1">Crea il viaggio qui</a></div>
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
      <div class="ntop" style="border:0">
        <div class="tt"><h1>Adesso</h1><div class="sub">Prima della partenza</div></div>
        <BottoneTema salva={p.salva} imp={p.imp} />
        <a class="ib" href="#/impostazioni" aria-label="Impostazioni"><Icone.impostazioni /></a>
      </div>
      <div class="pg" style="padding-top:2px">
        <Cartolina viaggio={v} sopra={conto ? `Si parte tra ${conto.numero} ${conto.unita}` : 'Si parte'} />
        <Riepilogo dati={p.dati} />
        <div class="sec"><h3>Il primo passo</h3></div>
        <PrimoPasso dati={p.dati} />
        {lista.length > 0 && <div class="sec"><h3>Da sapere</h3></div>}
        {lista.map((a) => (
          <a class={`avv ${a.tipo === 'info' ? 'info' : ''}`} href={a.href}>
            <span class="ic">{a.tipo === 'info' ? <IC.info /> : <IC.warn />}</span>
            <span><b>{a.titolo}</b>{a.testo}<span class="lnk" style="display:block;margin-top:4px">{a.az} ›</span></span>
          </a>
        ))}
        <div class="sec"><h3>Il viaggio completo</h3></div>
        <div class="fis" style="margin-top:0">
          <a class="fx ok" href="#/crea/2"><span class="ic"><IC.plane /></span><span style="flex:1;min-width:0"><b>Prenotazioni</b><small>{conf.length ? `${conf.length} ${conf.length === 1 ? 'cosa fissata' : 'cose fissate'}, con i codici sul telefono` : 'nessuna ancora'}</small></span><span class="pl">›</span></a>
          <a class="fx ok" href="#/crea/3"><span class="ic"><IC.casa /></span><span style="flex:1;min-width:0"><b>Dalla porta di casa all'alloggio</b><small>{pezzi} {pezzi === 1 ? 'pezzo' : 'pezzi'}{buchi ? `, ${buchi} da completare` : ', tutto collegato'}</small></span><span class="pl">›</span></a>
          <a class="fx ok" href="#/crea/1"><span class="ic"><IC.info /></span><span style="flex:1;min-width:0"><b>Date e persone</b><small>{v.persone} {v.persone === 1 ? 'persona' : 'persone'}, fuso e valuta</small></span><span class="pl">›</span></a>
        </div>
        <div class="nnota">Foto: Wilfredo Rodríguez, CC0, Wikimedia Commons.</div>
      </div>
    </div>
  );
}
