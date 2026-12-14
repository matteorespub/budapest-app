// I dodici oggetti del viaggio (specifica tecnica). In questa fetta servono solo come contratto:
// le schermate che li usano arrivano dalla fetta 1 in poi.

export type Id = string;
export type Classe = 'libero' | 'seServe' | 'mai';

export interface Viaggio { id: Id; destinazione: string; dal: string; al: string; fuso: string; valuta: string; centro: { lat: number; lng: number } }
export interface Persona { id: Id; nome?: string; telefono: 'questo' | 'altro' }
export interface Luogo { id: Id; nome: string; lat: number; lng: number; stato: 'idea' | 'parco' | 'piano' | 'visitato' | 'scartato'; fonte?: string; controllato?: string }
export interface Giorno { id: Id; data: string; titolo?: string; copertina?: Id }
export interface Tappa { id: Id; giorno: Id; luogo: Id; inizio?: string; durataMin: number; orarioFisso?: boolean }
export interface Spostamento { id: Id; da: Id; a: Id; mezzo: 'piedi' | 'metro' | 'tram' | 'bus' | 'taxi' | 'treno' | 'aereo'; minuti: number; linea?: string }
export interface Prenotazione { id: Id; tipo: 'volo' | 'alloggio' | 'treno' | 'trasferimento' | 'biglietto'; inizio: string; fine?: string; codice?: string /* classe "mai" */ }
export interface Documento { id: Id; nome: string; blob?: Blob /* resta sul telefono */ }
export interface Avviso { id: Id; tipo: string; creato: string; fonte: string; stato: 'nuovo' | 'deciso' | 'rimandato' }
export interface Proposta { id: Id; autore: 'consulente' | 'guida' | 'cercatore' | 'sentinella' | 'utente'; creata: string; stato: 'aperta' | 'applicata' | 'scartata'; telefono: string }
export interface Ricerca { id: Id; tipo: string; testo: string; creata: string }
export interface Nota { id: Id; testo: string; creata: string; telefono: string }
