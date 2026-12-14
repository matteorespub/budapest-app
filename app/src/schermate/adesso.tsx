import { inOrdine } from '../motore/prenotazioni';
import { useState } from 'preact/hooks';
import { Assistente } from '../ui/componenti';
import { Icone, Mezzi, iconaMezzo } from '../ui/icone';
import { DESTINAZIONI } from '../motore/destinazioni';
import { catena } from '../motore/catena';
import { controllaCatena } from '../motore/logistica';
import { contoAllaRovescia, oraIn, giornoIn, dataBreve, notti, istante } from '../motore/date';
import { Cartolina, RigaPrenotazione } from './crea';
import type { Dati } from '../main';

/** Primo avvio: nessun viaggio su questo telefono. */
export function Benvenuto() {
  const [unisci, setUnisci] = useState(false);
  return (
    <div class="benv">
      <div class="ph" aria-hidden="true">
        <svg viewBox="0 0 400 120" preserveAspectRatio="none"><path d="M0 90 Q60 60 110 80 T220 70 T330 85 T400 70 V120 H0Z" fill="#0b121b" /><path d="M0 105 Q80 85 160 100 T300 95 T400 100 V120 H0Z" fill="#05090e" /></svg>
      </div>
      <a class="tondo ing" href="#/impostazioni" aria-label="Impostazioni"><Icone.impostazioni /></a>
      <div class="ct">
        <div class="logo">VIAGGIO</div>
        <h1>Il vostro viaggio, in un posto solo.</h1>
        <div class="sub">Lo preparate insieme e vi accompagna mentre lo vivete.</div>
        <div class="prom">
          <div><Mezzi.piano />Il piano è vostro: cambia solo se lo decidete voi.</div>
          <div><Mezzi.chiave />Chiavi e documenti restano sul telefono.</div>
          <div><Mezzi.rete />Funziona anche senza rete.</div>
        </div>
        <a class="btn pri" href="#/crea/1" style="text-decoration:none">Crea un viaggio</a>
        <button class="btn sec" style="margin-top:10px" aria-expanded={unisci} onClick={() => setUnisci(!unisci)}>Unisciti a un viaggio</button>
        {unisci && <div class="unisci" role="status">Servirà per il secondo telefono: si inquadra il codice sull'altro telefono e si vede lo stesso viaggio. Arriva con la fetta 5.</div>}
      </div>
    </div>
  );
}

/** Home prima della partenza: cartolina, conto alla rovescia, primo passo. */
export function Adesso(p: { dati: Dati }) {
  const v = p.dati.viaggio!;
  const dest = DESTINAZIONI.find((d) => d.id === v.destinazione)!;
  const c = catena(v, dest, p.dati.prenotazioni, p.dati.tratte);
  const problemi = controllaCatena(c);
  const adesso = new Date();
  const prossima = c.find((t) => new Date(t.partenza) > adesso);
  const inizio = c[0] ? new Date(c[0].partenza) : istante(v.dal, '08:00', dest.fuso);
  const conto = contoAllaRovescia(adesso, inizio, dest.fuso);
  const fine = istante(v.al, '23:59', dest.fuso);
  const inViaggio = !conto && adesso <= fine;
  const giorno = inViaggio ? Math.min(notti(v.dal, new Intl.DateTimeFormat('en-CA', { timeZone: dest.fuso }).format(adesso)) + 1, notti(v.dal, v.al) + 1) : 0;
  const confermate = inOrdine(p.dati.prenotazioni.filter((x) => x.confermata));
  const mancano: string[] = [];
  if (!confermate.some((x) => x.tipo === 'volo' || x.tipo === 'treno')) mancano.push('il viaggio di andata e ritorno');
  if (!v.alloggio?.nome && !confermate.some((x) => x.tipo === 'alloggio')) mancano.push("l'alloggio");
  return (
    <>
      <Cartolina dest={dest} viaggio={v} conto={conto} prima={c[0] ? 'si parte tra' : 'mancano'} sottotitolo={inViaggio ? `Giorno ${giorno} di ${notti(v.dal, v.al) + 1}` : 'Viaggio concluso'} />
      <div class="foglio">
        {prossima && (
          <>
            <div class="etq" style="margin-top:4px">{c.indexOf(prossima) === 0 ? 'Il primo passo' : 'Il prossimo passo'}</div>
            <PassoCard t={prossima} fuso={(prossima.fusi ?? [dest.fuso])[0]} />
          </>
        )}
        {!prossima && !inViaggio && conto && (
          <><div class="etq" style="margin-top:4px">Il primo passo</div>
            <div class="card"><div class="t1">Partenza {dataBreve(v.dal)}</div><div class="t2">Aggiungete come arrivate per vedere qui il primo passo.</div></div></>
        )}
        {inViaggio && <Assistente tipo="guida" ruolo="vi accompagna durante la giornata">Siete a {dest.nome}. La giornata passo per passo arriva con la fetta 3; intanto trovate qui il prossimo spostamento.</Assistente>}
        {problemi.length > 0 && (
          <div class="card" style="margin-top:12px;border-color:var(--warn)">
            <div class="t1">Da sistemare</div>
            {problemi.map((x) => <div class="avviso grave"><i />{x.testo}</div>)}
            <a class="pic" href="#/crea/4" style="margin-top:10px">Apri la logistica</a>
          </div>
        )}
        {mancano.length > 0 && (
          <div class="card" style="margin-top:12px">
            <div class="t1">Manca ancora {mancano.join(' e ')}</div>
            <a class="pic" href="#/crea/2" style="margin-top:10px">Aggiungi</a>
          </div>
        )}
        <div class="etq">Il viaggio</div>
        <div class="card">
          {c.length === 0 && <p class="t2" style="margin:0">Nessuno spostamento ancora.</p>}
          {c.map((t) => {
            const I = iconaMezzo(t.mezzo); const [fp, fa] = t.fusi ?? [dest.fuso, dest.fuso];
            return (
              <div class="tratta">
                <div class="ora num">{oraIn(new Date(t.partenza), fp)}<span>{giornoIn(new Date(t.partenza), fp)}</span></div>
                <div style="flex:1;min-width:0">
                  <div class="riga" style="gap:8px"><span style="width:18px;height:18px;flex:none"><I /></span><span class="t1">{t.da} › {t.a}</span></div>
                  <div class="t2">arrivo {oraIn(new Date(t.arrivo), fa)}{t.note ? ` · ${t.note}` : ''}</div>
                </div>
              </div>
            );
          })}
        </div>
        {(v.alloggio?.nome || v.alloggio?.indirizzo) && (
          <div class="card pren" style="margin-top:12px">
            <div class="ico"><Mezzi.alloggio /></div>
            <div><div class="t1">{v.alloggio.nome ?? 'Alloggio'}</div><div class="t2">{v.alloggio.indirizzo ?? ''}</div></div>
          </div>
        )}
        {confermate.length > 0 && <div class="etq">Prenotazioni</div>}
        {confermate.map((x) => <RigaPrenotazione p={x} />)}
        <a class="btn sec" href="#/crea/1" style="margin-top:18px;text-decoration:none">Modifica il viaggio</a>
      </div>
    </>
  );
}

function PassoCard(p: { t: import('../motore/logistica').Tratta; fuso: string }) {
  const I = iconaMezzo(p.t.mezzo);
  return (
    <div class="card pren">
      <div class="ico"><I /></div>
      <div style="flex:1">
        <div class="t1">{p.t.da} › {p.t.a}</div>
        <div class="t2">{giornoIn(new Date(p.t.partenza), p.fuso)}, partenza alle <b class="num">{oraIn(new Date(p.t.partenza), p.fuso)}</b>{p.t.note ? ` · ${p.t.note}` : ''}</div>
      </div>
    </div>
  );
}
