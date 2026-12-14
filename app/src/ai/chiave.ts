// Verifica della chiave di Claude: chiede l'elenco dei modelli, che non consuma token e non costa nulla.
import type { EsitoChiave } from '../dati/db';

export function formaValida(chiave: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(chiave.trim());
}

export async function verificaChiave(chiave: string): Promise<EsitoChiave> {
  if (!navigator.onLine) return 'senza-rete';
  const { default: Anthropic, AuthenticationError, PermissionDeniedError, APIConnectionError } = await import('@anthropic-ai/sdk');
  // La chiave è dell'utente e resta sul suo telefono: per questo l'SDK può girare nel browser.
  const client = new Anthropic({ apiKey: chiave.trim(), dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 15_000 });
  try {
    await client.models.list({ limit: 1 });
    return 'verificata';
  } catch (e) {
    if (e instanceof AuthenticationError || e instanceof PermissionDeniedError) return 'non-valida';
    if (e instanceof APIConnectionError) return 'senza-rete';
    return 'errore';
  }
}
