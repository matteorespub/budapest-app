import { describe, it, expect } from 'vitest';
import { simulazione, simulatoAttivo, claudeDisponibile, type RichiestaSimulata } from './simulato';
import './simulazioni/consulente';
import './simulazioni/prenotazioni';
import './simulazioni/ricerca';
import { CATALOGO, cercaNelCatalogo, luogoDalCatalogo } from '../servizi/catalogo-simulato';
import { giornoSettimana, orariDel } from '../motore/piano';
import type { Quadro } from './consulente';

const richiesta = (dati: unknown, testo = ''): RichiestaSimulata => ({ compito: 'consulente', sistema: '', testo, contenuto: [{ type: 'text', text: testo }], schema: {}, dati, conAllegato: false });
const giorni = ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];
const scelti = ['cat-parlamento', 'cat-bastione', 'cat-szechenyi', 'cat-gellert', 'cat-sinagoga', 'cat-mercato', 'cat-szimpla', 'cat-basilica'];
const zoo = { ...luogoDalCatalogo(CATALOGO[0], '2026-12-14'), id: 'zoo', nome: 'Zoo Café', tipo: 'locale' as const, nota: 'caffè con animali', orari: null, fisso: { data: '2026-12-17', ora: 900 } };
const quadro: Quadro = {
  citta: 'Budapest', persone: 2, zonaAlloggio: 'Erzsébetváros',
  giorni: giorni.map((data, i) => ({ data, nota: i === 0 ? 'arrivo in alloggio verso le 21:40' : i === 5 ? "lasciate l'alloggio alle 13:25" : undefined,
    meteo: { data, min: -2, max: 4, pioggia: data === '2026-12-17' ? [13, 14, 15, 16] : [], neve: false, sintesi: data === '2026-12-17' ? 'pioggia' : 'nuvoloso' } })),
  luoghi: [...scelti.map((id) => luogoDalCatalogo(CATALOGO.find((c) => c.id === id)!, '2026-12-14')), zoo],
  idee: [{ id: 'i1', testo: 'terme', aggiunta: '2026-12-14' }],
};

describe('Claude simulato', () => {
  it('attivo finché non c\'è una chiave; con la chiave segue la scelta', () => {
    expect(simulatoAttivo({})).toBe(true);
    expect(simulatoAttivo({ claudeSimulato: false })).toBe(true);
    // chiave salvata ma interruttore mai toccato (anteprima vecchia): resta simulato
    expect(simulatoAttivo({ chiave: 'sk-ant-x' })).toBe(true);
    expect(simulatoAttivo({ chiave: 'sk-ant-x', claudeSimulato: false })).toBe(false);
    expect(simulatoAttivo({ chiave: 'sk-ant-x', claudeSimulato: true })).toBe(true);
    expect(claudeDisponibile({})).toBe(true);
  });

  it('Chiarisci: cinque domande, la prima scioglie il doppione delle terme, lettura dell\'idea', () => {
    const r = simulazione('consulente.chiarisci')!(richiesta(quadro)) as { domande: { id: string; opzioni: { id: string }[] }[]; criteri: { titolo: string }[]; idee: { lettura: string }[] };
    expect(r.domande).toHaveLength(5);
    expect(r.domande[0].opzioni.map((o) => o.id)).toEqual(['cat-szechenyi', 'cat-gellert', 'tutte']);
    expect(r.domande.find((d) => d.id === 'sere')!.opzioni.map((o) => o.id)).toContain('notte');
    expect(r.criteri.map((c) => c.titolo)).toContain('Orari già presi');
    expect(r.idee[0].lettura).toContain('Széchenyi');
  });

  it('Raccogli: Zoo Café cercato sul web (due candidati con fonte), "terme" diventa tre opzioni, un\'idea resta idea', () => {
    const zooR = simulazione('consulente.capisci')!(richiesta({ testo: 'Zoo Café', parco: [] })) as { genere: string; risultati: { nome: string; fonte: { url: string } }[] };
    expect(zooR.genere).toBe('luogo');
    expect(zooR.risultati.map((x) => x.nome)).toEqual(['Zoo Café', 'Zoo di Budapest (Állatkert)']);
    expect(zooR.risultati[0].fonte.url).toMatch(/^https:/);
    const terme = simulazione('consulente.capisci')!(richiesta({ testo: 'terme', parco: [] })) as { genere: string; risultati: { differenza: string }[] };
    expect(terme.genere).toBe('tipo');
    expect(terme.risultati).toHaveLength(3);
    expect(terme.risultati.every((x) => x.differenza)).toBe(true);
    expect((simulazione('consulente.capisci')!(richiesta({ testo: 'una vista sulla città di sera', parco: [] })) as { genere: string }).genere).toBe('idea');
    expect((simulazione('consulente.capisci')!(richiesta({ testo: 'Xyzzy', parco: [] })) as { genere: string }).genere).toBe('nessuno');
  });

  it('Proponi usa il parco vero, rispetta chiusure, pioggia e prenotazioni', () => {
    const r = simulazione('consulente.proponi')!(richiesta({ quadro, giorniViaggio: giorni, risposte: 'Che ritmo? → Equilibrato\nQuali terme? → Terme Széchenyi\nSere? → Locali e vita notturna' })) as
      { giorni: { data: string; voci: { luogo_id: string | null; ora_fissa: string | null }[] }[]; fuori: { luogo_id: string }[] };
    const ids = new Set(quadro.luoghi.map((l) => l.id));
    const usati = r.giorni.flatMap((g) => g.voci.map((v) => v.luogo_id)).filter((x): x is string => !!x);
    expect(usati.every((x) => ids.has(x))).toBe(true);
    expect(new Set(usati).size).toBe(usati.length);
    expect(r.fuori.map((f) => f.luogo_id)).toContain('cat-gellert');
    for (const g of r.giorni) for (const v of g.voci) {
      const l = quadro.luoghi.find((x) => x.id === v.luogo_id);
      if (l) { const o = orariDel(l, giornoSettimana(g.data)); expect(o === null || o.length > 0).toBe(true); }
    }
    const gio = r.giorni.find((g) => g.data === '2026-12-17')!;
    expect(gio.voci.find((v) => v.luogo_id === 'zoo')?.ora_fissa).toBe('15:00');
    expect(r.giorni[0].voci).toHaveLength(0); // si arriva alle 21:40
    expect(r.giorni.slice(1, -1).every((g) => g.voci.some((v) => (v as { sera?: boolean }).sera))).toBe(true); // una sera vera, dopo cena
  });

  it('Rivedi "più leggero" toglie una tappa senza orario fisso', () => {
    const piano = { giorni: [{ data: '2026-12-16', titolo: 'x', voci: [{ id: 'a', luogoId: 'cat-parlamento', durata: 90, bloccata: 600 }, { id: 'b', luogoId: 'cat-bastione', durata: 45 }] }], criteri: { inizio: 570, limitePiedi: 20, pranzo: true, cena: true }, confermati: [], note: [], aggiornato: '' };
    const r = simulazione('consulente.rivedi')!(richiesta({ quadro, piano, richiesta: 'oggi più leggero', giorno: '2026-12-16' })) as { giorni: { voci: { luogo_id: string | null }[] }[] };
    expect(r.giorni[0].voci.map((v) => v.luogo_id)).toEqual(['cat-parlamento', null]);
  });

  it('prenotazioni da testo: volo con segnaposto, date e orari letti', () => {
    const t = '<conferma>\nRyanair FR 4517 Bari-Budapest 15/12/2026 18:40-20:20. Ritorno FR 4518 20/12/2026 16:00-17:40. 2 passeggeri. Codice [CODICE_1]. Totale 212,40 €\n</conferma>';
    const r = simulazione('prenotazioni.leggi')!({ ...richiesta({ viaggio: { dal: '2026-12-15' } }, t), compito: 'sistema' }) as { prenotazioni: { numero: string; codice: string; partenza: { data: string; ora: string }; arrivo: { ora: string } }[] };
    expect(r.prenotazioni).toHaveLength(2);
    expect(r.prenotazioni[0]).toMatchObject({ numero: 'FR 4517', codice: '[CODICE_1]', partenza: { data: '2026-12-15', ora: '18:40' }, arrivo: { ora: '20:20' } });
    expect(r.prenotazioni[1].partenza).toMatchObject({ data: '2026-12-20', ora: '16:00' });
  });

  it('prenotazioni da PDF dell\'alloggio: nome, via, orari giusti (non la data di emissione)', () => {
    const t = '<conferma>\nKlauzál Corner Apartman\nEmessa il 2 novembre 2026\nNumero di prenotazione [CODICE_1]\nOspiti 2 adulti\nArrivo (check-in) martedì 15 dicembre 2026, dalle 15:00 alle 22:00\nPartenza (check-out) domenica 20 dicembre 2026, entro le 10:00\nIndirizzo Dob utca 61, 1. emelet 4, 1074 Budapest\nTotale pagato 420,20 €\n</conferma>';
    const r = simulazione('prenotazioni.leggi')!({ ...richiesta({ viaggio: { dal: '2026-12-15', al: '2026-12-20' } }, t), compito: 'sistema' }) as { prenotazioni: { titolo: string; ospiti: number; prezzo: { importo: number }; alloggio: Record<string, string> }[] };
    expect(r.prenotazioni[0]).toMatchObject({ titolo: 'Klauzál Corner Apartman', ospiti: 2, prezzo: { importo: 420.2 },
      alloggio: { checkin_data: '2026-12-15', checkin_ora: '15:00', checkout_data: '2026-12-20', checkout_ora: '10:00' } });
    expect(r.prenotazioni[0].alloggio.indirizzo).toMatch(/^Dob utca 61/);
  });

  it('ricerca web simulata trova lo Zoo Café, un tipo diventa opzioni, un nome inventato niente', () => {
    const f = simulazione('ricerca.luogo')!;
    expect((f(richiesta({ testo: 'Zoo Café' })) as { risultati: { nome: string }[] }).risultati[0].nome).toBe('Zoo Café');
    expect((f(richiesta({ testo: 'terme' })) as { risultati: unknown[] }).risultati.length).toBe(3);
    expect((f(richiesta({ testo: 'Xyzzy' })) as { risultati: unknown[] }).risultati).toHaveLength(0);
  });
});

describe('catalogo simulato', () => {
  it('ha tra 25 e 30 luoghi, tutti dentro Budapest e con id unici', () => {
    expect(CATALOGO.length).toBeGreaterThanOrEqual(25);
    expect(CATALOGO.length).toBeLessThanOrEqual(30);
    expect(new Set(CATALOGO.map((c) => c.id)).size).toBe(CATALOGO.length);
    for (const c of CATALOGO) { expect(c.lat).toBeGreaterThan(47.43); expect(c.lat).toBeLessThan(47.56); expect(c.lng).toBeGreaterThan(18.98); expect(c.lng).toBeLessThan(19.15); }
  });
  it('cerca per nome senza accenti e per tipo', () => {
    expect(cercaNelCatalogo('bastione dei pescatori')[0].id).toBe('cat-bastione');
    expect(cercaNelCatalogo('Szechenyi')[0].id).toBe('cat-szechenyi');
    expect(cercaNelCatalogo('musei').every((c) => c.tipo === 'museo')).toBe(true);
  });
});
