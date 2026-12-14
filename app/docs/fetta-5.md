# Fetta 5 · Due telefoni, un viaggio (14 dic 2026)

Un solo viaggio usato allo stesso modo da due telefoni, senza ruoli. Il servizio in rete (Cloudflare, `worker/`)
conserva solo una copia cifrata; la chiave passa all'altro telefono dentro il QR.

Cosa c'è:
- **Impostazioni › Telefoni collegati** (`schermate/insieme.tsx`): nome di questo telefono; con l'indirizzo del servizio
  valido (`provaServizio`) "Collega un altro telefono" crea il viaggio condiviso, manda la copia completa cifrata e mostra il
  QR (`qrcode-generator`) e il link `…#unisciti=VIAGGIO1:…` da mandare in alternativa; "Scollega questo telefono".
  Senza servizio: "Il viaggio è solo su questo telefono", e tutto funziona in locale.
- **#/unisciti** (dal benvenuto o dal link): "Inquadra il codice" (fotocamera, permesso chiesto solo lì, lettura con `jsQR`
  perché Safari su iPhone non ha BarcodeDetector) o "Incolla il link"; conferma (avvisa se sul telefono c'è già un viaggio,
  che viene sostituito); scarica e decifra; "Vi siete uniti al viaggio di …".
- **Sincronizzazione** (`servizi/insieme.ts`): `db.ts` segnala ogni scrittura; i dati COMUNI (`motore/condiviso.ts`:
  viaggio, prenotazioni, logistica, parco, idee, piano, storico, preferenze e risposte, note, avvisi, immagini dei documenti
  fino a ~350 KB) entrano in una coda e partono cifrati; i cambi dell'altro arrivano ogni 5 s (`ascoltaCambi`) e si
  applicano senza ripartire. Del telefono, mai sincronizzati: impostazioni (chiavi di Claude e Google, tema, livello,
  servizio), posizione, stato di Adesso, ricerca in corso, cache (meteo, percorsi, racconti), bozze. In più `senzaSegreti`
  toglie da ogni cambio i campi "chiave…" e le forme di chiave note (`sk-ant-…`, `AIza…`).
- **Piano per giorno e per tappa**: si mandano solo i giorni cambiati. Un cambio arrivato su un giorno cambiato anche qui e
  non ancora inviato: tappe diverse si uniscono da sole; **stessa tappa** → foglio "X ha cambiato …" con cosa cambia se
  tenete la loro versione, "Tieni la loro" / "Tieni la vostra"; la scelta riparte verso l'altro telefono. Prima di inviare si
  riceve sempre (così il conflitto si vede prima). Due cambi già inviati nello stesso momento: vale l'ordine del servizio
  (l'ultimo), uguale sui due telefoni. Ogni cambio porta ora e nome del telefono.
- **Stato discreto**: in basso "Aggiornato da iPhone · adesso" per 4 s; "Senza rete: un cambio parte quando torna";
  in Impostazioni "Aggiornato 5 s fa" e con chi siete collegati.
- **Note del viaggio** (Strumenti › Note del viaggio): appunti comuni, con chi e quando.
- **Diario d'uso** (`servizi/diario.ts`, Impostazioni › Diario d'uso): eventi anonimi (schermata aperta senza date né
  codici, azione, errore), al massimo 400, in IndexedDB su questo telefono; acceso e dichiarato, si spegne, si consulta
  (ultimi 6), si esporta in JSON, si svuota.

Dati locali: in IndexedDB, archivio `impostazioni` con chiavi `locale:*` (collegamento, telefono, stato della
sincronizzazione, diario): **nessun cambio di versione del database**.

Prove:
- Vitest `motore/condiviso.test.ts`: cosa entra e cosa no, **le chiavi API non escono mai**, giorni cambiati, tappe
  toccate, unione automatica, conflitto sulla stessa tappa, ordine del servizio.
- `node e2e/fetta5.mjs`: accende il servizio vero in locale (`wrangler dev`, serve `npm install` in `worker/`), A = Pixel 7,
  B = iPhone 13 (Chromium con le misure). A senza servizio dice "solo su questo telefono"; A crea il QR (letto davvero con
  jsQR); B si unisce col link; B NON riceve le chiavi; A salta la Basilica e B lo vede in ~1 s; B scrive una nota e A la
  vede; A senza rete salta l'Opera ("Senza rete: un cambio parte quando torna"), B resta 30 min in più all'Opera, A torna
  in rete e vede il conflitto con cosa cambia, sceglie "Tieni la loro"; tema di A (notte) non arriva su B; nessuna richiesta
  al servizio contiene le chiavi. 22/22. Immagini in `/tmp/shots/insieme/`.

Limiti noti:
- Due cambi sulla stessa tappa inviati entrambi entro i 5 secondi: vince l'ultimo arrivato al servizio, senza foglio
  (il foglio compare solo se il vostro cambio non era ancora partito, come deciso).
- Documenti oltre ~350 KB restano solo sul telefono che li ha (annotato nel diario).
- Fotocamera e permesso vanno provati sul telefono vero (qui niente fotocamera: provato il QR con jsQR sull'immagine).
- "Elimina il viaggio da questo telefono" scollega e non tocca l'altro telefono.
