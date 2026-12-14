// Unico punto da cui l'app chiama Claude: sceglie il modello per compito, registra la spesa.
import type Anthropic from '@anthropic-ai/sdk';
import { sceltaPer, type Compito, type Livello } from '../motore/modelli';
import { registraSpesa } from '../dati/db';

export class ErroreAI extends Error {
  constructor(public tipo: 'chiave' | 'rete' | 'rifiuto' | 'troppo-lungo' | 'risposta' | 'altro', msg: string) { super(msg); }
}

export async function client(chiave: string): Promise<Anthropic> {
  const { default: A } = await import('@anthropic-ai/sdk');
  return new A({ apiKey: chiave, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 90_000 });
}

/** Chiede a Claude una risposta in formato JSON fisso. */
export async function chiediJSON<T>(o: {
  chiave: string; livello: Livello; compito: Compito; sistema: string;
  contenuto: Anthropic.ContentBlockParam[]; schema: Record<string, unknown>; maxToken?: number;
  /** risposte lunghe (il Consulente): si riceve a flusso, così la richiesta non scade */
  flusso?: boolean;
}): Promise<T> {
  if (!navigator.onLine) throw new ErroreAI('rete', 'Nessuna rete.');
  const { modello, sforzo } = sceltaPer(o.compito, o.livello);
  const sdk = await import('@anthropic-ai/sdk');
  const c = await client(o.chiave);
  let r: Anthropic.Message;
  try {
    const corpo = {
      model: modello, max_tokens: o.maxToken ?? 8000, system: o.sistema,
      messages: [{ role: 'user' as const, content: o.contenuto }],
      output_config: { effort: sforzo, format: { type: 'json_schema' as const, schema: o.schema } },
    };
    r = o.flusso ? await c.messages.stream(corpo, { timeout: 600_000 }).finalMessage() : await c.messages.create(corpo);
  } catch (e) {
    if (e instanceof sdk.AuthenticationError || e instanceof sdk.PermissionDeniedError) throw new ErroreAI('chiave', 'Claude non accetta la chiave.');
    if (e instanceof sdk.APIConnectionError) throw new ErroreAI('rete', 'Claude non è raggiungibile.');
    if (e instanceof sdk.RateLimitError) throw new ErroreAI('altro', 'Troppe richieste a Claude in poco tempo. Riprovate tra un minuto.');
    const det = e instanceof sdk.APIError ? `${e.status ?? ''} ${(e.error as { error?: { message?: string } } | undefined)?.error?.message ?? ''}`.trim() : '';
    if (/credit|billing|balance/i.test(det)) throw new ErroreAI('altro', 'Sul conto Anthropic non c\'è credito: aggiungetelo in Billing della console.');
    throw new ErroreAI('altro', `Claude ha risposto con un errore${det ? ` (${det.slice(0, 120)})` : ''}. Riprovate tra poco.`);
  }
  const u = r.usage;
  await registraSpesa({ quando: new Date().toISOString(), compito: o.compito, consumo: {
    modello, input: u.input_tokens, output: u.output_tokens, cacheLettura: u.cache_read_input_tokens ?? 0, cacheScrittura: u.cache_creation_input_tokens ?? 0 } }).catch(() => {});
  if (r.stop_reason === 'refusal') throw new ErroreAI('rifiuto', 'Claude non ha voluto leggere questo contenuto.');
  if (r.stop_reason === 'max_tokens') throw new ErroreAI('troppo-lungo', 'Il documento è troppo lungo: provate con una parte sola.');
  const testo = r.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('');
  try { return JSON.parse(testo) as T; } catch { throw new ErroreAI('risposta', 'Risposta non leggibile. Riprovate.'); }
}
