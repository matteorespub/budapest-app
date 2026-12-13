# Viaggio

App personale con AI per seguire un viaggio dal telefono. Primo caso: Budapest, dicembre 2026.

## Cosa fa

- **Viaggio:** scheda del viaggio (date, alloggio, preferenze), idee, itinerario, criteri di ricerca salvati, impostazioni, backup.
- **Chiedi:** conversazioni con Claude di tre tipi (Esplora, Itinerario, Durante). Ognuna conosce già scheda, idee, itinerario, criteri, ora e posizione GPS: non serve rispiegare. Claude cerca sul web e mostra le alternative come schede con link a Google Maps, contatti e messaggio in inglese pronto.
- **Oggi:** la prossima cosa in programma, ricerche rapide "qui vicino" e il pulsante "Cambio di programma".
- **Mappa:** alloggio, tappe del giorno, idee e ultime opzioni proposte.

## Dati e chiave

- Tutti i dati restano nel browser del telefono. Nel repository c'è solo il codice.
- La chiave API Anthropic si inserisce nell'app (Viaggio → Impostazioni) e resta solo sul telefono.

## Sviluppo

```
npm install
npm run build   # crea dist/app.js e dist/app.css
```

La cartella `dist/` è inclusa nel repository perché GitHub Pages pubblica i file così come sono.
