# Fetta 6 · Sentinella e avvisi (14 dic 2026)

Nasce dal codice del prototipo approvato `percorsi/avvisi` (markup e CSS in `schermate/avvisi.tsx` e `avvisi.css`,
sotto `.gd.sv`). Il servizio non chiama mai l'AI; Claude (compito `sentinella`, Sonnet) propone SOLO quando aprite un
avviso o scrivete "Altro?".

Cosa c'è:
- **Registrazione "quando serve"** (`motore/sentinella.ts` `datiSentinella`, `servizi/avvisi.ts`): dopo ogni cambio del piano
  (e all'apertura) si mandano al servizio città, orari dei trasferimenti, voli (numero, data, ora), luoghi del giorno con
  coordinate, orari della visita e di apertura, all'aperto sì/no. Mai nome o indirizzo dell'alloggio (diventa "alloggio"),
  codici, nomi, chiavi. Non si ripete se nulla è cambiato.
- **Controlli all'apertura** (e ogni 30 min ad app aperta), anche senza servizio: pioggia (Open-Meteo) sui luoghi all'aperto
  di oggi e domani; chiusure dal motore del giorno; con il servizio, `leggiEventi` → avvisi. Stesso fatto = stessa chiave,
  niente doppioni. Gli avvisi stanno in `memoria/avvisi` e sono comuni ai due telefoni.
- **Avvisi** `#/adesso/avvisi`: stato ("2 decisioni vi aspettano", ultimo controllo), Da decidere, Per vostra informazione,
  Risolti (storico). Riga di prova come nel prototipo, solo con Claude simulato: **Pioggia giovedì** (sul luogo all'aperto
  del giovedì nel vostro piano), **Chiusura anticipata**, **Bus 100E deviato**.
- **Avviso** `#/adesso/avvisi/<id>`: cosa è successo, fonte e ora, "Cosa tocca del piano" (orari calcolati, tappa toccata
  evidenziata), ragionamento e 2-3 proposte con pro e contro (una "Consiglio"), "Altro? Scrivete cosa preferite",
  "Vedi cosa cambia" (le azioni della proposta diventano un piano nuovo con `applicaAzioni` e `cosaCambia`), "Conferma",
  "Decido dopo". Deciso → nello storico con "Deciso da voi … (telefono, ora)" e **Ripensaci**.
- **Impostazioni degli avvisi** `#/adesso/avvisi/impostazioni` (anche da Impostazioni › Avvisi): cosa controllare, quando
  avvisare, silenzio di notte; **Attiva le notifiche** con spiegazione (iPhone solo con l'app nella schermata Home, iOS
  16.4+), **Notifica di prova**.
- **Adesso › Da sapere**: al massimo due, prima gli avvisi da decidere della Sentinella (giorno più vicino), poi quelli di
  prima (logistica, giornata). Collegato sia nella Home prima della partenza sia nella giornata.
- **Service worker**: `public/sw-avvisi.js` (caricato con `importScripts` dal service worker di Workbox): `push` mostra
  sempre la notifica `{titolo, testo}`; `notificationclick` apre l'app sugli avvisi.

Prove:
- Vitest `motore/sentinella.test.ts`: azioni sul piano (e errori chiari), pioggia sul luogo all'aperto, chiusura dal
  motore, impostazioni, "Da sapere" al massimo due, silenzio di notte, niente doppioni, dati al servizio senza alloggio e
  codici, proposte simulate con azioni valide.
- `node e2e/fetta6.mjs [pixel|iphone]` (servizio simulato con page.route): registrazione senza dati riservati; avviso di
  pioggia dal servizio in "Da sapere"; dettaglio, proposte, testo libero, cosa cambia, conferma, piano cambiato, storico,
  Ripensaci; prove chiusura e bus; impostazioni; nei due temi; tocchi ≥ 44 px. 26/26 su Pixel 7 e iPhone 13.
- Confronto col prototipo: `node e2e/confronto.mjs avvisi "#/adesso/avvisi" --prepara e2e/avvisi-dati.mjs --proto-js "S.arrivati=['meteo','chiusura','ok','ritardo'];render()" --app-js "…"`
  (anche dettaglio e impostazioni), immagini in `/tmp/shots/confronto/avvisi-*`.

Differenze dal prototipo (da decidere con Matteo):
- La firma della Sentinella usa il suo colore della tavola 3 (rosa #C2255C / #FF8FB1, icona campanella) invece della "S"
  verde del prototipo. Lo sfondo è quello della tavola 3 (#F2F3F5) come nel resto dell'app.
- Barra in alto con "indietro" anche sulla lista (si arriva da Adesso).

Limiti noti:
- Mezzi, voli e chiusure in tempo reale non hanno una fonte gratuita: il servizio oggi manda meteo e trasferimenti;
  chiusure e mezzi arrivano dagli orari noti o dalle prove.
- Notifiche vere (push) da provare sul telefono, con il servizio pubblicato: qui provati gestori e tasti, non la consegna.
- "Ripensaci" riapre le proposte a partire dal piano di adesso (non rimette da solo il piano com'era).
