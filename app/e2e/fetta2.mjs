// Fetta 2: Prepara (Raccogli, Chiarisci, Proponi, Rivedi) con Claude, Google e Open-Meteo simulati.
// Dati inventati. Le mappe usano le tile vere di OpenFreeMap.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const DIST = path.resolve('dist'); const BASE = '/budapest-app/anteprima/'; const PORTA = 8133;
const OUT = process.env.SCREEN || '/tmp/f2'; fs.mkdirSync(OUT, { recursive: true });
const tipi = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (!u.startsWith(BASE)) { r.writeHead(404); return r.end(); }
  let f = path.join(DIST, u.slice(BASE.length)); if (u.endsWith('/')) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': tipi[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
}).listen(PORTA);
const URL = `http://localhost:${PORTA}${BASE}`;
const esiti = []; const ok = (nome, cond, info = '') => esiti.push({ nome, ok: !!cond, info });
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });

// ---------- Google simulato ----------
const tutti = (a, c) => [0, 1, 2, 3, 4, 5, 6].map((d) => ({ open: { day: d, hour: a }, close: { day: d, hour: c } }));
const POSTI = {
  parlamento: { id: 'g-parl', displayName: { text: 'Parlamento ungherese' }, formattedAddress: 'Kossuth Lajos tér 1-3, Budapest', location: { latitude: 47.5071, longitude: 19.0457 }, types: ['tourist_attraction', 'historical_landmark'], regularOpeningHours: { periods: tutti(8, 18) }, photos: [{ name: 'places/g-parl/photos/f1', authorAttributions: [{ displayName: 'Fotografo Esempio' }] }] },
  basilica: { id: 'g-basi', displayName: { text: 'Basilica di Santo Stefano' }, formattedAddress: 'Szent István tér 1, Budapest', location: { latitude: 47.5008, longitude: 19.0539 }, types: ['church', 'tourist_attraction'], regularOpeningHours: { periods: tutti(9, 17) } },
  széchenyi: { id: 'g-szec', displayName: { text: 'Terme Széchenyi' }, formattedAddress: 'Állatkerti krt. 9-11, Budapest', location: { latitude: 47.5186, longitude: 19.0823 }, types: ['spa', 'tourist_attraction'], regularOpeningHours: { periods: tutti(7, 22) } },
  gellért: { id: 'g-gell', displayName: { text: 'Terme Gellért' }, formattedAddress: 'Kelenhegyi út 4, Budapest', location: { latitude: 47.4837, longitude: 19.0523 }, types: ['spa'], regularOpeningHours: { periods: tutti(9, 19) } },
  sinagoga: { id: 'g-sina', displayName: { text: 'Grande Sinagoga' }, formattedAddress: 'Dohány u. 2, Budapest', location: { latitude: 47.4958, longitude: 19.0604 }, types: ['synagogue', 'tourist_attraction'], regularOpeningHours: { periods: [0, 1, 2, 3, 4, 5].map((d) => ({ open: { day: d, hour: 10 }, close: { day: d, hour: 16 } })) } },
  mercato: { id: 'g-merc', displayName: { text: 'Mercato Centrale' }, formattedAddress: 'Vámház krt. 1-3, Budapest', location: { latitude: 47.4869, longitude: 19.0584 }, types: ['market'], regularOpeningHours: { periods: [1, 2, 3, 4, 5, 6].map((d) => ({ open: { day: d, hour: 6 }, close: { day: d, hour: d === 6 ? 15 : 18 } })) } },
};
const km = (a, b) => Math.hypot((a.latitude - b.latitude) * 111.2, (a.longitude - b.longitude) * 75.1);
const chiamateGoogle = [];

// ---------- Claude simulato ----------
const inviati = [];
const SCHEDE = {
  bastione: { trovato: true, nome: 'Bastione dei Pescatori', lat: 47.5022, lng: 19.0348, tipo: 'vista', durata: 45, all_aperto: true, prenotare: false, zona: 'Castello di Buda', nota: 'Terrazze neogotiche con la vista più famosa sul Parlamento.' },
  ponte: { trovato: true, nome: 'Ponte delle Catene', lat: null, lng: null, tipo: 'monumento', durata: 30, all_aperto: true, prenotare: false, zona: 'Danubio', nota: 'Il ponte simbolo della città.' },
  xyzzy: { trovato: false, nome: 'Xyzzy', lat: null, lng: null, tipo: 'altro', durata: 60, all_aperto: false, prenotare: false, zona: null, nota: '' },
  parlamento: { trovato: true, nome: 'Parlamento', lat: null, lng: null, tipo: 'monumento', durata: 90, all_aperto: false, prenotare: true, zona: 'Lipótváros', nota: 'Visita guidata agli interni, biglietti a orario.' },
  basilica: { trovato: true, nome: 'Basilica', lat: null, lng: null, tipo: 'chiesa', durata: 60, all_aperto: false, prenotare: false, zona: 'Lipótváros', nota: 'Con la terrazza sulla cupola.' },
  széchenyi: { trovato: true, nome: 'Széchenyi', lat: null, lng: null, tipo: 'terme', durata: 180, all_aperto: false, prenotare: false, zona: 'Városliget', nota: 'Vasche all\'aperto anche d\'inverno.' },
  gellért: { trovato: true, nome: 'Gellért', lat: null, lng: null, tipo: 'terme', durata: 150, all_aperto: false, prenotare: false, zona: 'Gellérthegy', nota: 'Terme liberty, più raccolte.' },
  sinagoga: { trovato: true, nome: 'Sinagoga', lat: null, lng: null, tipo: 'chiesa', durata: 90, all_aperto: false, prenotare: false, zona: 'Erzsébetváros', nota: 'La più grande d\'Europa.' },
  mercato: { trovato: true, nome: 'Mercato', lat: null, lng: null, tipo: 'mercato', durata: 60, all_aperto: false, prenotare: false, zona: 'Belváros', nota: 'Cibo locale al piano di sopra.' },
};
function idsDalPrompt(t) {
  const luoghi = {}, idee = {};
  const righe = t.split('\n');
  let s = '';
  for (const r of righe) {
    if (r.startsWith('Parco dei luoghi')) { s = 'l'; continue; }
    if (r.startsWith('Idee anche vaghe')) { s = 'i'; continue; }
    if (!r.includes(' | ')) { if (s === 'i' && !r.includes('|')) s = ''; continue; }
    const [id, nome] = r.split(' | ');
    if (s === 'l') luoghi[nome] = id; else if (s === 'i') idee[nome] = id;
  }
  return { luoghi, idee };
}
const voce = (luogo_id, durata, ora_fissa = null) => ({ luogo_id, testo: null, durata, ora_fissa });
const libera = (testo, durata) => ({ luogo_id: null, testo, durata, ora_fissa: null });
let proposte = 0;
function rispostaClaude(corpo) {
  const sistema = typeof corpo.system === 'string' ? corpo.system : '';
  const testo = corpo.messages[0].content.map((c) => c.text ?? '').join('\n');
  if (sistema.includes('Compilate la scheda')) {
    const k = Object.keys(SCHEDE).find((x) => testo.toLowerCase().includes(x));
    return SCHEDE[k ?? 'xyzzy'];
  }
  const { luoghi, idee } = idsDalPrompt(testo);
  const L = (n) => luoghi[Object.keys(luoghi).find((x) => x.includes(n))];
  if (testo.includes('esattamente cinque domande')) {
    return {
      sintesi: 'Un parco equilibrato tra Buda e Pest, con due terme e un mercato. Manca qualcosa per le sere.',
      gruppi: [{ titolo: 'Buda e il Danubio', luoghi: [L('Bastione'), L('Ponte')] }, { titolo: 'Pest monumentale', luoghi: [L('Parlamento'), L('Basilica'), L('Sinagoga')] }, { titolo: 'Inesistente', luoghi: ['nonce'] }],
      doppioni: [{ luoghi: [L('Széchenyi'), L('Gellért')], nota: 'due terme: col freddo ne basta una, l\'altra resta come piano per la pioggia' }],
      lacune: ['La Sinagoga è chiusa il sabato.', 'Giovedì pomeriggio è prevista pioggia.'],
      idee: Object.values(idee).map((id) => ({ id, lettura: 'Una vista dall\'alto al tramonto: il Bastione o la Cittadella.' })),
      domande: [
        { id: 'ritmo', testo: 'Che ritmo vi piace?', perche: 'decide quante cose mettere ogni giorno', multipla: false, opzioni: [{ id: 'calmo', testo: 'Tranquillo', sotto: 'due cose al giorno' }, { id: 'medio', testo: 'Equilibrato', sotto: null }, { id: 'pieno', testo: 'Pieno', sotto: 'vedere il più possibile' }] },
        { id: 'mattina', testo: 'A che ora uscite la mattina?', perche: 'sposta tutta la giornata', multipla: false, opzioni: [{ id: 'presto', testo: 'Verso le 9', sotto: null }, { id: 'normale', testo: 'Verso le 10', sotto: null }, { id: 'tardi', testo: 'Dopo le 11', sotto: null }] },
        { id: 'terme', testo: 'Quali terme?', perche: 'sono due, simili', multipla: false, opzioni: [{ id: 'szec', testo: 'Széchenyi', sotto: 'all\'aperto' }, { id: 'gell', testo: 'Gellért', sotto: 'liberty' }, { id: 'due', testo: 'Tutte e due', sotto: null }] },
        { id: 'cibo', testo: 'Cosa cercate a tavola?', perche: 'per pranzi e cene vicino alle tappe', multipla: true, opzioni: [{ id: 'trad', testo: 'Cucina ungherese', sotto: null }, { id: 'street', testo: 'Street food', sotto: null }, { id: 'curato', testo: 'Ristorante curato', sotto: null }] },
        { id: 'sere', testo: 'Le sere?', perche: 'per riempire le serate', multipla: true, opzioni: [{ id: 'fiume', testo: 'Il Danubio illuminato', sotto: null }, { id: 'mercatini', testo: 'Mercatini di Natale', sotto: null }, { id: 'riposo', testo: 'Riposo', sotto: null }] },
        { id: 'scarto', testo: 'Domanda senza opzioni', perche: 'non deve comparire', multipla: false, opzioni: [] },
      ],
    };
  }
  if (testo.includes("Costruite l'itinerario")) {
    proposte++;
    const correzione = testo.includes('non rispettava queste regole');
    return {
      inizio: '09:30', limite_piedi: 20,
      giorni: [
        { data: '2026-12-15', titolo: 'Arrivo', tema: 'si arriva la sera: solo una passeggiata', voci: [] },
        { data: '2026-12-16', titolo: 'Il Parlamento e Buda', tema: 'i simboli della città', voci: [voce(L('Parlamento'), 90, '10:00'), voce(L('Ponte'), 30), voce(L('Bastione'), 45)].concat(correzione ? [] : [voce(L('Parlamento'), 60)]) },
        { data: '2026-12-17', titolo: 'Mercato e terme', tema: 'al chiuso quando piove', voci: [voce(L('Mercato'), 60), voce(L('Gellért'), 150), libera('Passeggiata sul lungodanubio', 45)] },
        { data: '2026-12-18', titolo: 'Terme e Natale', tema: 'relax e mercatini', voci: [voce(L('Széchenyi'), 180), libera('Mercatino di Natale in Vörösmarty tér', 60)] },
        { data: '2026-12-19', titolo: 'Pest ebraica e la Basilica', tema: 'storia e cupole', voci: [voce(L('Sinagoga'), 90), voce(L('Basilica'), 60)] },
        { data: '2026-12-20', titolo: 'Partenza', tema: 'colazione e valigie', voci: [] },
      ],
      fuori: [],
      note: ['Le terme di giovedì sono al chiuso, perché è prevista pioggia.', 'Il Parlamento ha un orario fisso: i biglietti sono a orario.'],
    };
  }
  if (testo.includes('La loro richiesta')) {
    return { capito: 'Volete un 16 più leggero.', domanda: null, spiegazione: 'Tolgo il Ponte delle Catene: lo vedete comunque passando dal lungofiume.',
      giorni: [{ data: '2026-12-16', titolo: 'Il Parlamento e Buda', tema: 'i simboli della città', voci: [voce(L('Parlamento'), 90, '10:00'), libera('Caffè al New York', 60)] }] };
  }
  return { errore: 'richiesta non prevista' };
}
function sse(model, testo) {
  const ev = (tipo, dati) => `event: ${tipo}\ndata: ${JSON.stringify(dati)}\n\n`;
  return ev('message_start', { type: 'message_start', message: { id: 'msg_prova', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 3000, output_tokens: 1 } } })
    + ev('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
    + ev('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: testo } })
    + ev('content_block_stop', { type: 'content_block_stop', index: 0 })
    + ev('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 900 } })
    + ev('message_stop', { type: 'message_stop' });
}

const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['Pixel 7'], timezoneId: 'Europe/Rome', locale: 'it-IT' });
await ctx.route('https://api.anthropic.com/**', async (route) => {
  const q = route.request();
  if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  if (q.url().includes('/v1/models')) return json(route, { data: [{ id: 'claude-haiku-5-5', type: 'model' }], has_more: false, first_id: 'a', last_id: 'a' });
  const corpo = JSON.parse(q.postData() || '{}'); inviati.push(q.postData() || '');
  const testo = JSON.stringify(rispostaClaude(corpo));
  if (corpo.stream) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse(corpo.model, testo) });
  return json(route, { id: 'msg_prova', type: 'message', role: 'assistant', model: corpo.model, stop_reason: 'end_turn', stop_sequence: null, content: [{ type: 'text', text: testo }], usage: { input_tokens: 600, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } });
});
await ctx.route('https://places.googleapis.com/**', async (route) => {
  const q = route.request();
  if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  chiamateGoogle.push(q.url());
  if (q.headers()['x-goog-api-key'] !== 'AIzaProvaInventata1234567890abcdefg') return json(route, { error: { status: 'INVALID_ARGUMENT', message: 'API key not valid' } }, 400);
  if (q.url().includes('/media')) return json(route, { name: 'x', photoUri: 'https://lh3.googleusercontent.com/prova/parlamento.jpg' });
  const corpo = JSON.parse(q.postData() || '{}');
  if (q.headers()['x-goog-fieldmask'] === 'places.id') return json(route, { places: [{ id: 'x' }] });
  const k = Object.keys(POSTI).find((x) => corpo.textQuery.toLowerCase().includes(x));
  return json(route, { places: k ? [POSTI[k]] : [] });
});
await ctx.route('https://lh3.googleusercontent.com/**', (route) => route.fulfill({ status: 200, headers: cors, contentType: 'image/jpeg', body: fs.readFileSync('public/cartolina-budapest.jpg') }));
await ctx.route('https://routes.googleapis.com/**', async (route) => {
  const q = route.request();
  if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  chiamateGoogle.push(q.url());
  const c = JSON.parse(q.postData() || '{}');
  const d = km(c.origin.location.latLng, c.destination.location.latLng) * 1.3;
  if (c.travelMode === 'WALK') return json(route, { routes: [{ duration: `${Math.round(d / 4.5 * 3600)}s`, distanceMeters: Math.round(d * 1000) }] });
  return json(route, { routes: [{ duration: `${Math.round(480 + d / 22 * 3600)}s`, distanceMeters: Math.round(d * 1000), legs: [{ steps: [{ travelMode: 'WALK' }, { travelMode: 'TRANSIT', transitDetails: { transitLine: { nameShort: 'M2', color: '#E41F18', textColor: '#FFFFFF' }, stopDetails: { arrivalStop: { name: 'Deák Ferenc tér' } } } }] }] }] });
});
await ctx.route('https://api.open-meteo.com/**', (route) => {
  const time = [], t = [], p = [], c = [];
  for (const d of ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']) for (let h = 0; h < 24; h++) {
    time.push(`${d}T${String(h).padStart(2, '0')}:00`); t.push(-1 + Math.sin(h / 4) * 4);
    const piove = d === '2026-12-17' && h >= 13 && h <= 19; p.push(piove ? 85 : 5); c.push(piove ? 63 : h % 3 ? 3 : 1);
  }
  return json(route, { hourly: { time, temperature_2m: t, precipitation_probability: p, weather_code: c } });
});

const p = await ctx.newPage();
await p.clock.install({ time: new Date('2026-12-14T15:00:00Z') });
const errori = [];
p.on('pageerror', (e) => errori.push('JS ' + e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU|tiles\.openfreemap/.test(m.text())) errori.push('console ' + m.text()); });
p.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('openfreemap')) errori.push(r.status() + ' ' + r.url()); });
const foto = (n, full = true) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: full });
const pausa = (ms = 250) => p.waitForTimeout(ms);
const testo = () => p.textContent('body');

try {
await p.goto(URL, { waitUntil: 'networkidle' });
// viaggio già creato (come alla fine della fetta 1), con dati inventati
await p.evaluate(async () => {
  const db = await new Promise((ok, ko) => { const r = indexedDB.open('viaggio', 3); r.onsuccess = () => ok(r.result); r.onerror = ko; });
  const put = (s, v, k) => new Promise((ok, ko) => { const tx = db.transaction(s, 'readwrite'); k ? tx.objectStore(s).put(v, k) : tx.objectStore(s).put(v); tx.oncomplete = ok; tx.onerror = ko; });
  await put('impostazioni', { tema: 'chiaro', livello: 'bilanciato', tettoMeseDollari: 20, cambio: { ftPerEuro: 390, data: '2026-12-14', fonte: 'prova' }, chiave: 'sk-ant-api03-' + 'x'.repeat(30) + 'VALIDA', chiaveEsito: { esito: 'verificata', quando: '2026-12-14T10:00:00Z' } }, 'principali');
  await put('viaggio', { id: 'v1', destinazione: 'budapest', dal: '2026-12-15', al: '2026-12-20', persone: 2, alloggio: { nome: 'Appartamento Esempio', indirizzo: 'Via Inventata 12, Budapest VII', lat: 47.4979, lng: 19.0622 }, trasferimento: { andata: 'bus100e', ritorno: 'taxi' }, stato: 'pronto', creato: '2026-12-14' }, 'corrente');
  const volo = (id, titolo, n, da, a, dd, od, fd, oa, fa) => ({ id, tipo: 'volo', titolo, compagnia: 'Esempio Air', numero: n, partenza: { luogo: da, codice: da === 'Bari' ? 'BRI' : 'BUD', data: dd, ora: od, fuso: fd }, arrivo: { luogo: a, codice: a === 'Bari' ? 'BRI' : 'BUD', data: dd, ora: oa, fuso: fa }, alloggio: null, ospiti: 2, codice: 'K7QX2M', prezzo: null, incerto: [], fonte: 'testo', confermata: true });
  await put('prenotazioni', volo('p1', 'Volo Bari › Budapest', 'VG 1001', 'Bari', 'Budapest', '2026-12-15', '18:40', 'Europe/Rome', '20:20', 'Europe/Budapest'));
  await put('prenotazioni', volo('p2', 'Volo Budapest › Bari', 'VG 1002', 'Budapest', 'Bari', '2026-12-20', '16:00', 'Europe/Budapest', '17:40', 'Europe/Rome'));
});
await p.reload({ waitUntil: 'networkidle' });

// ---- 1. Raccogli ----
await p.click('.schede >> text=Prepara'); await pausa(500);
ok('Prepara parte da Raccogli', p.url().endsWith('#/prepara/raccogli'));
ok('quattro tappe visibili', (await p.locator('nav.tappe a').count()) === 4);
await p.fill('#idea', 'Una vista sulla città di sera'); await p.click('button:has-text("Aggiungi") >> nth=1'); await pausa(300);
ok('idea vaga salvata', (await testo()).includes('Una vista sulla città di sera'));
// senza chiave Google: nome (posizione stimata dal Consulente) e link di Maps (posizione esatta)
await p.fill('#cercaluogo', 'Bastione dei Pescatori'); await p.click('button:has-text("Aggiungi") >> nth=0');
await p.waitForSelector('text=posizione stimata, da verificare');
ok('luogo da nome: posizione stimata e detta', (await testo()).includes('Bastione dei Pescatori'));
await p.fill('#cercaluogo', 'https://www.google.com/maps/place/Ponte+delle+Catene/@47.4989,19.0436,17z/data=!3d47.4989!4d19.0436'); await p.click('button:has-text("Aggiungi") >> nth=0');
await p.waitForSelector('text=posizione dal link di Google Maps');
ok('luogo da link di Maps', (await testo()).includes('Ponte delle Catene'));
await p.fill('#cercaluogo', 'Xyzzy'); await p.click('button:has-text("Aggiungi") >> nth=0'); await pausa(500);
ok('luogo sconosciuto: lo dice invece di inventare', (await testo()).includes('Non sono sicuro di quale sia'));
await p.fill('#cercaluogo', 'https://maps.app.goo.gl/abc'); await p.click('button:has-text("Aggiungi") >> nth=0'); await pausa(200);
ok('link breve spiegato', (await testo()).includes('link breve'));
await foto('A-raccogli-senza-google');

// chiave Google nelle impostazioni
await p.goto(URL + '#/impostazioni'); await pausa(300);
await p.fill('#chiaveg', 'AIzaSbagliataInventata000000000000000'); await p.click('button:has-text("Salva e verifica") >> nth=0'); await pausa(500);
ok('chiave Google sbagliata non salvata', (await testo()).includes("Non l'ho salvata"));
errori.splice(0); // i 400 della chiave sbagliata sono voluti
await p.fill('#chiaveg', 'AIzaProvaInventata1234567890abcdefg'); await p.click('button:has-text("Salva e verifica") >> nth=0');
await p.waitForSelector('text=Luoghi e percorsi funzionano.');
ok('chiave Google verificata', true);
await p.goto(URL + '#/prepara/raccogli'); await pausa(400);
for (const n of ['Parlamento', 'Basilica', 'Széchenyi', 'Gellért', 'Sinagoga', 'Mercato']) {
  await p.fill('#cercaluogo', n); await p.click('button:has-text("Cerca")');
  await p.waitForSelector('.trovato button:has-text("Aggiungi")');
  await p.click('.trovato button:has-text("Aggiungi")');
  await p.waitForSelector(`.luogo .t1:has-text("${n}")`);
}
ok('otto luoghi nel parco', (await testo()).includes('Il parco · 8'));
ok('luoghi da Google verificati e con data', (await p.locator('text=verificato su Google, 2026-12-14').count()) === 6);
ok('foto scaricata e tenuta sul telefono', (await p.locator('img.mini').count()) === 1);
await p.fill('#cercaluogo', 'Parlamento'); await p.click('button:has-text("Cerca")'); await p.waitForSelector('.trovato button'); await p.click('.trovato button:has-text("Aggiungi")'); await pausa(300);
ok('doppione rifiutato', (await testo()).includes('è già nel parco'));
await p.click('.luogo button.testa:has-text("Parlamento")'); await pausa(200);
ok('scheda aperta con orari e nota', (await testo()).includes('Visita guidata') && (await testo()).includes('lun 8-18'));
await p.waitForTimeout(1500);
await foto('A-raccogli');

// ---- 2. Chiarisci ----
await p.click('text=Avanti: Chiarisci'); await pausa(300);
ok('meteo nella striscia', (await testo()).includes('Open-Meteo'));
await p.click('button:has-text("Leggi il parco")');
await p.waitForSelector('text=Un parco equilibrato');
const lettura = inviati.at(-1);
ok('al Consulente: niente indirizzo dell\'alloggio, chiavi né codici', !lettura.includes('Via Inventata') && !lettura.includes('AIza') && !lettura.includes('K7QX2M') && !/sk-ant-api03-x{10}/.test(lettura.replace(/"x-api-key"|authorization/gi, '')));
ok('al Consulente: vincoli dei giorni d\'arrivo e partenza', lettura.includes('arrivo in alloggio verso le 21:40') && lettura.includes("lasciate l'alloggio alle 13:25"));
ok('al Consulente: orari e meteo', lettura.includes('sab chiuso') && lettura.includes('pioggia probabile 13-20'));
ok('doppioni e lacune', (await testo()).includes('due terme') && (await testo()).includes('chiusa il sabato'));
ok('gruppo con id inesistente scartato', !(await testo()).includes('Inesistente'));
ok('cinque domande (quella senza opzioni scartata)', (await testo()).includes('Rispondi a 5 domande'));
await foto('A-chiarisci');
await p.click('text=Rispondi a 5 domande'); await pausa(300);
ok('domanda con il perché', (await testo()).includes('Perché lo chiedo'));
const avanti = () => p.click('.fondo a.btn.pri');
ok('avanti bloccato senza risposta', (await p.locator('.fondo a.btn.pri.spento').count()) === 1);
await p.click('button.opz:has-text("Equilibrato")'); await pausa(200); await foto('A-domanda'); await avanti(); await pausa(200);
await p.click('button.opz:has-text("Decidete voi")'); await pausa(150); await avanti(); await pausa(200);
await p.click('button.opz:has-text("Széchenyi")'); await pausa(150); await p.fill('#commento', 'ma se piove va bene anche Gellért'); await p.locator('#commento').blur(); await pausa(150); await avanti(); await pausa(200);
await p.click('button.opz:has-text("Cucina ungherese")'); await pausa(150); await p.click('button.opz:has-text("Street food")'); await pausa(150);
ok('scelta multipla', (await p.locator('button.opz[aria-checked=true]').count()) === 2);
await avanti(); await pausa(200);
await p.click('button.opz:has-text("Il Danubio illuminato")'); await pausa(150); await avanti(); await pausa(300);
ok('ecco cosa ho capito', (await testo()).includes('Ecco cosa ho capito') && (await testo()).includes('Cucina ungherese, Street food') && (await testo()).includes('decidete voi') && (await testo()).includes('ma se piove'));
await foto('A-capito');

// ---- 3. Proponi ----
await p.click('button:has-text("Prepara la proposta")');
await p.waitForSelector('.cover', { timeout: 15000 }); await pausa(300);
ok('regole fisse: proposta sbagliata richiesta di nuovo', proposte === 2, `proposte ${proposte}`);
ok('sei copertine', (await p.locator('.cover').count()) === 6);
ok('note del Consulente', (await testo()).includes('al chiuso, perché è prevista pioggia'));
ok('il sabato la Sinagoga chiusa è segnalata', (await testo()).includes('da sistemare'));
await p.waitForTimeout(800);
await foto('A-proposta');
await p.click('button:has-text("Usa questo piano")'); await pausa(500);
ok('piano salvato, si passa a Rivedi', p.url().endsWith('#/prepara/rivedi') && (await testo()).includes('0 giorni su 6 confermati'));

// ---- 4. Rivedi ----
await p.click('a.cover >> nth=1'); await pausa(800);
await p.waitForSelector('text=Google', { timeout: 8000 });
ok('giorno: parte e torna in alloggio', (await testo()).includes('Partenza dall\'alloggio') && (await testo()).includes('Rientro in alloggio'));
ok('orario fisso rispettato', (await p.locator('.rp.voce:has-text("Parlamento") .ora').textContent()) === '10:00');
ok('percorsi veri di Google con la linea', (await p.locator('.linea-tag:has-text("M2")').count()) > 0 || (await testo()).includes('min a piedi'));
ok('pranzo e cena inseriti dal codice', (await testo()).includes('Pranzo') && (await testo()).includes('Cena'));
await p.waitForTimeout(1500);
await foto('A-giorno');
const oraBast = await p.locator('.rp.voce:has-text("Bastione") .ora').textContent();
await p.click('.rp.voce:has-text("Ponte delle Catene") button.corpo'); await pausa(200);
await p.click('.azioni button:has-text("+30 min")'); await pausa(300);
ok('prima mostra cosa cambia', (await testo()).includes('Cosa cambia') && (await p.locator('.cambia .cr:has-text("Bastione")').count()) === 1);
await foto('A-cosa-cambia');
await p.click('button:has-text("Lascia com\'era")'); await pausa(200);
ok('annullare non cambia nulla', (await p.locator('.rp.voce:has-text("Bastione") .ora').textContent()) === oraBast);
await p.click('.rp.voce:has-text("Ponte delle Catene") button.corpo'); await pausa(200);
await p.click('.azioni button:has-text("+30 min")'); await pausa(200);
await p.click('.cambia button:has-text("Conferma")'); await pausa(400);
ok('dopo la conferma gli orari cambiano', (await p.locator('.rp.voce:has-text("Bastione") .ora').textContent()) !== oraBast);
// spostare a un altro giorno
await p.click('.rp.voce:has-text("Bastione") button.corpo'); await pausa(200);
await p.click('.azioni button:has-text("Sposta a un altro giorno")'); await pausa(200);
await p.click('.azioni button:has-text("ven 18")'); await pausa(300);
ok('spostare mostra tolto e aggiunto', (await p.locator('.cambia .via').count()) >= 1 && (await p.locator('.cambia .add').count()) >= 1);
await p.click('.cambia button:has-text("Conferma")'); await pausa(400);
ok('il Bastione non è più il 16', (await p.locator('.rp.voce:has-text("Bastione")').count()) === 0);
// voce libera
await p.click('button:has-text("+ Aggiungi")'); await pausa(200);
await p.fill('input[aria-label="Cosa"]', 'Caffè al New York'); await p.click('.azioni button.pic:has-text("Aggiungi")'); await pausa(300);
await p.click('.cambia button:has-text("Conferma")'); await pausa(400);
ok('voce libera nel giorno', (await p.locator('.rp.voce:has-text("Caffè al New York")').count()) === 1);
// il Consulente a parole
await p.fill('#richiesta', 'oggi più leggero'); await p.click('button:has-text("Chiedi")');
await p.waitForSelector('text=Volete un 16 più leggero.');
ok('la richiesta a parole passa da cosa cambia', (await p.locator('.cambia .via:has-text("tolto")').count()) >= 1);
await p.click('.cambia button:has-text("Conferma")'); await pausa(400);
ok('Ponte tolto su richiesta', (await p.locator('.rp.voce:has-text("Ponte delle Catene")').count()) === 0);
await p.click('button:has-text("Conferma questo giorno")'); await pausa(300);
ok('giorno confermato', (await testo()).includes('Giorno confermato ✓'));
// sabato: chiusura segnalata sulla voce
await p.click('.giorni-nav a:has-text("sab 19")'); await pausa(600);
ok('voce chiusa segnalata nel giorno', (await testo()).includes('Grande Sinagoga è chiuso di sabato'));
// giorno di pioggia
await p.click('.giorni-nav a:has-text("mar 15")'); await pausa(600);
ok("giorno d'arrivo: si parte dall'arrivo in alloggio", (await testo()).includes("Dopo l'arrivo in alloggio") && (await testo()).includes('21:40'));
await p.click('.giorni-nav a:has-text("gio 17")'); await pausa(600);
// mappa intera
await p.click('.mappa-link'); await pausa(1500);
ok('mappa a tutto schermo con segnaposti', (await p.locator('.mfull .mk').count()) >= 3);
await foto('A-mappa', false);
await p.click('a[aria-label="Chiudi la mappa"]'); await pausa(300);
ok('mappa chiusa', (await p.locator('.mfull').count()) === 0);
// storico
const storico = await p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('viaggio'); r.onsuccess = () => { const q = r.result.transaction('modifiche').objectStore('modifiche').getAll(); q.onsuccess = () => ok(q.result.map((x) => x.testo)); }; }));
ok('ogni modifica nello storico', storico.length === 6, storico.join(' | '));

// notte, ricarica
await p.goto(URL + '#/impostazioni'); await p.click('text=Notte'); await pausa(200);
await p.goto(URL + '#/prepara/rivedi'); await p.reload({ waitUntil: 'networkidle' }); await pausa(800);
ok('dopo ricarica il piano resta', (await testo()).includes('1 giorni su 6 confermati') || (await testo()).includes('1 giorno su 6'));
await foto('B-rivedi');
await p.goto(URL + '#/prepara/giorno/2026-12-16'); await pausa(1500); await foto('B-giorno');
await p.goto(URL + '#/prepara/raccogli'); await pausa(1200); await foto('B-raccogli');
await p.goto(URL + '#/prepara/chiarisci'); await pausa(400); await foto('B-chiarisci');
ok('nessuna chiave mandata a Claude', inviati.every((x) => !x.includes('AIza')));
ok('chiamate a Google sotto controllo', chiamateGoogle.length < 80, `${chiamateGoogle.length}`);
} catch (e) { esiti.push({ nome: 'INTERROTTO: ' + e.message.split('\n')[0], ok: false }); await foto('ERRORE'); }
console.log(esiti.map((e) => `${e.ok ? '✓' : '✗'} ${e.nome}${e.info ? ' (' + e.info + ')' : ''}`).join('\n'));
console.log('errori:', JSON.stringify(errori));
await b.close(); srv.close();
process.exit(esiti.every((e) => e.ok) && errori.length === 0 ? 0 : 1);
