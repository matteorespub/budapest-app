import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const dist = resolve(process.argv[2] ?? 'dist');
const mime = { '.js':'text/javascript', '.mjs':'text/javascript', '.html':'text/html', '.css':'text/css', '.webmanifest':'application/manifest+json' };
const srv = createServer(async (req,res) => {
  const u = new URL(req.url, 'http://localhost');
  const base = '/prova-completa/';
  if (!u.pathname.startsWith(base)) return res.writeHead(404).end();
  const file = resolve(dist, u.pathname.slice(base.length) || 'index.html');
  if (!file.startsWith(dist+sep)) return res.writeHead(404).end();
  try { const data = await readFile(file); res.writeHead(200, {'content-type': mime[extname(file)] ?? 'application/octet-stream'}).end(data); }
  catch { res.writeHead(404).end(); }
}).listen(0);
await new Promise(r=>srv.on('listening',r));
const url = `http://localhost:${srv.address().port}/prova-completa/`;
const b = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  for (const modello of ['Pixel 7','iPhone 13']) {
    const c = await b.newContext({...devices[modello],locale:'it-IT',timezoneId:'Europe/Budapest',serviceWorkers:'allow'});
    await c.route('https://api.open-meteo.com/**',r=>r.fulfill({ json:{},headers:{'access-control-allow-origin':'*'}}));
    const p = await c.newPage();
    p.setDefaultTimeout(9000);
    const errors = [];
    p.on('pageerror',e=>errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-17T11:00:00Z'));
    await p.goto(url + '#/cerca');
    await p.getByRole('link',{name:'Vai ad Adesso'}).click();
    await p.getByRole('link',{name:'Copia il viaggio dall’app installata'}).click();
    await p.getByRole('button',{name:'Copia il viaggio',exact:true}).click();
    await p.getByText('Non trovo il viaggio su questo browser.').waitFor();
    assert.equal(await p.getByText(/Qualcosa non è stato salvato/).count(),0);
    assert.deepEqual(errors,[]);
    const manifest = await (await c.request.get(url+'manifest.webmanifest')).json();
    assert.equal(manifest.name,'Viaggio');
    assert.equal(manifest.start_url,'./');
    assert.equal(manifest.scope,'./');
    await p.evaluate(async()=>{
      const db=await new Promise((ok,no)=>{const r=indexedDB.open('viaggio-prova-completa');r.onsuccess=()=>ok(r.result);r.onerror=no;});
      const tx=db.transaction(['viaggio','piano'],'readwrite');
      tx.objectStore('viaggio').put({id:'collaudo',destinazione:'budapest',dal:'2026-12-16',al:'2026-12-18',alloggio:{nome:'Alloggio di prova',lat:47.49,lng:19.06}},'corrente');
      tx.objectStore('piano').put({giorni:[{data:'2026-12-17',voci:[{id:'p',testo:'Passeggiata di prova',durata:25}]}],confermati:[]},'corrente');
      await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onerror=no;});
      db.close();
    });
    await p.goto(url+'#/prepara');
    await p.reload();
    await p.getByRole('button',{name:/Passeggiata di prova, alle/}).waitFor();
    assert.equal(await p.locator('.u-ass input:visible').count(),0);
    const cons = p.getByRole('button',{name:'Modifica con l’IA'});
    await cons.click();
    assert.equal(await p.getByRole('dialog').locator('.u-ass input:visible').count(),1);
    await p.getByRole('dialog').getByRole('button',{name:'Chiudi',exact:true}).click();
    await p.getByText('Altre azioni per il giorno',{exact:true}).click();
    await p.getByRole('button',{name:'Valuta una nuova idea'}).waitFor();
    await p.goto(url+'#/adesso');
    await p.getByRole('button',{name:'Chiedi della giornata'}).click();
    assert.equal(await p.getByRole('dialog').locator('.u-ass input:visible').count(),1);
    await p.getByRole('dialog').getByRole('button',{name:'Chiudi',exact:true}).click();
    await p.goto(url+'#/strumenti');
    await p.getByRole('heading',{name:'Durante il viaggio'}).waitFor();
    for (const [route,name] of [['documenti','Documenti'],['valuta','Valuta'],['sicurezza','Sicurezza'],['mappa','Mappa del giorno'],['meteo','Meteo'],['verifica','Verifica del piano'],['note','Note del viaggio']]) {
      await p.locator(`a[href="#/strumenti/${route}"]`).click();
      await p.getByRole('heading',{name,exact:true}).waitFor();
      await p.getByRole('link',{name:'Indietro'}).click();
    }
    await p.goto(url+'#/cerca');
    await p.getByRole('textbox',{name:'Cosa cercate'}).fill('Che storia ha il Parlamento?');
    await p.getByRole('textbox',{name:'Cosa cercate'}).press('Enter');
    await p.getByRole('heading',{name:'Guida turistica'}).waitFor();
    assert.equal(await p.locator('input:visible').count(),1);
    assert.deepEqual(errors,[]);
    console.log(`OK ${modello}: ingresso e copia assente, app ufficiale, un solo campo per dialogo, sette strumenti e guida turistica`);
    await c.close();
  }
} finally { await b.close(); srv.close(); }
