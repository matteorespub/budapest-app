# Regole per le AI che lavorano su budapest-app

## Prima di fare qualsiasi cosa

1. Leggi `docs/PASSAGGIO-CHATGPT.md` del repository `matteorespub/viaggio-ai`: stato, servizi, costi e punti aperti. Se non puoi leggerlo, chiedi a Matteo di incollartelo.
2. Leggi gli ultimi commit del ramo `completa` e i file in `app/docs/` (`design.md`, `assistenti.md`, `fetta-N.md`).
3. I documenti guida dell'app sono copiati in `viaggio-ai/docs/app-viaggio/`: `1-prodotto.md` (cosa e perché), `2-esperienza.md` (prototipi approvati, stile), `3-costruzione.md` (processo, servizi, problemi aperti).

Se due documenti si contraddicono, fermati e chiedi a Matteo.

## Chi è Matteo

Decide cosa costruire ed è il primo utente. Non programma. Quindi: italiano semplice, ogni termine tecnico spiegato la prima volta, una domanda alla volta, 2-3 opzioni con pro, contro e raccomandazione quando c'è una scelta. Prima di chiedergli un passaggio tecnico spiega cosa cambia, perché serve, come capire se è andata bene, cosa si rischia e come si torna indietro. I controlli tecnici li fai tu.

## Dove sta cosa

- `app/`: l'app nuova (TypeScript, Preact, Vite, IndexedDB, MapLibre, PWA). Lavora qui.
- `worker/`: il servizio Cloudflare (sincronizzazione cifrata, Sentinella, notifiche). Si pubblica da GitHub Actions quando cambia su `main`.
- `percorsi/`, `stile/`: prototipi approvati, pubblicati su GitHub Pages. Sono la regola dell'aspetto e dei flussi.
- `prova-completa/` (solo su `main`): la build della versione ufficiale che Matteo usa sul telefono (compilata con `npm run build -- --mode completa-ufficiale`). Le vecchie `anteprima/` e `prova-cerca/` sono state ritirate il 21 dicembre 2026.
- Radice (`src/`, `dist/`, `index.html`): la v1 vecchia. Non toccarla.

## Comandi (in `app/`)

`npm ci` · `npm run dev` · `npm test` · `npm run build` · `node e2e/fettaN.mjs` (dopo la build) · `node e2e/confronto.mjs` (schermate accanto al prototipo).

## Regole

1. Un compito, un ramo, partendo da `completa`. Commit in italiano che dicono cosa cambia e perché. Pull request verso `completa`.
2. Mai unire codice in `main` senza il sì di Matteo. Su `main` va solo la versione compilata (cartella `prova-completa/`), dopo averla provata, e solo da un commit già salvato su GitHub: prima si fa push del sorgente, poi si pubblica la build. Il 16-17 dicembre il sorgente era rimasto nella cartella di un agente ed è andato quasi perso.
3. Ogni schermata parte dal codice del suo prototipo e si confronta affiancata. Le differenze si decidono con Matteo.
4. Il codice calcola (orari, distanze, valuta, costi), l'AI ragiona. Il piano non cambia mai da solo: prima si mostra cosa cambia.
5. Mai chiavi, token o dati reali nel repository. Solo dati inventati. Codici di prenotazione, documenti, nomi completi e indirizzo esatto non vanno mai all'AI.
6. Claude simulato acceso di default; Claude e Google veri solo una volta per consegna. Nessun servizio a pagamento o account nuovo senza il sì di Matteo.
7. Prima di dire "fatto": `npm test`, `npm run build`, le prove e2e toccate, schermate guardate nei due temi (chiaro e notte). Dichiara ciò che non hai potuto provare.
8. Modifiche chirurgiche: tocca solo ciò che il compito richiede. Due AI non lavorano sugli stessi file nello stesso momento.
9. A fine sessione aggiorna il file `app/docs/` della parte toccata e prepara per Matteo un riepilogo per `viaggio-ai/docs/STATO.md`.
