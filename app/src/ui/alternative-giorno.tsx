import { useEffect, useRef, useState } from 'preact/hooks';
import { criterioNelDialogo, argomentoConfronto, LABEL_ALTERNATIVE as LABEL } from '../motore/dialogo-alternative';
import { chiediTurno, type Coppia, type ContestoTurno } from '../ai/turno';
import { ErroreAI } from '../ai/errore';
import { simulatoAttivo } from '../ai/simulato';
import { dettagliSchedaGoogle, type DettagliPostoGoogle } from '../servizi/posti';
import { ConfrontoMenu } from './menu-cerca';
import './alternative-giorno.css';
import { alternativeFattibili, fattoNelTesto, genereAlternativa, normalizzaLuogo, stessoLuogo, type Alternativa, type GenereAlternativa } from '../motore/alternative';
import { calcolaGiorno, durataTesto, hm, nomeVoce, tipoPasto, type ContestoGiorno, type Giorno, type Luogo, type Voce } from '../motore/piano';
import { oraIn } from '../motore/date';
import { posizioneSulPosto } from '../motore/sul-posto';
import { cercaAlternative, accentoAlternativa, type LuogoAlternativa, type SchedaBreveAlternativa } from '../servizi/alternative';
import { ErroreGoogle } from '../servizi/google';
import { indicazioniMoovit } from '../motore/link-trasporti';
import type { CtxPrepara } from '../schermate/prepara';

export const oraAlternativa = (fuso: string) => { const [h,m] = oraIn(new Date(), fuso).split(':').map(Number); return (h % 24) * 60 + m; };

export function tappaRichiesta(ctx: CtxPrepara, g: Giorno, q: string): Voce | undefined {
  const frase = normalizzaLuogo(q);
  const match = g.voci.flatMap(v => {
    const nome = normalizzaLuogo(nomeVoce(v, ctx.mappa));
    const alias = nome.replace(/\b(budapest|restaurant|etterem)\b/g, '').replace(/ +/g, ' ').trim();
    const m = [nome, alias].filter(n => n.length >= 5).map(n => (' ' + frase + ' ').indexOf(' ' + n + ' ')).filter(i => i >= 0);
    return m.length ? [{ v, i: Math.min(...m) }] : [];
  }).sort((a,b) => a.i-b.i);
  const bersaglio = q.match(/(?:al posto d[ei]|alternativ[ae]\s+(?:a|al|alla|per)|sostitui\w*|non andiamo(?: più)? (?:a|al|da))\s+([^,.;!?]+)/i)?.[1];
  return (bersaglio ? match.find(x => stessoLuogo(bersaglio, nomeVoce(x.v, ctx.mappa))) : undefined)?.v ?? match[0]?.v;
}

const USO = {
  monumento:'Da valutare per una sosta culturale breve.', vista:'Adatto a una sosta per la vista; controlla accesso e meteo.',
  museo:'Una visita a tema: vale la pena verificare cosa è esposto e se serve un biglietto.', chiesa:'Una sosta culturale; accesso e orari di visita possono differire dalle funzioni.',
  terme:'Un’alternativa più lunga: controlla accesso, orari e biglietti.', mercato:'Da valutare se volete curiosare tra i banchi; gli orari dei singoli esercizi possono variare.',
  passeggiata:'Un’idea per stare all’aperto senza impegnare l’intera fascia.', spettacolo:'Controlla programma e biglietti prima di decidere.',
  locale:'Confronta cucina, menù e prezzi prima di scegliere.', altro:'Controlla la scheda prima di decidere.',
};
const TIPI = { monumento:'Monumento storico', vista:'Punto panoramico', museo:'Museo o galleria', chiesa:'Luogo di culto', terme:'Terme', mercato:'Mercato', passeggiata:'Parco o spazio aperto', spettacolo:'Spettacolo', locale:'Locale', altro:'Luogo da approfondire' };
const ACCENTO = { tematico:'a tema', tipico:'cucina ungherese', vegetariano:'vegetariano', panorama:'panorama', museo:'museo' };
const maps = (l: Luogo) => l.googleId ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(l.nome)}&query_place_id=${encodeURIComponent(l.googleId)}` : undefined;
type Carta = Alternativa & { dati: SchedaBreveAlternativa };
type Scambio = { q?: string; r: string; opzioni?: string[] };
type Esito = { risultati: Carta[]; nota: string; gps?: number; piano: CtxPrepara['piano']; poi: number };
const genereDella = (a: Carta) => a.dati.genere || TIPI[a.l.tipo];
const dettaglioBreve = (a: Carta) => `${genereDella(a)} · ${hm(a.ora)}–${hm(a.fine)} · ${a.minuti} min a piedi stimati`;

function riassunto(r: Carta[], genere: GenereAlternativa): string {
  if (!r.length) return 'Con questi criteri non ho trovato un’alternativa nuova che entri nel piano. Volete ampliare a 30 minuti a piedi o provare un altro tipo di attività?';
  const [a, b] = r;
  const pulito = `${a.l.nome} (${genereDella(a).toLowerCase()}) entra verso le ${hm(a.ora)}, a circa ${a.minuti} min a piedi.`;
  const diversa = b ? (b.orariNoti !== a.orariNoti ? `Per ${b.orariNoti ? a.l.nome : b.l.nome} gli orari sono da verificare.` :
    b.minuti > a.minuti ? `${b.l.nome} è un’altra opzione, ma richiede circa ${b.minuti - a.minuti} min a piedi in più.` :
    `${b.l.nome} (${genereDella(b).toLowerCase()}) entra verso le ${hm(b.ora)}.${genereDella(b)===genereDella(a) ? ' Dai soli tempi non emerge una differenza decisiva: controlliamo i dettagli.' : ''}`) : '';
  const domanda = genere === 'pasto' ? 'Volete confrontare i menù o cercare un locale più particolare?' :
    genere === 'passeggiata' ? 'Preferite un punto panoramico o restare più vicini?' : 'Volete confrontare queste idee o cercare qualcos’altro?';
  return [pulito, diversa, domanda].filter(Boolean).join(' ');
}

export function AlternativeNelGiorno(p: { ctx: CtxPrepara; g: Giorno; oggi: string; contesto: ContestoGiorno; q?: string; voce?: string;
    gpsStato: string; localizza: () => void; scegli: (a: Alternativa) => void; torna: () => void }) {
  const { ctx, g } = p;
  const oggi = p.oggi === g.data;
  const voci = g.voci;
  const trovata = g.voci.find(v => v.id === p.voce) ?? tappaRichiesta(ctx, g, p.q ?? '');
  const [id, setId] = useState(trovata?.id ?? '');
  const v = voci.find(v => v.id === id);
  const original = v?.luogoId ? ctx.mappa[v.luogoId] : undefined;
  const prenotata = !!original?.fisso;
  const [genere, setGenere] = useState<GenereAlternativa>(genereAlternativa(p.q ?? '', original, v) ?? 'visita');
  const [max, setMax] = useState(20);
  const [fatti, setFatti] = useState('');
  const [esito, setEsito] = useState<Esito>();
  const [attesa, setAttesa] = useState(false);
  const [domanda, setDomanda] = useState('');
  const [ricerca, setRicerca] = useState('');
  const [storia, setStoria] = useState<Scambio[]>([]);
  const [aperti, setAperti] = useState<Record<string, DettagliPostoGoogle | 'carico' | 'errore'>>({});
  const [menu, setMenu] = useState<Carta[] | null>(null);
  const [selezionati, setSelezionati] = useState<string[]>([]);
  const richiesta = useRef<AbortController | undefined>(undefined);
  const dialogo = useRef<AbortController | undefined>(undefined);
  const schede = useRef(new Map<string, AbortController>());
  const [pensa, setPensa] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuAperto, setMenuAperto] = useState(false);
  useEffect(() => { if(menuAperto) menuRef.current?.scrollIntoView?.({block:'nearest'}); }, [menuAperto, menu]);
  const gps = oggi ? posizioneSulPosto(ctx.v.id, g.data) : undefined;
  const reset = () => {
    richiesta.current?.abort(); richiesta.current = undefined;
    dialogo.current?.abort(); dialogo.current = undefined;
    schede.current.forEach(c => c.abort()); schede.current.clear();
  };
  const invalida = () => { reset(); setAttesa(false); setPensa(false); setEsito(undefined); setSelezionati([]); setMenu(null); setMenuAperto(false); setAperti({}); };
  useEffect(() => () => reset(), []);
  useEffect(() => { invalida(); }, [gps?.scade, ctx.piano]);
  const orari = calcolaGiorno(g.voci, p.contesto).orari;
  const prev = g.voci.filter(x => !!x.luogoId && !!ctx.mappa[x.luogoId!]).findLast(x =>
    v ? g.voci.indexOf(x) < g.voci.indexOf(v) : oggi && (orari[x.id] ?? Infinity) + x.durata <= oraAlternativa(ctx.dest.fuso));
  const precedente = prev?.luogoId ? ctx.mappa[prev.luogoId] : undefined;
  const origine = gps?.punto ?? (oggi ? precedente ?? original : original ?? precedente) ?? ctx.dest;
  const da = gps ? 'dalla posizione attuale' : ((oggi && precedente) || (!original && precedente)) ? 'dalla tappa precedente del piano' : original ? 'dalla tappa da sostituire' : 'dal centro città';
  const memoriaGiaFatto = [...fattoNelTesto(p.q ?? ''), ...storia.flatMap(s => fattoNelTesto(s.q ?? ''))];
  const programmaBloccato = g.data < p.oggi;
  const conIA = !simulatoAttivo(ctx.imp);
  const replica = (r: string, q?: string, opzioni?: string[]) => setStoria(s => [...s, { q, r, opzioni }].slice(-6));
  const focusRisposta = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (storia.length) focusRisposta.current?.scrollIntoView?.({ block:'nearest' });
  }, [storia]);

  async function cerca(categoria = genere, raggio = max, q?: string) {
    if (!ctx.piano || programmaBloccato || richiesta.current || dialogo.current) return;
    invalida(); setGenere(categoria); setMax(raggio);
    const accento = accentoAlternativa(q ?? ricerca ?? '', categoria) ?? (!q && !ricerca ? accentoAlternativa(p.q ?? '', categoria) : undefined);
    const c = new AbortController(); richiesta.current = c; setAttesa(true);
    const ora = oggi ? oraAlternativa(ctx.dest.fuso) : undefined;
    let nuovi: LuogoAlternativa[] = [], nota = '';
    if (ctx.imp.chiaveGoogle && navigator.onLine) {
      try { nuovi = await cercaAlternative({ chiave: ctx.imp.chiaveGoogle, origine, genere:categoria, tipo: original?.tipo, max:raggio, signal:c.signal, accento }); }
      catch (e) { nota = e instanceof ErroreGoogle ? e.message : 'La ricerca online non ha risposto.'; }
    } else nota = navigator.onLine ? 'Per cercare posti nuovi serve Google Places in Impostazioni. Posso usare quelli già salvati e fuori dal programma.' : 'Senza rete posso controllare solo i luoghi già salvati.';
    if (c.signal.aborted) return;
    const salvati = ctx.luoghi.filter(l => categoria !== 'pasto' && categoria !== 'bar' || l.tipo === 'locale');
    const schedeBrevi = new Map<string,SchedaBreveAlternativa>();
    const arricchiti = nuovi.map(({ scheda, ...l }) => {
      const nelParco = salvati.find(x => (x.googleId && x.googleId === l.googleId) || stessoLuogo(x.nome, l.nome));
      schedeBrevi.set(nelParco?.id ?? l.id, scheda);
      return nelParco ?? l;
    });
    const statoPasto = v && tipoPasto(v);
    // Se stavano rimpiazzando il pasto ma ora vogliono passeggiare, confronta un'aggiunta senza toccare il pasto.
    const tieniPasto = !!statoPasto && categoria !== 'pasto' && categoria !== 'simile';
    const risultati: Carta[] = alternativeFattibili({ piano: ctx.piano, giorno:g, contesto:p.contesto,
      candidati:accento && nuovi.length ? arricchiti : accento && !nota ? [] : [...arricchiti, ...salvati],
      origine, voce:tieniPasto ? undefined : v, ora, genere:categoria, limitePiedi:raggio, confrontoOrarioFisso:true, soloConfronto:prenotata,
      fatti:[...memoriaGiaFatto, ...fattoNelTesto(q ?? ''), ...fatti.split(/[;\n]+/).filter(s=>s.trim())],
      qualita:l => { const s=schedeBrevi.get(l.id); return s?.voto && (s.recensioni ?? 0) >= 20 ? Math.min(7, Math.max(0, 5*(s.voto-3))) : 0; },
    }).slice(0,3).map(a => ({ ...a, dati:schedeBrevi.get(a.l.id) ?? { indirizzo:a.l.indirizzo } }));
    const assunto = accento === 'tematico' ? 'Ho cercato posti a tema; questo non conferma che abbiano l’atmosfera che cercate. ' : '';
    setEsito({ risultati, nota, gps:gps?.scade, piano:ctx.piano, poi:Date.now() });
    setRicerca(accento ? ACCENTO[accento] : '');
    replica((tieniPasto ? 'Il pasto resta nel piano. Cerco un’idea da aggiungere. ' : '') + assunto + riassunto(risultati,categoria), q);
    richiesta.current = undefined; setAttesa(false);
  }

  async function dettagli(a: Carta): Promise<DettagliPostoGoogle | undefined> {
    if (!ctx.imp.chiaveGoogle || !a.l.googleId || !navigator.onLine || schede.current.has(a.l.id)) return;
    const prima = aperti[a.l.id];
    if (prima && typeof prima !== 'string') return prima;
    const c = new AbortController(); schede.current.set(a.l.id,c);
    setAperti(x=>({...x,[a.l.id]:'carico'}));
    try {
      const d = await dettagliSchedaGoogle(a.l.googleId,ctx.imp.chiaveGoogle,{signal:c.signal});
      if (!c.signal.aborted) setAperti(x=>({...x,[a.l.id]:d}));
      return c.signal.aborted ? undefined : d;
    } catch { if (!c.signal.aborted) setAperti(x=>({...x,[a.l.id]:'errore'})); }
    finally { if (schede.current.get(a.l.id)===c) schede.current.delete(a.l.id); }
  }
  function apriMenu(rs: Carta[]) { setMenu(rs.slice(0,3)); setMenuAperto(true); }
  async function invia(testo: string) {
    const q = testo.trim().slice(0, 400);
    if (!q || attesa || pensa || richiesta.current || dialogo.current) return;
    setDomanda('');
    const rs = esito?.risultati ?? [];
    const int = criterioNelDialogo(q);
    const focus = esito ? rs.filter(a=>selezionati.includes(a.l.id)) : [];
    const attivi = focus.length ? focus : rs;
    const pr = int.genere ?? genere;
    const accento = accentoAlternativa(q, pr);
    const x = normalizzaLuogo(q);
    if (int.ambiguo && !argomentoConfronto(q)) {
      replica('Cerchiamo un tipo di posto alla volta, così possiamo capire meglio perché vale la pena andarci. Da quale preferite cominciare?',q,
        ['Mangiare','Fare una passeggiata','Una visita','Bere qualcosa']); return;
    }
    if (!programmaBloccato && (int.max !== undefined || (!!int.genere && !argomentoConfronto(q)) || (accento && !argomentoConfronto(q)))) {
      await cerca(pr, int.max ?? max, q); return;
    }
    if (attivi.length && /\b(menu|piatti)\b/.test(x)) {
      const locali = attivi.filter(a=>a.l.tipo==='locale');
      if (locali.length) {
        apriMenu(locali);
        if (!conIA) replica('Ho aperto la sezione menù. I menù reali si possono verificare attivando Claude in Impostazioni; intanto puoi aprire i siti dai dettagli.',q);
        else replica('Sotto puoi cercare i menù verificabili dei locali selezionati. Senza una fonte, non indicherò piatti o prezzi.',q);
        return;
      }
    }
    if (!conIA) {
      if (!attivi.length) { replica('Da dove partiamo? Scegli un tipo di attività, oppure scrivi per esempio «Una passeggiata entro 15 minuti». Per il dialogo libero serve Claude attivo in Impostazioni.',q,
        ['Mangiare','Fare una passeggiata','Una visita','Bere qualcosa']); return; }
      setPensa(true);
      const d = await Promise.all(attivi.slice(0,2).map(dettagli));
      setPensa(false);
      const extra = d.flatMap((e,i)=>e?.descrizione ? [`${attivi[i].l.nome}: ${e.descrizione}`] : []);
      replica([`Con i dati del piano: ${riassunto(attivi,genere)}`, ...extra, 'Per altre domande libere serve Claude attivo in Impostazioni.'].join(' '),q); return;
    }
    const c = new AbortController(); dialogo.current=c; setPensa(true);
    try {
      const approfondisci = attivi.length > 0 && argomentoConfronto(q);
      const approfondimenti = approfondisci ? await Promise.all(attivi.slice(0,3).map(dettagli)) : [];
      if (c.signal.aborted) return;
      const contesto: ContestoTurno = { assistente:'consulente', citta:ctx.dest.nome, dove:'Prepara · Ragioniamo sulle alternative', memoria:'', data:g.data,
        ora:oggi ? hm(oraAlternativa(ctx.dest.fuso)) : undefined,
        tappe:g.voci.slice(0,20).map(v=>({id:v.id,nome:nomeVoce(v,ctx.mappa),ora:orari[v.id]===undefined?undefined:hm(orari[v.id]),fissa:v.bloccata!==undefined})),
        consiglioAlternative:{ obiettivo:v ? `Valutare alternative a ${nomeVoce(v, ctx.mappa)} (prenotata: ${prenotata?'sì':'no'})` : 'Trovare un’idea per questa giornata',
          filtri:`${LABEL[genere]}, massimo ${max} min a piedi ${da}${ricerca ? ', ' + ricerca : ''}`,
          opzioni:attivi.map((a,i)=>{
            const d=approfondimenti[i] ?? aperti[a.l.id];
            const extra=d && typeof d!=='string' ? [d.descrizione,
              d.vegetariani ? 'opzioni vegetariane indicate' : '', d.terrazza ? 'tavoli all’aperto indicati' : '',
              d.prezzo ? `fascia Google ${d.prezzo.da ?? '?'}–${d.prezzo.a ?? '?'} ${d.prezzo.valuta}, non prezzi dei piatti` : ''].filter(Boolean).join('; ') : '';
            return `${a.l.nome}: ${dettaglioBreve(a)}; ${a.orariNoti ? 'compatibile con gli orari abituali' : 'orari non verificati'}${extra ? '; ' + extra : ''}`;
          }) },
      };
      const memoria: Coppia[] = [...(p.q ? [{q:p.q,r:'Cerchiamo alternative senza cambiare il piano.',tipo:'risposta' as const,quando:''}] : []),
        ...storia.filter(x=>x.q).map(x=>({q:x.q!,r:x.r,tipo:'risposta' as const,quando:''}))].slice(-4);
      const t=await chiediTurno({ chiave:ctx.imp.chiave!, livello:ctx.imp.livello, contesto, testo:q, memoria, signal:c.signal });
      if (!c.signal.aborted) replica(t.testo,q,t.opzioni);
    } catch(e) { if (!c.signal.aborted) replica(e instanceof ErroreAI ? e.message : 'Il Consulente non ha risposto. Le schede restano disponibili.',q); }
    finally { if (dialogo.current===c) { dialogo.current=undefined; setPensa(false); } }
  }

  const locali = esito?.risultati.filter(a=>a.l.tipo==='locale') ?? [];
  const confronto = locali.filter(a=>selezionati.includes(a.l.id));
  const ultimo = storia.at(-1);
  return <div class="alt-dialogo">
    <h3>{v ? `Alternative a ${nomeVoce(v,ctx.mappa)}` : 'Ragioniamo sulle alternative'}</h3>
    <p class="alt-inizio">{original?.tipo==='locale' || (v && tipoPasto(v)) ? 'Volete un altro posto dove mangiare o preferite cambiare programma? Possiamo ragionare sulla zona, sul tempo che avete e sul tipo di esperienza.' :
      'Quanto tempo avete e che cosa vi va di fare? Per esempio: «Una passeggiata panoramica entro 15 minuti».'}</p>
    {prenotata && <p class="pnota">Puoi confrontare le alternative. La prenotazione resta nel piano: per sostituirla, modifica prima la prenotazione.</p>}
    {programmaBloccato && <p role="status" class="pnota">Questo giorno è passato. Scegli oggi o un giorno futuro per riprogrammare.</p>}
    <fieldset class="alt-tipi"><legend>Che cosa cerchiamo? <small>Una scelta alla volta</small></legend>
      {(Object.keys(LABEL) as GenereAlternativa[]).filter(k=>k!=='simile'||!!original).map(k=><label class={genere===k?'attiva':''}>
        <input type="radio" name="alt-genere" checked={genere===k} onChange={()=>{setGenere(k);setRicerca('');invalida();}} /> {LABEL[k]}
      </label>)}
    </fieldset>
    <p class="alt-selezione" aria-live="polite"><b>Selezionato:</b> {LABEL[genere]}{ricerca ? ` · ${ricerca}` : ''} · entro {max} min a piedi</p>
    <details class="alt-regola"><summary>Punto di partenza e altri criteri</summary>
      <label class="pnota">Cosa volete sostituire?<select class="inp" aria-label="Tappa da sostituire" value={id} onChange={e=>{
        const i=e.currentTarget.value; setId(i); setRicerca(''); invalida();
        const t=voci.find(x=>x.id===i); const l=t?.luogoId?ctx.mappa[t.luogoId]:undefined;
        setGenere(genereAlternativa('',l,t) ?? 'visita');
      }}><option value="">Niente: aggiungi un’idea al giorno</option>{voci.map(x=><option value={x.id}>{nomeVoce(x,ctx.mappa)}{x.bloccata!==undefined?' (orario fisso)':''}</option>)}</select></label>
      <label class="pnota">Massimo a piedi<select class="inp" aria-label="Massimo a piedi" value={max} onChange={e=>{setMax(Number(e.currentTarget.value));setRicerca('');invalida();}}>
        {[...new Set([10,20,30,max])].sort((a,b)=>a-b).map(n=><option value={n}>{n} min</option>)}</select></label>
      <label class="pnota">Altri posti già visti<input class="inp" value={fatti} maxLength={240} placeholder="Facoltativo, separa con ;" onInput={e=>{setFatti(e.currentTarget.value);invalida();}} /></label>
      {oggi && <button class="pb ln sm" onClick={p.localizza} disabled={p.gpsStato==='Cerco la posizione…'}>{gps ? 'Aggiorna posizione' : 'Usa la mia posizione'}</button>}
      <p class="pnota" role="status">{p.gpsStato} Tempi stimati {da}. Alla ricerca online passa solo una zona approssimativa.</p>
    </details>
    <button class="pb as full" style="margin-top:12px" onClick={()=>cerca()} disabled={attesa || pensa || programmaBloccato}>{attesa?'Cerco e controllo gli incastri…':'Cerca alternative compatibili'}</button>
    <div class="alt-storia" aria-live="polite" aria-label="Conversazione sulle alternative">
      {p.q && <p class="alt-utente">{p.q}</p>}
      {storia.map((s,i)=><div key={i}>{s.q && <p class="alt-utente">{s.q}</p>}<p class="alt-consulente">{s.r}</p></div>)}
      {!!ultimo?.opzioni?.length && <div class="row">{ultimo.opzioni.map(o=><button class="pb ln sm" onClick={()=>invia(o)} disabled={attesa||pensa}>{o}</button>)}</div>}
      {(attesa || pensa) && <p class="pnota" role="status">{attesa?'Controllo orari e impegni.':'Sto confrontando le informazioni.'} Il piano non cambia.</p>}
      <div ref={focusRisposta}/>
    </div>
    <form class="alt-composer" onSubmit={e=>{e.preventDefault();void invia(domanda);}}>
      <label for="alt-domanda">{esito ? 'Continuiamo a ragionare' : 'Dite cosa vi va di fare'}</label>
      <textarea class="inp" id="alt-domanda" rows={2} maxLength={400} value={domanda} onInput={e=>setDomanda(e.currentTarget.value)}
        placeholder={esito ? 'Es. Qual è la differenza tra i primi due?' : 'Es. Un ristorante ungherese entro 15 minuti'} />
      <button class="pb as sm" type="submit" disabled={!domanda.trim()||attesa||pensa}>Invia</button>
    </form>
    {esito && <div role="region" aria-label="Alternative compatibili" class="alt-schede">
      {!!esito.nota && <p class="pnota" role="status">{esito.nota}</p>}
      {!!esito.risultati.length && <>
        <h4>Opzioni da valutare</h4>
        <p class="pnota">Orari abituali e tragitti stimati. Non sono conferme di apertura, tavoli o biglietti.</p>
        <div class="row">
          {esito.risultati.length>1 && <button class="pb ln sm" disabled={pensa||attesa} onClick={()=>invia('Qual è la differenza tra queste alternative?')}>Confronta le opzioni</button>}
          {locali.length>0 && <button class="pb ln sm" onClick={()=>apriMenu(confronto.length?confronto:locali)}>Confronta menù</button>}
        </div>
      </>}
      {esito.risultati.map((a,i)=>{
        const d=aperti[a.l.id]; const dettagliOk=d && typeof d!=='string' ? d : undefined;
        const datiExtra=[dettagliOk?.vegetariani && 'Opzioni vegetariane',dettagliOk?.musica && 'Musica dal vivo',dettagliOk?.terrazza && 'Tavoli all’aperto',dettagliOk?.prenotabile && 'Accetta prenotazioni (posto non confermato)'].filter(Boolean);
        const prezzo=dettagliOk?.prezzo;
        const bloccati = a.giorni.find(x=>x.data===g.data)?.voci.filter(v=>v.bloccata!==undefined && v.bloccata>=a.fine) ?? [];
        return <article key={a.l.id} class="alt-carta">
          <span class="alt-genere">{genereDella(a)}</span><h4>{i+1}. <span>{a.l.nome}</span></h4>
          {(a.dati.indirizzo||dettagliOk?.indirizzo) && <p class="pnota">{dettagliOk?.indirizzo||a.dati.indirizzo}</p>}
          <p><b>{hm(a.ora)}–{hm(a.fine)}</b> · circa {a.minuti} min a piedi {da} · {durataTesto(a.l.durata)} sul posto.</p>
          <p class="pnota">{bloccati.length ? `Finisce prima di ${nomeVoce(bloccati[0],ctx.mappa)} alle ${hm(bloccati[0].bloccata!)}. ` : ''}{a.sposta?'Entra in un’altra fascia. ':''}{a.orariNoti?'Orari abituali compatibili.':'Orari da verificare.'}</p>
          {a.dati.voto && a.dati.recensioni ? <p class="pnota">Google Maps: {a.dati.voto.toLocaleString('it-IT')}/5 · {a.dati.recensioni.toLocaleString('it-IT')} recensioni</p> : null}
          <p class="pnota">{a.l.nota || USO[a.l.tipo]}</p>
          {!!dettagliOk && <div class="alt-extra">
            {dettagliOk.descrizione && <p>{dettagliOk.descrizione} <small>(Google Maps)</small></p>}
            {prezzo && <p>Fascia indicata su Google: {[prezzo.da,prezzo.a].filter((n,i,a)=>n!==undefined&&a.indexOf(n)===i).map(n=>n!.toLocaleString('it-IT')).join('–')} {prezzo.valuta}.</p>}
            {datiExtra.length>0 && <p>{datiExtra.join(' · ')}</p>}
            {dettagliOk.sito && <p><a href={dettagliOk.menu||dettagliOk.sito} target="_blank" rel="noopener">{dettagliOk.menu?'Apri il menù':'Apri il sito'}</a></p>}
            {!dettagliOk.descrizione&&!prezzo&&!dettagliOk.sito&&!datiExtra.length && <p class="pnota">La fonte non fornisce altre informazioni verificate per questo posto.</p>}
          </div>}
          {d==='errore' && <p class="pnota" role="status">Non ho caricato i dettagli. Puoi riprovare o aprire la scheda su Google Maps.</p>}
          <div class="row">
            {a.l.googleId && ctx.imp.chiaveGoogle && !dettagliOk && <button class="pb ln sm" onClick={()=>dettagli(a)} disabled={d==='carico'}>{d==='carico'?'Carico dettagli…':'Dettagli'}</button>}
            {!prenotata && <button class="pb as sm" onClick={()=>{
              if(esito.piano!==ctx.piano||(oggi&&(Date.now()-esito.poi>5*60_000||posizioneSulPosto(ctx.v.id,g.data)?.scade!==esito.gps))) {
                invalida();replica('Per sicurezza ricalcoliamo: l’orario o la posizione sono cambiati.');return;
              }
              const {dati: _dati, ...alternativa}=a;p.scegli(alternativa);
            }}>Vedi cosa cambia</button>}
            {maps(a.l) && <a class="pb ln sm" href={maps(a.l)} target="_blank" rel="noopener">Google Maps</a>}
            {indicazioniMoovit(ctx.dest.id,a.l,a.l.nome) && <a class="pb ln sm" href={indicazioniMoovit(ctx.dest.id,a.l,a.l.nome)}>Moovit</a>}
          </div>
          <label class="alt-spunta"><input type="checkbox" checked={selezionati.includes(a.l.id)} onChange={e=>{
            setSelezionati(s=>e.currentTarget.checked?[...s,a.l.id]:s.filter(id=>id!==a.l.id));
          }}/> Includi nel confronto</label>
        </article>;
      })}
      {menu && menuAperto && <div class="alt-menu" ref={menuRef}><button class="pb ln sm" onClick={()=>setMenuAperto(false)}>Chiudi menù</button>
        <ConfrontoMenu key={menu.map(x=>x.l.id).join('-')} ctx={ctx} simulata={!conIA} locali={menu.map(a=>({nome:a.l.nome,indirizzo:a.dati.indirizzo,mapsUrl:maps(a.l)}))}/>
      </div>}
    </div>}
    <p class="pnota">Escludo i posti già nel viaggio e quelli segnati come fatti. {conIA?'Il dialogo usa Claude; il piano cambia solo dopo conferma.':'Confronto rapido con i dati disponibili. Domande libere e menù verificati richiedono Claude attivo in Impostazioni.'}</p>
    <button class="pb ln full" style="margin-top:12px" onClick={p.torna}>Torna alla conversazione del giorno</button>
  </div>;
}
