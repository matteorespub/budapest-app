// Destinazioni conosciute dall'app senza servizi esterni. Dati stabili (coordinate, fuso, valuta, aeroporti).
// Altre città arriveranno con Google Places; per ora l'app dice chiaramente che non le conosce.

/** indirizzo: per i percorsi con i mezzi si parte dal terminal, non dal centro della pista (le coordinate dell'aeroporto stanno dentro il recinto) */
export interface Aeroporto { codice: string; nome: string; lat: number; lng: number; indirizzo?: string }
export interface Destinazione {
  id: string; nome: string; paese: string; lat: number; lng: number; fuso: string; valuta: 'HUF' | 'EUR' | 'CZK' | 'PLN' | 'GBP' | 'CHF' | 'DKK';
  aeroporti: Aeroporto[];
  /** cucina e bevande del posto, per i criteri di Cerca (mai quelli di un'altra città) */
  locale?: Locale;
}
export interface Locale { cucina: string; piatti: string; bere: string; vini: string; abitanti: string }
const LOCALI: Record<string, Locale> = {
  budapest: { cucina: 'Ungherese tradizionale', piatti: 'gulasch, pörkölt, lángos', bere: 'Vino ungherese', vini: 'Tokaj, Eger', abitanti: 'gli ungheresi' },
  vienna: { cucina: 'Viennese tradizionale', piatti: 'Schnitzel, Tafelspitz, gulasch', bere: 'Vino austriaco', vini: 'Grüner Veltliner', abitanti: 'i viennesi' },
  praga: { cucina: 'Ceca tradizionale', piatti: 'svíčková, knedlíky, guláš', bere: 'Birra ceca', vini: 'Pilsner, lager', abitanti: 'i praghesi' },
  cracovia: { cucina: 'Polacca tradizionale', piatti: 'pierogi, żurek, bigos', bere: 'Vodka e birra polacca', vini: 'nalewka', abitanti: 'i polacchi' },
  berlino: { cucina: 'Tedesca tradizionale', piatti: 'Currywurst, Eisbein, Kartoffelsalat', bere: 'Birra tedesca', vini: 'Berliner Weisse', abitanti: 'i berlinesi' },
  parigi: { cucina: 'Francese tradizionale', piatti: 'bistrot, steak frites, soupe à l\'oignon', bere: 'Vino francese', vini: 'Borgogna, Bordeaux', abitanti: 'i parigini' },
  lisbona: { cucina: 'Portoghese tradizionale', piatti: 'bacalhau, sardine, bifana', bere: 'Vino portoghese', vini: 'vinho verde, Porto', abitanti: 'i lisbonesi' },
  londra: { cucina: 'Britannica tradizionale', piatti: 'fish and chips, pie, roast', bere: 'Birra inglese', vini: 'ale, bitter', abitanti: 'i londinesi' },
  amsterdam: { cucina: 'Olandese tradizionale', piatti: 'stamppot, bitterballen, haring', bere: 'Birra olandese', vini: 'jenever, birre locali', abitanti: 'gli olandesi' },
  copenaghen: { cucina: 'Danese tradizionale', piatti: 'smørrebrød, frikadeller', bere: 'Birra danese', vini: 'birre artigianali', abitanti: 'i danesi' },
};
/** Cucina e bevande del posto; per una città sconosciuta, parole generiche (mai quelle di Budapest). */
export function localeDi(d: { id?: string } | null | undefined): Locale {
  return (d?.id && LOCALI[d.id]) || { cucina: 'Cucina del posto', piatti: 'i piatti tipici della città', bere: 'Vino locale', vini: 'del posto', abitanti: 'quelli del posto' };
}

export const DESTINAZIONI: Destinazione[] = [
  { id: 'budapest', nome: 'Budapest', paese: 'Ungheria', lat: 47.4979, lng: 19.0402, fuso: 'Europe/Budapest', valuta: 'HUF',
    aeroporti: [{ codice: 'BUD', nome: 'Aeroporto Ferenc Liszt', lat: 47.4369, lng: 19.2556, indirizzo: 'Budapest Liszt Ferenc International Airport Terminal 2, Budapest' }] },
  { id: 'vienna', nome: 'Vienna', paese: 'Austria', lat: 48.2082, lng: 16.3738, fuso: 'Europe/Vienna', valuta: 'EUR',
    aeroporti: [{ codice: 'VIE', nome: 'Aeroporto di Vienna-Schwechat', lat: 48.1103, lng: 16.5697 }] },
  { id: 'praga', nome: 'Praga', paese: 'Repubblica Ceca', lat: 50.0755, lng: 14.4378, fuso: 'Europe/Prague', valuta: 'CZK',
    aeroporti: [{ codice: 'PRG', nome: 'Aeroporto Václav Havel', lat: 50.1008, lng: 14.26 }] },
  { id: 'cracovia', nome: 'Cracovia', paese: 'Polonia', lat: 50.0647, lng: 19.945, fuso: 'Europe/Warsaw', valuta: 'PLN',
    aeroporti: [{ codice: 'KRK', nome: 'Aeroporto Giovanni Paolo II', lat: 50.0777, lng: 19.7848 }] },
  { id: 'berlino', nome: 'Berlino', paese: 'Germania', lat: 52.52, lng: 13.405, fuso: 'Europe/Berlin', valuta: 'EUR',
    aeroporti: [{ codice: 'BER', nome: 'Aeroporto di Berlino Brandeburgo', lat: 52.3667, lng: 13.5033 }] },
  { id: 'parigi', nome: 'Parigi', paese: 'Francia', lat: 48.8566, lng: 2.3522, fuso: 'Europe/Paris', valuta: 'EUR',
    aeroporti: [{ codice: 'CDG', nome: 'Aeroporto Charles de Gaulle', lat: 49.0097, lng: 2.5479 }, { codice: 'ORY', nome: 'Aeroporto di Orly', lat: 48.7262, lng: 2.3652 }] },
  { id: 'lisbona', nome: 'Lisbona', paese: 'Portogallo', lat: 38.7223, lng: -9.1393, fuso: 'Europe/Lisbon', valuta: 'EUR',
    aeroporti: [{ codice: 'LIS', nome: 'Aeroporto Humberto Delgado', lat: 38.7742, lng: -9.1342 }] },
  { id: 'londra', nome: 'Londra', paese: 'Regno Unito', lat: 51.5072, lng: -0.1276, fuso: 'Europe/London', valuta: 'GBP',
    aeroporti: [{ codice: 'STN', nome: 'Aeroporto di Stansted', lat: 51.886, lng: 0.2389 }, { codice: 'LGW', nome: 'Aeroporto di Gatwick', lat: 51.1537, lng: -0.1821 }] },
  { id: 'amsterdam', nome: 'Amsterdam', paese: 'Paesi Bassi', lat: 52.3676, lng: 4.9041, fuso: 'Europe/Amsterdam', valuta: 'EUR',
    aeroporti: [{ codice: 'AMS', nome: 'Aeroporto di Schiphol', lat: 52.3105, lng: 4.7683 }] },
  { id: 'copenaghen', nome: 'Copenaghen', paese: 'Danimarca', lat: 55.6761, lng: 12.5683, fuso: 'Europe/Copenhagen', valuta: 'DKK',
    aeroporti: [{ codice: 'CPH', nome: 'Aeroporto di Kastrup', lat: 55.618, lng: 12.6508 }] },
];

const pulisci = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const ALIAS: Record<string, string> = { budapesti: 'budapest', wien: 'vienna', prague: 'praga', praha: 'praga', krakow: 'cracovia', berlin: 'berlino', paris: 'parigi', lisbon: 'lisbona', lisboa: 'lisbona', london: 'londra', copenhagen: 'copenaghen', kobenhavn: 'copenaghen' };

export function cercaDestinazione(testo: string): Destinazione | null {
  const t = pulisci(testo);
  if (!t) return null;
  const id = ALIAS[t] ?? t;
  return DESTINAZIONI.find((d) => d.id === id || pulisci(d.nome) === id) ?? null;
}

// ---------- sicurezza: numero d'emergenza, frase per il taxi, ambasciata (Strumenti → Sicurezza) ----------
export interface Sicurezza {
  /** numero unico d'emergenza; null = da verificare */
  emergenze: string | null;
  /** la frase da mostrare al taxi nella lingua del posto, con la traduzione; null se non la conosciamo */
  taxi: { frase: string; lingua: string } | null;
  /** "Ambasciata d'Italia a Budapest"; per le città non capitali l'ambasciata sta nella capitale */
  ambasciata: string;
  /** ricerca da aprire per indirizzo e telefono (non li scriviamo a memoria) */
  cerca: string;
}
const TAXI: Record<string, [string, string]> = {
  budapest: ['Kérem, vigyen el erre a címre:', 'ungherese'],
  vienna: ['Bitte bringen Sie mich zu dieser Adresse:', 'tedesco'],
  berlino: ['Bitte bringen Sie mich zu dieser Adresse:', 'tedesco'],
  praga: ['Prosím, odvezte mě na tuto adresu:', 'ceco'],
  cracovia: ['Proszę mnie zawieźć pod ten adres:', 'polacco'],
  parigi: ["Pouvez-vous m'emmener à cette adresse, s'il vous plaît ?", 'francese'],
  lisbona: ['Por favor, leve-me a esta morada:', 'portoghese'],
  londra: ['Please take me to this address:', 'inglese'],
  amsterdam: ['Wilt u mij naar dit adres brengen?', 'olandese'],
  copenaghen: ['Vil du køre mig til denne adresse?', 'danese'],
};
const SEDE_AMBASCIATA: Record<string, string> = { cracovia: 'a Varsavia', amsterdam: "all'Aia" };
/** Dati di sicurezza della destinazione. Il 112 vale in tutta l'Unione europea; nel Regno Unito anche il 999. Fuori da qui: "da verificare". */
export function sicurezzaDi(d: { id?: string; nome: string; paese?: string } | null | undefined): Sicurezza {
  const UE = ['budapest', 'vienna', 'praga', 'cracovia', 'berlino', 'parigi', 'lisbona', 'amsterdam', 'copenaghen'];
  const id = d?.id ?? '';
  const t = TAXI[id];
  const dove = SEDE_AMBASCIATA[id] ?? (d?.nome ? `a ${d.nome}` : '');
  return {
    emergenze: UE.includes(id) ? '112' : id === 'londra' ? '999 o 112' : null,
    taxi: t ? { frase: t[0], lingua: t[1] } : null,
    ambasciata: id in TAXI ? `Ambasciata d'Italia ${dove}` : "Ambasciata d'Italia",
    cerca: `https://www.google.com/search?q=${encodeURIComponent(`Ambasciata d'Italia ${d?.paese ?? d?.nome ?? ''}`.trim())}`,
  };
}
/** Nome della valuta per le frasi ("si paga in euro"). */
export const NOME_VALUTA: Record<Destinazione['valuta'], string> = { HUF: 'fiorini', EUR: 'euro', CZK: 'corone ceche', PLN: 'złoty', GBP: 'sterline', CHF: 'franchi svizzeri', DKK: 'corone danesi' };
