# Fetta 1 · Creare il viaggio e Home prima della partenza (rifatta dal prototipo, 14 dic 2026)

Le schermate nascono dal markup e dal CSS del prototipo approvato `percorsi/nuovo` (benvenuto, cinque passi, cartolina) e,
per la Home prima della partenza, dai componenti di `percorsi/giornata` (sezioni, "Da sapere"). Codice in
`schermate/crea.tsx`, `schermate/home.tsx`, `schermate/crea.css` (tutto sotto `.nv`; i nomi già usati in `stile.css`
sono rinominati con una n davanti: nb, ncampo, ncart, nlav, nmini, nopz, nnota, nstato, ntop, ndate, nspin).

Cosa c'è:
- Benvenuto: foto generica di viaggio (nuvole dall'aereo, Wikimedia, CC BY 2.0, `public/foto/benvenuto.jpg`), tre promesse, "Crea il viaggio", "Unisciti a un viaggio" (`#/unisciti`: inquadrate il QR; dice che il collegamento arriva con il servizio in rete; da completare con la fetta 5).
- 1 Dove e quando: destinazione con paese, valuta e fuso; date con giorni, notti e "si parte domani"; chi viaggia (da solo, in due, famiglia, amici con il numero) e come chiamarvi.
- 2 Prenotazioni: quattro voci del prototipo (voli, alloggio, treni, biglietti). Ogni voce apre un foglio: testo, Incolla, PDF (letto sul telefono), Foto/screenshot, A voce (Web Speech API dove c'è; altrimenti si apre la tastiera col suo microfono). I dati letti si vedono campo per campo e si toccano per correggerli; "Confermo" li salva.
  - Due carte d'imbarco dello stesso volo (stesso numero, stessa data) diventano un volo con due passeggeri (`unisciStessoVolo`).
  - Orario d'arrivo mancante: lo stima il codice dalla distanza tra gli scali (40 min + distanza a 800 km/h, ai 5 min; `motore/aeroporti.ts`) ed è segnato "stimato dalla tratta · da confermare" ovunque.
  - Campi col lucchetto (codice, nomi completi, indirizzo) restano sul telefono, coperti, visibili toccando "mostra".
- Alloggio senza link: nome e indirizzo (o link lungo di Maps, o PDF/screenshot della conferma) → posizione con Google Places se c'è la chiave, altrimenti OpenStreetMap (Nominatim, gratuito), altrimenti la via tra quelle note di Budapest (approssimata, detto chiaramente) → mappa e "Sì, l'alloggio è qui". L'indirizzo esatto non va mai all'AI (`servizi/posizione.ts`).
- 3 Logistica: catena unica come nel prototipo, dalla porta di casa all'alloggio e ritorno (`catenaVisiva` in `motore/catena.ts`): casa, treni, volo, scelta aeroporto-alloggio, alloggio con check-in; ritorno con check-out, scelta, volo, casa. I buchi stanno al loro posto (es. "Da Bari Centrale a Aeroporto di Bari: manca questo pezzo", "Manca il viaggio di ritorno") con l'azione per riempirli; margini controllati dal codice ("2 h 58 min prima del volo: margine giusto"). Si sceglie solo come fare aeroporto-città: bus 100E (+ minuti a piedi da Deák), taxi, transfer. Con la chiave di Google: tempi veri da Routes (linee dei mezzi, auto); senza: stima dichiarata dalla distanza in linea retta, taxi con la tariffa ufficiale (1100 Ft + 440 Ft/km).
- 4 Chiave e dati: chiave di Claude (incolla, verifica, salva), livello AI, le tre classi di dati, "Viaggiate con qualcuno?".
- 5 Cartolina: conto alla rovescia, riepilogo, il primo passo (il primo pezzo della catena), Consulente; "Raccogli le idee" o "Vai alla Home".
- Home prima della partenza (`HomePrima`): cartolina con "Si parte tra …", riepilogo, il primo passo, "Da sapere" (al massimo due avvisi, ognuno con l'azione), "Il viaggio completo" (prenotazioni, catena porta-alloggio, date e persone). Nessun doppione con Prepara. Durante il viaggio resta l'Adesso precedente (fetta 3).

Privacy (scelta da confermare con Matteo):
- Testo e PDF: codici e indirizzi sono sostituiti da segnaposto PRIMA dell'invio e rimessi sul telefono (`nascondiCodici`, `nascondiIndirizzi`).
- Foto/screenshot: un'immagine non si può coprire sul telefono senza un lettore di testo locale (OCR, pesante). Soluzione scelta, la più semplice e onesta: la foto parte com'è (l'app lo dice prima nel foglio); a Claude si chiede di ricopiare codice e nomi SOLO nei campi "codice" e "passeggeri", che tornano sul telefono, restano coperti e non ripartono mai verso l'AI; se li ricopia altrove, il codice li toglie. Alternativa scartata per ora: OCR sul telefono (Tesseract, ~10 MB).
- Nomi nei testi incollati (fetta 7, revisione): prima dell'invio il codice copre con `[NOME_n]` i nomi dei viaggiatori già noti (passeggeri delle prenotazioni salvate e nomi del viaggio, anche scritti al contrario come ROSSINI/MARTA) e i nomi scritti dopo "Passeggero/Passenger/Nome/Name"; al ritorno li rimette solo sul telefono (`motore/codici.ts`, `nascondiNomi`/`rimettiNomi`). **Da confermare con Matteo**: le foto e gli screenshot restano come descritto sopra (partono com'è, dichiarato prima dell'invio), perché coprire i nomi in un'immagine richiederebbe un lettore di testo sul telefono.
- Nomi completi in un testo incollato oggi vanno ancora all'AI (non si riconoscono in modo affidabile): limite noto.

Prove:
- Vitest: 129 (nuovo `motore/viaggio.test.ts`: due carte, arrivo stimato, indirizzi nascosti, via nota, catena con buchi e margini, stime dei trasferimenti).
- `node e2e/fetta1.mjs pixel` (con chiave Google finta: Places e Routes simulati) e `node e2e/fetta1.mjs iphone` (senza Google e senza OpenStreetMap): prove d'uso "Due carte d'imbarco" (PNG veri di `e2e/documenti`), "Alloggio senza link", "Da casa all'alloggio", "Senza Google"; chiaro e notte; immagini in `/tmp/shots/viaggio/`. Nessuna chiamata reale (Claude simulato).
- Confronto con il prototipo: `node e2e/confronto.mjs nuovo "#/crea/3" --prepara e2e/viaggio-dati.mjs --proto-js "S.fis={volo:1,casa:1,treno:1,big:0};S.scr='step';S.step=3;render()" --intera` (e così per 2, 4, 5 e `#/adesso`).
- Restano verdi `e2e/fetta0.mjs`, `e2e/fetta2.mjs`, `e2e/simulato.mjs` (aggiornati i passi della creazione).

Limiti noti:
- iPhone 13 provato con Chromium e le misure dell'iPhone (WebKit non installato qui); la voce va provata sul telefono vero.
- La simulazione delle carte d'imbarco le alterna (prima Marta, poi Davide), perché non può guardare l'immagine.
- Tempi e prezzi senza Google sono stime; la tariffa dei taxi va ricontrollata.
- Unisciti è solo la schermata: il collegamento lo completa la fetta 5.
