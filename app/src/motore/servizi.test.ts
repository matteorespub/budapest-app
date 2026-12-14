import { describe, it, expect } from 'vitest';
import { orariDaGoogle, tipoDaGoogle, percorsoDaGoogle, decodificaPolilinea, meteoDaOpenMeteo } from './servizi';

describe('Google', () => {
  it('orari: periodi normali, dopo mezzanotte, sempre aperto, sconosciuti', () => {
    expect(orariDaGoogle({ periods: [{ open: { day: 1, hour: 10 }, close: { day: 1, hour: 16, minute: 30 } }] })).toEqual([{ giorno: 1, apre: 600, chiude: 990 }]);
    expect(orariDaGoogle({ periods: [{ open: { day: 5, hour: 20 }, close: { day: 6, hour: 2 } }] })).toEqual([{ giorno: 5, apre: 1200, chiude: 1560 }]);
    expect(orariDaGoogle({ periods: [{ open: { day: 0, hour: 0 } }] })).toHaveLength(7);
    expect(orariDaGoogle(undefined)).toBeNull();
  });
  it('tipi', () => {
    expect(tipoDaGoogle(['spa', 'tourist_attraction'])).toBe('terme');
    expect(tipoDaGoogle(['church', 'tourist_attraction'])).toBe('chiesa');
    expect(tipoDaGoogle(['tourist_attraction'])).toBe('monumento');
    expect(tipoDaGoogle(['zzz'])).toBe('altro');
  });
  it('percorso con i mezzi: minuti e linee', () => {
    const p = percorsoDaGoogle({ duration: '845s', distanceMeters: 3100, polyline: { encodedPolyline: 'abc' }, legs: [{ steps: [{ travelMode: 'WALK' }, { travelMode: 'TRANSIT', transitDetails: { transitLine: { nameShort: 'M1', color: '#ffd800' }, stopDetails: { arrivalStop: { name: 'Széchenyi fürdő' } } } }] }] });
    expect(p).toEqual({ minuti: 14, metri: 3100, poly: 'abc', linee: [{ nome: 'M1', colore: '#ffd800', testo: undefined, fermata: 'Széchenyi fürdő' }] });
    expect(percorsoDaGoogle({})).toBeUndefined();
  });
  it('polilinea (esempio della documentazione Google)', () => {
    const p = decodificaPolilinea('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(p.map(([lng, lat]) => [lat, lng])).toEqual([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
  });
});

describe('Open-Meteo', () => {
  it('giorni con pioggia, temperature e sintesi', () => {
    const time: string[] = [], t: number[] = [], p: number[] = [], c: number[] = [];
    for (const d of ['2026-12-16', '2026-12-17']) for (let h = 0; h < 24; h++) {
      time.push(`${d}T${String(h).padStart(2, '0')}:00`);
      t.push(d === '2026-12-16' ? -2 + h / 4 : 4);
      const piove = d === '2026-12-17' && h >= 14 && h <= 19;
      p.push(piove ? 80 : 10); c.push(piove ? 61 : 1);
    }
    const g = meteoDaOpenMeteo({ hourly: { time, temperature_2m: t, precipitation_probability: p, weather_code: c } });
    expect(g[0]).toMatchObject({ data: '2026-12-16', min: -2, max: 4, pioggia: [], sintesi: 'sereno' });
    expect(g[1]).toMatchObject({ data: '2026-12-17', pioggia: [14, 15, 16, 17, 18, 19], sintesi: 'pioggia' });
    expect(meteoDaOpenMeteo({})).toEqual([]);
  });
});
