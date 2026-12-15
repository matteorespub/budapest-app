# Correzioni dalla prova vera di Matteo (15 dicembre 2026)

Matteo ha creato il viaggio da zero sul telefono, con Claude e Google veri. Qui ci sono i problemi trovati, cosa è stato cambiato e cosa resta aperto.

## Cosa è stato cambiato (ramo `completa`)

| Problema | Correzione | Dove |
|---|---|---|
| In Chiarisci, un messaggio lungo con molte richieste dava "Non sono riuscito a dare una risposta sensata" | Un messaggio con più cose (più di 12 parole, o più frasi) diventa un elenco di modifiche al parco: note, idee aperte, prenotazioni, criteri. Le modifiche si spuntano e si applicano. Inoltre, un turno con un tipo incompleto diventa una risposta semplice e non viene più scartato | `ai/consulente.ts` (`aggiornaParco`), `ui/parco.tsx`, `ai/turno.ts` (`validaTurno`) |
| "Terme", "mercatini" e "musei" obbligavano a scegliere un posto preciso | I generi di posto saltano la ricerca per nome su Google. Le opzioni hanno il tasto "Tienila come idea", e lo stesso tasto c'è per più sedi ("uno di questi"). In Proponi il Consulente trasforma le idee in posti veri, con la ricerca web, e spiega la scelta | `schermate/prepara.tsx` (`eGenerico`, `tieniIdea`), `ai/consulente.ts` (`proponi`) |
| Tre screenshot dello stesso volo davano 4 passeggeri | Con i nomi si contano le persone, senza nomi si sommano le carte. Un orario letto vale più di uno stimato | `motore/prenotazioni.ts` (`unisciStessoVolo`) |
| Il QR delle carte d'imbarco non veniva salvato | Le immagini lette restano legate alla prenotazione (`doc:<id>`, `doc:<id>:2`…), si vedono in Strumenti › Documenti e si sincronizzano | `dati/db.ts` (`aggiungiImmagini`, `leggiImmagini`), `schermate/strumenti.tsx` |
| Si poteva caricare una sola foto per volta | Il campo foto accetta più file; vengono letti uno dopo l'altro | `schermate/crea.tsx` (`Fonti`, `useLettura`) |
| Le prenotazioni confermate non si potevano riaprire | Il foglio riapre quelle salvate di quel tipo: si possono correggere o togliere | `schermate/crea.tsx` (`FoglioLettura`) |
| Lo Zoo Café prenotato restava senza giorno e ora | Il prompt legge eventi e tavoli (inizio e fine), bus con corse alternative e durata. Un evento prenotato fissa giorno e ora del luogo del parco con lo stesso nome. Nella scheda del luogo si può anche fissare a mano | `ai/prenotazioni.ts`, `schermate/prepara.tsx` (`eventoPer`, `FissaOrario`) |
| "Volo da Bari" lasciava un buco tra l'Aeroporto di Bari e Bari | Un volo senza codice ricava l'aeroporto dalla città | `motore/catena.ts` (`codiceCitta`) |
| L'arrivo all'alloggio era indicato alle 20:45 con il check-in alle 18:30 (ipotesi) | I tempi di Google aeroporto-alloggio valgono solo per la posizione per cui sono stati calcolati (`googlePer`). Se l'alloggio si sposta, si ricalcolano | `motore/catena.ts` (`opzioniVere`), `schermate/crea.tsx` |
| La posizione presa dall'indirizzo di Booking era sbagliata | Si cerca su Google sia nome+indirizzo sia la sola via con il civico. Se le due posizioni distano più di 250 m, vale l'indirizzo. La mappa dell'alloggio è interattiva e c'è il link "Controllate su Google Maps" | `servizi/posizione.ts`, `schermate/crea.tsx` |

## Novità: corse dei mezzi (richiesta di Matteo, "un po' alla Moovit")

Google Routes in modo `TRANSIT`, con le alternative (`computeAlternativeRoutes`) e due preferenze (meno strada a piedi, meno cambi). Le richieste possono essere "parti alle" o "arriva entro". I risultati restano in memoria 6 ore per la stessa ora, arrotondata a 15 minuti.

- `motore/mezzi.ts`: lettura della risposta (linee, fermate, orari, cambi, tratti a piedi), con i test.
- `servizi/google.ts` › `soluzioniMezzi`.
- `ui/mezzi.tsx`: scheda delle corse, con una corsa aperta e i suoi passi, i tasti "30 min prima" e "30 min dopo" e il link a Google Maps.
- Dove si usa:
  - in Crea › passo 3, aeroporto-alloggio e ritorno, con "Scegli questa corsa" (gli orari veri entrano nella catena);
  - in Rivedi, toccando uno spostamento;
  - in Adesso, dalla mappa del tratto, con "Tutte le corse dei mezzi".
- Prove: `npm test` (`mezzi.test.ts`) e `node e2e/mezzi.mjs` (Routes simulato).

## Mezzi affidabili (15 dic, dopo la prova di Matteo delle 11:05)

- **135 minuti a piedi dall'aeroporto:** il punto dell'aeroporto BUD stava dentro il sedime, e Google faceva il giro della recinzione a piedi. Ora le richieste a Routes partono dall'indirizzo del Terminal 2 (`Aeroporto.indirizzo`, `puntoRoutes`). Le soluzioni con più di 25 minuti a piedi all'inizio vengono scartate, se ce ne sono altre. È la causa più probabile anche delle 20:45 di Chiarisci. Ora può comparire anche il 100E.
- **Biglietti** (`motore/biglietti.ts`, con i test): una tabella scritta a mano dalle pagine BKK, controllate il 15 dic 2026. Per ogni soluzione dice quale biglietto serve, il prezzo in fiorini con l'euro accanto, come comprarlo (Pay&GO, BudapestGO) e i link ufficiali. Regole:
  - 100E: biglietto da 2.500 Ft, oppure supplemento da 1.000 Ft per chi ha l'abbonamento;
  - una linea sola, o solo metro: singolo da 500 Ft;
  - con cambi: 30 minuti (600 Ft) o 90 minuti (850 Ft).
  - Vale solo per Budapest.
- **Corsa consigliata e avvisi** (`consigliata`, `avvisiSoluzione` in `motore/mezzi.ts`): calcoli deterministici.
  - La corsa consigliata pesa l'arrivo, i cambi, la strada a piedi e i cambi stretti.
  - Ogni corsa segnala i cambi con meno di 3 minuti di margine, le attese oltre 20 minuti, più di 15 minuti a piedi e le corse di notte.
- **Controllo online** (`ai/mezzi.ts`, compito "cercatore", ricerca web con al massimo 3 usi): parte solo con un tocco. Cerca le linee che Google non mostra e lavori o scioperi in quella data, con fonte e data. All'AI vanno solo nomi di fermate, aeroporto e città: "Alloggio" diventa "zona della fermata X".
- La scheda delle corse si carica solo quando si apre (`ui/mezzi-pigro.tsx`), così il primo avvio resta leggero.
- **Non provato dal vero:** la ricerca web di Claude sui trasporti, e Routes con l'indirizzo del Terminal 2. Matteo deve riaprire le corse dal passo 3.

## Tracciati tratto per tratto (15 dic, dopo la prova di Matteo delle 12:23)

- **Mappa grande con linee dritte:** `MappaIntera` (Rivedi, "Apri la mappa") non usava i percorsi di Google che usa l'anteprima. Ora usa `usePercorsi` come l'anteprima.
- **Stile Moovit:**
  - ogni corsa aperta ha una mappa tratto per tratto: a piedi a puntini grigi, i mezzi col colore della linea, le fermate dove si sale e i punti A e B;
  - ogni tratto a piedi ha "Indicazioni a piedi (N)", le indicazioni di Google in italiano.
  - Campi Routes aggiunti: `steps.polyline`, `steps.navigationInstruction`, posizione delle fermate. La memoria delle corse ora è `mezzi3:`.
- **Tratti a piedi in Rivedi:** si toccano e aprono `IndicazioniPiedi` (mappa con il percorso vero e indicazioni passo passo, `percorsoAPiedi` in `servizi/google.ts`).
- **Tratti a piedi in Adesso:** c'è "Indicazioni a piedi, passo passo".
- `ui/mappa.tsx`: la mappa si riadatta quando cambia la larghezza (ResizeObserver), per esempio dentro un foglio che si apre.
- **Da fare dopo (idea di Matteo):**
  - nella mappa grande del giorno, disegnare anche lì ogni tratto coi mezzi diviso per linea, con le fermate. Oggi è una sola linea per spostamento, ma col tracciato vero di Google;
  - in Adesso, "usa questa corsa" che aggiorna il piano.
- **Non provato dal vero:** i nomi dei campi `navigationInstruction` e `polyline` dei passi in TRANSIT, che seguono la documentazione di Routes. La prima apertura sul telefono di Matteo lo conferma.

## Punti aperti

- **Non provato dal vero:**
  - Claude vero sui messaggi lunghi (`aggiornaParco`) e sulle idee in Proponi;
  - Google Routes `TRANSIT` con le alternative: i nomi dei campi seguono la documentazione, ma la prima chiamata vera va controllata.
- **Le 20:45:** la causa è un'ipotesi da verificare sul telefono di Matteo, che deve riaprire il passo 3.
- **Corse dei mezzi in Adesso:** non c'è ancora "usa questa corsa" che aggiorni il piano. Per ora la scheda informa e basta.
- **Eventi prenotati senza un luogo nel parco** (per esempio una crociera): non vengono aggiunti al parco da soli.
- **Prova sulla condivisione tra due telefoni** (`e2e/fetta5.mjs`): richiede `npm install` in `worker/`. Non è stata eseguita in questa sessione.
