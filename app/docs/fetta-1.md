# Fetta 1 · Creare il viaggio

Cosa c'è:
- Primo avvio: benvenuto con tre promesse, "Crea un viaggio", "Unisciti" (arriva con la fetta 5).
- Creazione in 6 passi, si salva a ogni passo: dove e quando; prenotazioni (testo, PDF letto sul telefono, foto, a mano) lette dall'AI e confermate una per una; alloggio (nome, indirizzo, link Google Maps lungo); logistica porta-alloggio con trasferimenti calcolati; chiave e dati; cartolina.
- Adesso: cartolina con conto alla rovescia, primo/prossimo passo, problemi della catena, il viaggio completo, prenotazioni in ordine.
- Impostazioni: elimina il viaggio.

Regole rispettate:
- Codici di prenotazione ed email non partono mai con testo e PDF (segnaposto [CODICE_n], rimessi sul telefono). Con le foto non si può: l'app avvisa e ripulisce le risposte.
- Orari, margini e prezzi li calcola il codice (fusi orari veri, 2 ore prima del volo, 30 minuti dopo l'atterraggio).
- Nulla di letto dall'AI entra nel viaggio senza "Conferma"; i dati mancanti (anche il fuso) bloccano la conferma.

Limiti noti:
- Tempi e prezzi dei trasferimenti di Budapest sono stime da ricontrollare.
- Google Places non è attivo: l'alloggio arriva da link lungo o indirizzo scritto.
- Città disponibili: 10.

Prove: 48 test Vitest, e2e/fetta0.mjs e e2e/fetta1.mjs (Anthropic simulato). Revisione separata fatta e corretta.
