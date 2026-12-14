// Quale modello usa ogni compito. Lo decide l'app, non l'utente:
// l'utente sceglie al massimo il livello (guida allo sviluppo, "Assistenti AI e dati").

export type Livello = 'essenziale' | 'bilanciato' | 'massimo';
export type Compito = 'sistema' | 'consulente' | 'guida' | 'cercatore' | 'sentinella';
export type Modello = 'claude-haiku-5-5' | 'claude-sonnet-5-5' | 'claude-opus-5-5';
export type Sforzo = 'low' | 'medium' | 'high' | 'xhigh';

export interface Scelta { modello: Modello; sforzo: Sforzo }

const TABELLA: Record<Compito, Record<Livello, Scelta>> = {
  // leggere conferme, PDF e screenshot, smistare le frasi libere
  sistema: {
    essenziale: { modello: 'claude-haiku-5-5', sforzo: 'low' },
    bilanciato: { modello: 'claude-haiku-5-5', sforzo: 'medium' },
    massimo: { modello: 'claude-haiku-5-5', sforzo: 'high' },
  },
  consulente: {
    essenziale: { modello: 'claude-sonnet-5-5', sforzo: 'medium' },
    bilanciato: { modello: 'claude-opus-5-5', sforzo: 'high' },
    massimo: { modello: 'claude-opus-5-5', sforzo: 'xhigh' },
  },
  guida: {
    essenziale: { modello: 'claude-haiku-5-5', sforzo: 'medium' },
    bilanciato: { modello: 'claude-sonnet-5-5', sforzo: 'medium' },
    massimo: { modello: 'claude-opus-5-5', sforzo: 'medium' },
  },
  cercatore: {
    essenziale: { modello: 'claude-sonnet-5-5', sforzo: 'low' },
    bilanciato: { modello: 'claude-sonnet-5-5', sforzo: 'medium' },
    massimo: { modello: 'claude-opus-5-5', sforzo: 'high' },
  },
  sentinella: {
    essenziale: { modello: 'claude-sonnet-5-5', sforzo: 'medium' },
    bilanciato: { modello: 'claude-opus-5-5', sforzo: 'high' },
    massimo: { modello: 'claude-opus-5-5', sforzo: 'xhigh' },
  },
};

export function sceltaPer(compito: Compito, livello: Livello): Scelta {
  return TABELLA[compito][livello];
}

export function nomeBreve(m: Modello): string {
  return { 'claude-haiku-5-5': 'Haiku', 'claude-sonnet-5-5': 'Sonnet', 'claude-opus-5-5': 'Opus' }[m];
}

export const LIVELLI: { id: Livello; nome: string; testo: string }[] = [
  { id: 'essenziale', nome: 'Essenziale', testo: 'Spende meno. Risposte buone per le cose di tutti i giorni.' },
  { id: 'bilanciato', nome: 'Bilanciato', testo: 'Consigliato. Il modello più forte solo dove serve ragionare.' },
  { id: 'massimo', nome: 'Massimo', testo: 'Il meglio ovunque. Costa di più e a volte è più lento.' },
];
