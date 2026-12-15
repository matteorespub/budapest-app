# Sistema di design

Vale per tutte le schermate. Nasce dalla sezione D dell'audit del 15 dicembre. Cerca è la prima area migrata: guardatela come esempio (`schermate/cerca.tsx`, `cerca.css`).
File: `src/ui/sistema.css` (token e componenti, caricato da `main.tsx`) e `src/ui/sistema.tsx` (componenti Preact). Le classi dei componenti iniziano con `u-`, così non si scontrano con quelle delle schermate.

## Principi
1. **Una pagina, una domanda.** La testata dice a cosa serve la pagina, in una riga.
2. **Il contenuto è l'interfaccia.** Nomi, orari e foto vengono prima di tutto. Al massimo un'etichetta per riga.
3. **Un solo colore che agisce.** `--ac` serve solo per l'azione principale (una per schermata) e per lo stato "adesso". Gli assistenti si riconoscono da un'icona di 16 px, senza sfondi colorati.
4. **Il testo deve guadagnarsi il posto.** Al massimo una riga di spiegazione per pagina. Fonti e garanzie vanno in fondo, in didascalia, una volta sola.
5. **Un solo strato fisso in basso.** Lì sta la barra a schede. L'azione principale e la barra dell'assistente stanno in un `Piede` appoggiato sopra la barra a schede.
6. **Calma.** Niente emoji, niente gradienti decorativi, niente riquadri dentro riquadri, niente pillole (salvo i filtri).

## Token
I colori sono quelli della tavola 3, in `stile.css`: `--bg --card --sf2 --tx --mu --ln --ac --ok --warn`, più i colori degli assistenti.
| Tipo | Token |
|---|---|
| Testo | `--f-display` 34/38/700 · `--f-t1` 24/28/700 · `--f-t2` 19/24/650 · `--f-corpo` 16/23/400 · `--f-forte` 16/22/600 · `--f-sec` 14/20/450 (in `--mu`) · `--f-did` 12/16/500. Si usano con `font: var(--f-t1)`. Non servono altre dimensioni. Gli orari vanno in `.num` (cifre tabellari). |
| Spazi | base 4: `--s1`…`--s8` (4, 8, 12, 16, 20, 24, 32). Margine laterale `--margine` 20. Tra le sezioni 32, tra titolo e contenuto 12. |
| Raggi | `--r-scheda` 20 · `--r-foglio` 28 · `--r-tasto` 14 · `--r-campo` 14 |
| Ombre | `--ombra-1` (solo per ciò che galleggia) · `--ombra-foglio`. In notte niente ombre. |
| Movimento | `--curva` cubic-bezier(.2,.8,.2,1) · fogli 240 ms. Nient'altro si muove. |
| Altezze | `--h-tasto` 52 · `--h-campo` 48 · `--h-schede` (barra a schede + area sicura) · `--tastiera` (la parte coperta dalla tastiera su iOS, calcolata da `visualViewport`) |

## Componenti (`ui/sistema.tsx`)
- `Testata({titolo, sotto, indietro, azione})`: in alto, fissa. Contiene il titolo e una riga che dice a cosa serve la pagina o in che stato è. A destra al massimo un'icona o un tasto piccolo. Niente meteo e niente tema: il tema si cambia da Impostazioni.
- `Tasto({tipo:'pri'|'sec'|'ter', piccolo, largo, icona})`: il primario è pieno, in `--ac`, alto 52, e se ne usa uno per schermata. Il secondario è neutro (`--sf2`). Il terziario è solo testo sottolineato. Le etichette hanno 1-3 parole.
- `Firma({ruolo, testo})`: icona del ruolo + nome in grigio. Sotto va il testo `.u-detto`, senza sfondo.
- `BarraAssistente({ruolo, segnaposto, onInvia, suggerimenti})`: campo `--sf2` alto 48, con l'icona del ruolo a sinistra e l'invio a destra. I suggerimenti sono testo sottile, non pillole.
- `RigaLuogo({nome, meta, nota, foto|icona, numero, attiva, piccola, onApri|href, destra})`: è la riga di ogni lista. A sinistra la foto o l'icona da 72 px (`piccola`: 40 px, per voci e tipi), **mai iniziali o gradienti**. Poi il nome (16/600), una o due righe di metadati (14 mu) e al massimo una nota. Le righe si mettono dentro `.u-lista` e sono separate da linee sottili.
- `Vuoto({titolo, testo, icona})` + tasti come figli: lo stato vuoto spiega cosa fare e offre un'uscita, per esempio "Allarga" o "Cerca sul web". Non lasciare mai un tasto disabilitato senza alternativa.
- `Foglio({titolo, etichetta, chiudi, piede})`: è l'unico foglio dal basso dell'app. Ha la maniglia, il titolo, un corpo che scorre e l'azione nel `piede` fissa nel foglio. Altezza massima `100svh - 48px`. Sale sopra la tastiera. Mentre è aperto blocca lo scorrimento della pagina (`html.u-bloccato`). Si chiude con il velo, con la X o con Esc.
- `Piede`: l'azione principale della pagina, appoggiata sopra la barra a schede (`position: sticky`). Va messo come ultimo figlio del contenitore della pagina. **Non usare `position: fixed`** per pannelli con campi (bug di Safari con la tastiera).
- `Prova({riassunto})`: il riquadro di prova (solo anteprima). È una riga richiudibile, chiusa all'inizio.
- `avvisa(testo)`: l'avviso a comparsa, sopra le barre in basso. `toast()` di prepara ora lo richiama.
- `Segmenti` (in `ui/componenti.tsx`, ristilizzato) e `.u-filtro` / `.u-filtri` (pulsanti a scelta, `aria-pressed`): sono le uniche pillole ammesse.
- Classi di testo: `.u-sezione` (titolo di sezione), `.u-etichetta` (al massimo una per pagina, in maiuscolo), `.u-sec`, `.u-did`, `.u-display`, `.u-nota` (`.warn`): avviso in linea con icona, mai su un fondo pieno.
- Contenitore della pagina: `.u-pagina` (margini da 20).
- Icone: solo `ui/icone.tsx` (tratto 1.75). Sono state aggiunte le categorie `mangiare caffe bere servizi info` e `luogo avanti chiudi invia affina avviso ok fonte stella`.

## Regole globali
- I campi hanno sempre almeno 16 px, così iOS non ingrandisce la pagina (`input { font-size: max(16px, 1em) }`).
- Area sicura: la testata usa `env(safe-area-inset-top)`, la barra a schede, il piede e i fogli usano `env(safe-area-inset-bottom)`.
- Sugli schermi bassi (`max-height: 520px`: telefono in orizzontale o tastiera Android) la barra a schede non resta fissa e Cerca nasconde la mappa, che si apre con il tasto "Mappa".
- Tutto ciò che dipende dalla città (cucina, bevande, valuta) si legge da `motore/destinazioni.ts` (`localeDi`, `valuta`), mai scritto fisso.

## Come migrare un'area
1. Sostituite la testata della schermata con `Testata` e scrivete la riga che dice a cosa serve la pagina.
2. Sostituite i fogli locali (`.sheet`, `.vel`) con `Foglio`, le firme (`.firma`, `.say`) con `Firma` + `.u-detto`, i tasti (`.cb .db .btn .pic`) con `Tasto`, le schede-luogo con `RigaLuogo`.
3. Portate le barre fisse (`.foot`, `.cta`) dentro un unico `Piede`.
4. Togliete emoji, iniziali in gradiente, sfondi colorati degli assistenti e il testo che spiega l'app.
5. Cancellate le regole CSS locali rimaste senza uso.

## Stato della migrazione (15 dicembre, design3)
| Area | File | Stato |
|---|---|---|
| Cerca | `cerca.tsx`, `cerca.css` | migrata (design1) |
| Adesso durante il viaggio | `giornata.tsx` (`.gd.ad`) | migrata (design2) |
| Prepara e giorno | `prepara.tsx`, `giorno.tsx` | migrata (design2) |
| Benvenuto, Home prima della partenza | `home.tsx`, `crea.css` | migrata: `Testata` con lo stato ("si parte tra…"), cartolina con foto vera (città senza foto: foto generica del benvenuto), riepilogo in una riga, `RigaLuogo` per il primo passo e "Il viaggio completo". Niente tasto del tema |
| Creare il viaggio | `crea.tsx`, `crea.css` | migrata: `Testata` con la domanda del passo e "passo N di 5", `Piede` con un tasto primario, `Foglio` del sistema (con la classe `sheet` per le prove), prenotazioni come righe, Consulente con `Firma` |
| Strumenti | `strumenti.tsx`, `strumenti.css` | migrata: lista di righe (titolo, valore, chevron); ogni pagina ha la riga di scopo. Valuta e sicurezza dipendono dalla destinazione |
| Impostazioni | `impostazioni.tsx` | migrata: gruppi stile iOS (Assistente AI e spesa, Servizi, Telefoni, Aspetto, Privacy e diario, Info); tabella dei modelli e flussi dei dati in "dettagli" richiudibili; crediti delle foto in Info |
| Avvisi | `avvisi.tsx`, `avvisi.css` | testata e tasti del sistema; il corpo (schede degli avvisi, proposte) usa ancora le sue classi `.sv`: da rifinire |
| Unisciti | `insieme.tsx` | migrata (testata, piede) |

CSS: le regole usate solo da Strumenti, Impostazioni, Avvisi e Telefoni sono passate da `giornata.css` a `strumenti.css`. La radice di queste pagine è `.gd.st`: sotto `.st` i vecchi nomi (`.db`, `.avv`, `.grp`, `.sec`) prendono l'aspetto del sistema. In `giornata.css` resta la base `.gd` (usata anche da Adesso).
Attenzione ai nomi: una classe di schermata `.sec` si scontrava con il tasto secondario `.u-tasto.sec`; ora le sezioni sono `div.sec`. I segnaposti della mappa (`.mk`) centrano il numero da soli, anche dentro schermate che azzerano i tasti.
Fuori da Budapest: `sicurezzaDi(dest)` e `NOME_VALUTA` in `motore/destinazioni.ts` (112, frase per il taxi nella lingua del posto, ambasciata nella città giusta; città non nota: "da verificare" con un link di ricerca). Le simulazioni del Consulente leggono la città dal messaggio e non usano il catalogo di Budapest altrove.
