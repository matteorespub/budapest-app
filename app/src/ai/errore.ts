// Errore di Claude con il tipo, così le schermate sanno cosa dire. ('tetto' = la richiesta supererebbe un tetto di spesa)
export class ErroreAI extends Error {
  constructor(public tipo: 'chiave' | 'rete' | 'rifiuto' | 'troppo-lungo' | 'risposta' | 'tetto' | 'altro', msg: string) { super(msg); }
}
