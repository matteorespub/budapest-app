# Servizio in rete del Viaggio

Questa cartella contiene il piccolo servizio che vive su Cloudflare (piano gratuito). Fa due cose:

1. **Due telefoni, un viaggio.** Passa i cambi del viaggio da un telefono all'altro. I cambi partono già **cifrati** dal telefono: il servizio conserva solo una copia illeggibile. La chiave per leggerli sta solo nei telefoni (passa dall'uno all'altro con il QR).
2. **Sentinella.** Ogni 30 minuti controlla il meteo (Open-Meteo) sui luoghi all'aperto di oggi e domani e sugli orari dei trasferimenti; alle 7:30 di Budapest prepara il riepilogo del giorno. Se c'è qualcosa da sapere, manda una notifica ai telefoni.

Il servizio **non chiama mai l'AI** e non vede mai il viaggio in chiaro. Per i controlli riceve in chiaro solo: città, orari dei trasferimenti fissati, numeri di volo, nomi e coordinate dei luoghi del giorno con i loro orari (classe "quando serve"). Mai nomi delle persone, codici di prenotazione, documenti o indirizzo dell'alloggio.

Senza questo servizio l'app funziona lo stesso: tutto resta sul telefono e l'app lo dice.

---

## Come attivarlo (una volta sola, circa 15 minuti, senza comandi)

Termini usati:
- **Cloudflare**: l'azienda che ospita il servizio. Il piano gratuito basta.
- **Token API**: una specie di chiave a permessi limitati che permette a GitHub di pubblicare il servizio al posto vostro.
- **Segreto di GitHub**: un valore nascosto salvato nel repository; nessuno lo vede, nemmeno nei registri.
- **Workflow**: una procedura automatica di GitHub (la trovate nella scheda *Actions*).

### 1. Account gratuito Cloudflare

Andate su https://dash.cloudflare.com/sign-up, registratevi con la vostra email e confermatela. Poi, nel menu a sinistra, aprite **Compute (Workers) › Workers e Pages** una volta: Cloudflare vi chiede di scegliere un **sottodominio** `*.workers.dev` (per esempio `matteo`). Sceglietelo e confermate.

- **Cosa cambia:** avete un account Cloudflare gratuito, senza carta di credito.
- **Come capire se è andata bene:** in *Workers e Pages* vedete il vostro sottodominio, tipo `matteo.workers.dev`.
- **Cosa si rischia:** niente. Il piano gratuito non addebita nulla: se si superano i limiti, il servizio si ferma fino al giorno dopo.
- **Come si torna indietro:** si può chiudere l'account da *Gestisci account › Configurazione*.

### 2. Creare il token API con i permessi minimi

In alto a destra: **icona del profilo › Profilo › Token API › Crea token › Crea token personalizzato › Inizia**.

- Nome del token: `GitHub viaggio`.
- Permessi (tre righe, tutte a livello **Account**):
  - **Workers Scripts** › **Edit** (Modifica)
  - **D1** › **Edit** (Modifica)
  - **Account Settings** › **Read** (Lettura)
- Risorse dell'account: **Includi › il vostro account**.
- Il resto lasciatelo com'è. **Continua al riepilogo › Crea token**.
- Copiate il token che compare (si vede **una volta sola**) e tenetelo pronto per il passo 4.

- **Cosa cambia:** esiste una chiave che può solo pubblicare servizi e gestire l'archivio D1 nel vostro account. Non può toccare domini, pagamenti o altro.
- **Come capire se è andata bene:** Cloudflare mostra "Il token è stato creato" e la riga *Verifica questo token* dice che è valido.
- **Cosa si rischia:** chi avesse il token potrebbe pubblicare servizi nel vostro account. Per questo va solo nei segreti di GitHub (passo 4), mai in chat, email o file.
- **Come si torna indietro:** in *Token API* premete i tre puntini accanto al token › **Elimina** (o **Rigenera** se pensate che sia uscito).

### 3. Copiare l'Account ID

Nella pagina iniziale del pannello, aprite **Compute (Workers) › Workers e Pages**: a destra c'è **Account ID** (una serie di 32 lettere e numeri). Copiatelo.

- **Cosa cambia:** niente, è solo una lettura.
- **Come capire se è andata bene:** avete copiato 32 caratteri tra lettere `a-f` e numeri.
- **Cosa si rischia:** niente: l'Account ID da solo non dà accesso a nulla.
- **Come si torna indietro:** non serve.

### 4. Aggiungere i due segreti in GitHub

Sul repository `budapest-app` in GitHub: **Settings › Secrets and variables › Actions › New repository secret**. Create due segreti:

| Nome (esatto) | Valore |
|---|---|
| `CLOUDFLARE_API_TOKEN` | il token del passo 2 |
| `CLOUDFLARE_ACCOUNT_ID` | l'Account ID del passo 3 |

- **Cosa cambia:** il workflow di GitHub può pubblicare il servizio nel vostro account Cloudflare.
- **Come capire se è andata bene:** nella pagina *Actions secrets* vedete i due nomi (i valori restano nascosti).
- **Cosa si rischia:** poco: i segreti non compaiono nei registri. Il repository è pubblico, ma i segreti no.
- **Come si torna indietro:** accanto a ogni segreto c'è il cestino. Cancellateli e il workflow non potrà più pubblicare.

### 5. Avviare il workflow

In GitHub: **Actions › Servizio in rete (Cloudflare) › Run workflow › Run workflow** (ramo `main`). In seguito parte da solo ogni volta che cambia qualcosa nella cartella `worker/` su `main`.

La prima volta il workflow:
1. fa le prove automatiche (se falliscono, si ferma e non pubblica nulla);
2. crea l'archivio **D1** `viaggio-servizio` (un piccolo database gratuito, in Europa) e le sue tabelle;
3. pubblica il servizio con il controllo ogni 30 minuti;
4. crea le **chiavi delle notifiche** (VAPID) e le salva come segreti del servizio su Cloudflare. Le volte successive le lascia come sono, perché cambiarle scollegherebbe i telefoni iscritti agli avvisi.

- **Cosa cambia:** su Cloudflare compaiono il servizio `viaggio-servizio` e l'archivio `viaggio-servizio`.
- **Come capire se è andata bene:** il workflow diventa verde (✓). Aprendolo, il **riepilogo** in fondo mostra l'indirizzo del servizio, tipo `https://viaggio-servizio.matteo.workers.dev`. Aprendo quell'indirizzo nel browser si legge `{"servizio":"viaggio","versione":1,"notifiche":"attive"}`.
- **Se diventa rosso:** aprite il passo fallito. "Mancano i segreti" → passo 4. "Authentication error" o "D1: Edit?" → permessi del token, passo 2. Un errore sul sottodominio `workers.dev` → passo 1 (scegliere il sottodominio).
- **Cosa si rischia:** niente a pagamento: tutto sta nel piano gratuito (100.000 richieste al giorno; due telefoni che controllano ogni 5 secondi ne usano circa 35.000).
- **Come si torna indietro:** su Cloudflare, *Workers e Pages › viaggio-servizio › Impostazioni › Elimina*; e *Storage e database › D1 › viaggio-servizio › Elimina*. I viaggi restano comunque sui telefoni.

### 6. Copiare l'indirizzo del servizio nell'app

Sul telefono: **Impostazioni › Servizio in rete**, incollate l'indirizzo del passo 5 (quello che finisce con `workers.dev`).

- **Cosa cambia:** potete collegare il secondo telefono con il QR e attivare gli avvisi della Sentinella.
- **Come capire se è andata bene:** l'app dice "Servizio in rete configurato". Su iPhone gli avvisi funzionano solo con l'app aggiunta alla schermata Home (Condividi › Aggiungi a Home, iOS 16.4 o successivo); dalle Impostazioni potete mandarvi una notifica di prova.
- **Cosa si rischia:** chi fotografa il QR del viaggio può entrare nel viaggio: mostratelo solo al telefono da collegare.
- **Come si torna indietro:** cancellate l'indirizzo in Impostazioni: l'app torna a lavorare solo sul telefono.

---

## Per chi sviluppa

Comandi, dalla cartella `worker/` (servono Node 22 e `npm install`):

| Comando | Cosa fa |
|---|---|
| `npm test` | Prove dentro il vero motore dei Workers (in locale, senza account) e confronto della cifratura delle notifiche con `http_ece`. |
| `npm run controllo` | Controllo dei tipi TypeScript. |
| `npm run giro` | Giro completo: accende il servizio in locale (`wrangler dev`) e due telefoni simulati, con il vero client dell'app (`app/src/servizi/rete.ts`), si collegano col QR e si scambiano cambi cifrati. |
| `npm run prova-pubblicazione` | `wrangler deploy --dry-run`: prepara il pacchetto senza pubblicare. |
| `npm run dev` | Servizio in locale su `http://localhost:8787` (prima: `npx wrangler d1 migrations apply viaggio-servizio --local`). |

Scelte:
- **Archivio D1 invece di KV.** Nel piano gratuito KV permette solo 1.000 scritture e 1.000 elenchi al giorno, e un dato scritto può metterci fino a 60 secondi a comparire altrove: con due telefoni che leggono "i cambi dopo il punto N" ogni pochi secondi non basta. D1 (SQLite) dà 5 milioni di letture e 100.000 scritture al giorno, è coerente subito, e "dammi i cambi dopo N" è una sola interrogazione su un indice. Per questo il token chiede *D1: Edit* e non *Workers KV Storage: Edit*.
- **Niente WebSocket:** i telefoni chiedono i cambi nuovi ogni 5 secondi (quando l'app è aperta).
- **Notifiche fatte con WebCrypto** (RFC 8291 per la cifratura, RFC 8292 per la firma VAPID), senza librerie: le prove verificano che il risultato sia identico byte per byte a quello di `http_ece`, la libreria usata da `web-push`.
- **Voli:** non esiste una fonte gratuita e affidabile senza chiave per ritardi e cancellazioni. Il punto di estensione è `controllaVoli` in `src/regole.ts`; oggi non produce eventi (niente dati inventati).
- **Aperture:** gli orari noti servono come finestra della visita quando manca l'orario previsto; i cambi di orario in tempo reale non hanno una fonte gratuita.

Limiti del servizio: un cambio cifrato al massimo ~500 KB; 100 MB per viaggio; 120 cambi al minuto per viaggio; 10 nuovi viaggi all'ora per indirizzo; una lettura restituisce al massimo 100 cambi o ~4 MB. Un viaggio condiviso fermo da 90 giorni si cancella dal servizio (resta sui telefoni).

Indirizzi (tutti tranne i primi due chiedono `Authorization: Bearer <segreto>`):

| Metodo e percorso | Cosa fa |
|---|---|
| `GET /` | Controllo: il servizio risponde? Notifiche configurate? |
| `GET /v1/vapid` | Chiave pubblica per iscriversi alle notifiche. |
| `POST /v1/viaggi` | Nuovo viaggio condiviso: `{ viaggio, segreto }`. |
| `DELETE /v1/viaggi/:id` | Toglie dal servizio il viaggio e tutto ciò che contiene. |
| `PUT /v1/viaggi/:id/cambi/:cambio` | Un cambio cifrato `{ ora, telefono, blob }`. Ripetibile senza doppioni. |
| `GET /v1/viaggi/:id/cambi?dopo=N` | Cambi dopo il numero N: `{ cambi, ultimo, altri }`. |
| `POST` / `DELETE /v1/viaggi/:id/sentinella` | Dati dei controlli (città, trasferimenti, voli, luoghi del giorno). |
| `GET /v1/viaggi/:id/eventi?dopo=N` | Avvisi preparati dalla Sentinella. |
| `POST /v1/viaggi/:id/push` | Iscrive un telefono alle notifiche `{ telefono, iscrizione }`. |
| `DELETE /v1/viaggi/:id/push/:telefono` | Lo disiscrive. |
| `POST /v1/viaggi/:id/push/:telefono/prova` | Notifica di prova (5 all'ora). |

CORS: rispondono solo `https://matteorespub.github.io` e `http://localhost` / `http://127.0.0.1`.
