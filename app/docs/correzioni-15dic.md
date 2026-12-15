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

## Punti aperti

- **Non provato dal vero:**
  - Claude vero sui messaggi lunghi (`aggiornaParco`) e sulle idee in Proponi;
  - Google Routes `TRANSIT` con le alternative: i nomi dei campi seguono la documentazione, ma la prima chiamata vera va controllata.
- **Le 20:45:** la causa è un'ipotesi da verificare sul telefono di Matteo, che deve riaprire il passo 3.
- **Corse dei mezzi in Adesso:** non c'è ancora "usa questa corsa" che aggiorni il piano. Per ora la scheda informa e basta.
- **Eventi prenotati senza un luogo nel parco** (per esempio una crociera): non vengono aggiunti al parco da soli.
- **Prova sulla condivisione tra due telefoni** (`e2e/fetta5.mjs`): richiede `npm install` in `worker/`. Non è stata eseguita in questa sessione.
