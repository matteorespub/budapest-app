// Simulazione della verifica online dei mezzi (chiave 'mezzi.verifica').
import { registraSimulazione } from '../simulato';

registraSimulazione('mezzi.verifica', (r) => {
  const d = r.dati as { citta: string; da: string; a: string; trovate: string[] };
  const oggi = new Date().toISOString().slice(0, 10);
  const aeroporto = /aeroporto|airport/i.test(`${d.da} ${d.a}`);
  const c100 = d.trovate.some((t) => /100E/i.test(t));
  if (/budapest/i.test(d.citta) && aeroporto && !c100) return {
    risposta: 'Le corse trovate funzionano, ma c\'è un\'alternativa più comoda: il bus espresso 100E va dal Terminal 2 al centro senza cambi. Serve un biglietto apposta.',
    alternative: [{ linee: 'Bus 100E', descrizione: 'Terminal 2 → Kálvin tér → Deák Ferenc tér, senza fermate intermedie; ogni 10-20 minuti.', minuti: 40, biglietto: 'Biglietto aeroporto 2.500 Ft, a bordo con la carta o nell\'app BudapestGO' }],
    fonti: [{ titolo: 'BKK · Airport express 100E (simulato)', url: 'https://bkk.hu/en/travel-information/airport-express/', data: oggi }] };
  return { risposta: 'Ho controllato: le corse trovate dall\'app sono già le più comode tra questi due punti.', alternative: [],
    fonti: [{ titolo: 'Azienda dei trasporti (simulato)', url: 'https://www.google.com/maps', data: oggi }] };
});
