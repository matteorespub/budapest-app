import { describe, expect, it } from 'vitest';
import { domandaMenu, validaMenu } from './menu';

const fonte = { url: 'https://www.mamaschnitzel.com/menus', titolo: 'Menù ufficiale', data: '2026-12-16' };
const scelti = [
  { nome: 'Mama Goulash', indirizzo: 'Budapest, Dob u. 31, 1074 Ungheria' },
  { nome: 'Mama Goulash - Schnitzel House', indirizzo: 'Budapest, Dob u. 16, 1072 Ungheria' },
];
const menu = { indice: 1, nome: 'Mama Goulash Schnitzel House', indirizzo: 'Dob utca 16, Budapest', adatto: 'Le cotolette', nota: null, fonte_url: fonte.url,
  piatti: [{ nome: 'Rántott csirkemell', spiega: 'Petto di pollo impanato', ft: 3300, extra: 'Patatine a parte' }] };
describe('confronto dei menù', () => {
  it('indirizza le domande sui due locali al confronto ma non quelle turistiche', () => {
    expect(domandaMenu('Cosa cambia tra mamma goulash e mamma goulash schnitzel house?')).toBe(true);
    expect(domandaMenu('Confronta i menù del Bistrot Sole e del Bistrot Luna')).toBe(true);
    expect(domandaMenu('Meglio il Castello o il Parlamento?')).toBe(false);
    expect(domandaMenu('Cerca un ristorante thailandese')).toBe(false);
  });
  it('abbina la sede selezionata e mantiene prezzo, contorno e traduzione', () => {
    const [x] = validaMenu([menu], [fonte], scelti);
    expect(x.nome).toBe(scelti[1].nome);
    expect(x.piatti[0]).toMatchObject({ ft: 3300, extra: 'Patatine a parte' });
    expect(x.fonte.url).toBe(fonte.url);
  });
  it('ignora link inventati, sedi in conflitto e indici errati', () => {
    expect(validaMenu([menu], [], scelti)).toEqual([]);
    expect(validaMenu([{ ...menu, indirizzo: 'Dob utca 31, Budapest' }], [fonte], scelti)).toEqual([]);
    expect(validaMenu([{ ...menu, indice: 0 }], [fonte], scelti)).toEqual([]);
  });
  it('non restituisce prezzi negativi, non duplica e gestisce un menu parziale', () => {
    const x = { ...menu, indice: null, piatti: [{ ...menu.piatti[0], ft: -20 }] };
    const out = validaMenu([x, x], [fonte], []);
    expect(out).toHaveLength(1);
    expect(out[0].piatti[0].ft).toBeNull();
  });
});
