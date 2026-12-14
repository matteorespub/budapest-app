// Genera i documenti di prova (TUTTI INVENTATI) per provare la lettura delle prenotazioni:
//   carta-imbarco-1.png, carta-imbarco-2.png  due carte d'imbarco Ryanair, stesso volo Bari › Budapest del 15/12/2026
//   conferma-alloggio.pdf                     conferma di un appartamento (via vera, numero inventato, nessun link)
//   mail-treno.png                            screenshot di una mail di conferma di un treno regionale per Bari
// Uso, dalla cartella app/:  node e2e/documenti/genera.mjs
// Le forme imitano i documenti veri (larga la carta d'imbarco, alta la mail): Claude simulato le distingue così.
import { createRequire } from 'module';
import path from 'path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const QUI = path.dirname(new URL(import.meta.url).pathname);

// finto codice a barre 2D, deterministico
function codice2d(seme, n = 25) {
  let x = seme, out = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    x = (x * 1103515245 + 12345) % 2147483648;
    const bordo = (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const pieno = bordo ? (r % 6 === 0 || c % 6 === 0 || (r % 6 >= 2 && r % 6 <= 4 && c % 6 >= 2 && c % 6 <= 4) || (c >= n - 7 && ((c - (n - 7)) % 6 === 0 || ((c - (n - 7)) % 6 >= 2 && (c - (n - 7)) % 6 <= 4 && r % 6 >= 2 && r % 6 <= 4))) || (r >= n - 7 && ((r - (n - 7)) % 6 === 0 || ((r - (n - 7)) % 6 >= 2 && (r - (n - 7)) % 6 <= 4 && c % 6 >= 2 && c % 6 <= 4)))) : (x >> 16) % 2 === 0;
    if (pieno) out += `<rect x="${c}" y="${r}" width="1" height="1"/>`;
  }
  return `<svg viewBox="0 0 ${n} ${n}" width="150" height="150" shape-rendering="crispEdges">${out}</svg>`;
}

const carta = (p) => `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font-family:Arial,Helvetica,sans-serif;background:#e9edf3}
.bp{width:960px;height:400px;margin:0;background:#fff;display:flex;border-radius:0;overflow:hidden}
.main{flex:1;padding:22px 28px;position:relative}
.stub{width:250px;border-left:2px dashed #b9c3d3;padding:22px 20px;background:#f7f9fc}
.top{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #073590;padding-bottom:10px}
.logo{font-weight:900;font-size:30px;color:#073590;letter-spacing:.5px}.logo i{color:#f1c933;font-style:normal}
.tit{font-size:13px;font-weight:700;color:#073590;text-transform:uppercase;letter-spacing:1px}
.l{font-size:10px;color:#5b6b85;text-transform:uppercase;letter-spacing:.6px;margin-bottom:2px}
.v{font-size:17px;font-weight:700;color:#0a1a3a}.big{font-size:34px;font-weight:800;color:#073590}
.row{display:flex;gap:26px;margin-top:14px}.row>div{min-width:90px}
.rotta{display:flex;align-items:center;gap:18px;margin-top:14px}.freccia{font-size:28px;color:#f1c933}
.gate{background:#073590;color:#fff;border-radius:8px;padding:8px 12px;display:inline-block;margin-top:12px;font-size:13px}
.gate b{color:#f1c933}
.prio{position:absolute;right:28px;top:84px;background:#f1c933;color:#073590;font-weight:800;padding:4px 10px;border-radius:4px;font-size:12px}
.piede{position:absolute;bottom:10px;left:28px;font-size:9px;color:#9aa6b8}
</style></head><body><div class="bp">
<div class="main">
 <div class="top"><div class="logo">RYANAIR<i>✦</i></div><div class="tit">Carta d'imbarco · Boarding pass</div></div>
 <div class="prio">${p.prio}</div>
 <div class="row"><div><div class="l">Passeggero / Passenger</div><div class="v">${p.nome}</div></div><div><div class="l">Codice prenotazione</div><div class="v">${p.pnr}</div></div></div>
 <div class="rotta"><div><div class="l">Da / From</div><div class="big">BRI</div><div class="v" style="font-size:13px">Bari</div></div><div class="freccia">✈</div><div><div class="l">A / To</div><div class="big">BUD</div><div class="v" style="font-size:13px">Budapest</div></div>
  <div style="margin-left:24px"><div class="l">Volo / Flight</div><div class="v">FR 4517</div></div><div><div class="l">Data / Date</div><div class="v">15 dic 2026</div></div><div><div class="l">Partenza / Departs</div><div class="v">18:40</div></div></div>
 <div class="row"><div><div class="l">Posto / Seat</div><div class="v">${p.posto}</div></div><div><div class="l">Sequenza / Seq</div><div class="v">${p.seq}</div></div><div><div class="l">Bagaglio</div><div class="v" style="font-size:14px">1 piccola borsa</div></div><div><div class="l">Zona</div><div class="v">${p.zona}</div></div></div>
 <div class="gate">Il gate chiude alle <b>18:10</b> · Gate closes 30 min before departure</div>
 <div class="piede">Documento di prova per l'app Viaggio · nomi e codici inventati</div>
</div>
<div class="stub"><div class="l">Passeggero</div><div class="v" style="font-size:14px">${p.nome}</div>
 <div class="row" style="gap:14px"><div><div class="l">Volo</div><div class="v" style="font-size:14px">FR 4517</div></div><div><div class="l">Posto</div><div class="v" style="font-size:14px">${p.posto}</div></div></div>
 <div class="row" style="gap:14px;margin-top:8px"><div><div class="l">BRI › BUD</div><div class="v" style="font-size:14px">15/12 18:40</div></div></div>
 <div style="margin-top:14px">${codice2d(p.seme)}</div></div>
</div></body></html>`;

const alloggio = `<!doctype html><html><head><meta charset="utf-8"><style>
body{font-family:Georgia,serif;color:#222;margin:48px 56px;font-size:13px;line-height:1.5}
h1{font-family:Arial,sans-serif;font-size:22px;margin:0 0 4px}h2{font-family:Arial,sans-serif;font-size:14px;margin:26px 0 6px;color:#7a2f1d;text-transform:uppercase;letter-spacing:1px}
.int{border-bottom:2px solid #7a2f1d;padding-bottom:12px;display:flex;justify-content:space-between}
table{border-collapse:collapse;width:100%}td{padding:6px 8px;border-bottom:1px solid #ddd;vertical-align:top}td:first-child{color:#666;width:38%}
.tot{font-size:16px;font-weight:bold}.small{font-size:10px;color:#888;margin-top:40px}
</style></head><body>
<div class="int"><div><h1>Klauzál Corner Apartman</h1><div>Appartamento in centro · Budapest VII. kerület</div></div><div style="text-align:right">Conferma di prenotazione<br>Emessa il 2 novembre 2026</div></div>
<h2>La vostra prenotazione</h2>
<table>
<tr><td>Numero di prenotazione</td><td><b>KCA-48213</b></td></tr>
<tr><td>Ospite principale</td><td>Marta R.</td></tr>
<tr><td>Ospiti</td><td>2 adulti</td></tr>
<tr><td>Arrivo (check-in)</td><td>martedì 15 dicembre 2026, dalle 15:00 alle 22:00</td></tr>
<tr><td>Partenza (check-out)</td><td>domenica 20 dicembre 2026, entro le 10:00</td></tr>
<tr><td>Notti</td><td>5</td></tr>
<tr><td>Indirizzo</td><td>Dob utca 61, 1. emelet 4, 1074 Budapest, Ungheria</td></tr>
<tr><td>Ingresso</td><td>Cassetta con codice accanto al portone; il codice arriva per messaggio il giorno dell'arrivo.</td></tr>
</table>
<h2>Prezzo</h2>
<table><tr><td>5 notti × 76,00 €</td><td>380,00 €</td></tr><tr><td>Pulizie finali</td><td>25,00 €</td></tr><tr><td>Tassa di soggiorno (4%)</td><td>15,20 €</td></tr><tr><td class="tot">Totale pagato</td><td class="tot">420,20 €</td></tr></table>
<h2>Da sapere</h2>
<p>L'appartamento è al primo piano senza ascensore. Arrivo dopo le 22:00 solo su accordo con l'host (Eszter). Wi-Fi e riscaldamento inclusi. Fermata più vicina: tram 4-6 Király utca, metro M2 Blaha Lujza tér.</p>
<p class="small">Documento di prova per l'app Viaggio · struttura, nomi e codici inventati · via vera, numero civico inventato.</p>
</body></html>`;

const treno = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font-family:Roboto,Arial,sans-serif;background:#fff;color:#202124;width:412px}
.bar{height:56px;display:flex;align-items:center;gap:16px;padding:0 16px;border-bottom:1px solid #eee;font-size:20px}
.ogg{font-size:20px;padding:16px 16px 4px}.da{display:flex;gap:10px;align-items:center;padding:8px 16px 14px;font-size:13px;color:#5f6368}
.av{width:36px;height:36px;border-radius:50%;background:#c4161c;color:#fff;display:grid;place-items:center;font-weight:700}
.mail{margin:0 12px;border:1px solid #e3e3e3;border-radius:8px;overflow:hidden}
.head{background:#c4161c;color:#fff;padding:14px 16px;font-weight:700;font-size:18px}
.sez{padding:12px 16px;border-bottom:1px solid #eee;font-size:14px}.l{color:#777;font-size:11px;text-transform:uppercase}
.tratta{display:flex;justify-content:space-between;align-items:center;font-size:15px}.ora{font-size:22px;font-weight:700}
.pnr{font-size:20px;font-weight:700;letter-spacing:2px}.piede{font-size:10px;color:#999;padding:12px 16px}
</style></head><body>
<div class="bar">←<span style="flex:1"></span>🗑 ✉ ⋮</div>
<div class="ogg">Conferma acquisto biglietto</div>
<div class="da"><div class="av">T</div><div><b style="color:#202124">Trenitalia</b> &lt;noreply@trenitalia.example&gt;<br>a me · 28 nov</div></div>
<div class="mail">
 <div class="head">Il tuo viaggio è confermato</div>
 <div class="sez">Gentile cliente, grazie per aver acquistato con noi. Ecco il riepilogo del biglietto.</div>
 <div class="sez"><div class="l">Codice biglietto (PNR)</div><div class="pnr">QZ4T7P</div></div>
 <div class="sez"><div class="l">Andata · martedì 15/12/2026</div>
  <div class="tratta"><div><div class="ora">14:10</div>Gioia del Colle</div><div>→</div><div style="text-align:right"><div class="ora">14:52</div>Bari Centrale</div></div>
  <div style="margin-top:6px;color:#555">Regionale 12671 · 2ª classe · durata 42 min</div></div>
 <div class="sez"><div class="l">Passeggeri</div>2 adulti</div>
 <div class="sez"><div class="l">Totale pagato</div><b>9,80 €</b> (2 × 4,90 €)</div>
 <div class="sez">Il biglietto regionale va convalidato prima della partenza se cartaceo. Con il biglietto digitale basta mostrare il PNR al capotreno.</div>
 <div class="piede">Documento di prova per l'app Viaggio · codici inventati</div>
</div><div style="height:24px"></div></body></html>`;

const b = await chromium.launch();
const pag = await b.newPage({ viewport: { width: 960, height: 400 }, deviceScaleFactor: 1.5 });
for (const [i, p] of [
  { nome: 'MS MARTA ROSSINI', pnr: 'K7QX2M', posto: '17C', seq: '084', zona: '3', prio: 'NON PRIORITY', seme: 11 },
  { nome: 'MR DAVIDE ROSSINI', pnr: 'K7QX2M', posto: '17D', seq: '085', zona: '3', prio: 'NON PRIORITY', seme: 29 },
].entries()) {
  await pag.setContent(carta(p)); await pag.screenshot({ path: path.join(QUI, `carta-imbarco-${i + 1}.png`) });
}
await pag.setViewportSize({ width: 412, height: 860 });
await pag.setContent(treno); await pag.screenshot({ path: path.join(QUI, 'mail-treno.png'), fullPage: true });
await pag.setContent(alloggio); await pag.pdf({ path: path.join(QUI, 'conferma-alloggio.pdf'), format: 'A4' });
await b.close();
console.log('documenti generati in', QUI);
