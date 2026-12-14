import { useState } from 'preact/hooks';
import { Assistente } from '../ui/componenti';
import { Icone } from '../ui/icone';
import { euro, fiorini, inEuro, inFiorini, leggiNumero } from '../motore/valuta';
import type { Impostazioni } from '../dati/db';

export function Adesso() {
  return (
    <>
      <div class="stato">
        <h2>Nessun viaggio, per ora.</h2>
        <p>Qui vedrete il conto alla rovescia e, durante il viaggio, cosa fare adesso.</p>
      </div>
      <div class="etq">Chi vi accompagna</div>
      <Assistente tipo="guida" ruolo="vi accompagna durante la giornata">
        Quando il viaggio ci sarà, vi dirò ogni volta cosa viene dopo: quanto manca, come arrivarci, cosa c'è vicino.
      </Assistente>
      <div class="etq">Cosa arriva, fetta per fetta</div>
      <div class="card">
        {[
          ['Fetta 1', 'Creare il viaggio: prenotazioni, logistica, cartolina'],
          ['Fetta 2', 'Prepara: dalle idee all\'itinerario'],
          ['Fetta 3', 'La giornata: Adesso e Strumenti'],
          ['Fetta 4', 'Cerca: posti, menu e informazioni'],
          ['Fetta 5', 'Due telefoni sullo stesso viaggio'],
          ['Fetta 6', 'La Sentinella e gli avvisi'],
        ].map(([n, t]) => <div class="prossimo"><span class="n">{n}</span><span>{t}</span></div>)}
      </div>
    </>
  );
}

export function Prepara() {
  return (
    <>
      <div class="stato">
        <h2>Le idee diventano un piano.</h2>
        <p>Un giorno alla volta, con tutti gli spostamenti.</p>
      </div>
      <div class="etq">Chi vi aiuta</div>
      <Assistente tipo="consulente" ruolo="organizza il viaggio con voi">
        Raccoglierò con voi luoghi e idee, anche vaghe. Vi farò poche domande, spiegando il perché, e vi proporrò un giorno alla volta.
        Il piano cambia solo quando lo decidete voi.
      </Assistente>
      <div class="etq">Quattro tappe · fetta 2</div>
      <div class="card">
        {[
          ['Raccogli', 'luoghi verificati sulla mappa e idee'],
          ['Chiarisci', 'sintesi, dubbi, cinque domande'],
          ['Proponi', 'un giorno per copertina'],
          ['Rivedi', 'catena completa, modifiche libere'],
        ].map(([n, t], i) => <div class="prossimo"><span class="n">{i + 1}. {n}</span><span class="mu">{t}</span></div>)}
      </div>
    </>
  );
}

export function Cerca() {
  return (
    <>
      <div class="stato">
        <h2>Cosa cercate?</h2>
        <p>Posti dove mangiare, bere, servizi, informazioni.</p>
      </div>
      <div class="cbar" aria-disabled="true">
        <span>Scrivete come parlate…</span>
        <span class="ic" role="img" aria-label="Fotocamera, in arrivo"><Icone.fotocamera /></span>
        <span class="ic" role="img" aria-label="Voce, in arrivo"><Icone.voce /></span>
      </div>
      <div class="etq">Chi cerca per voi</div>
      <Assistente tipo="cercatore" ruolo="trova, confronta, vi aiuta a scegliere">
        Potrete scrivere come parlate oppure fotografare un menu, un monumento o un cartello. Vi dirò sempre cosa ho escluso e perché.
      </Assistente>
      <p class="piede">La ricerca arriva nella fetta 4.</p>
    </>
  );
}

export function Strumenti(p: { imp: Impostazioni; onCambio: (ftPerEuro: number) => void }) {
  const c = p.imp.cambio;
  const [ft, setFt] = useState('10.000');
  const [eu, setEu] = useState(() => String(Math.round(inEuro(10000, c) * 100) / 100).replace('.', ','));
  const [dubbio, setDubbio] = useState(false);
  const [cambioDubbio, setCambioDubbio] = useState(false);
  return (
    <>
      <div class="etq" style="margin-top:12px">Valuta</div>
      <div class="card">
        <div class="riga">
          <div class="cresce">
            <label class="nome" for="ft">Fiorini</label>
            <input id="ft" class="campo num" inputMode="numeric" value={ft}
              onInput={(e) => { const v = (e.target as HTMLInputElement).value; setFt(v); const n = leggiNumero(v); setDubbio(v !== '' && n === null); setEu(n === null ? '' : euro(inEuro(n, c)).replace(' €', '')); }} />
          </div>
          <div class="cresce">
            <label class="nome" for="eu">Euro</label>
            <input id="eu" class="campo num" inputMode="decimal" value={eu}
              onInput={(e) => { const v = (e.target as HTMLInputElement).value; setEu(v); const n = leggiNumero(v); setDubbio(v !== '' && n === null); setFt(n === null ? '' : fiorini(inFiorini(n, c)).replace(' Ft', '')); }} />
          </div>
        </div>
        {dubbio && <div class="esito warn" role="alert"><i />Non capisco il numero: scrivete per esempio 12.500 oppure 7,40.</div>}
        <div class="sep" />
        <div class="t2" style="margin:0 0 6px">Riferimenti rapidi</div>
        {[1000, 2000, 5000, 10000, 20000].map((n) => (
          <div class="riga" style="padding:5px 0"><span class="cresce t1 num">{fiorini(n)}</span><span class="num">≈ {euro(inEuro(n, c))}</span></div>
        ))}
        <div class="sep" />
        <div class="riga">
          <label class="cresce t2" for="cambio" style="margin:0">Cambio: fiorini per 1 €<br /><span style="font-size:12px">{c.fonte}, {new Date(c.data + 'T12:00:00').toLocaleDateString('it-IT')}</span></label>
          <input id="cambio" class="campo num" style="width:96px;text-align:right" inputMode="decimal" value={String(c.ftPerEuro).replace('.', ',')}
            onChange={(e) => { const n = leggiNumero((e.target as HTMLInputElement).value); setCambioDubbio(!(n && n > 0)); if (n && n > 0) p.onCambio(n); }} />
        </div>
        {cambioDubbio && <div class="esito warn" role="alert"><i />Cambio non valido, non l'ho cambiato. Scrivete per esempio 390 oppure 390,5.</div>}
      </div>
      <div class="etq">In arrivo · fetta 3</div>
      <div class="card">
        {[['Documenti', 'prenotazioni e biglietti, anche senza rete'], ['Sicurezza', '112, indirizzo dell\'alloggio da mostrare, ambasciata'], ['Mappa', 'il giorno con tutte le tappe']].map(([n, t]) => (
          <div class="prossimo"><span class="n" style="min-width:86px">{n}</span><span class="mu">{t}</span></div>
        ))}
      </div>
    </>
  );
}
