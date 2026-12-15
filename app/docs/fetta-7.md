# Fetta 7 · Rifiniture (15 dicembre 2026)

Ramo `lavoro/rifiniture` (da `completa`). Prima le correzioni della revisione indipendente, poi le rifiniture della fetta 7.

## Correzioni della revisione

| # | Gravità | Cosa | Dove | Prova |
|---|---|---|---|---|
| 1 | grave | Claude simulato resta **acceso** finché l'utente non lo spegne, anche con la chiave salvata (chi aggiornava dall'anteprima si ritrovava Claude vero). L'interruttore dice "Claude simulato: acceso · le prove non costano nulla" / "Claude vero: ogni richiesta costa"; spegnerlo chiede conferma una volta, con i costi indicativi per compito. "Proponi il piano completo" e "Vedi cosa cambia nel piano" mostrano "circa 0,11 €" quando Claude vero è attivo. | `ai/simulato.ts`, `schermate/impostazioni.tsx`, `schermate/prepara.tsx`, `motore/spesa.ts` (`costoTipicoEuro`, `circaEuro`) | Vitest; `e2e/simulato.mjs`; aggiornamento dalla vecchia anteprima (`/tmp/vecchia/app/e2e/_rev7.mjs`) |
| 2 | grave | Dopo mezzanotte e prima delle 04:00, se il giorno prima si rientra oltre le 24:00 (o c'è una voce serale non finita), Adesso resta sul giorno prima con i minuti oltre le 24. | `motore/giornata.ts` (`giornoInCorso`), `schermate/giornata.tsx` | Vitest (5 casi); `e2e/fetta3.mjs` alle 00:20 (Szimpla) e alle 04:30 |
| 3 | medio | Viaggi della versione di prima: alloggio con posizione e senza `confermata` vale come confermato, alla lettura. | `motore/catena.ts` (`conAlloggioConfermato`), `dati/db.ts` | Vitest; aggiornamento dalla vecchia anteprima (niente "Manca l'alloggio") |
| 4 | medio | Aprire un avviso non chiama Claude: prima cosa è successo, poi "Proponete cosa fare" nella barra delle azioni. | `schermate/avvisi.tsx` | `e2e/fetta6.mjs` |
| 5 | medio privacy | Testi e PDF delle prenotazioni: i nomi dei viaggiatori noti (anche ROSSINI/MARTA) e quelli dopo "Passeggero/Passenger/Nome/Name" partono come `[NOME_n]` e tornano solo sul telefono. **Le foto restano dichiarate: scelta da confermare con Matteo** (in `fetta-1.md`). | `motore/codici.ts` (`nascondiNomi`, `rimettiNomi`), `ai/prenotazioni.ts`, `schermate/crea.tsx` | Vitest |
| 6 | minore | Tutti i campi di testo a 16px (Safari iOS non ingrandisce). | `cerca.css`, `crea.css`, `stile.css`, `crea.tsx`, `insieme.tsx` | `e2e/fetta7.mjs` controlla ogni campo di 12 schermate nei due temi |
| 7 | minore | Con il selettore di prova "Saltiamolo"/"Restiamo di più" mostrano cosa cambia, ma il pulsante è "Solo prova: il piano non cambia" e non salva. | `schermate/giornata.tsx` | `e2e/fetta3.mjs` (prova non salva, ora vera conferma); `e2e/fetta5.mjs` ora usa l'ora vera |
| 8 | minore | Copertina senza foto: niente numero ripetuto nel riquadro colorato. | `schermate/giorno.tsx` | `e2e/fetta7.mjs` (SE) |
| 9 | minore | Avviso a comparsa sopra le barre in basso, non più sulla barra delle tappe. | `schermate/prepara.tsx` (`toast`) | screenshot |
| 10 | minore | Avvisi in notte: le schede "da decidere" hanno il bordo delle linee, non un bordo bianco spesso. | `avvisi.css` | screenshot `avvisi/pixel-B-7-lista.png` |
| 11 | minore | Sottopagine di Prepara (giorno = Rivedi, mappa, domande, "ecco cosa ho capito") senza la barra delle quattro schede, come nel prototipo: su iPhone SE (375×667) le barre in basso passano da ~190 a 127 px. Proponi (tappa principale) la tiene. | `main.tsx`, `prepara.css` | `e2e/fetta7.mjs` |
| 12 | minore | Stima del tetto: richiesta come scrittura in cache (×1,25) e risposta al massimo dei token. | `motore/spesa.ts` | Vitest |

## Rifiniture della fetta 7

- **Aggiornamento dell'app**: la versione nuova del service worker si attiva subito (`skipWaiting`, `clientsClaim`), anche per chi arriva da un'anteprima vecchia; la pagina aperta mostra "Nuova versione pronta · Aggiorna" (sopra le schede, tocco 44 px) e ricarica quando si tocca. Controllo di una versione nuova ogni ora e quando l'app torna in primo piano. `ui/aggiorna.tsx`, `vite.config.ts`. Scelta tecnica: con `registerType: 'prompt'` la versione nuova restava in attesa finché l'app non veniva chiusa del tutto, e chi arriva dall'anteprima vecchia non vedeva l'avviso (provato).
- **Offline completo**: dopo il primo caricamento si aprono Adesso, il piano di ogni giorno, documenti, sicurezza, Prepara, Impostazioni; Cerca si apre e dice "Senza rete Cerca non funziona". Zone della mappa già viste in cache (`tiles.openfreemap.org`, al massimo 2000 zone per 30 giorni, si svuota se manca spazio); lo stile della mappa si aggiorna quando c'è rete. Il worker della mappa (`.mjs`) ora è nella cache (prima la mappa senza rete non partiva). Foto dei luoghi dalla cache. Il lettore di PDF non si scarica in anticipo (serve solo con la rete).
- **Prestazioni**: MapLibre, SDK Anthropic, pdf.js e jsQR erano già a parte; ora anche Cerca, Strumenti e Impostazioni si caricano quando si aprono (`ui/pigro.tsx`). Primo avvio: **590 kB → 454 kB** di JS e CSS (index 485 → 365 kB). L'avviso dei 500 kB riguardava solo MapLibre (1,1 MB, caricata solo con una mappa): soglia alzata a 1200 kB con il motivo scritto.
- **Accessibilità di base**: verificato in 12 schermate nei due temi che ogni pulsante e link (anche a sola icona) ha un nome, focus visibile con la tastiera, testo secondario con contrasto minimo 4,86:1 (chiaro) e 4,97:1 (notte).

## Verifiche (15 dic, 02:20)

`npm test` 204/204 · `npm run build` senza avvisi · e2e tutte riuscite: `fetta0`, `fetta1` pixel e iphone, `fetta2` pixel e iphone, `fetta3` pixel e iphone (72/72), `fetta4` pixel e iphone (74/74), `fetta5` (servizio locale con wrangler), `fetta6` pixel e iphone, `simulato`, `fetta7` (35/35). Aggiornamento dalla vecchia anteprima con la chiave salvata: dopo l'aggiornamento Claude simulato acceso, nessuna chiamata a servizi a pagamento, niente "Manca l'alloggio". Schermate in `/tmp/shots/rifiniture/`.

Test aggiornati: `fetta1` (testo di Unisciti cambiato con la fetta 5, falliva già su `completa`), `fetta3`, `fetta5`, `fetta6`, `simulato`.

## Limiti e da decidere con Matteo

- Foto e screenshot delle prenotazioni partono come sono (nomi e codice visibili a Claude, dichiarato prima dell'invio).
- Copertina senza foto: il riquadro colorato non ripete il numero (il prototipo lo mostrava, ma lì ogni giorno aveva una foto).
- Proponi tiene la barra delle quattro schede (è una tappa principale): su iPhone SE restano ~190 px di barre in basso.
- Non provato su un iPhone vero: zoom dei campi, notifiche, aggiornamento dalla schermata Home.
