import { describe, expect, it } from 'vitest';
import { indicazioniMoovit } from './link-trasporti';
describe('indicazioni Moovit', () => {
  it('precompila la destinazione senza inviare il GPS né l’ora', () => {
    const u = new URL(indicazioniMoovit('budapest', { lat: 47.5, lng: 19 }, 'Stex & társai')!);
    expect(u.protocol).toBe('moovit:');
    expect(u.hostname).toBe('directions');
    expect(u.searchParams.get('dest_name')).toBe('Stex & társai');
    expect(u.searchParams.get('dest_lat')).toBe('47.5');
    expect(u.searchParams.has('orig_lat')).toBe(false);
    expect(u.searchParams.has('orig_lon')).toBe(false);
    expect(u.searchParams.has('date')).toBe(false);
  });
  it('non apre coordinate non valide o un’altra città', () => {
    expect(indicazioniMoovit('budapest', { lat: 97, lng: 19 }, 'x')).toBeUndefined();
    expect(indicazioniMoovit('roma', { lat: 41, lng: 12 }, 'x')).toBeUndefined();
  });
});
