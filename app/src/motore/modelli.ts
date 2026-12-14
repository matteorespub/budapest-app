// Quale modello usa ogni compito. Lo decide l'app, non l'utente:
// l'utente sceglie al massimo il livello (guida allo sviluppo, "Assistenti AI e dati").

export type Livello = 'essenziale' | 'bilanciato' | 'massimo';
// 'proponi' (costruire l'itinerario) è separato dal resto del Consulente: è l'unico posto dove serve Opus.
export type Compito = 'sistema' | 'consulente' | 'proponi' | 'guida' | 'cercatore' | 'sentinella';
export type Modello = 'claude-haiku-5-5' | 'claude-sonnet-5-5' | 'claude-opus-5-5';
export type Sforzo = 'low' | 'medium' | 'high' | 'xhigh';

export interface Scelta { modello: Modello; sforzo: Sforzo }

const H = 'claude-haiku-5-5', S = 'claude-sonnet-5-5', O = 'claude-opus-5-5';
const x = (modello: Modello, sforzo: Sforzo): Scelta => ({ modello, sforzo });

// Regola approvata da Matteo (14 dic): Opus solo per Proponi, Sonnet per Chiarisci/Rivedi/Cercatore/Guida,
// Haiku per leggere documenti e smistare. "Essenziale" è un gradino sotto, "Massimo" uno sopra.
const TABELLA: Record<Compito, Record<Livello, Scelta>> = {
  // leggere conferme, PDF e screenshot, smistare le frasi libere
  sistema: { essenziale: x(H, 'low'), bilanciato: x(H, 'low'), massimo: x(H, 'medium') },
  // Chiarisci, Rivedi, scheda di un luogo
  consulente: { essenziale: x(S, 'low'), bilanciato: x(S, 'medium'), massimo: x(S, 'high') },
  // costruire l'itinerario
  proponi: { essenziale: x(S, 'medium'), bilanciato: x(O, 'medium'), massimo: x(O, 'high') },
  guida: { essenziale: x(H, 'medium'), bilanciato: x(S, 'low'), massimo: x(S, 'high') },
  cercatore: { essenziale: x(S, 'low'), bilanciato: x(S, 'medium'), massimo: x(O, 'medium') },
  sentinella: { essenziale: x(S, 'low'), bilanciato: x(S, 'medium'), massimo: x(O, 'medium') },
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
