# Fetta 0 · Fondamenta

Riferimenti: guida allo sviluppo (claude.ai, "Guida allo sviluppo: app Viaggio"), tavola di stile 3 (`/stile/3/`).

## Cosa entra
- Progetto TypeScript + Preact + Vite nella cartella `app/`, separato dalla v1 (che resta com'è).
- Token di colore della tavola di stile 3, temi chiaro e notte, tema automatico dal tramonto (calcolato dal codice).
- Navigazione: quattro schede (Adesso, Prepara, Cerca, Strumenti) e Impostazioni.
- Dati locali in IndexedDB: impostazioni e registro della spesa.
- Impostazioni: chiave di Claude (salvata solo sul telefono, verificata con l'elenco dei modelli, che non costa nulla), livello dell'AI con il modello scelto dall'app per ogni compito, spesa del mese con tetto, tema, cosa sa l'AI, installazione.
- Motore testato: alba e tramonto, tema, valuta fiorini/euro, modelli per compito, costo dai token, filtro privacy (tre classi + mascheramento di chiavi, email, IBAN, telefoni nel testo libero).
- Componenti comuni: contenitore dell'assistente (simbolo, colore, forma), prezzo in fiorini con l'euro accanto, selettore a segmenti.
- App installabile e apribile senza rete (service worker Workbox, manifest).
- Strumenti: convertitore fiorini/euro con cambio inserito a mano (il cambio vero arriva con la fetta 3).

## Cosa non entra
Creazione del viaggio, chiamate a Claude a pagamento, mappe, Google, sincronizzazione: fette successive.

## Come si capisce che è riuscita
- `npm test`: test del motore verdi.
- `npm run build && npm run e2e`: percorsi su Pixel 7 simulato, nei due temi, con chiave finta (rifiutata e accettata), ricarica, assenza di rete.
- Prova di Matteo: installare l'app, cambiare tema, inserire la chiave.

## Comandi
```
cd app
npm install
npm test
npm run build
npm run e2e
```
