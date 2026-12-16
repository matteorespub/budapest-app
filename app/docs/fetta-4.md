# Fetta 4 · Cerca (15 dic 2026)

Cerca nasce dal markup e dal CSS del prototipo approvato `percorsi/cerca` (`schermate/cerca.tsx`, `schermate/cerca.css`, tutto sotto
`.cr`; i nomi già usati in `stile.css` sono rinominati: ccard, cstato, cb, cnota, csim, copz, ctxt). L'assistente è il Cercatore
(colore `--cerc`, Sonnet, compito `cercatore`).

## Cosa c'è
- **Una barra sola** (testo libero, fotocamera, voce). Il codice (`capisci` in `motore/cerca.ts`) capisce se è una domanda o una ricerca
  e di che tipo, e apre i criteri già compilati ("Ho capito questo dalla vostra frase"). Voce: riconoscimento vocale del browser se c'è,
  altrimenti lo dice.
- **Proposta legata al momento**: ora + piano + posizione stimata come in Adesso (`proposta`, `momentoPer`, `posizioneStimata`):
  pranzo/cena libera nel piano, pausa caffè, sera. "Siete alla Basilica…", "Nel piano: pranzo libero 12:50–13:50, poi …".
- **Cinque tipi** con criteri propri (`CAT`): mangiare, caffè e dolci, bere la sera (guarda a dopo cena), servizi, informazioni.
- **Criteri**: "Cosa vi va" a scelta multipla + campo Dettagli (una cucina scritta, es. «cucina georgiana», diventa un filtro vero),
  "Cosa offre la città" (i generi trovati qui intorno) e "Sorprendimi" (un posto per genere, cucine non ungheresi in alto).
  **Come arrivarci**: a piedi / anche con i mezzi, con il tempo totale massimo (5-30 min). I posti raggiungibili coi mezzi non sono esclusi.
  Prezzo con le soglie in fiorini e l'euro accanto. Il numero di posti si aggiorna mentre si sceglie (codice, niente AI).
- **Risultati**: mappa sopra con segnaposti numerati, schede sotto, sincronizzati (tocco sul numero → scheda evidenziata e scorsa;
  tocco sulla scheda → mappa centrata). Parere del Cercatore "perché per voi" sotto ogni posto, esclusi con il motivo ("apre alle 18:00",
  "non è cucina georgiana", "24 min a piedi (coi mezzi 14)"), criteri come etichette, ordine per voi / più vicini / prezzo, "Allarga" se
  sono pochi, affinare a parole (`affina`: le richieste comuni diventano criteri, il resto va al Cercatore come nota).
- **Scheda**: come arrivarci, orari di oggi, spesa a testa (Ft + €), attesa, perché, recensioni con fonte, piatti con Ft ed €, Portami lì
  (indicazioni di Google Maps, a piedi o coi mezzi).
- **Confronto** fino a tre: tabella con il migliore per voce in verde; "Per voi oggi sceglierei…" calcolato dal codice (`migliore`).
- **Scelta nel piano**: `conIlPosto` costruisce il giorno nuovo (il ristorante prende il posto del pranzo libero; caffè dopo la tappa in
  corso; locale la sera dopo cena), `cosaCambia` mostra prima/dopo, Conferma salva luogo e piano (riga nello storico), poi "Nel piano"
  con il resto di oggi. Senza piano per quel giorno il posto va tra le idee del parco.
- **Foto** di menu/monumento/cartello spiegata dal Cercatore (`leggiFoto`): piatti tradotti e descritti, prezzi letti in fiorini, euro
  calcolato dall'app con il cambio salvato, dubbi segnalati.
- **Informazioni**: domande con risposta, fonte e data (`chiediInfo`, ricerca web).
- **Cosa so di voi**: niente turistici, budget, a piedi fino a…, più i criteri imparati in Prepara; "Modifica" salva sul telefono.
- Prova del momento (`#/cerca/AAAA-MM-GG/HHMM` e la barra "Prova"): SOLO con Claude simulato, come in Adesso.

## Il codice calcola, Claude ragiona
`motore/cerca.ts` (testato in `cerca.test.ts`): tempi a piedi e coi mezzi (stima in linea retta di `piano.ts`), apertura all'ora
d'arrivo con permanenza minima (anche orari che passano la mezzanotte; orari ignoti = "da verificare", non esclusi), filtro per genere,
cucina, prezzo, tempo; punteggio (voto, atmosfera, turistici in fondo, distanza, dettagli), ordinamento, minuti a tavola prima della tappa
dopo, allargamento, confronto. Il Cercatore (`ai/cercatore.ts`) riceve solo i primi 8 posti già calcolati e gli esclusi: **una chiamata
per ricerca**, solo dopo un gesto (Mostra, Sorprendimi, Allarga, affinare). Niente indirizzi: "dove siete" è il nome della tappa.

## Fonte dei luoghi
- Con la chiave di Google: Places Nearby Search (`servizi/posti.ts`) per le ricerche generiche, con area limitata al tempo massimo scelto
  e risultati ordinati per distanza. "Mangiare" fa due scansioni complementari (fino a 20 ristoranti + fino a 20 locali informali come
  caffè, panifici, take-away e fast food), poi elimina i doppioni. Una cucina scritta usa invece Text Search nella stessa area. Se cambiano
  raggio, mezzo o cucina, Google viene interrogato di nuovo: non si filtrano soltanto i vecchi candidati. Voto, fascia, prezzo in fiorini
  e orari arrivano con i luoghi. Ogni scansione conta nel tetto giornaliero di `google.ts`.
- Senza: catalogo simulato `servizi/posti-simulati.ts` (locali veri di Budapest, posizioni approssimate; orari, prezzi, voti e recensioni
  STIMATI e dichiarati "da verificare") + ricerca web del Cercatore (dichiarata, badge "dal web", fonte e data, posizione da verificare)
  quando una cucina non c'è.

## Modifiche a file condivisi
- `motore/piano.ts`: `Voce.pasto` ('pranzo' | 'cena'): il motore del giorno non aggiunge il pasto libero se c'è il locale scelto.
- `ui/mappa.tsx`: esportati `stileBase` e `ricolora` (la mappa dei risultati ne ha bisogno per evidenziare senza ricrearsi).
- `main.tsx`: Cerca usa la propria testata e riceve dati, impostazioni, salva, hash. `schermate/aree.tsx`: tolta la vecchia Cerca segnaposto.

## Simulazioni (`ai/simulazioni/cercatore.ts`)
`cercatore.parere` (pranzo vicino alla Basilica, caffè e dolci, bere la sera, farmacia, Sorprendimi, cucina georgiana trovata sul web),
`cercatore.foto` (menu ungherese: Gulyásleves, Halászlé, Töltött káposzta… con prezzi e servizio del 12%), `cercatore.domanda`
(mance, euro, Basilica, abbonamento, negozi la domenica, acqua del rubinetto; altrimenti "non ho trovato una risposta sicura").

## Prove
- Vitest 310 complessivi (`motore/cerca.test.ts`, 27 prove): oltre a tempi, aperture, filtri e piano, controlla le due scansioni Nearby,
  i tipi informali, il limite geografico, la ricerca testuale per cucina e il ricaricamento quando cambia la copertura.
- `node e2e/fetta4.mjs pixel|iphone`: 74/74 su Pixel 7 e iPhone 13 (Chromium), nei due temi: pranzo fino a dentro il piano con cosa cambia
  (piano salvato controllato in IndexedDB), cucina georgiana, Sorprendimi, bere la sera anche coi mezzi, confronto di tre, foto di un menu,
  domanda con fonte e data, farmacia, senza Google, nessuna chiamata a Claude/Google, nessun errore JS. Immagini in /tmp/shots/cerca/.
- Confronto col prototipo: `node e2e/confronto.mjs cerca "#/cerca/2026-12-16/1240" --prepara e2e/giornata-dati.mjs` (home);
  criteri e risultati con `--proto-js`/`--app-js` (vedi resoconto). Restano verdi fetta0-3 e simulato.

## Limiti noti
- Google Places e Claude vero non provati (rete chiusa): solo simulati. I tipi di Google per le cucine sono letti dai `types`.
- Nearby Search restituisce al massimo 20 luoghi per richiesta: la doppia scansione di "Mangiare" arriva quindi a 40 candidati prima
  dei doppioni e dei filtri, non a tutti i locali esistenti senza limite.
- Tempi sempre stimati in linea retta (nessuna chiamata Routes per ogni risultato, per non consumare quota).
- Foto dei posti: segnaposto colorato con le iniziali, come nel prototipo (niente foto di Google scaricate per i risultati).
- La voce dipende dal browser (su iPhone Safari c'è; su alcuni Android no: lo dice).
- Le schermate interne di Cerca non cambiano l'indirizzo: il tasto Indietro del telefono esce da Cerca.

## Correzione del 16 dicembre: risultati pertinenti
- «Mangiare» non nasconde i locali costosi finché non si sceglie una fascia.
  Con Google Places, «Mangiare» e «Servizi» partono dai più vicini. La ricerca
  generica include anche steakhouse, bar con cucina e gastronomia; le ricerche
  per cucina usano un bias geografico valido e il motore continua a controllare
  il tempo massimo. «nome: …» cerca un locale specifico.
- «Supermercato» include supermercati, alimentari e minimarket. L'app non
  rietichetta i risultati senza tipo e non mostra le farmacie nella spesa.
  Cambiando tipo o copertura, si può lanciare una nuova ricerca anche se con
  i criteri precedenti non c'erano risultati.
- La scheda mostra indirizzo e collegamento Google Maps se disponibili. Il
  pulsante foto carica la foto con il credito solo quando richiesto (fino a due
  chiamate Places supplementari; nessuna foto o risorsa temporanea salvata).
- Verifiche previste: risposta Places simulata con un locale vicino di fascia
  alta, due distanze di ricerca, alimentari e farmacia come controllo negativo.
  Le risposte reali e gli orari attuali richiedono la chiave sul telefono.
  Il ramo di correzione non aggiorna l'anteprima di viaggio.
- Esito: 316 test automatici e build riusciti. Il nuovo test browser
  `e2e/cerca-google.mjs` passa in chiaro e in notte, con Places simulato.

### Orari e origine
- «Nascondi i chiusi» è attivo di default e si può cambiare anche nella lista,
  senza altra richiesta a Google. I locali con orari ignoti restano visibili.
  Quelli ancora aperti ma prossimi alla chiusura si vedono con un avviso.
- Se c’è un alloggio, Cerca può partire dall’alloggio invece di usare la
  posizione stimata dal piano, senza permesso GPS.
- Se una scansione raggiunge il tetto di Google, la lista lo dice. Cercare
  esplicitamente per nome è un controllo separato e mostra anche i chiusi.

### Parole chiave, categorie e dettagli
- La scansione Mangiare lascia fuori le caffetterie pure ma permette i ristoranti
  con due categorie. La spesa separa gli alimentari dai minimarket e aggiunge
  una ricerca testuale quando non trova candidati o raggiunge il tetto di Google.
  È possibile cercare la marca dal campo del supermercato.
- La cucina georgiana usa due ricerche testuali. I risultati che Google collega
  alla query ma non classifica per cucina sono distinti dai riscontri confermati.
- «Dettagli e menu» richiede la scheda su gesto esplicito, non dalla lista:
  sito o collegamento diretto al menu se pubblicato, telefono, fascia indicativa
  e orari settimanali, solo se restituiti da Google.
- Per compilare la variante web isolata: `npm run build -- --mode cerca-prova`.
  Usa un database separato, non registra un service worker e non avvia la
  sincronizzazione né include i documenti simulati delle prenotazioni.

### Ricerca cittadina, GPS e guida
- «Vicino a me» chiede al browser una sola lettura dopo il tocco; la posizione esatta
  resta in memoria e serve alla ricerca Places, non alla guida Claude. Dal piano,
  dall’alloggio o dal GPS si può estendere la stima di viaggio fino a 60 minuti.
  «Tutta la città» cerca in un’area approssimativa, senza stimare tempi da una partenza fittizia.
- La cucina thailandese usa il tipo Places specifico; «allarga» non cancella più
  la parola chiave né gli altri filtri. La ricerca web della guida è esplicita,
  non un’aggiunta di ristoranti o coordinate non verificate ai risultati sulla mappa.
- La guida a testo verifica fonti web e la foto richiede conferma prima di inviarla,
  senza metadati incorporati. In prova è indicato chiaramente che non analizza foto reali.
  Nell’anteprima si può copiare in locale una chiave Claude già salvata sullo stesso
  browser; l’uso reale e a pagamento richiede una conferma separata.
