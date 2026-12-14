import { describe, it, expect } from 'vitest';
import { validaSentinella, valutaMeteo, riepilogoMattina, oraLocale, giorniDaControllare, eOraDelRiepilogo, oreDaOpenMeteo, controllaVoli, type DatiSentinella, type OraMeteo } from '../src/regole';
import { DATI } from './dati';

/** 48 ore di meteo con valori di base, e qualche ora modificata. */
function ore(cambi: Record<string, Partial<OraMeteo>> = {}): OraMeteo[] {
  const out: OraMeteo[] = [];
  for (const g of ['2026-12-16', '2026-12-17']) for (let h = 0; h < 24; h++) {
    const ora = `${g}T${String(h).padStart(2, '0')}:00`;
    out.push({ ora, temp: 2, pioggia: 0, codice: 3, ...cambi[ora] });
  }
  return out;
}
const t = (iso: string) => new Date(iso);

describe('controllo dei dati in arrivo', () => {
  it('accetta i dati giusti e normalizza il numero di volo', () => {
    const d = validaSentinella(DATI);
    expect(d.voli[0].numero).toBe('FR1234');
    expect(d.luoghi).toHaveLength(4);
  });
  it('rifiuta campi mancanti, fusi sconosciuti, elenchi troppo lunghi', () => {
    expect(() => validaSentinella(null)).toThrow();
    expect(() => validaSentinella({ ...DATI, citta: { ...DATI.citta, fuso: 'Europa/Nessuna' } })).toThrow(/fuso/);
    expect(() => validaSentinella({ ...DATI, luoghi: [{ ...DATI.luoghi[0], allAperto: 'sì' }] })).toThrow(/allAperto/);
    expect(() => validaSentinella({ ...DATI, luoghi: [{ ...DATI.luoghi[0], dalle: '25:00' }] })).toThrow(/dalle/);
    expect(() => validaSentinella({ ...DATI, luoghi: Array(201).fill(DATI.luoghi[0]) })).toThrow(/max 200/);
    expect(() => validaSentinella({ ...DATI, voli: [{ numero: 'non è un volo', data: '2026-12-15' }] })).toThrow(/numero/);
  });
});

describe('ora di Budapest', () => {
  it('data e minuti locali, anche a cavallo di mezzanotte UTC', () => {
    expect(oraLocale(t('2026-12-15T23:30:00Z'), 'Europe/Budapest')).toEqual({ data: '2026-12-16', minuti: 30 });
    expect(oraLocale(t('2026-07-01T05:30:00Z'), 'Europe/Budapest')).toEqual({ data: '2026-07-01', minuti: 450 });
  });
  it('riepilogo alle 7:30 locali, d\'inverno e d\'estate', () => {
    expect(eOraDelRiepilogo(t('2026-12-16T06:30:00Z'), 'Europe/Budapest')).toBe(true);
    expect(eOraDelRiepilogo(t('2026-12-16T05:30:00Z'), 'Europe/Budapest')).toBe(false);
    expect(eOraDelRiepilogo(t('2026-07-01T05:30:00Z'), 'Europe/Budapest')).toBe(true);
    expect(eOraDelRiepilogo(t('2026-12-16T07:00:00Z'), 'Europe/Budapest')).toBe(false);
  });
  it('si controllano solo oggi e domani, se ci sono tappe', () => {
    expect(giorniDaControllare(DATI, t('2026-12-16T06:30:00Z'))).toEqual(['2026-12-16', '2026-12-17']);
    expect(giorniDaControllare(DATI, t('2026-12-17T06:30:00Z'))).toEqual(['2026-12-17']);
    expect(giorniDaControllare(DATI, t('2026-12-01T06:30:00Z'))).toEqual([]);
    expect(giorniDaControllare(DATI, t('2026-12-19T12:00:00Z'))).toEqual(['2026-12-20']);
  });
});

describe('meteo sui luoghi all\'aperto', () => {
  const mattina = t('2026-12-16T06:30:00Z'); // 7:30 a Budapest

  it('tempo normale: nessun avviso', () => {
    expect(valutaMeteo(DATI, ore(), ['2026-12-16', '2026-12-17'], mattina)).toEqual([]);
  });

  it('pioggia forte durante la visita all\'aperto: un avviso con ore e millimetri', () => {
    const e = valutaMeteo(DATI, ore({ '2026-12-16T10:00': { pioggia: 3.2 }, '2026-12-16T11:00': { pioggia: 4 } }), ['2026-12-16'], mattina);
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ chiave: 'pioggia:bastione:2026-12-16', tipo: 'pioggia', tocca: ['bastione'], fonte: 'Open-Meteo' });
    expect(e[0].titolo).toBe('Pioggia forte durante Bastione dei Pescatori');
    expect(e[0].testo).toContain('mercoledì 16');
    expect(e[0].testo).toContain('7,2 mm tra le 10:00 e le 12:00');
  });

  it('pioggia forte su un luogo al chiuso o fuori dall\'orario: niente', () => {
    expect(valutaMeteo(DATI, ore({ '2026-12-16T14:00': { pioggia: 9 } }), ['2026-12-16'], mattina)).toEqual([]); // Parlamento, al chiuso
    expect(valutaMeteo(DATI, ore({ '2026-12-16T08:00': { pioggia: 9 }, '2026-12-16T12:00': { pioggia: 9 } }), ['2026-12-16'], mattina)).toEqual([]);
  });

  it('temporale (codice) anche con pochi millimetri; finestra dall\'orario di apertura', () => {
    const e = valutaMeteo(DATI, ore({ '2026-12-16T17:00': { pioggia: 0.4, codice: 95 } }), ['2026-12-16'], mattina);
    expect(e.map((x) => x.chiave)).toEqual(['pioggia:mercatino:2026-12-16']);
  });

  it('senza orari: si guarda dalle 9 alle 18', () => {
    const e = valutaMeteo(DATI, ore({ '2026-12-17T15:00': { pioggia: 3 } }), ['2026-12-17'], mattina);
    expect(e.map((x) => x.chiave)).toEqual(['pioggia:varosliget:2026-12-17']);
  });

  it('ore già passate non contano', () => {
    const tardi = t('2026-12-16T11:30:00Z'); // 12:30 a Budapest: il Bastione è finito
    expect(valutaMeteo(DATI, ore({ '2026-12-16T10:00': { pioggia: 6 } }), ['2026-12-16'], tardi)).toEqual([]);
  });

  it('freddo e caldo estremi', () => {
    const f = valutaMeteo(DATI, ore({ '2026-12-16T10:00': { temp: -7.4 } }), ['2026-12-16'], mattina);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ tipo: 'freddo', chiave: 'freddo:bastione:2026-12-16' });
    expect(f[0].testo).toContain('-7,4 °C');
    const c = valutaMeteo(DATI, ore({ '2026-12-16T11:00': { temp: 34 } }), ['2026-12-16'], mattina);
    expect(c.map((x) => x.tipo)).toEqual(['caldo']);
    expect(valutaMeteo(DATI, ore({ '2026-12-16T10:00': { temp: -4.9 } }), ['2026-12-16'], mattina)).toEqual([]);
  });
});

describe('trasferimenti e riepilogo', () => {
  it('temporale all\'ora di un trasferimento fissato', () => {
    const d: DatiSentinella = { ...DATI, trasferimenti: [{ id: 'aeroporto', quando: '2026-12-17T20:10:00+01:00', descrizione: 'Alloggio → aeroporto' }] };
    const e = valutaMeteo(d, ore({ '2026-12-17T20:00': { codice: 95 } }), ['2026-12-17'], t('2026-12-16T06:30:00Z'));
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ tipo: 'trasferimento', chiave: 'trasferimento:aeroporto', data: '2026-12-17' });
    expect(e[0].testo).toBe('giovedì alle 20:10 sono previsti temporali o neve forte. Partite con più margine.');
  });

  it('riepilogo del mattino solo alle 7:30 e solo nei giorni del viaggio', () => {
    const m = ore({ '2026-12-16T13:00': { pioggia: 0.8 }, '2026-12-16T14:00': { pioggia: 1.1 }, '2026-12-16T09:00': { temp: -1 }, '2026-12-16T15:00': { temp: 4.5 } });
    const r = riepilogoMattina(DATI, m, t('2026-12-16T06:30:00Z'));
    expect(r).toMatchObject({ chiave: 'riepilogo:2026-12-16', tipo: 'riepilogo', titolo: 'Buongiorno: oggi a Budapest' });
    expect(r!.testo).toBe("Da -1 a 4,5 °C, pioggia tra le 13:00 e le 15:00. Tappe all'aperto oggi: 2.");
    expect(riepilogoMattina(DATI, m, t('2026-12-16T09:00:00Z'))).toBeNull();
    expect(riepilogoMattina(DATI, m, t('2026-12-01T06:30:00Z'))).toBeNull();
  });

  it('risposta di Open-Meteo e voli (punto di estensione, nessun dato inventato)', async () => {
    expect(oreDaOpenMeteo({ hourly: { time: ['2026-12-16T10:00'], temperature_2m: [1.5], precipitation: [0.2], weather_code: [61] } })).toEqual([{ ora: '2026-12-16T10:00', temp: 1.5, pioggia: 0.2, codice: 61 }]);
    expect(oreDaOpenMeteo({})).toEqual([]);
    expect(await controllaVoli(DATI.voli, new Date())).toEqual([]);
  });
});
