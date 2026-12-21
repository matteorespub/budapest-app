// Costruire dist e completa-prova; passare il percorso completo come argomento.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const dist = resolve(process.argv[2] ?? 'dist-prova');
const mime = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const r = u.pathname.startsWith('/prova-completa/') ? dist : null;
  if (!r) return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Pagina di prova per l’archivio originale</title>');
  const file = resolve(r, u.pathname.slice('/prova-completa/'.length) || 'index.html');
  if (!file.startsWith(r + sep)) return res.writeHead(404).end();
  try { res.writeHead(200, { 'cache-control': 'no-store', 'content-type': mime[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file)); }
  catch { res.destroy(); }
}).listen(0);
await new Promise((ok) => srv.on('listening', ok));
const url = `http://localhost:${srv.address().port}`;
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

try {
  for (const dispositivo of ['Pixel 7', 'iPhone 13']) {
    const ctx = await b.newContext({ ...devices[dispositivo], locale: 'it-IT', timezoneId: 'Europe/Budapest', serviceWorkers: 'block' });
    const errori = [];
    let discovery = 0, dialoghi = 0, dettagli = 0;
    await ctx.route('https://api.anthropic.com/**',async r=>{
      const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,OPTIONS'};
      if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
      const body=r.request().postDataJSON(); const msg=body.messages.at(-1).content[0].text;
      assert.match(msg,/Ragioniamo sulle alternative/);
      assert.match(msg,/Bistrot candidato E2E/);
      assert.match(msg,/Piatti ungheresi con una piccola terrazza/);
      assert.doesNotMatch(msg,/47\.501|19\.051|test-key-mock/);
      dialoghi++;
      if(dialoghi===2) assert.ok(body.messages.some(m=>m.role==='user'&&m.content==='Quale posto ha una terrazza?'));
      const testo=dialoghi===1?'Il bistrot ha una terrazza indicata nella scheda. Per l’altra opzione non ho questo dato.':'Il tempo a piedi è una stima. Il bistrot resta compatibile con il piano.';
      await r.fulfill({headers:cors,json:{id:'msg_alternativa',type:'message',role:'assistant',model:body.model,stop_reason:'end_turn',stop_sequence:null,
        usage:{input_tokens:100,output_tokens:30},content:[{type:'text',text:JSON.stringify({tipo:'risposta',testo,operazioni:[],fonti:[],opzioni:[],esempi:[],criterio:null,ricerca:null,scelta:null})}]}});
    });
    await ctx.route('https://api.open-meteo.com/**', r => r.fulfill({ json:{}, headers:{'access-control-allow-origin':'*'} }));
    await ctx.route('https://routes.googleapis.com/**', r => r.fulfill({ json:{routes:[]}, headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'} }));
    await ctx.route('https://places.googleapis.com/**', async r => {
      const cors = {'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,OPTIONS'};
      if (r.request().method() === 'OPTIONS') return r.fulfill({status:204,headers:cors});
      if(r.request().method()==='GET') {
        dettagli++;
        return r.fulfill({headers:cors,json:{editorialSummary:{text:'Piatti ungheresi con una piccola terrazza'},outdoorSeating:true,websiteUri:'https://example.test/menu',priceRange:{startPrice:{units:'5900',currencyCode:'HUF'}}}});
      }
      discovery++;
      const req = r.request().postDataJSON();
      const ristorante=req.includedTypes.includes('restaurant');
      assert.deepEqual(req.locationRestriction.circle.center, { latitude:47.5, longitude:19.05 });
      const elementi=ristorante ? [['replica','The Magic Restaurant'],['vist','Vörösmarty Square'],['prev','Ristorante di domani'],['closed','Locale chiuso'],['new','Bistrot candidato E2E']]
        : [['dog','Kutyafuttató Almássy tér'],['square','Blaha Lujza tér'],['parco','Giardino d’arte candidato E2E']];
      const places=elementi
        .map(([id,text])=>({ id,displayName:{text},location:{latitude:47.501,longitude:19.051},types:ristorante?['restaurant']:id==='dog'?['park','dog_park']:id==='square'?['plaza']:['garden'],
          primaryTypeDisplayName:{text:ristorante?'Bistrot':id==='dog'?'Area cani':id==='square'?'Piazza':'Giardino'},
          formattedAddress:'Via di prova 1, Budapest',
          businessStatus:id==='closed'?'CLOSED_TEMPORARILY':'OPERATIONAL',regularOpeningHours:{periods:[{open:{day:4,hour:15},close:{day:4,hour:23}}]} }));
      await r.fulfill({headers:cors,json:{places}});
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => errori.push(e.message));
    await page.clock.setFixedTime(new Date('2026-12-17T15:02:00Z'));
    await page.goto(url + '/prova-completa/');
    await page.getByRole('link', {name:'Copia il viaggio dall’app installata'}).waitFor();
    await page.evaluate(async () => {
      const db = await new Promise((ok,no)=>{const r=indexedDB.open('viaggio-prova-completa');r.onsuccess=()=>ok(r.result);r.onerror=no});
      const tx = db.transaction(['viaggio','impostazioni','piano','luoghi'],'readwrite');
      tx.objectStore('viaggio').put({id:'demo',destinazione:'budapest',dal:'2026-12-16',al:'2026-12-18',persone:2,stato:'pronto',creato:'2026-12-16',alloggio:{nome:'Alloggio test',lat:47.501,lng:19.051}},'corrente');
      tx.objectStore('impostazioni').put({chiaveGoogle:'test-key-mock',chiave:'test-Claude-solo-mock',livello:'bilanciato',claudeSimulato:false},'principali');
      tx.objectStore('piano').put({giorni:[
        {data:'2026-12-16',titolo:'Ieri',voci:[],cambiSulPosto:[{ora:620,fatto:'Passeggiata a Vörösmarty tér'}]},
        {data:'2026-12-17',titolo:'Oggi',voci:[{id:'m',luogoId:'magic',durata:60,pasto:'cena',bloccata:1080},{id:'l',luogoId:'lab',durata:30,bloccata:1170}]},
        {data:'2026-12-18',titolo:'Domani',voci:[{id:'p',luogoId:'pianificato',durata:60}]},
      ],criteri:{inizio:1020,limitePiedi:20,pranzo:false,cena:true},confermati:['2026-12-17','2026-12-18'],note:[],aggiornato:'base'},'corrente');
      for (const [id,nome] of [['magic','The Magic Budapest'],['lab','Labirinto prenotato'],['pianificato','Ristorante di domani']])
        tx.objectStore('luoghi').put({id,nome,lat:47.501,lng:19.051,tipo:id==='lab'?'museo':'locale',durata:60,stato:'parco',fonte:'mano',orari:null,allAperto:false,prenotare:false,verificato:true,aggiunto:''});
      await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onerror=no});db.close();
    });
    const snapshot = () => page.evaluate(async () => {
      const d = await new Promise(ok=>{const r=indexedDB.open('viaggio-prova-completa');r.onsuccess=()=>ok(r.result)});
      const leggi = (t,k) => new Promise(ok=>{d.transaction(t).objectStore(t).get(k).onsuccess=e=>ok(e.target.result)});
      const p=await leggi('piano','corrente'); const l=await leggi('luoghi','g-new'); d.close();return { p,l };
    });
    const prima=await snapshot();
    await page.goto(url + '/prova-completa/#/prepara/giorno/2026-12-17'); await page.reload();
    await page.getByRole('button',{name:'Modifica con l’IA'}).click();
    await page.getByRole('textbox',{name:'Rispondete o chiedete altro'}).fill('Alternative a The Magic? Vörösmarty lo abbiamo già visto.');
    await page.getByRole('dialog').getByRole('button',{name:'Invia'}).click();
    await page.getByRole('heading',{name:'Alternative a The Magic Budapest'}).waitFor();
    assert.equal(await page.getByRole('radio',{name:'Mangiare',exact:true}).isChecked(),true);
    await page.getByRole('radio',{name:'Fare una passeggiata',exact:true}).check();
    assert.equal(await page.getByRole('radio',{name:'Mangiare',exact:true}).isChecked(),false);
    await page.getByText(/Selezionato: Fare una passeggiata/).waitFor();
    await page.getByRole('button',{name:'Cerca alternative compatibili'}).click();
    const provaPasseggiata=page.getByRole('region',{name:'Alternative compatibili'});
    await provaPasseggiata.getByText('Giardino d’arte candidato E2E',{exact:true}).waitFor();
    for(const rumore of ['Kutyafuttató','Blaha Lujza']) assert.ok(!(await provaPasseggiata.innerText()).includes(rumore));
    await page.getByRole('textbox',{name:'Continuiamo a ragionare'}).fill('Cerchiamo dove mangiare entro 20 minuti');
    await page.getByRole('dialog').getByRole('button',{name:'Invia'}).click();
    const risultati=page.getByRole('region',{name:'Alternative compatibili'});
    await risultati.getByText('Bistrot candidato E2E',{exact:true}).waitFor();
    for (const escluso of ['Vörösmarty','The Magic','Ristorante di domani','Locale chiuso']) assert.ok(!(await risultati.innerText()).includes(escluso));
    assert.deepEqual(await snapshot(),prima);
    assert.equal(dettagli,0);
    await risultati.getByRole('button',{name:'Dettagli'}).click();
    await risultati.getByText('Piatti ungheresi con una piccola terrazza',{exact:false}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth+1),true);
    if(process.env.ALT_SCREENSHOT && dispositivo==='Pixel 7') await page.screenshot({path:process.env.ALT_SCREENSHOT});
    assert.equal(dettagli,1);
    await risultati.getByRole('link',{name:'Apri il menù'}).waitFor();
    await page.getByRole('textbox',{name:'Continuiamo a ragionare'}).fill('Quale posto ha una terrazza?');
    await page.getByRole('dialog').getByRole('button',{name:'Invia'}).click();
    await page.getByText('Il bistrot ha una terrazza indicata nella scheda.',{exact:false}).waitFor();
    await page.getByRole('textbox',{name:'Continuiamo a ragionare'}).fill('E quanto ci mettiamo a piedi?');
    await page.getByRole('dialog').getByRole('button',{name:'Invia'}).click();
    await page.getByText('Il tempo a piedi è una stima.',{exact:false}).waitFor();
    assert.equal(dialoghi,2);
    assert.deepEqual(await snapshot(),prima);
    await risultati.getByRole('button',{name:'Vedi cosa cambia'}).click();
    const diff=page.getByRole('dialog',{name:'Cosa cambia'});
    await diff.getByText(/Bistrot candidato E2E/).waitFor();
    assert.deepEqual(await snapshot(),prima);
    await diff.getByRole('button',{name:'Conferma',exact:true}).click();
    await page.getByRole('link',{name:'Indicazioni per Bistrot candidato E2E'}).waitFor();
    const dopo=await snapshot();
    assert.equal(dopo.l.nome,'Bistrot candidato E2E');
    assert.deepEqual(dopo.p.giorni[0],prima.p.giorni[0]);
    assert.deepEqual(dopo.p.giorni[2],prima.p.giorni[2]);
    assert.deepEqual(dopo.p.giorni[1].voci.find(v=>v.id==='l'),prima.p.giorni[1].voci[1]);
    assert.equal(dopo.p.giorni[1].voci.find(v=>v.luogoId==='g-new').pasto,'cena');
    assert.equal(discovery,2);
    // Stessa tappa, stavolta confermata da una prenotazione: si può cercare ma non riscrivere il piano.
    await page.evaluate(async (originale) => {
      const db = await new Promise((ok,no)=>{const r=indexedDB.open('viaggio-prova-completa');r.onsuccess=()=>ok(r.result);r.onerror=no});
      const tx = db.transaction(['piano','luoghi'],'readwrite');
      tx.objectStore('piano').put(originale,'corrente');
      const luoghi=tx.objectStore('luoghi');
      luoghi.delete('g-new');
      luoghi.get('magic').onsuccess=e=>luoghi.put({...e.target.result,fisso:{data:'2026-12-17',ora:1080}});
      await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onerror=no});db.close();
    },prima.p);
    await page.reload();
    await page.getByRole('button',{name:'Modifica con l’IA'}).click();
    await page.getByRole('textbox',{name:'Rispondete o chiedete altro'}).fill('Alternative a The Magic?');
    await page.getByRole('dialog').getByRole('button',{name:'Invia'}).click();
    await page.getByText('Puoi confrontare le alternative. La prenotazione resta nel piano:',{exact:false}).waitFor();
    await page.getByRole('button',{name:'Cerca alternative compatibili'}).click();
    await risultati.getByText('Bistrot candidato E2E',{exact:true}).waitFor();
    assert.equal(await risultati.getByRole('button',{name:'Vedi cosa cambia'}).count(),0);
    assert.deepEqual(await snapshot(),prima);
    assert.deepEqual(errori,[]);
    console.log(`OK ${dispositivo}: genere unico, esclusione rumore, schede su richiesta, dialogo con memoria, conferma atomica`);
    await ctx.close();
  }
} finally { await b.close(); srv.close(); }
