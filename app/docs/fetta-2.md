# Fetta 2 · Prepara: dal parco al piano dei giorni

Cosa c'è:
- Prepara in quattro tappe visibili: Raccogli, Chiarisci, Proponi, Rivedi.
- Raccogli: luoghi da nome (Google Places, se c'è la chiave), da link lungo di Google Maps o descritti a parole; il Consulente completa la scheda (durata, all'aperto, da prenotare). Idee anche vaghe. Meteo dei giorni (Open-Meteo, fino a 16 giorni avanti).
- Chiarisci: sintesi del parco (gruppi, doppioni, lacune), cinque domande con più risposte e commento, "ecco cosa ho capito".
- Proponi: una copertina per giorno con tema e colore; giorni d'arrivo e partenza tagliati sui trasferimenti della fetta 1; luoghi rimasti fuori con il motivo.
- Rivedi: ogni giorno con tutti gli spostamenti (a piedi o mezzi, linee vere da Google Routes), pranzo e cena, rientro; sposta, durata, orario fisso, togli, aggiungi, richiesta a parole; mappa a tutto schermo; conferma del giorno.
- Ogni modifica mostra prima "cosa cambia" (orari, durate, orari fissi, criteri, rientro, giorni confermati che tornano da rivedere) e finisce nello storico.

Regole rispettate:
- Il Consulente propone giorni, ordine e durate; orari, spostamenti, pasti e controlli li calcola il codice (motore del giorno, testato).
- Le regole fisse del piano (giorni del viaggio, luoghi del parco, niente doppioni, codici unici) bloccano solo i problemi nuovi.
- All'AI non vanno indirizzo dell'alloggio (solo zona, ~1 km), chiavi, codici di prenotazione.
- La chiave Google resta sul telefono; tetto di 300 chiamate al giorno; percorsi ricordati 14 giorni.

Banco degli imprevisti (test): chiusure, chiusura anticipata, orari spezzati, giorni di festa, pioggia su luoghi all'aperto, orario fisso mancato, rientro dopo la partenza, poco tempo il giorno d'arrivo, doppioni, codici doppi.

Limiti noti:
- Gli orari di Google sono quelli abituali: nei festivi l'app avvisa ma non li conosce.
- Senza chiave Google: tempi e tracciati stimati (in linea retta, segnati come stima).
- Foto e dati dei luoghi Google restano sul telefono: i termini di Google chiedono di non conservarli a lungo; da decidere prima di un uso pubblico.
- Le chiamate vere a Google e Claude sono state provate solo simulate.

Prove: 80 test Vitest, e2e/fetta0.mjs, fetta1.mjs, fetta2.mjs (Claude, Google e meteo simulati, mappa vera). Revisione separata: 18 segnalazioni, corrette tutte tranne la 17 (annotata qui sopra).
