# Fetta 3 · La giornata, Strumenti, Impostazioni, offline di base (15 dic 2026)

Adesso durante il viaggio nasce dal markup e dal CSS del prototipo approvato `percorsi/giornata` (`schermate/giornata.tsx`,
`schermate/giornata.css`, tutto sotto `.gd`; i nomi già usati in `stile.css` hanno una d davanti: db, dcard, dstato, dora, dpassi,
dfatto, dfonte, didea, dsim, dnota). Strumenti e Impostazioni non hanno prototipo: stesso CSS, stesso linguaggio.

## Adesso durante il viaggio
- Fonte dei dati: il piano di Prepara (motore del giorno `calcolaGiorno`), la catena della fetta 1, il meteo.
- Stato calcolato dal codice (`motore/giornata.ts`, `statoAdesso`): prima di uscire, in viaggio verso una tappa, arrivati (attesa
  prima di un orario fisso), a una tappa, pasto, tempo libero, rientro, sera. Titolo grande, una sola azione principale.
- Arrivo 15 minuti prima degli orari fissi (`conAnticipo`): lo spostamento parte prima, si esce prima dall'alloggio se serve.
- A una tappa: foto, "Racconto della Guida" (Claude 'guida', SOLO quando lo toccate; poi si legge dalla memoria del telefono,
  anche senza rete), "Restiamo di più" (+15/30/45/60) e "Saltiamolo": prima "cosa cambia" calcolato dal motore, poi Conferma
  (salvaPiano con la riga nello storico).
- In spostamento: mappa (tocco = schermo intero), minuti, passi. Con la chiave di Google linee vere da Routes; senza, stima
  dichiarata ("linea da verificare", "tempo stimato").
- "Da sapere" (max 2: orario fisso in arrivo, problemi del piano su ciò che resta, pioggia nelle prossime 6 ore, tramonto),
  "Meteo ora per ora" (Open-Meteo; se non arriva lo dice), "Oggi" (cronologia), la sera il briefing di domani (copertina e tre righe;
  l'ultimo giorno: il viaggio di ritorno).
- Il messaggio del mattino della Guida è calcolato dal codice (meteo, orari fissi, rientro): nessuna chiamata automatica all'AI.
- Barra "Chiedete alla Guida" sempre in fondo: risposta breve legata al momento, con un'azione da confermare
  (saltare, restare, racconto, Cerca). All'AI non vanno indirizzi, codici, nomi (filtro `mascheraTesto`).
- Giorno di viaggio (15 e 20 dic): la catena della logistica (treno, treno, volo, bus, alloggio) con stato
  (prima / in treno / in aeroporto / arrivati) e "Apri le carte d'imbarco".
- Selettore di giorno e ora di prova (`#/adesso/AAAA-MM-GG/HHMM`): SOLO con Claude simulato attivo (anteprima). Con una chiave vera
  e simulato spento non compare e l'indirizzo di prova viene ignorato. Prima della partenza compare sotto la Home.

## Strumenti (`schermate/strumenti.tsx`)
Indice a schede grandi; ogni strumento ha la sua pagina `#/strumenti/<nome>`:
documenti (codici e nomi coperti, "mostra"; immagine della carta d'imbarco o del biglietto salvata sul telefono),
valuta (fiorini/euro; cambio BCE da Frankfurter, gratuito senza chiave, oppure a mano con la data),
sicurezza (112; indirizzo dell'alloggio scritto grande nell'ordine ungherese con la frase per il taxi; ambasciata: "da verificare"),
mappa del giorno, meteo dei giorni (ora per ora toccando un giorno), verifica del piano (controlli del motore + regole fisse).

## Impostazioni (`schermate/impostazioni.tsx`)
Assistenti AI (chiave Claude, Claude simulato, livello e modelli), Spesa (mese e giorno con tetti), Servizi (chiave Google,
indirizzo del servizio in rete: solo campo salvato `servizioUrl`), Aspetto (tema), Cosa esce dal telefono e verso chi,
Preferenze imparate (da Chiarisci, se ci sono), Viaggio, App sul telefono, versione in fondo.

## Offline di base
Le foto (jpg) entrano nella cache dell'app. Piano, documenti (con le immagini), sicurezza e racconti già letti si aprono senza rete;
Guida e racconti nuovi dicono "Senza rete…".

## Prove
- Vitest 148 (nuovi `motore/giornata.test.ts`: tabella ora → stato, anticipo, momenti, Da sapere, catena; `motore/strumenti.test.ts`).
- `node e2e/fetta3.mjs pixel|iphone`: 67/67 (16 dic alle 08:30, 09:40, 10:30, 13:00, 16:00, 21:30 nei due temi; racconto;
  Restiamo di più con cosa cambia e conferma; Guida che propone di saltare; mappa intera; 15 dic in treno e in aeroporto;
  ogni foglio di Strumenti; Impostazioni; offline con `context.setOffline(true)`). Immagini in /tmp/shots/giornata/.
- Confronto: `node e2e/confronto.mjs giornata "#/adesso/2026-12-16/0940" --prepara e2e/giornata-dati.mjs --proto-js "S.t=580;render()"`.
- Restano verdi fetta0 (aggiornata: valuta nella sua pagina), fetta1, fetta2, simulato.

## Limiti noti
- Ambasciata: indirizzo e telefono non verificati dalla rete (qui irraggiungibile): scritto "da verificare".
- Cambio BCE e Open-Meteo provati solo simulati; Routes e Claude vero non provati.
- La posizione è stimata dal piano (dove dovreste essere), non dal GPS.
- iPhone 13 simulato con Chromium (WebKit non installato).
