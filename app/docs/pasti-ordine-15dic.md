# Pasti e revisione del giorno · 15 dicembre 2026

Richiesta: pranzo troppo tardi o duplicato, spostamento manuale nella stessa giornata, conferma dopo una modifica, coerenza dei percorsi. Conservati CSS, colori e componenti esistenti.

- Il motore riconosce anche le vecchie voci libere «Pranzo»/«Cena»; non genera il pasto automatico se quello esplicito è già nel giorno. I duplicati espliciti sono segnalati dalla validazione.
- Prima di una prenotazione pomeridiana si usa lo spazio disponibile per il pranzo; pasti oltre le 14:30 e pasti mancanti sono segnalati. Una prenotazione irraggiungibile non fa arretrare il tempo: resta l'avviso dell'orario richiesto.
- Il pasto automatico si tocca e si colloca prima/dopo una tappa; diventa una voce persistente solo alla conferma. La scheda delle tappe offre lo stesso comando.
- Il salvataggio riapre i giorni modificati confrontando i dati, anche se il riepilogo non contiene differenze di orario. La conferma di un giorno invariato resta possibile.
- Dopo la conferma di tutti i giorni, il riepilogo e ogni giorno confermato offrono «Vai al viaggio», che apre Adesso. Il piano è già salvato a ogni conferma.
- La cache dei percorsi distingue il minuto di partenza e scade dopo sei ore. Prepara e Adesso ricaricano i percorsi anche al cambio di durata, giorno, criteri, alloggio e coordinate.

Limite da approfondire: la prima tratta parte dagli orari stimati; le successive incorporano i tempi Google già ottenuti. Una ripetizione della stessa coppia nello stesso giorno e i cambi d'orario del trasporto in tempo reale richiedono ulteriore collaudo; non dichiarare garantita la coerenza di tutte le corse.

Prove nuove: pasti-regressioni.test.ts e caso di spostamento del pranzo in e2e/fetta2.mjs. Nessuna chiamata a pagamento nelle prove. Pubblicazione subordinata al collaudo visuale richiesto da Matteo.
