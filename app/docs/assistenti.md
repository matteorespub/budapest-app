# Assistenti: il turno comune

Tutte le barre degli assistenti passano da un unico "turno" (`src/ai/turno.ts`): Consulente (Chiarisci, "Ecco cosa ho capito", Rivedi il piano, il giorno), Guida (Adesso), Cercatore (barra di Cerca e "Affina" quando la frase non è un tipo chiaro), Sentinella (campo "Altro?" dell'avviso).

## Schema del turno
Claude risponde sempre con lo stesso JSON (structured outputs, `output_config.format`), scegliendo un tipo:

| tipo | campi usati | come si vede |
|---|---|---|
| `risposta` | `testo`, `fonti` (con data) | testo breve, fonte e data sotto |
| `domanda` | `opzioni` (2-4) | opzioni toccabili + la barra per scrivere |
| `proposta` | `operazioni` | riquadro "Cosa cambia" calcolato dal motore, Conferma / Annulla |
| `ricerca` | `ricerca {tipo, testo}` | "Apri Cerca" con i criteri già capiti |
| `criterio` | `criterio` | "Ho annotato: …" con Annulla (solo per preferenze vere) |
| `non_capito` | `esempi` (2) | esempi toccabili |

Campo in più per la Sentinella: `scelta` (id della proposta dell'avviso che consiglia → "Vedi la proposta").
Operazioni (`src/motore/operazioni.ts`): `togli`, `aggiungi`, `sposta`, `durata`, `sostituisci`, `orario`, sempre con gli id ricevuti. Il motore le applica su una copia e le rifiuta tutte se una non va (orario fisso, id inventato, doppione, giorno fuori dal viaggio). Poi `cosaCambia` calcola prima/dopo. Il piano si salva solo con Conferma.
`validaTurno` controlla tutto: tipo sconosciuto, testo vuoto, domanda senza opzioni, proposta senza operazioni, fonti senza URL → messaggio onesto ("Non sono riuscito a dare una risposta sensata: non faccio niente"), nessuna azione.

## Memoria
Ultime 4 coppie domanda/risposta per contesto, nel telefono (`ricorda('turni:<contesto>')`): `adesso:<data>`, `giorno:<data>`, `piano`, `chiarisci`, `capito`, `cerca:<data>`, `avviso:<id>`. Vanno a Claude come messaggi precedenti (filtrati). Si vedono e si cancellano da "Conversazione precedente · Cancella".

## Contesto per assistente (snello, filtrato da `maschera`)
- **Guida**: ora, stato del momento, dove siete, tappe di oggi rimaste e di domani con orari calcolati, chiusure, meteo per fasce, 8 luoghi del parco più vicini, avvisi del giorno, preferenze. Può usare la ricerca web (max 2).
- **Consulente nel giorno**: il giorno con orari calcolati, avvisi/vincoli del motore, nota del giorno (arrivo/partenza), meteo per fasce, parco con orari di quel giorno, preferenze. In Rivedi/Chiarisci: tutti i giorni. In "Ecco cosa ho capito" anche le risposte alle domande.
- **Cercatore**: criteri in corso, fino a 8 risultati calcolati (minuti, prezzo, chiusura), posizione stimata, preferenze.
- **Sentinella**: l'avviso, le tappe toccate, le proposte già fatte (id), meteo del giorno, alternative dal parco.
Mai: chiavi, codici, nomi completi, indirizzo esatto (l'alloggio arriva solo come zona). Le regole comuni del prompt lo ribadiscono, insieme a: lingua dell'utente, frasi brevi, niente orari o prezzi inventati ("da verificare"), dire cosa non si sa.

## Costi
Nessuna chiamata automatica: solo quando si invia una frase. Modello per compito invariato (`motore/modelli.ts`: Sonnet per Consulente, Guida, Cercatore, Sentinella). Istruzioni fisse in cache (`cache_control` sul system); contesto e memoria (max 4 coppie) dopo. `maxToken` 1500.

## Claude simulato
`src/ai/simulazioni/turno.ts` + `src/ai/classifica.ts`: classificatore a parole chiave (italiano e inglese) e modelli di risposta per tipo che riprendono la frase e i dati veri (tappe, parco, meteo, avviso). Frasi non riconosciute → `domanda`; senza senso → `non_capito`. Una risposta breve a una domanda dell'assistente vale con la richiesta precedente.

## Provarli con Claude vero spendendo poco
1. Impostazioni: chiave Claude, livello "Essenziale", spegnete "Claude simulato". Il tetto giornaliero resta attivo.
2. Una barra per volta, 3-4 frasi: una domanda, una correzione ("no, intendevo…"), una modifica ("sposta X a venerdì"), una frase in inglese. Ogni frase costa una chiamata Sonnet piccola (contesto di poche centinaia di righe, al massimo 4 coppie).
3. Controllate in Impostazioni → spesa che le chiamate successive leggano la cache (costo minore).
4. Riaccendete "Claude simulato" alla fine.

## Prove
- `npx vitest run src/ai/turno.test.ts`: validazione, privacy, memoria, operazioni + cosa cambia, classificatore su 30 frasi (anche inglese), simulazioni dei casi dell'audit.
- `node e2e/assistenti.mjs` (iPhone 13; `pixel` per Pixel 7): Guida, Consulente nel giorno, Chiarisci, Cerca, 6+ interazioni ciascuna, tipo e resa. Screenshot in `/tmp/shots/assistenti/`.

## Limiti
- La Sentinella non è nell'e2e (provata a unità); "Altro?" con una preferenza ("preferiamo…") rifà le proposte su misura come prima.
- In Cerca le domande pratiche riconosciute dal codice restano a `chiediInfo` (con fonti web); il turno prende frasi vaghe, correzioni e modifiche.
- Raccogli (una sola casella) usa ancora `capisci` del Consulente.
