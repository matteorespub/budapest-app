// Verifica della chiave di Claude: chiede l'elenco dei modelli, che non consuma token e non costa nulla.
import type { EsitoChiave } from '../dati/db';

/**
 * Pulisce ciò che si incolla: spazi, a capo e caratteri invisibili, e prende solo la chiave
 * anche se è dentro altro testo (per esempio "ANTHROPIC_API_KEY=sk-ant-...").
 */
export function pulisciChiave(testo: string): string {
  const t = testo.replace(/[\s\u200B-\u200D\uFEFF\u00A0]/g, '');
  return t.match(/sk-ant-[A-Za-z0-9_-]+/)?.[0] ?? t;
}

/** Perché la forma non va, in parole; null se va bene. */
export function problemaForma(testo: string): string | null {
  const k = pulisciChiave(testo);
  if (!k) return null;
  if (!k.startsWith('sk-ant-')) return 'Di solito una chiave di Claude inizia con sk-ant-: controllate di aver copiato la chiave e non il suo nome. Potete comunque provare.';
  if (k.length < 40) return 'Sembra corta: una chiave è lunga circa 100 caratteri. Potete comunque provare.';
  return null;
}

export function formaValida(chiave: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(pulisciChiave(chiave));
}

export interface Verifica { esito: EsitoChiave; dettaglio?: string }

export async function verificaChiave(testo: string): Promise<Verifica> {
  if (!navigator.onLine) return { esito: 'senza-rete' };
  const chiave = pulisciChiave(testo);
  const { default: Anthropic, AuthenticationError, PermissionDeniedError, APIConnectionError, APIError } = await import('@anthropic-ai/sdk');
  // La chiave è dell'utente e resta sul suo telefono: per questo l'SDK può girare nel browser.
  const client = new Anthropic({ apiKey: chiave, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 15_000 });
  try {
    await client.models.list({ limit: 1 });
    return { esito: 'verificata' };
  } catch (e) {
    if (e instanceof AuthenticationError || e instanceof PermissionDeniedError) return { esito: 'non-valida' };
    if (e instanceof APIConnectionError) return { esito: 'senza-rete' };
    // si dice cosa ha risposto Claude, così si capisce cosa sistemare
    const msg = e instanceof APIError ? `${e.status ?? ''} ${(e.error as { error?: { message?: string } } | undefined)?.error?.message ?? e.message}`.trim() : String(e);
    if (/workspace/i.test(msg)) return { esito: 'errore', dettaglio: 'La chiave è stata creata per tutta l\'organizzazione. Createne una nuova scegliendo un workspace (per esempio Default).' };
    if (/credit|billing|balance/i.test(msg)) return { esito: 'errore', dettaglio: 'Sul conto Anthropic non c\'è credito: aggiungetelo in Billing della console.' };
    return { esito: 'errore', dettaglio: `Risposta di Claude: ${msg.slice(0, 160)}` };
  }
}
