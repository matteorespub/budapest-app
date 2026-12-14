import { describe, it, expect } from 'vitest';
import { leggiPrenotato } from './prenotato';
import { osserva, messaggioRaccogli } from './osservazioni';
import { calcolaGiorno, CRITERI_BASE, type Luogo, type ContestoGiorno } from './piano';
import { CATALOGO, luogoDalCatalogo } from '../servizi/catalogo-simulato';

const giorni = ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];
const cat = (id: string) => luogoDalCatalogo(CATALOGO.find((c) => c.id === id)!, '2026-12-14');

describe('prenotato: giorno e ora letti dal codice', () => {
  it('"Zoo Café, prenotato giovedì alle 15"', () => {
    expect(leggiPrenotato('Zoo Café, prenotato giovedì alle 15', giorni)).toEqual({ nome: 'Zoo Café', data: '2026-12-17', ora: 900 });
  });
  it('"già prenotato il 18 alle 19:30"', () => {
    expect(leggiPrenotato('Opera già prenotato il 18 alle 19:30', giorni)).toEqual({ nome: 'Opera', data: '2026-12-18', ora: 19 * 60 + 30 });
  });
  it('17 dicembre, ore 10.15', () => {
    expect(leggiPrenotato('Parlamento prenotazione 17 dicembre ore 10.15', giorni)).toEqual({ nome: 'Parlamento', data: '2026-12-17', ora: 615 });
  });
  it('manca l\'ora: lo dice, non indovina', () => {
    expect(leggiPrenotato('Zoo Café prenotato giovedì', giorni)).toEqual({ nome: 'Zoo Café', data: '2026-12-17', ora: null });
  });
  it('un giorno fuori dal viaggio non diventa una data', () => {
    expect(leggiPrenotato('Zoo Café prenotato lunedì alle 15', giorni)?.data).toBeNull();
  });
  it('senza prenotazione: null', () => {
    expect(leggiPrenotato('terme', giorni)).toBeNull();
    expect(leggiPrenotato('Bastione dei Pescatori alle 16', giorni)).toBeNull();
  });
});

describe('osservazioni sul parco: solo cose vere', () => {
  const meteo = (data: string) => ({ data, min: -1, max: 4, pioggia: data === '2026-12-17' ? [13, 14, 15, 16] : [], neve: false, sintesi: data === '2026-12-17' ? 'pioggia' as const : 'nuvoloso' as const });
  const G = giorni.map((data, i) => ({ data, meteo: meteo(data), finestra: i === 0 ? { da: 21 * 60 + 40 } : i === 5 ? { a: 13 * 60 + 25 } : undefined }));
  const parco = ['cat-parlamento', 'cat-bastione', 'cat-szechenyi', 'cat-gellert', 'cat-sinagoga', 'cat-mercato'].map(cat);
  const o = osserva({ luoghi: parco, idee: [{ id: 'i', testo: 'una vista di sera', aggiunta: '' }], giorni: G, alloggio: { lat: 47.4985, lng: 19.064 } });
  it('conta per tipo e segna il doppione delle terme', () => {
    expect(o.perTipo.find((t) => t.tipo === 'terme')).toMatchObject({ n: 2, doppio: true });
    expect(o.note.find((n) => n.k === 'doppione')?.titolo).toBe('Due terme');
  });
  it('chiusure nei vostri giorni, pioggia contro luoghi all\'aperto, sere mancanti', () => {
    expect(o.note.find((n) => n.k === 'vincolo')?.testo).toContain('Grande Sinagoga è chiuso sabato 19');
    expect(o.note.find((n) => n.k === 'vincolo')?.testo).toContain('venerdì 18 chiude alle 14:00');
    const m = o.note.find((n) => n.k === 'meteo')!;
    expect(m.titolo).toBe('Pioggia giovedì 17');
    expect(m.testo).toContain('Bastione dei Pescatori');
    expect(o.note.some((n) => n.titolo === 'Niente per le sere')).toBe(true);
  });
  it('giorni pieni dai voli: arrivo alle 21:40 e partenza alle 13:25 non contano', () => {
    expect(o.giorniPieni).toBe(4);
    expect(o.entrano).toBe(13);
  });
  it('con un locale le sere non sono più una lacuna; il messaggio nasce dal parco', () => {
    const o2 = osserva({ luoghi: [...parco, cat('cat-szimpla')], idee: [], giorni: G });
    expect(o2.note.some((n) => n.titolo === 'Niente per le sere')).toBe(false);
    const m = messaggioRaccogli(o2, { luoghi: 7, idee: 0 });
    expect(m).toContain('7 luoghi');
    expect(m).toContain('due terme');
    expect(messaggioRaccogli(osserva({ luoghi: [], idee: [], giorni: G }), { luoghi: 0, idee: 0, arrivo: 'martedì alle 21:40' })).toContain('21:40');
  });
});

describe('la sera vera', () => {
  const szimpla = cat('cat-szimpla');
  const bast: Luogo = cat('cat-bastione');
  const c: ContestoGiorno = { data: '2026-12-16', alloggio: { lat: 47.4985, lng: 19.064, nome: 'Alloggio' }, luoghi: { [szimpla.id]: szimpla, [bast.id]: bast }, criteri: CRITERI_BASE };
  it('una voce serale va dopo cena e il rientro si calcola dopo', () => {
    const r = calcolaGiorno([{ id: 'a', luogoId: bast.id, durata: 60 }, { id: 'b', luogoId: szimpla.id, durata: 120, sera: true }], c);
    const cena = r.orari.cena, locale = r.orari.b;
    expect(cena).toBe(19 * 60);
    expect(locale).toBeGreaterThanOrEqual(cena + 75);
    expect(r.rientro!).toBeGreaterThan(locale + 120);
    expect(r.avvisi.some((a) => a.testo.startsWith('Rientro tardi'))).toBe(false);
  });
});
