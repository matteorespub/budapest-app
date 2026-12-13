// Viaggio: app personale con AI per un viaggio (primo caso: Budapest).
// Tutti i dati restano sul telefono (localStorage + IndexedDB). Nessun server nostro.
import Anthropic from "@anthropic-ai/sdk";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { get as idbGet, set as idbSet, del as idbDel } from "idb-keyval";
import "./style.css";

// ---------------------------------------------------------------------------
// Dati
// ---------------------------------------------------------------------------
const STORE_KEY = "viaggio.v1";
const TZ = "Europe/Budapest";

const PREZZI = {
  // $ per milione di token: input, output, lettura cache, scrittura cache
  "claude-opus-5-5": { in: 4, out: 20, cr: 0.2, cw: 5 },
  "claude-sonnet-5-5": { in: 2, out: 10, cr: 0.1, cw: 2.5 },
};
const COSTO_RICERCA = 0.01; // $ per ricerca web (10 $ ogni 1.000)

function statoIniziale() {
  return {
    trip: {
      nome: "Budapest",
      citta: "Budapest",
      paese: "HU",
      dal: "2026-12-15",
      al: "2026-12-20",
      alloggio: { nome: "", indirizzo: "", lat: null, lng: null },
      persone: "2 adulti",
      budget: "",
      preferenze: "",
      note: "",
    },
    criteri: [
      { id: uid(), nome: "Ristorante", testo: "Ristorante aperto adesso, cucina locale o comunque buona, fascia 15-35 € a persona. Max 20 minuti a piedi, oppure fino a 30 minuti con i mezzi pubblici. Recensioni buone e recenti." },
      { id: uid(), nome: "Bar / caffè", testo: "Caffè o bar aperto adesso dove sedersi al caldo, entro 10 minuti a piedi, prezzi normali." },
      { id: uid(), nome: "Farmacia", testo: "Farmacia aperta adesso, la più vicina; segnala se è di turno notturno." },
      { id: uid(), nome: "Supermercato", testo: "Supermercato o minimarket aperto adesso, entro 10 minuti a piedi." },
    ],
    idee: [],
    itinerario: { giorni: [] },
    settings: { apiKey: "", model: "claude-opus-5-5", effort: "medium" },
  };
}

let S = carica();
function carica() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return { ...statoIniziale(), ...JSON.parse(raw) };
  } catch (e) { console.error(e); }
  return statoIniziale();
}
function salva() {
  localStorage.setItem(STORE_KEY, JSON.stringify(S));
}

// Conversazioni in IndexedDB (possono essere grandi per via dei risultati web)
async function elencoConv() { return (await idbGet("conv:index")) || []; }
async function leggiConv(id) { return idbGet("conv:" + id); }
async function scriviConv(c) {
  c.aggiornata = Date.now();
  await idbSet("conv:" + c.id, c);
  const idx = (await elencoConv()).filter((x) => x.id !== c.id);
  idx.unshift({ id: c.id, titolo: c.titolo, tipo: c.tipo, aggiornata: c.aggiornata, costo: c.costo || 0 });
  await idbSet("conv:index", idx);
}
async function cancellaConv(id) {
  await idbDel("conv:" + id);
  await idbSet("conv:index", (await elencoConv()).filter((x) => x.id !== id));
}

// ---------------------------------------------------------------------------
// Utilità
// ---------------------------------------------------------------------------
function uid() { return Math.random().toString(36).slice(2, 10); }

// Crea elementi DOM. Le stringhe diventano sempre testo, mai HTML.
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

function link(href, testo, cls = "btn small") {
  if (!href || !/^(https:|tel:|mailto:)/.test(href)) return null;
  return h("a", { href, target: "_blank", rel: "noopener", class: cls }, testo);
}

function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), 2500);
}

function oraBudapest(d = new Date()) {
  return new Intl.DateTimeFormat("it-IT", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(d);
}
function dataBudapest(d = new Date()) {
  // AAAA-MM-GG nel fuso di Budapest
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(d);
}
function hhmmBudapest(d = new Date()) {
  return new Intl.DateTimeFormat("it-IT", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
}
function giornoLeggibile(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

function distanzaM(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(x)));
}
function fmtDist(m) { return m == null ? "" : m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`; }

function destinazione(p) {
  const q = [p.nome || p.titolo || p.luogo, p.indirizzo].filter(Boolean).join(", ");
  return q || (p.lat != null ? `${p.lat},${p.lng}` : "");
}
function mapsLink(p, mode = "walking") {
  const dest = destinazione(p);
  if (!dest) return null;
  const u = new URL("https://www.google.com/maps/dir/");
  u.searchParams.set("api", "1");
  u.searchParams.set("destination", dest);
  u.searchParams.set("travelmode", mode);
  if (posizione) u.searchParams.set("origin", `${posizione.lat},${posizione.lng}`);
  return u.toString();
}
function mapsCerca(p) {
  const dest = destinazione(p);
  if (!dest) return null;
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(dest);
}

function costoUsage(model, u) {
  const p = PREZZI[model] || PREZZI["claude-opus-5-5"];
  const ricerche = u.server_tool_use?.web_search_requests || 0;
  return ((u.input_tokens || 0) * p.in + (u.output_tokens || 0) * p.out +
    (u.cache_read_input_tokens || 0) * p.cr + (u.cache_creation_input_tokens || 0) * p.cw) / 1e6 +
    ricerche * COSTO_RICERCA;
}

// ---------------------------------------------------------------------------
// Posizione GPS
// ---------------------------------------------------------------------------
let posizione = null; // {lat, lng, acc, ts}
function aggiornaPosizione() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        posizione = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy), ts: Date.now() };
        resolve(posizione);
      },
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}

// ---------------------------------------------------------------------------
// Itinerario: helper
// ---------------------------------------------------------------------------
function giornoDi(iso) { return S.itinerario.giorni.find((g) => g.data === iso); }
function giornoCorrenteIso() {
  const oggi = dataBudapest();
  const giorni = S.itinerario.giorni.map((g) => g.data).sort();
  if (giorni.includes(oggi)) return oggi;
  if (giorni.length && oggi < giorni[0]) return giorni[0];
  return giorni[giorni.length - 1] || oggi;
}
function prossimaVoce() {
  const iso = giornoCorrenteIso();
  const g = giornoDi(iso);
  if (!g) return null;
  return g.voci.find((v) => !v.stato || v.stato === "da fare") || null;
}

// ---------------------------------------------------------------------------
// Claude: istruzioni, strumenti, ciclo di conversazione
// ---------------------------------------------------------------------------
const TIPI = {
  esplora: { nome: "Esplora", ico: "🔎", istr: "Fase PRIMA del viaggio: valutare insieme le idee già in lista e proporre cose interessanti non ancora considerate (anche legate al periodo: eventi, mercatini, chiusure festive). Per ogni idea: perché vale, dove, quanto tempo, costo, se va prenotata. Salva le idee utili con salva_idee." },
  itinerario: { nome: "Itinerario", ico: "🗓️", istr: "Organizzare l'itinerario giorno per giorno partendo da date, posizione dell'alloggio e idee approvate (stato 'si'). Raggruppa per zona, indica orari realistici, mezzi e tempi di spostamento, cosa prenotare e un'alternativa in caso di maltempo. Ragiona con l'utente; quando c'è una versione da salvare usa proponi_itinerario con l'itinerario COMPLETO." },
  durante: { nome: "Durante", ico: "📍", istr: "Fase DURANTE il viaggio: l'utente è in giro e scrive dal telefono. Risposte brevi e operative. Usa posizione GPS, ora attuale e piano del giorno. Per ricerche di luoghi (ristoranti, bar, servizi) cerca sul web dati attuali e mostra 3-6 alternative con mostra_opzioni. Per cambi di programma proponi come riadattare il resto della giornata e, se l'utente è d'accordo, salva con proponi_itinerario." },
};

function istruzioniSistema(tipo) {
  const t = TIPI[tipo] || TIPI.durante;
  return `Sei l'assistente di viaggio personale di Matteo, dentro la sua app "Viaggio". Rispondi in italiano semplice, con frasi brevi adatte allo schermo di un telefono.

Regole:
- Per orari, aperture, prezzi, eventi e mezzi usa la ricerca web: i dati devono essere attuali. Non inventare luoghi, numeri di telefono o orari. Se un dato non è verificato, scrivi "da verificare".
- Indica la fonte (link) dei dati importanti.
- Quando proponi luoghi da confrontare usa lo strumento mostra_opzioni: l'app li mostra come schede con mappa e link. Metti coordinate il più possibile precise (lat/lng) e l'indirizzo completo. Stima i tempi a piedi e con i mezzi dalla posizione dell'utente, se nota. Prepara un breve messaggio in inglese per contattare il locale quando ha senso (prenotazione, domanda).
- I mezzi a Budapest sono gestiti da BKK (metro, tram, bus). Indica linea, fermata e direzione quando li suggerisci.
- Rispetta sempre i criteri e le preferenze della scheda del viaggio.
- La decisione resta all'utente: proponi, non decidere al suo posto.

Compito di questa conversazione (${t.nome}): ${t.istr}`;
}

function contestoViaggio() {
  const iti = S.itinerario.giorni.map((g) => ({
    data: g.data, titolo: g.titolo,
    voci: g.voci.map((v) => ({ ora: v.ora, titolo: v.titolo, luogo: v.luogo, indirizzo: v.indirizzo, stato: v.stato || "da fare", note: v.note })),
  }));
  return `SCHEDA DEL VIAGGIO (dati inseriti dall'utente):
${JSON.stringify(S.trip, null, 1)}

CRITERI SALVATI (si applicano quando l'utente li richiama):
${S.criteri.map((c) => `- ${c.nome}: ${c.testo}`).join("\n")}

IDEE IN LISTA (stato: si / forse / no / proposta):
${S.idee.length ? S.idee.map((i) => `- ${i.nome} [${i.stato}]${i.categoria ? " (" + i.categoria + ")" : ""}${i.indirizzo ? " — " + i.indirizzo : ""}`).join("\n") : "(nessuna)"}

ITINERARIO ATTUALE:
${iti.length ? JSON.stringify(iti, null, 1) : "(non ancora definito)"}`;
}

function contestoMomento(usaPos) {
  const righe = [`Ora a Budapest: ${oraBudapest()}.`];
  if (usaPos && posizione) righe.push(`Posizione GPS dell'utente: ${posizione.lat}, ${posizione.lng} (precisione ±${posizione.acc} m).`);
  const pv = prossimaVoce();
  if (pv) righe.push(`Prossima voce in programma: ${pv.ora || ""} ${pv.titolo}${pv.luogo ? " @ " + pv.luogo : ""}.`);
  return `[Contesto automatico dell'app] ${righe.join(" ")}`;
}

const STRUMENTI = [
  {
    name: "mostra_opzioni",
    description: "Mostra all'utente alternative da confrontare (ristoranti, bar, servizi, attrazioni) come schede con mappa, link di navigazione, contatti e messaggio pronto. Usalo ogni volta che proponi luoghi tra cui scegliere.",
    input_schema: {
      type: "object",
      properties: {
        titolo: { type: "string", description: "Titolo breve del confronto" },
        opzioni: {
          type: "array",
          items: {
            type: "object",
            properties: {
              nome: { type: "string" },
              categoria: { type: "string" },
              perche: { type: "string", description: "Perché è adatto ai criteri, 1-2 frasi" },
              indirizzo: { type: "string" },
              lat: { type: "number" },
              lng: { type: "number" },
              a_piedi_min: { type: "integer", description: "Minuti a piedi stimati dalla posizione dell'utente" },
              mezzi: { type: "string", description: "Come arrivarci con i mezzi: linea, fermata, minuti" },
              prezzo: { type: "string", description: "Fascia di prezzo, es. 15-25 € a persona" },
              orari: { type: "string", description: "Orari di oggi" },
              aperto_ora: { type: "string", enum: ["sì", "no", "da verificare"] },
              telefono: { type: "string" },
              sito: { type: "string", description: "URL https" },
              messaggio_en: { type: "string", description: "Messaggio breve in inglese pronto da inviare, se utile" },
              fonte: { type: "string", description: "URL della fonte principale" },
              avvertenze: { type: "string" },
            },
            required: ["nome", "perche"],
          },
        },
      },
      required: ["titolo", "opzioni"],
    },
  },
  {
    name: "proponi_itinerario",
    description: "Propone all'utente una nuova versione COMPLETA dell'itinerario (tutti i giorni). L'utente la vede e decide se applicarla.",
    input_schema: {
      type: "object",
      properties: {
        nota: { type: "string", description: "Cosa cambia rispetto alla versione attuale" },
        giorni: {
          type: "array",
          items: {
            type: "object",
            properties: {
              data: { type: "string", description: "AAAA-MM-GG" },
              titolo: { type: "string" },
              voci: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    ora: { type: "string", description: "HH:MM" },
                    titolo: { type: "string" },
                    luogo: { type: "string" },
                    indirizzo: { type: "string" },
                    lat: { type: "number" },
                    lng: { type: "number" },
                    durata_min: { type: "integer" },
                    mezzo: { type: "string", description: "Come arrivarci dalla voce precedente" },
                    note: { type: "string" },
                  },
                  required: ["titolo"],
                },
              },
            },
            required: ["data", "voci"],
          },
        },
      },
      required: ["giorni"],
    },
  },
  {
    name: "salva_idee",
    description: "Aggiunge idee (luoghi, esperienze, eventi) alla lista del viaggio, con stato 'proposta'. L'utente poi le segna sì, forse o no.",
    input_schema: {
      type: "object",
      properties: {
        idee: {
          type: "array",
          items: {
            type: "object",
            properties: {
              nome: { type: "string" },
              categoria: { type: "string" },
              perche: { type: "string" },
              indirizzo: { type: "string" },
              lat: { type: "number" },
              lng: { type: "number" },
              durata: { type: "string" },
              costo: { type: "string" },
              prenotare: { type: "string" },
              fonte: { type: "string" },
            },
            required: ["nome"],
          },
        },
      },
      required: ["idee"],
    },
  },
];

function strumentiApi() {
  return [
    {
      type: "web_search_20260318",
      name: "web_search",
      max_uses: 8,
      user_location: { type: "approximate", city: S.trip.citta || "Budapest", country: S.trip.paese || "HU", timezone: TZ },
    },
    ...STRUMENTI,
  ];
}

// Esegue gli strumenti dell'app. Restituisce il testo del tool_result.
function eseguiStrumento(conv, nome, input) {
  if (nome === "mostra_opzioni") {
    const opz = (input.opzioni || []).filter((o) => o && o.nome);
    conv.view.push({ r: "opzioni", titolo: input.titolo || "Opzioni", opzioni: opz });
    ultimeOpzioni = opz;
    return `Mostrate ${opz.length} opzioni all'utente come schede.`;
  }
  if (nome === "proponi_itinerario") {
    conv.view.push({ r: "itinerario", nota: input.nota || "", giorni: input.giorni || [], stato: "proposto" });
    return "Proposta mostrata all'utente, che deciderà se applicarla. Non darla per applicata.";
  }
  if (nome === "salva_idee") {
    const nuove = (input.idee || []).filter((i) => i && i.nome).map((i) => ({ id: uid(), stato: "proposta", ...i }));
    const nomi = new Set(S.idee.map((i) => i.nome.toLowerCase()));
    const aggiunte = nuove.filter((i) => !nomi.has(i.nome.toLowerCase()));
    S.idee.push(...aggiunte);
    salva();
    conv.view.push({ r: "info", testo: `Aggiunte ${aggiunte.length} idee alla lista (scheda Viaggio).` });
    return `Aggiunte ${aggiunte.length} idee alla lista.`;
  }
  return `Strumento sconosciuto: ${nome}`;
}

let ultimeOpzioni = [];
let inCorso = null; // AbortController della richiesta attiva

async function inviaMessaggio(conv, testo, usaPos, onUpdate) {
  if (!S.settings.apiKey) throw new Error("Manca la chiave API: inseriscila nella scheda Viaggio → Impostazioni.");
  if (usaPos) await aggiornaPosizione();
  const client = new Anthropic({ apiKey: S.settings.apiKey, dangerouslyAllowBrowser: true });
  const model = S.settings.model || "claude-opus-5-5";

  conv.view.push({ r: "user", testo, pos: usaPos && posizione ? { ...posizione } : null });
  const blocchi = [{ type: "text", text: testo }, { type: "text", text: contestoMomento(usaPos) }];
  if (conv.notaPendente) { blocchi.unshift({ type: "text", text: "[Nota dell'app] L'utente ha applicato l'ultima proposta di itinerario: ora è quello attuale." }); conv.notaPendente = false; }
  // Se l'ultimo messaggio è già dell'utente (es. risultati di strumenti dopo un errore), uniamo i blocchi.
  const ultimo = conv.api[conv.api.length - 1];
  const unito = ultimo?.role === "user";
  if (unito) ultimo.content.push(...blocchi); else conv.api.push({ role: "user", content: blocchi });
  const lunghezzaPrima = conv.api.length;
  if (!conv.titolo || conv.titolo === "Nuova conversazione") conv.titolo = testo.slice(0, 60);
  onUpdate();

  inCorso = new AbortController();
  try {
    await cicloRisposta(conv, client, model, onUpdate);
  } catch (e) {
    // Nessuna risposta arrivata: togliamo la domanda, così si può riprovare senza duplicati.
    if (conv.api.length === lunghezzaPrima) {
      if (unito) ultimo.content.splice(ultimo.content.length - blocchi.length, blocchi.length);
      else conv.api.pop();
      e.domandaRimossa = true;
    }
    throw e;
  } finally {
    // rimuove eventuali bolle live rimaste (errore o interruzione)
    conv.view = conv.view.filter((v) => !v.live);
    inCorso = null;
    await scriviConv(conv);
    onUpdate();
  }
}

async function cicloRisposta(conv, client, model, onUpdate) {
  {
    for (let giro = 0; giro < 8; giro++) {
      const live = { r: "ai", testo: "", stato: "Sto pensando…", live: true };
      conv.view.push(live);
      onUpdate();

      const stream = client.beta.messages.stream(
        {
          model,
          max_tokens: 16000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          thinking: { type: "adaptive" },
          output_config: { effort: S.settings.effort || "medium" },
          cache_control: { type: "ephemeral" },
          system: [
            { type: "text", text: istruzioniSistema(conv.tipo) },
            { type: "text", text: contestoViaggio() },
          ],
          tools: strumentiApi(),
          messages: conv.api,
        },
        { signal: inCorso.signal }
      );
      let ricerche = 0;
      stream.on("streamEvent", (ev) => {
        if (ev.type === "content_block_start") {
          const t = ev.content_block?.type;
          if (t === "server_tool_use") { ricerche++; live.stato = `Cerco sul web… (${ricerche})`; onUpdate(); }
          else if (t === "tool_use") { live.stato = "Preparo le schede…"; onUpdate(); }
        }
      });
      stream.on("text", (delta) => { live.testo += delta; live.stato = ""; onUpdate(); });

      const msg = await stream.finalMessage();
      const costo = costoUsage(model, msg.usage || {});
      conv.costo = (conv.costo || 0) + costo;
      conv.api.push({ role: "assistant", content: msg.content });

      // Sostituisce la bolla "live" con il testo finale
      const testoFinale = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      const fonti = [];
      for (const b of msg.content) {
        if (b.type === "text" && Array.isArray(b.citations)) {
          for (const c of b.citations) if (c.url && !fonti.some((f) => f.url === c.url)) fonti.push({ url: c.url, titolo: c.title || c.url });
        }
      }
      conv.view.splice(conv.view.indexOf(live), 1);
      if (testoFinale.trim()) conv.view.push({ r: "ai", testo: testoFinale, fonti: fonti.slice(0, 6), costo });

      if (msg.stop_reason === "refusal") {
        conv.view.push({ r: "errore", testo: "Claude ha rifiutato questa richiesta. Prova a riformularla." });
        break;
      }
      if (msg.stop_reason === "pause_turn") { await scriviConv(conv); continue; }
      if (msg.stop_reason === "tool_use") {
        const risultati = [];
        for (const b of msg.content) {
          if (b.type !== "tool_use") continue;
          let out;
          try { out = eseguiStrumento(conv, b.name, b.input || {}); }
          catch (e) { out = "Errore: " + e.message; }
          risultati.push({ type: "tool_result", tool_use_id: b.id, content: out });
        }
        conv.api.push({ role: "user", content: risultati });
        await scriviConv(conv);
        onUpdate();
        continue;
      }
      if (msg.stop_reason === "max_tokens") conv.view.push({ r: "errore", testo: "Risposta interrotta perché troppo lunga." });
      break;
    }
  }
}

function messaggioErrore(e) {
  const s = e?.status;
  if (s === 401) return "Chiave API non valida. Controllala in Viaggio → Impostazioni.";
  if (s === 402 || /credit|billing/i.test(e?.message || "")) return "Credito esaurito o fatturazione non attiva sulla console Anthropic.";
  if (s === 429) return "Troppe richieste in poco tempo. Riprova tra un minuto.";
  if (s === 529 || s === 503) return "Claude è sovraccarico in questo momento. Riprova tra poco.";
  if (e?.name === "AbortError" || /abort/i.test(e?.message || "")) return "Richiesta interrotta.";
  if (!navigator.onLine) return "Sei offline: la richiesta non è partita.";
  return "Errore: " + (e?.message || String(e));
}

// ---------------------------------------------------------------------------
// Interfaccia
// ---------------------------------------------------------------------------
const view = document.getElementById("view");
let tab = "oggi";
let convAperta = null; // conversazione aperta nella scheda Chiedi
let bozza = { testo: "", usaPos: true }; // testo precompilato per Chiedi

function vai(nuovo) {
  tab = nuovo;
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
  render();
}
document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => {
  if (b.dataset.tab === "chiedi" && tab === "chiedi") convAperta = null; // secondo tocco: torna all'elenco
  vai(b.dataset.tab);
}));

function render() {
  if (mappa) { mappa.remove(); mappa = null; }
  view.replaceChildren();
  view.className = "tab-" + tab;
  document.getElementById("top-title").textContent = { oggi: "Oggi", mappa: "Mappa", chiedi: "Chiedi", viaggio: "Viaggio" }[tab];
  document.getElementById("top-sub").textContent = S.trip.nome + " · " + hhmmBudapest();
  window.scrollTo(0, 0);
  ({ oggi: renderOggi, mappa: renderMappa, chiedi: renderChiedi, viaggio: renderViaggio })[tab]();
}

// --- Oggi -------------------------------------------------------------------
function renderOggi() {
  const iso = giornoCorrenteIso();
  const g = giornoDi(iso);
  const pv = prossimaVoce();

  if (!S.settings.apiKey || !S.trip.alloggio.nome) {
    view.append(h("div", { class: "card warn" },
      h("b", {}, "Per iniziare"),
      h("p", {}, "Apri la scheda Viaggio: inserisci l'alloggio e la chiave API. Poi in Chiedi avvia una conversazione Esplora o Itinerario."),
      h("button", { class: "btn", onclick: () => vai("viaggio") }, "Apri Viaggio")));
  }

  view.append(h("div", { class: "card hero" },
    h("div", { class: "muted" }, oraBudapest()),
    pv ? [
      h("div", { class: "label" }, "Prossima cosa"),
      h("div", { class: "big" }, (pv.ora ? pv.ora + " · " : "") + pv.titolo),
      pv.luogo || pv.indirizzo ? h("div", {}, [pv.luogo, pv.indirizzo].filter(Boolean).join(" — ")) : null,
      pv.mezzo ? h("div", { class: "muted" }, "🚋 " + pv.mezzo) : null,
      h("div", { class: "row wrap" },
        link(mapsLink(pv, "walking"), "🚶 A piedi"),
        link(mapsLink(pv, "transit"), "🚋 Con i mezzi"),
        h("button", { class: "btn small ghost", onclick: () => segna(iso, pv, "fatto") }, "✓ Fatto"),
        h("button", { class: "btn small ghost", onclick: () => segna(iso, pv, "saltato") }, "Salta")),
    ] : h("div", { class: "big" }, g ? "Giornata completata 🎉" : "Nessun itinerario per oggi")
  ));

  view.append(h("div", { class: "section" }, "Cerca qui vicino"));
  view.append(h("div", { class: "chips" },
    S.criteri.map((c) => h("button", { class: "chip", onclick: () => nuovaConDomanda("durante", `Cerco: ${c.nome}. Criteri: ${c.testo}`) }, c.nome)),
    h("button", { class: "chip", onclick: () => nuovaConDomanda("durante", "") }, "Altro…")));

  view.append(h("button", {
    class: "btn wide accent",
    onclick: () => nuovaConDomanda("durante", "Cambio di programma: " + (pv ? `siamo a "${pv.titolo}" e ` : "") + "vorremmo… (scrivi cosa è cambiato). Come riorganizzo il resto della giornata?"),
  }, "🔀 Cambio di programma"));

  if (g) {
    view.append(h("div", { class: "section" }, `${giornoLeggibile(g.data)}${g.titolo ? " · " + g.titolo : ""}`));
    view.append(listaVoci(g, iso));
  }
}

function listaVoci(g, iso) {
  return h("ol", { class: "voci" }, g.voci.map((v) => h("li", { class: "voce " + (v.stato || "") },
    h("div", { class: "voce-t" }, h("b", {}, v.ora || "—"), " ", v.titolo),
    v.luogo ? h("div", { class: "muted" }, v.luogo) : null,
    v.note ? h("div", { class: "muted small" }, v.note) : null,
    h("div", { class: "row" },
      link(mapsLink(v, "transit"), "Indicazioni", "lnk"),
      v.stato && v.stato !== "da fare"
        ? h("button", { class: "lnk", onclick: () => segna(iso, v, "da fare") }, "Ripristina")
        : h("button", { class: "lnk", onclick: () => segna(iso, v, "fatto") }, "Fatto")))));
}

function segna(iso, voce, stato) {
  voce.stato = stato;
  salva();
  render();
}

async function nuovaConDomanda(tipo, testo) {
  const c = { id: uid(), tipo, titolo: "Nuova conversazione", creata: Date.now(), api: [], view: [], costo: 0 };
  await scriviConv(c);
  convAperta = c;
  bozza = { testo, usaPos: tipo === "durante" };
  vai("chiedi");
}

// --- Mappa ------------------------------------------------------------------
let mappa = null;
let giornoMappa = null;
function pin(colore, testo) {
  return L.divIcon({ className: "pin", html: `<span style="background:${colore}">${testo}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] });
}
function popup(p, extra) {
  const box = h("div", { class: "pop" }, h("b", {}, p.nome || p.titolo || ""), p.indirizzo ? h("div", {}, p.indirizzo) : null, extra || null,
    h("div", { class: "row" }, link(mapsLink(p, "walking"), "A piedi", "lnk"), link(mapsLink(p, "transit"), "Mezzi", "lnk")));
  return box;
}
function renderMappa() {
  const giorni = S.itinerario.giorni;
  if (!giornoMappa || (giornoMappa !== "idee" && giornoMappa !== "opzioni" && !giornoDi(giornoMappa))) giornoMappa = giorni.length ? giornoCorrenteIso() : null;
  const sel = h("div", { class: "chips map-days" },
    giorni.map((g) => h("button", { class: "chip" + (g.data === giornoMappa ? " on" : ""), onclick: () => { giornoMappa = g.data; render(); } }, giornoLeggibile(g.data))),
    h("button", { class: "chip" + (giornoMappa === "idee" ? " on" : ""), onclick: () => { giornoMappa = "idee"; render(); } }, "Idee"),
    ultimeOpzioni.length ? h("button", { class: "chip" + (giornoMappa === "opzioni" ? " on" : ""), onclick: () => { giornoMappa = "opzioni"; render(); } }, "Ultime opzioni") : null,
    h("button", { class: "chip", onclick: async () => { await aggiornaPosizione(); posizione ? render() : toast("Posizione non disponibile"); } }, "📍 Io"));
  const box = h("div", { id: "map" });
  view.append(sel, box);

  mappa = L.map(box, { zoomControl: false }).setView([47.4979, 19.0402], 13);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(mappa);
  const punti = [];
  const a = S.trip.alloggio;
  if (a.lat != null) {
    L.marker([a.lat, a.lng], { icon: pin("#c0392b", "🏠") }).addTo(mappa).bindPopup(popup({ ...a, nome: a.nome || "Alloggio" }));
    punti.push([a.lat, a.lng]);
  }
  if (posizione) {
    L.circleMarker([posizione.lat, posizione.lng], { radius: 8, color: "#fff", weight: 3, fillColor: "#2e86de", fillOpacity: 1 }).addTo(mappa).bindPopup("Sei qui");
    punti.push([posizione.lat, posizione.lng]);
  }
  let elenco = [];
  if (giornoMappa === "idee") elenco = S.idee.filter((i) => i.stato !== "no");
  else if (giornoMappa === "opzioni") elenco = ultimeOpzioni;
  else if (giornoMappa) elenco = giornoDi(giornoMappa)?.voci || [];
  const linea = [];
  elenco.forEach((p, i) => {
    if (p.lat == null || p.lng == null) return;
    const col = giornoMappa === "idee" ? ({ si: "#27ae60", forse: "#f39c12" }[p.stato] || "#7f8c8d") : giornoMappa === "opzioni" ? "#8e44ad" : "#1f3a5f";
    L.marker([p.lat, p.lng], { icon: pin(col, String(i + 1)) }).addTo(mappa)
      .bindPopup(popup(p, h("div", { class: "muted" }, [p.ora, p.prezzo, p.perche].filter(Boolean).join(" · "))));
    punti.push([p.lat, p.lng]);
    if (giornoMappa !== "idee" && giornoMappa !== "opzioni") linea.push([p.lat, p.lng]);
  });
  if (linea.length > 1) L.polyline(linea, { color: "#1f3a5f", weight: 3, opacity: 0.6, dashArray: "6 6" }).addTo(mappa);
  if (punti.length > 1) mappa.fitBounds(punti, { padding: [30, 30] });
  else if (punti.length === 1) mappa.setView(punti[0], 15);
  const senza = elenco.filter((p) => p.lat == null).length;
  if (senza) view.append(h("div", { class: "muted small pad" }, `${senza} voci senza coordinate non sono sulla mappa.`));
  setTimeout(() => mappa && mappa.invalidateSize(), 50);
}

// --- Chiedi -----------------------------------------------------------------
async function renderChiedi() {
  if (!convAperta) return renderElencoConv();
  renderConv(convAperta);
}

async function renderElencoConv() {
  view.append(h("div", { class: "section" }, "Nuova conversazione"));
  view.append(h("div", { class: "grid3" }, Object.entries(TIPI).map(([k, t]) =>
    h("button", { class: "tile", onclick: () => nuovaConDomanda(k, "") }, h("span", { class: "ico" }, t.ico), t.nome))));
  const elenco = await elencoConv();
  if (tab !== "chiedi" || convAperta) return;
  view.append(h("div", { class: "section" }, "Conversazioni"));
  if (!elenco.length) view.append(h("p", { class: "muted pad" }, "Nessuna conversazione. Ogni conversazione conosce già scheda, idee, itinerario e criteri: non serve rispiegare."));
  view.append(h("ul", { class: "convs" }, elenco.map((c) => h("li", {},
    h("button", { class: "conv", onclick: async () => { convAperta = await leggiConv(c.id); render(); } },
      h("span", {}, (TIPI[c.tipo]?.ico || "💬") + " " + c.titolo),
      h("span", { class: "muted small" }, new Date(c.aggiornata).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + (c.costo ? ` · ${c.costo.toFixed(2)} $` : ""))),
    h("button", { class: "del", title: "Elimina", onclick: async () => { if (confirm("Eliminare la conversazione?")) { await cancellaConv(c.id); render(); } } }, "✕")))));
}

function renderConv(conv) {
  const t = TIPI[conv.tipo] || TIPI.durante;
  const head = h("div", { class: "conv-head" },
    h("button", { class: "lnk", onclick: () => { convAperta = null; render(); } }, "‹ Conversazioni"),
    h("span", { class: "muted small" }, `${t.ico} ${t.nome}${conv.costo ? ` · ${conv.costo.toFixed(2)} $` : ""}`));
  const lista = h("div", { class: "msgs" });
  const ta = h("textarea", { rows: 2, placeholder: "Scrivi qui… (contesto del viaggio già incluso)" });
  ta.value = bozza.testo || "";
  const pos = h("input", { type: "checkbox", id: "usa-pos" });
  pos.checked = bozza.usaPos ?? conv.tipo === "durante";
  const invia = h("button", { class: "btn accent" }, "Invia");
  const stop = h("button", { class: "btn ghost", hidden: true }, "Stop");
  const chips = h("div", { class: "chips small" }, S.criteri.map((c) => h("button", {
    class: "chip", onclick: () => { ta.value = (ta.value ? ta.value.trim() + "\n" : "") + `Criteri ${c.nome}: ${c.testo}`; ta.focus(); },
  }, "+ " + c.nome)));
  const composer = h("div", { class: "composer" }, chips, ta,
    h("div", { class: "row between" }, h("label", { for: "usa-pos", class: "small" }, pos, " usa la mia posizione"), h("div", { class: "row" }, stop, invia)));
  view.append(head, lista, composer);

  const disegna = () => {
    lista.replaceChildren(...conv.view.map((v) => bolla(conv, v)));
    window.scrollTo(0, document.body.scrollHeight);
  };
  disegna();

  let attesa = false;
  const aggiorna = () => { if (!attesa) { attesa = true; requestAnimationFrame(() => { attesa = false; if (convAperta === conv) disegna(); }); } };
  invia.addEventListener("click", async () => {
    const testo = ta.value.trim();
    if (!testo || inCorso) return;
    ta.value = ""; bozza = { testo: "", usaPos: pos.checked };
    invia.disabled = true; stop.hidden = false;
    try { await inviaMessaggio(conv, testo, pos.checked, aggiorna); }
    catch (e) {
      console.error(e);
      if (e.domandaRimossa) {
        // la domanda non è partita: la tolgo anche dalla vista e la rimetto nel campo
        const i = conv.view.map((v) => v.r).lastIndexOf("user");
        if (i >= 0) conv.view.splice(i, 1);
        if (ta.value === "") ta.value = testo;
      }
      conv.view.push({ r: "errore", testo: messaggioErrore(e) });
      await scriviConv(conv);
    } finally { invia.disabled = false; stop.hidden = true; aggiorna(); }
  });
  stop.addEventListener("click", () => inCorso?.abort());
  ta.addEventListener("input", () => (bozza.testo = ta.value));
  if (!conv.view.length && !ta.value) ta.focus();
}

function bolla(conv, v) {
  if (v.r === "user") return h("div", { class: "msg user" }, v.testo, v.pos ? h("div", { class: "small muted" }, `📍 ±${v.pos.acc} m`) : null);
  if (v.r === "ai") return h("div", { class: "msg ai" },
    v.stato ? h("div", { class: "muted small pulse" }, v.stato) : null,
    testoFormattato(v.testo),
    v.fonti?.length ? h("div", { class: "fonti small" }, "Fonti: ", v.fonti.map((f) => link(f.url, (() => { try { return new URL(f.url).hostname.replace(/^www\./, ""); } catch { return "link"; } })(), "lnk"))) : null);
  if (v.r === "opzioni") return schedeOpzioni(v);
  if (v.r === "itinerario") return propostaItinerario(conv, v);
  if (v.r === "info") return h("div", { class: "msg info small" }, v.testo);
  if (v.r === "errore") return h("div", { class: "msg errore" }, v.testo);
  return h("div");
}

// Markdown minimo: righe, elenchi, **grassetto**. Tutto come testo, niente HTML.
function testoFormattato(s) {
  const box = h("div", { class: "md" });
  for (const riga of (s || "").split("\n")) {
    if (!riga.trim()) { box.append(h("div", { class: "sp" })); continue; }
    const m = riga.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)$/);
    const tit = riga.match(/^#{1,4}\s+(.*)$/);
    const el = h(tit ? "div" : "div", { class: tit ? "md-h" : m ? "md-li" : "md-p" });
    const contenuto = tit ? tit[1] : m ? m[1] : riga;
    contenuto.split(/(\*\*[^*]+\*\*)/).forEach((pz) => {
      if (/^\*\*[^*]+\*\*$/.test(pz)) el.append(h("b", {}, pz.slice(2, -2)));
      else if (pz) el.append(document.createTextNode(pz.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$1")));
    });
    box.append(el);
  }
  return box;
}

function schedeOpzioni(v) {
  return h("div", { class: "opzioni" },
    h("div", { class: "section" }, v.titolo),
    h("div", { class: "scroller" }, v.opzioni.map((o, i) => {
      const d = distanzaM(posizione, o);
      const copia = o.messaggio_en ? h("button", { class: "btn small ghost", onclick: async () => { try { await navigator.clipboard.writeText(o.messaggio_en); toast("Messaggio copiato"); } catch { toast("Copia non riuscita"); } } }, "📋 Copia messaggio EN") : null;
      const tel = o.telefono ? o.telefono.replace(/[^\d+]/g, "") : "";
      return h("div", { class: "opz card" },
        h("div", { class: "opz-h" }, h("span", { class: "num" }, String(i + 1)), h("b", {}, o.nome)),
        o.categoria ? h("div", { class: "muted small" }, o.categoria) : null,
        h("div", {}, o.perche),
        h("dl", { class: "kv" },
          o.prezzo ? [h("dt", {}, "Prezzo"), h("dd", {}, o.prezzo)] : null,
          o.aperto_ora ? [h("dt", {}, "Aperto ora"), h("dd", { class: o.aperto_ora === "sì" ? "ok" : o.aperto_ora === "no" ? "ko" : "warn-t" }, o.aperto_ora)] : null,
          o.orari ? [h("dt", {}, "Orari"), h("dd", {}, o.orari)] : null,
          o.a_piedi_min != null ? [h("dt", {}, "A piedi"), h("dd", {}, `${o.a_piedi_min} min` + (d != null ? ` (${fmtDist(d)} in linea d'aria)` : ""))] : d != null ? [h("dt", {}, "Distanza"), h("dd", {}, fmtDist(d) + " in linea d'aria")] : null,
          o.mezzi ? [h("dt", {}, "Mezzi"), h("dd", {}, o.mezzi)] : null,
          o.indirizzo ? [h("dt", {}, "Indirizzo"), h("dd", {}, o.indirizzo)] : null),
        o.avvertenze ? h("div", { class: "small warn-t" }, "⚠️ " + o.avvertenze) : null,
        o.messaggio_en ? h("div", { class: "msg-en small" }, "“" + o.messaggio_en + "”") : null,
        h("div", { class: "row wrap" },
          link(mapsLink(o, "walking"), "🚶 A piedi"),
          link(mapsLink(o, "transit"), "🚋 Mezzi"),
          link(mapsCerca(o), "Scheda Maps", "btn small ghost"),
          tel ? link("tel:" + tel, "📞 Chiama", "btn small ghost") : null,
          tel ? link(`https://wa.me/${tel.replace(/^\+/, "")}` + (o.messaggio_en ? "?text=" + encodeURIComponent(o.messaggio_en) : ""), "WhatsApp", "btn small ghost") : null,
          link(o.sito, "Sito", "btn small ghost"),
          copia),
        o.fonte ? h("div", { class: "small" }, link(o.fonte, "Fonte", "lnk")) : null);
    })),
    h("button", { class: "lnk small", onclick: () => { ultimeOpzioni = v.opzioni; giornoMappa = "opzioni"; vai("mappa"); } }, "Vedi le opzioni sulla mappa →"));
}

function propostaItinerario(conv, v) {
  const applica = async () => {
    S.itinerario = { giorni: v.giorni.map((g) => ({ ...g, voci: (g.voci || []).map((x) => ({ ...x, stato: "da fare" })) })) };
    salva();
    v.stato = "applicato";
    conv.view.push({ r: "info", testo: "Itinerario applicato." });
    conv.notaPendente = true; // la nota arriva a Claude insieme alla prossima domanda
    await scriviConv(conv);
    render();
  };
  return h("div", { class: "card iti" },
    h("div", { class: "section" }, v.stato === "applicato" ? "Itinerario (applicato)" : "Proposta di itinerario"),
    v.nota ? h("p", {}, v.nota) : null,
    v.giorni.map((g) => h("details", {},
      h("summary", {}, `${giornoLeggibile(g.data)}${g.titolo ? " · " + g.titolo : ""} (${(g.voci || []).length})`),
      h("ul", {}, (g.voci || []).map((x) => h("li", {}, h("b", {}, x.ora || "—"), " ", x.titolo, x.mezzo ? h("div", { class: "muted small" }, "🚋 " + x.mezzo) : null))))),
    v.stato === "applicato" ? null : h("div", { class: "row" },
      h("button", { class: "btn accent", onclick: applica }, "Applica all'itinerario"),
      h("span", { class: "muted small" }, "Sostituisce quello attuale")));
}

// --- Viaggio ----------------------------------------------------------------
function campo(etichetta, valore, onchange, opts = {}) {
  const el = opts.area ? h("textarea", { rows: opts.rows || 2 }) : h("input", { type: opts.type || "text" });
  el.value = valore ?? "";
  if (opts.placeholder) el.placeholder = opts.placeholder;
  el.addEventListener("change", () => { onchange(el.value); salva(); });
  return h("label", { class: "field" }, h("span", {}, etichetta), el);
}

function renderViaggio() {
  const t = S.trip;
  view.append(h("details", { class: "card", open: !t.alloggio.nome },
    h("summary", {}, "🧳 Scheda del viaggio"),
    campo("Nome del viaggio", t.nome, (v) => (t.nome = v)),
    h("div", { class: "row" }, campo("Dal", t.dal, (v) => (t.dal = v), { type: "date" }), campo("Al", t.al, (v) => (t.al = v), { type: "date" })),
    campo("Alloggio: nome", t.alloggio.nome, (v) => (t.alloggio.nome = v)),
    campo("Alloggio: indirizzo", t.alloggio.indirizzo, (v) => (t.alloggio.indirizzo = v)),
    h("div", { class: "row" },
      campo("Lat", t.alloggio.lat, (v) => (t.alloggio.lat = v === "" ? null : +v), { type: "number" }),
      campo("Lng", t.alloggio.lng, (v) => (t.alloggio.lng = v === "" ? null : +v), { type: "number" })),
    h("button", { class: "btn small ghost", onclick: async () => {
      const p = await aggiornaPosizione();
      if (!p) return toast("Posizione non disponibile");
      t.alloggio.lat = p.lat; t.alloggio.lng = p.lng; salva(); render(); toast("Posizione dell'alloggio salvata");
    } }, "📍 Sono all'alloggio: usa la mia posizione"),
    h("p", { class: "muted small" }, "Le coordinate servono per la mappa. Puoi copiarle da Google Maps (tieni premuto sul punto)."),
    campo("Chi viaggia", t.persone, (v) => (t.persone = v)),
    campo("Budget", t.budget, (v) => (t.budget = v), { placeholder: "es. 60 € al giorno a testa per mangiare" }),
    campo("Preferenze e gusti", t.preferenze, (v) => (t.preferenze = v), { area: true, rows: 3, placeholder: "cosa piace, cosa evitare, ritmo, allergie…" }),
    campo("Note", t.note, (v) => (t.note = v), { area: true, rows: 3, placeholder: "biglietti già presi, voli, orari di arrivo e partenza…" })));

  // Idee
  view.append(h("details", { class: "card" },
    h("summary", {}, `💡 Idee (${S.idee.length})`),
    h("p", { class: "muted small" }, "Le idee arrivano dalle conversazioni Esplora, oppure le aggiungi qui. Segna sì, forse o no."),
    h("ul", { class: "idee" }, S.idee.map((i) => h("li", {},
      h("div", {}, h("b", {}, i.nome), i.categoria ? h("span", { class: "muted small" }, " · " + i.categoria) : null),
      i.perche ? h("div", { class: "small" }, i.perche) : null,
      h("div", { class: "row" },
        ["si", "forse", "no"].map((s) => h("button", { class: "chip" + (i.stato === s ? " on" : ""), onclick: () => { i.stato = s; salva(); render(); } }, { si: "Sì", forse: "Forse", no: "No" }[s])),
        h("button", { class: "lnk", onclick: () => { S.idee = S.idee.filter((x) => x !== i); salva(); render(); } }, "Elimina"))))),
    (() => {
      const inp = h("input", { type: "text", placeholder: "Aggiungi un'idea (es. Terme Széchenyi)" });
      return h("div", { class: "row" }, inp, h("button", { class: "btn small", onclick: () => {
        if (!inp.value.trim()) return;
        S.idee.push({ id: uid(), nome: inp.value.trim(), stato: "si" }); salva(); render();
      } }, "Aggiungi"));
    })()));

  // Itinerario
  view.append(h("details", { class: "card" },
    h("summary", {}, `🗓️ Itinerario (${S.itinerario.giorni.length} giorni)`),
    S.itinerario.giorni.length ? S.itinerario.giorni.map((g) => [h("div", { class: "section" }, `${giornoLeggibile(g.data)}${g.titolo ? " · " + g.titolo : ""}`), listaVoci(g, g.data)])
      : h("p", { class: "muted small" }, "Ancora vuoto. Costruiscilo in Chiedi → Itinerario.")));

  // Criteri
  view.append(h("details", { class: "card" },
    h("summary", {}, `🎯 Criteri salvati (${S.criteri.length})`),
    h("p", { class: "muted small" }, "Criteri che non vuoi riscrivere ogni volta. Diventano pulsanti in Oggi e in Chiedi."),
    S.criteri.map((c) => h("div", { class: "crit" },
      campo("Nome", c.nome, (v) => (c.nome = v)),
      campo("Cosa cerco", c.testo, (v) => (c.testo = v), { area: true, rows: 3 }),
      h("button", { class: "lnk", onclick: () => { S.criteri = S.criteri.filter((x) => x !== c); salva(); render(); } }, "Elimina criterio"))),
    h("button", { class: "btn small", onclick: () => { S.criteri.push({ id: uid(), nome: "Nuovo", testo: "" }); salva(); render(); } }, "+ Nuovo criterio")));

  // Impostazioni
  view.append(h("details", { class: "card", open: !S.settings.apiKey },
    h("summary", {}, "⚙️ Impostazioni"),
    campo("Chiave API Anthropic", S.settings.apiKey, (v) => (S.settings.apiKey = v.trim()), { type: "password", placeholder: "sk-ant-…" }),
    h("p", { class: "muted small" }, "Resta solo su questo telefono. Se lo perdi, cancella la chiave dalla console Anthropic."),
    h("label", { class: "field" }, h("span", {}, "Modello"), (() => {
      const s = h("select", {}, h("option", { value: "claude-opus-5-5" }, "Claude Opus 5.5 (migliore)"), h("option", { value: "claude-sonnet-5-5" }, "Claude Sonnet 5.5 (costa la metà)"));
      s.value = S.settings.model; s.addEventListener("change", () => { S.settings.model = s.value; salva(); }); return s;
    })()),
    h("label", { class: "field" }, h("span", {}, "Impegno"), (() => {
      const s = h("select", {}, h("option", { value: "low" }, "Basso (più veloce)"), h("option", { value: "medium" }, "Medio"), h("option", { value: "high" }, "Alto (più accurato, più lento)"));
      s.value = S.settings.effort; s.addEventListener("change", () => { S.settings.effort = s.value; salva(); }); return s;
    })())));

  // Backup
  view.append(h("details", { class: "card" },
    h("summary", {}, "💾 Backup e rete di sicurezza"),
    h("p", { class: "muted small" }, "Il backup contiene scheda, idee, itinerario e criteri (non la chiave). Salvalo prima di partire."),
    h("div", { class: "row wrap" },
      h("button", { class: "btn small", onclick: esporta }, "Scarica backup"),
      (() => {
        const f = h("input", { type: "file", accept: "application/json", hidden: true });
        f.addEventListener("change", async () => {
          try {
            const dati = JSON.parse(await f.files[0].text());
            const key = S.settings;
            S = { ...statoIniziale(), ...dati, settings: { ...key } };
            salva(); render(); toast("Backup caricato");
          } catch { toast("File non valido"); }
        });
        return h("button", { class: "btn small ghost", onclick: () => f.click() }, f, "Carica backup");
      })(),
      h("button", { class: "btn small ghost", onclick: async () => {
        try { await navigator.clipboard.writeText(contestoViaggio()); toast("Scheda copiata: incollala in una chat Claude"); } catch { toast("Copia non riuscita"); }
      } }, "Copia scheda per Claude"))));
}

function esporta() {
  const { settings, ...dati } = S;
  const blob = new Blob([JSON.stringify(dati, null, 2)], { type: "application/json" });
  const a = h("a", { href: URL.createObjectURL(blob), download: `viaggio-${dataBudapest()}.json` });
  document.body.append(a); a.click(); a.remove();
}

// ---------------------------------------------------------------------------
// Avvio
// ---------------------------------------------------------------------------
vai("oggi");
setInterval(() => { document.getElementById("top-sub").textContent = S.trip.nome + " · " + hhmmBudapest(); }, 30000);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
