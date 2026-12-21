import { describe, expect, it } from 'vitest';
import { domandaPausa } from '../ai/pausa';
import { luogoGuida, riconosciZona, ZONE } from './guida-zona';
describe('guida locale contestuale', () => {
  it('identifica la zona di Buda e distingue quella del quartiere ebraico di Pest', () => {
    const b = riconosciZona('budapest', { lat:47.4994231, lng:19.0334217 }, '',18);
    expect(b?.zona.id).toBe('castello');
    expect(b?.zona.tappe.some((x) => x.id === 'toth')).toBe(true);
    expect(riconosciZona('budapest', { lat:47.49725, lng:19.06276 }, '',18)?.zona.id).toBe('ebraico');
  });
  it('accetta i nomi locali senza GPS e non inventa il quartiere fuori copertura', () => {
    expect(riconosciZona('budapest', undefined, 'Siamo in piazza Szentharomsag')?.modo).toBe('indicata');
    expect(riconosciZona('budapest', { lat:47.438, lng:19.26 }, '',18)).toBeUndefined();
    expect(riconosciZona('budapest', { lat:47.50155, lng:19.03230 }, '',500)).toBeUndefined();
    expect(riconosciZona('vienna', undefined, 'Labirinto')).toBeUndefined();
  });
  it('apre la guida anche con la domanda Dove ci troviamo?', () => {
    expect(domandaPausa('Dove ci troviamo?')).toBe(true);
    expect(domandaPausa('Che quartiere è questo?')).toBe(true);
  });
  it('le schede statiche non presumono l’orario di apertura', () => {
    const z = ZONE[0], l = luogoGuida(z.tappe[0], z);
    expect(l.orari).toBeNull();
    expect(l.fonteWeb?.url).toMatch(/^https:\/\/budapestinfo\.hu\//);
    expect(l.allAperto).toBe(true);
  });
});
