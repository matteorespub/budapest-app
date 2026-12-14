// Simulazione della ricerca web di Claude (chiediJSON con ricercaWeb): esempio pronto per Prepara e Cerca.
// Chiave 'ricerca.luogo'. Risponde nella forma { risultati: [...], nota } usando il catalogo simulato;
// chi scrive la funzione vera può usare questa forma o registrare la propria simulazione con un'altra chiave.

import { registraSimulazione, fontiSimulate } from '../simulato';
import { cercaNelCatalogo } from '../../servizi/catalogo-simulato';

/** Luoghi che nel catalogo non ci sono e che solo la ricerca web "trova". Posizione approssimata: da confermare sulla mappa. */
const SOLO_WEB = [
  { chiavi: ['zoo cafe', 'zoo café', 'zoocafe'], nome: 'Zoo Café', lat: 47.4999, lng: 19.0627, tipo: 'locale', zona: 'Erzsébetváros', durata: 90, nota: 'Caffè con animali esotici nel quartiere ebraico; ingresso a orario, meglio prenotare.' },
];

registraSimulazione('ricerca.luogo', (r) => {
  const q = String((r.dati as { testo?: string } | undefined)?.testo ?? r.testo).toLowerCase();
  const web = SOLO_WEB.filter((x) => x.chiavi.some((k) => q.includes(k)));
  const cat = web.length ? [] : cercaNelCatalogo(q, 3);
  const risultati = [...web, ...cat].map((x) => ({ nome: x.nome, lat: x.lat, lng: x.lng, tipo: x.tipo, zona: x.zona, durata: x.durata, nota: x.nota, fonte: fontiSimulate(x.nome)[0] }));
  return { risultati, nota: risultati.length ? (risultati.length > 1 ? `Ho trovato ${risultati.length} posti che corrispondono: scegliete quello giusto.` : 'Trovato sul web: controllate la posizione sulla mappa.') : 'Sul web non ho trovato niente di sicuro con questo nome: provate con un link di Google Maps.' };
});
