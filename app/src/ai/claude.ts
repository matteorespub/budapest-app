// Unico punto da cui l'app chiama Claude: sceglie il modello per compito, controlla i tetti di spesa,
// registra la spesa. Con "Claude simulato" attivo non chiama nessuno: risponde con le risposte registrate (ai/simulato.ts).
import type Anthropic from '@anthropic-ai/sdk';
import { sceltaPer, type Compito, type Livello } from '../motore/modelli';
import { controllaTetti, stimaChiamata } from '../motore/spesa';
import { registraSpesa, leggiImpostazioni, leggiSpese } from '../dati/db';
import { simulatoAttivo, rispostaSimulata } from './simulato';

import { ErroreAI } from './errore';
export { ErroreAI };

export async function client(chiave: string): Promise<Anthropic> {
  const { default: A } = await import('@anthropic-ai/sdk');
  return new A({ apiKey: chiave, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 90_000 });
}

export interface RichiestaJSON {
  /** la chiave di Claude; con Claude simulato può essere vuota */
  chiave: string;
  livello: Livello;
  compito: Compito;
  /** istruzioni FISSE (vanno in cache): niente dati che cambiano a ogni richiesta */
  sistema: string;
  /** i dati variabili: parco, piano, domanda, documento */
  contenuto: Anthropic.ContentBlockParam[];
  schema: Record<string, unknown>;
  maxToken?: number;
  /** risposte lunghe (il Consulente): si riceve a flusso, così la richiesta non scade */
  flusso?: boolean;
  /** abilita la ricerca web di Claude (strumento lato server), con un numero massimo di ricerche */
  ricercaWeb?: { maxUsi: number; diretta?: boolean };
  verificaFonti?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  sforzoRapido?: boolean;
  verificaFontiNuoviLuoghi?: boolean;
  verificaFontiRisultati?: boolean;
  /** quale risposta registrata usare con Claude simulato, e i dati che le servono (es. il parco). Senza: si usa il compito. */
  simulazione?: { chiave: string; dati?: unknown };
  /** conversazione precedente (al massimo poche coppie, già filtrate): va prima del messaggio nuovo */
  storico?: Anthropic.MessageParam[];
  /** l'utente ha visto l'avviso del tetto e vuole procedere lo stesso */
  oltreTetto?: boolean;
}

const MAX_RIPRESE = 4;

/** Chiede a Claude una risposta in formato JSON fisso. Chiamatela SOLO dopo un gesto dell'utente, mai in automatico o in ciclo. */
export async function chiediJSON<T>(o: RichiestaJSON): Promise<T> {
  const imp = await leggiImpostazioni();
  const { modello, sforzo } = sceltaPer(o.compito, o.livello);
  if (simulatoAttivo(imp)) {
    const r = await rispostaSimulata<T>(o);
    await registraSpesa({ quando: new Date().toISOString(), compito: o.compito, simulata: true, consumo: { modello, input: 0, output: 0 } }).catch(() => {});
    return r;
  }
  if (!o.chiave) throw new ErroreAI('chiave', 'Serve la chiave di Claude: la trovate in Impostazioni.');
  if (!navigator.onLine) throw new ErroreAI('rete', 'Nessuna rete.');
  if (!o.oltreTetto) {
    const caratteri = o.sistema.length + (o.storico ?? []).reduce((s, m) => s + (typeof m.content === 'string' ? m.content.length : 0), 0) + o.contenuto.reduce((s, b) => s + (b.type === 'text' ? b.text.length : 5000), 0);
    const t = controllaTetti({ voci: await leggiSpese(), adesso: new Date(), tettoGiornoEuro: imp.tettoGiornoEuro, tettoMeseDollari: imp.tettoMeseDollari,
      stimaDollari: stimaChiamata({ modello, caratteri, maxToken: o.maxToken ?? 8000, ricercheWeb: o.ricercaWeb?.maxUsi }) });
    if (!t.ok) throw new ErroreAI('tetto', t.messaggio);
  }
  const sdk = await import('@anthropic-ai/sdk');
  const c = await client(o.chiave);
  // le istruzioni fisse in un blocco con cache: dalla seconda richiesta costano un decimo
  const system: Anthropic.TextBlockParam[] = [{ type: 'text', text: o.sistema, cache_control: { type: 'ephemeral' } }];
  const tools: Anthropic.ToolUnion[] | undefined = o.ricercaWeb ? [{ type: o.ricercaWeb.diretta ? 'web_search_20250305' : 'web_search_20260318', name: 'web_search', max_uses: o.ricercaWeb.maxUsi, ...(o.ricercaWeb.diretta ? { allowed_callers: ['direct'] as ['direct'] } : {}) }] : undefined;
  const messages: Anthropic.MessageParam[] = [...(o.storico ?? []), { role: 'user', content: o.contenuto }];
  const contenutoFinale: Anthropic.ContentBlock[] = [];
  const somma = { input: 0, output: 0, cacheLettura: 0, cacheScrittura: 0, ricercheWeb: 0 };
  let r: Anthropic.Message;
  let riprese = 0;
  try {
    for (;;) {
      const corpo: Anthropic.MessageCreateParamsNonStreaming = {
        model: modello, max_tokens: o.maxToken ?? 8000, system, messages, ...(tools ? { tools } : {}),
        output_config: { effort: o.sforzoRapido ? 'low' : sforzo, format: { type: 'json_schema' as const, schema: o.schema } },
      };
      r = o.flusso ? await c.messages.stream(corpo, { timeout: 600_000 }).finalMessage() : await c.messages.create(corpo, { signal: o.signal, ...(o.timeoutMs ? { timeout: o.timeoutMs, maxRetries: 0 } : {}) });
      const u = r.usage;
      somma.input += u.input_tokens; somma.output += u.output_tokens;
      somma.cacheLettura += u.cache_read_input_tokens ?? 0; somma.cacheScrittura += u.cache_creation_input_tokens ?? 0;
      somma.ricercheWeb += u.server_tool_use?.web_search_requests ?? 0;
      contenutoFinale.push(...r.content);
      // la ricerca web può fermarsi a metà turno: si rimanda la risposta così com'è e il server riprende (numero limitato di volte)
      if (r.stop_reason !== 'pause_turn' || riprese >= MAX_RIPRESE) break;
      messages.push({ role: 'assistant', content: r.content });
      riprese++;
    }
  } catch (e) {
    if (o.signal?.aborted || (o.ricercaWeb?.diretta && e instanceof sdk.APIConnectionTimeoutError)) throw new ErroreAI('rete', 'La verifica sul web si è interrotta. Potete riprovare o aprire le schede dei locali.');
    if (e instanceof sdk.APIConnectionTimeoutError) throw new ErroreAI('rete', 'Claude non ha risposto in tempo. Potete cambiare la tappa dal piano senza aspettare l’IA.');
    if (e instanceof sdk.AuthenticationError || e instanceof sdk.PermissionDeniedError) throw new ErroreAI('chiave', 'Claude non accetta la chiave.');
    if (e instanceof sdk.APIConnectionError) throw new ErroreAI('rete', 'Claude non è raggiungibile.');
    if (e instanceof sdk.RateLimitError) throw new ErroreAI('altro', 'Troppe richieste a Claude in poco tempo. Riprovate tra un minuto.');
    const det = e instanceof sdk.APIError ? `${e.status ?? ''} ${(e.error as { error?: { message?: string } } | undefined)?.error?.message ?? ''}`.trim() : '';
    if (/credit|billing|balance/i.test(det)) throw new ErroreAI('altro', 'Sul conto Anthropic non c\'è credito: aggiungetelo in Billing della console.');
    throw new ErroreAI('altro', `Claude ha risposto con un errore${det ? ` (${det.slice(0, 120)})` : ''}. Riprovate tra poco.`);
  } finally {
    if (somma.input + somma.output > 0) await registraSpesa({ quando: new Date().toISOString(), compito: o.compito, consumo: { modello, ...somma } }).catch(() => {});
  }
  if (r.stop_reason === 'refusal') throw new ErroreAI('rifiuto', 'Claude non ha voluto leggere questo contenuto.');
  if (r.stop_reason === 'max_tokens') throw new ErroreAI('troppo-lungo', 'Il documento è troppo lungo: provate con una parte sola.');
  if (r.stop_reason === 'pause_turn') throw new ErroreAI('altro', 'La ricerca sul web non si è conclusa. Riprovate.');
  // con la ricerca web la risposta contiene anche i risultati: il JSON è il testo dopo l'ultimo blocco di ricerca
  const ultimoStrumento = contenutoFinale.findLastIndex((b) => b.type !== 'text');
  const testo = contenutoFinale.slice(ultimoStrumento + 1).filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('');
  try {
    const json = JSON.parse(testo);
    if (o.verificaFonti || o.verificaFontiNuoviLuoghi || o.verificaFontiRisultati) {
      const consultate = new Map<string, { titolo: string; url: string }>();
      for (const b of contenutoFinale) {
        if (b.type !== 'web_search_tool_result' || !Array.isArray(b.content)) continue;
        for (const f of b.content) {
          const url = urlFonte(f.url);
          if (url) consultate.set(url, { titolo: f.title, url });
        }
      }
      if (o.verificaFontiNuoviLuoghi && Array.isArray(json?.nuovi_luoghi)) {
        for (const l of json.nuovi_luoghi as { fonte_url?: string | null }[]) {
          const url = urlFonte(l.fonte_url ?? undefined);
          l.fonte_url = url && consultate.has(url) ? url : null;
        }
      }
      if (o.verificaFontiRisultati && Array.isArray(json?.risultati)) {
        for (const l of json.risultati as { fonte?: { titolo: string; url: string; data: string } | null }[]) {
          const url = urlFonte(l.fonte?.url);
          const vera = url && consultate.get(url);
          l.fonte = vera ? { ...vera, data: new Date().toISOString().slice(0, 10) } : null;
        }
      }
      const viste = new Set<string>();
      if (o.verificaFonti && Array.isArray(json?.fonti)) json.fonti = (json.fonti as { url?: string }[]).flatMap((f) => {
        const url = urlFonte(f?.url);
        if (!url || viste.has(url) || !consultate.has(url)) return [];
        viste.add(url);
        return [{ ...consultate.get(url), data: new Date().toISOString().slice(0, 10) }];
      }).slice(0, 5);
    }
    return json as T;
  } catch { throw new ErroreAI('risposta', 'Risposta non leggibile. Riprovate.'); }
}

function urlFonte(raw?: string): string | undefined {
  try {
    const u = new URL(raw ?? '');
    if (u.protocol !== 'https:' || u.username || u.password) return undefined;
    u.hash = '';
    return u.href;
  } catch { return undefined; }
}
