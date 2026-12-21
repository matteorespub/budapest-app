# Fetta 2 · Prepara: dal parco al piano dei giorni (rifatta dal prototipo, 14 dic 2026)

Le schermate nascono dal markup e dal CSS del prototipo approvato (`percorsi/prepara`), in `schermate/prepara.tsx`, `schermate/giorno.tsx` e `schermate/prepara.css` (tutto sotto `.pp`, token della tavola 3).

Cosa c'è:
- Barra in alto con le quattro tappe sempre visibili e la barra del Consulente sempre in fondo (testo libero in ogni tappa).
- Raccogli: UNA sola casella. Il Consulente capisce se è un luogo, un tipo ("terme") o un'idea (`capisci`, con ricerca web fino a 3 ricerche). Luogo poco noto o ambiguo: 1-3 risultati da scegliere, con fonte e data. Tipo: opzioni con foto e differenze, a scelta multipla. Idea: va tra le idee da chiarire. Con la chiave di Google si cerca prima su Google; un link lungo di Maps dà la posizione esatta.
- "prenotato giovedì alle 15", "già prenotato il 18 alle 19:30": giorno e ora li legge il codice (`motore/prenotato.ts`); il luogo ha un orario fisso che il codice garantisce nel piano (`rispettaFissi`). Se manca giorno o ora lo dice.
- Messaggio del Consulente e "Cosa noto" in Chiarisci calcolati dal codice (`motore/osservazioni.ts`): tipi, doppioni, chiusure e orari corti nei vostri giorni, pioggia contro luoghi all'aperto, sere e pasti mancanti, zone e distanze, orari fissi, cose da prenotare, idee. Nessuna frase preimpostata.
- Chiarisci: cinque domande, più risposte selezionabili, commento, "Decidi tu". "Ecco cosa ho capito": ogni riga riapre la domanda. Se esiste già un piano e la risposta cambia, "Vedi cosa cambia nel piano" prepara una nuova proposta e Proponi mostra cosa cambia prima di usarla.
- Proponi: "Come ho deciso", copertine dei giorni (foto, colore, meteo, stato), da prenotare, rimasti nel parco con il motivo, conferma tutto. Nuova proposta richiedibile da Proponi e da Rivedi.
- Rivedi: striscia dei giorni, copertina, mappa in anteprima, suggerimento del Consulente (pioggia, buco nel pomeriggio), catena alloggio → alloggio per fasce (mattina, pomeriggio, sera) con tratti a piedi/mezzi e linee (con Google), pasti, tempo libero, tratte del viaggio nei giorni d'arrivo e partenza. Fogli: tappa (blocca orario, durata, sposta, togli, chiedi), aggiungi (voce libera o dal parco), cosa cambia, risposta del Consulente.
- Sera vera: le voci con `sera` vanno dopo cena; il rientro si calcola dopo. Se chiedete vita notturna e nel parco non ci sono locali serali, il Consulente li cerca (ricerca web) e li propone come luoghi nuovi.
- Mappa intera: filtri Tutti/giorni, legenda a piedi/mezzi, scheda del segnaposto toccato.
- Foto: 13 foto Wikimedia del prototipo ridotte in `public/foto/` (crediti in Raccogli), usate quando manca la foto di Google.

Motore del giorno (orari, spostamenti, pasti, controlli, cosa cambia) invariato tranne: voce serale dopo cena e soglia del "rientro tardi" all'1 nelle sere fuori.

Prove: Vitest (119, nuovi `motore/prepara.test.ts` e simulazioni in `ai/simulato.test.ts`); `node e2e/fetta2.mjs pixel|iphone` (prove d'uso Zoo Café prenotato, terme, serata fuori, cambiare idea, senza Google, due temi; immagini in /tmp/shots/prepara/); confronto con il prototipo: `node e2e/confronto.mjs prepara "#/prepara/<tappa>" --prepara e2e/prepara-dati.mjs`.

Limiti noti:
- iPhone 13 provato con Chromium e le misure dell'iPhone (WebKit non installato qui).
- Senza Google: luoghi "da verificare", tempi stimati in linea retta, niente linee dei mezzi.
- Le chiamate vere a Claude (ricerca web compresa) e a Google provate solo simulate.
- Le vecchie regole CSS di Prepara in `ui/stile.css` non sono più usate: da togliere in una pulizia (file condiviso).

## Collaudo anteprima completa, 16 dicembre
L’anteprima integra Adesso, Prepara, Cerca, Strumenti. Usa un archivio separato e copia il viaggio installato solo su richiesta, sullo stesso browser; allegati, impostazioni di rete e chiavi non sono copiati con il viaggio. Non cambia l’installazione originale. Nella prova non c’è collegamento tra telefoni né push in background.
- Raccogli e Proponi ammettono nuovi punti solo con coordinate valide e una fonte effettivamente consultata dall’AI; un punto senza fonte non si trasforma in una tappa. Le nuove tappe restano da verificare.
- Chiarisci non riusa identificatori tra domande od opzioni; Rivedi rifiuta giorni fuori itinerario o ripetuti. Le nuove proposte restano bozze finché non confermate.
- Nelle schede di Cerca e dei mezzi, Moovit riceve solo la destinazione. Il planner web di Budapest è il ripiego perché il link web documentato con parametri li perde nel redirect. I tempi nelle schede Cerca restano indicativi; le ricerche immediate di corse non riusano la cache degli orari programmati.
- Build: `npm run build -- --mode completa-prova --outDir /tmp/budapest-completa --emptyOutDir`. La versione originale e quella solo Cerca rimangono invariate.
- In Proponi, il Consulente valuta base e varianti con visite per quartiere, sostituzioni brevi o al coperto e motivi per giorno. La schermata offre tre tagli. Fino a sei alternative nuove, se motivate e documentate, entrano nel parco senza dover inserirle nel piano.

## Rivedere una giornata
- Rivedi parte da oggi, se presente nel piano. Da Adesso il collegamento apre lo stesso giorno.
- Le alternative sono visibili sopra la mappa, anche a elenco vuoto. Una tappa non prenotata può essere sostituita usando i luoghi fuori dal piano, ordinati per compatibilità e vicinanza. L’anteprima mostra il risultato prima di salvare.
- La richiesta al Consulente contiene gli orari, i vincoli e le tappe del viaggio intero, con il giorno aperto come riferimento. Le operazioni sono validate, le prenotazioni protette e i giorni coinvolti mostrati prima del salvataggio. Una bozza aperta prima di un altro salvataggio non lo sovrascrive.
- Su una giornata si caricano solo i suoi tragitti; quelli già letti compaiono anche se uno dopo fallisce. La richiesta rapida all’IA non cerca sul web, non riprova in automatico ed è interrompibile.

## Cambio sul posto e passaggio tra sezioni
- In Rivedi, il pulsante Cambio di programma registra attività effettiva, eventuale tappa non svolta e pranzo già fatto. La nuova partenza ricalcola oggi; gli impegni fissi non si possono togliere da questo flusso. Il piano, lo storico e le idee restano locali.
- Il GPS è un gesto distinto. La coordinata esatta vive solo nella memoria della scheda, per non più di dieci minuti. Serve a stimare le distanze e a ordinare alternative; gli assistenti ricevono il contesto del cambio e stime, non la coordinata. Se in Cerca si riusa questo punto, la richiesta a Google Places usa un’area approssimata; Google Routes non usa la partenza GPS.
- Prepara e Adesso aprono in Cerca la scheda della stessa tappa già salvata. I link passano a Moovit e Google Maps solo la destinazione. Da Cerca, la nuova tappa entra nello stesso piano solo dopo conferma; luogo, piano e storico sono salvati insieme.
