import { afterEach, describe, expect, it, vi } from 'vitest';
import { chiama } from './google';
import { cercaPosti, dettagliSchedaGoogle, firmaRicercaGoogle, fotoSchedaGoogle, richiesteGoogle } from './posti';
import { criteriBase, valuta, type Momento } from '../motore/cerca';

vi.mock('./google', () => ({ chiama: vi.fn(), ErroreGoogle: Error }));
const google = vi.mocked(chiama);
const qui = { lat: 47.49, lng: 19.07 };
const m: Momento = { data: '2026-12-16', ora: 780, qui };
const luogo = (id: string, nome: string, tipi: string[], primaryType?: string, lat = qui.lat) => ({
  id, displayName: { text: nome }, primaryType, types: tipi, location: { latitude: lat, longitude: qui.lng },
});
afterEach(() => google.mockReset());

describe('Cerca con il fornitore simulato', () => {
  it('non cerca farmacie di nascosto quando si apre Servizi', async () => {
    const criteri = criteriBase('servizi');
    expect(richiesteGoogle('servizi', criteri, qui)).toEqual([]);
    const r = await cercaPosti({ chiaveGoogle: 'test', cat: 'servizi', criteri, qui });
    expect(r.posti).toEqual([]);
    expect(google).not.toHaveBeenCalled();
  });

  it('trova anche alimentari e minimarket e respinge farmacie e risultati sconosciuti', async () => {
    const base = criteriBase('servizi');
    const criteri = { ...base, cosa: ['spesa'] };
    expect(firmaRicercaGoogle('servizi', { ...base, cosa: ['farmacia'] }, qui))
      .not.toBe(firmaRicercaGoogle('servizi', criteri, qui));
    google.mockResolvedValue({ places: [
      luogo('g', 'Alimentari Uno', ['grocery_store'], 'store'),
      luogo('s', 'Supermercato Due', ['supermarket'], 'supermarket', 47.499),
      luogo('m', 'Minimarket Tre', ['convenience_store']),
      luogo('f', 'Farmacia Quattro', ['pharmacy', 'grocery_store'], 'pharmacy'),
      luogo('f2', 'Farmacia Cinque', ['drugstore', 'grocery_store'], 'store'),
      luogo('u', 'Sconosciuto', ['store']),
    ] });
    const r = await cercaPosti({ chiaveGoogle: 'test', cat: 'servizi', criteri, qui });
    expect(google.mock.calls[0][3]).toMatchObject({
      includedTypes: expect.arrayContaining(['grocery_store', 'supermarket']),
      excludedPrimaryTypes: expect.arrayContaining(['pharmacy']),
    });
    expect(r.posti.map((p) => p.id)).toEqual(['g-g', 'g-s', 'g-m']);
    expect(valuta(r.posti, 'servizi', { ...criteri, max: 5 }, m).out.map((x) => x.id)).not.toContain('g-s');
    expect(valuta(r.posti, 'servizi', { ...criteri, max: 20 }, m).out.map((x) => x.id)).toContain('g-s');
  });

  it('mantiene un locale vicino con fascia alta salvo quando il prezzo è scelto', async () => {
    const criteri = criteriBase('mangiare');
    const ristorante = { ...luogo('r', 'Bistrot Esempio', ['bar_and_grill'], 'bar_and_grill'),
      priceLevel: 'PRICE_LEVEL_EXPENSIVE', formattedAddress: 'Via di prova 1', googleMapsUri: 'https://maps.google.com/?q=test' };
    google.mockResolvedValueOnce({ places: [ristorante] }).mockResolvedValueOnce({ places: [ristorante] });
    const r = await cercaPosti({ chiaveGoogle: 'test', cat: 'mangiare', criteri, qui });
    expect(r.posti).toHaveLength(1);
    expect(valuta(r.posti, 'mangiare', criteri, m).out[0]).toMatchObject({ nome: 'Bistrot Esempio', orariIgnoti: true, indirizzo: 'Via di prova 1' });
    expect(valuta(r.posti, 'mangiare', { ...criteri, prezzo: ['1'] }, m).esc[0]?.motivo).toBe('fuori prezzo');
  });

  it('fa una richiesta testuale distinta per nome con rinforzo geografico valido', async () => {
    const criteri = { ...criteriBase('mangiare'), testo: 'nome: Bistrot Esempio' };
    google.mockResolvedValue({ places: [
      luogo('b', 'Bistrot Esempio', ['restaurant']), luogo('a', 'Altra Trattoria', ['restaurant']),
    ] });
    const r = await cercaPosti({ chiaveGoogle: 'test', cat: 'mangiare', criteri, qui });
    expect(google).toHaveBeenCalledTimes(1);
    expect(google.mock.calls[0][3]).toMatchObject({ textQuery: 'Bistrot Esempio', locationBias: { circle: {} } });
    expect(valuta(r.posti, 'mangiare', criteri, m).out.map((x) => x.nome)).toEqual(['Bistrot Esempio']);
  });

  it('se una delle due scansioni fallisce, segnala la copertura parziale', async () => {
    google.mockResolvedValueOnce({ places: [luogo('b', 'Bistrot Esempio', ['restaurant'])] }).mockRejectedValueOnce(new Error('rete'));
    const r = await cercaPosti({ chiaveGoogle: 'test', cat: 'mangiare', criteri: criteriBase('mangiare'), qui });
    expect(r.fonte).toBe('google');
    expect(r.posti).toHaveLength(1);
    expect(r.avviso).toMatch(/Una parte/);
  });

  it('segnala esplicitamente quando una ricerca raggiunge il tetto di Google', async () => {
    google.mockResolvedValueOnce({ places: Array.from({ length: 20 }, (_, i) => luogo(String(i), 'Locale ' + i, ['restaurant'])) })
      .mockResolvedValueOnce({ places: [] });
    const r = await cercaPosti({ chiaveGoogle: 'test', cat: 'mangiare', criteri: criteriBase('mangiare'), qui });
    expect(r.limite).toBe(true);
    expect(r.posti).toHaveLength(20);
  });

  it('separa le caffetterie pure ma tiene i veri ristoranti con etichetta secondaria café', async () => {
    google.mockResolvedValue({ places: [
      luogo('solo-caffe', 'Caffetteria', ['cafe', 'food'], 'cafe'),
      luogo('misto', 'Bistrot', ['restaurant', 'cafe'], 'restaurant'),
    ] });
    const base = { chiaveGoogle: 'test', qui };
    const r = await cercaPosti({ ...base, cat: 'mangiare', criteri: criteriBase('mangiare') });
    const c = await cercaPosti({ ...base, cat: 'caffe', criteri: criteriBase('caffe') });
    expect(r.posti.map((p) => p.id)).toEqual(['g-misto']);
    expect(c.posti.map((p) => p.id)).toContain('g-solo-caffe');
  });

  it('cucina georgiana: conferma dal tipo o dal nome, non butta via match testuali non tipizzati e non spaccia un italiano per georgiano', async () => {
    const criteri = { ...criteriBase('mangiare'), testo: 'ristorante georgiano' };
    google.mockResolvedValue({ places: [
      { ...luogo('confermato', 'Ristorante Quercia', ['restaurant']), primaryTypeDisplayName: { text: 'Ristorante georgiano' } },
      luogo('incerto', 'Ristorante Olmo', ['restaurant']),
      luogo('diverso', 'Ristorante Abete', ['italian_restaurant', 'restaurant']),
    ] });
    const r = await cercaPosti({ chiaveGoogle: 'test', cat: 'mangiare', criteri, qui });
    expect(google.mock.calls.map((c) => (c[3] as {textQuery?: string}).textQuery)).toEqual(['Georgian restaurant', 'grúz étterem']);
    expect(valuta(r.posti, 'mangiare', criteri, m, 'vicini').out.map((x) => [x.id, x.cucinaDaVerificare]))
      .toEqual([['g-confermato', false], ['g-incerto', true]]);
  });

  it('usa parole libere senza perdere dettagli e cerca una marca alimentare anche se è classificata solo come negozio', async () => {
    const testo = { ...criteriBase('mangiare'), testo: 'ristorante senza glutine' };
    expect(richiesteGoogle('mangiare', testo, qui)[0].corpo).toMatchObject({ textQuery: 'ristorante senza glutine' });
    const criteri = { ...criteriBase('servizi'), cosa: ['spesa'], testo: 'nome: SPAR' };
    google.mockResolvedValue({ places: [
      luogo('marca', 'SPAR di prova', ['store'], 'store'), luogo('confuso', 'SPAR farmacia', ['drugstore', 'store'], 'drugstore'),
    ] });
    const r = await cercaPosti({ chiaveGoogle: 'test', cat: 'servizi', criteri, qui });
    expect(r.posti.map((p) => p.id)).toEqual(['g-marca']);
    expect(google.mock.calls[0][3]).toMatchObject({ textQuery: 'SPAR' });
  });

  it('recupera un alimentare da una ricerca supplementare quando le due scansioni sono vuote', async () => {
    google.mockResolvedValueOnce({ places: [] }).mockResolvedValueOnce({ places: [] })
      .mockResolvedValueOnce({ places: [luogo('food', 'Alimentari di prova', ['food_store'], 'food_store')] });
    const criteri = { ...criteriBase('servizi'), cosa: ['spesa'] };
    const r = await cercaPosti({ chiaveGoogle: 'test', cat: 'servizi', criteri, qui });
    expect(r.posti.map((p) => p.id)).toEqual(['g-food']);
    expect(google.mock.calls[2][3]).toMatchObject({ textQuery: 'élelmiszerbolt' });
  });

  it('i dettagli leggono il menu solo quando Google fornisce un link e ignorano link non web', async () => {
    google.mockResolvedValueOnce({ websiteUri: 'https://example.com/menu', nationalPhoneNumber: '+36 1 555 5555',
      regularOpeningHours: { weekdayDescriptions: ['Mercoledì: 11:00–22:00'] },
      priceRange: { startPrice: { units: '2000', currencyCode: 'HUF' } } })
      .mockResolvedValueOnce({ websiteUri: 'javascript:alert(0)' });
    expect(await dettagliSchedaGoogle('prova', 'test')).toMatchObject({ menu: 'https://example.com/menu', telefono: '+36 1 555 5555', orari: ['Mercoledì: 11:00–22:00'], prezzo: { da: 2000, valuta: 'HUF' } });
    expect(await dettagliSchedaGoogle('prova', 'test')).toMatchObject({ sito: undefined, menu: undefined });
  });

  it('richiede la foto separatamente e restituisce il credito', async () => {
    google.mockResolvedValueOnce({ photos: [{ name: 'places/id/photos/foto', authorAttributions: [{ displayName: 'Autore Esempio' }] }] })
      .mockResolvedValueOnce({ photoUri: 'https://example.com/foto.jpg' });
    const foto = await fotoSchedaGoogle('id', 'test');
    expect(foto).toMatchObject({ url: 'https://example.com/foto.jpg', autori: [{ displayName: 'Autore Esempio' }] });
    expect(google.mock.calls[0][2]).toBe('photos');
    expect(google.mock.calls[1][0]).toContain('/photos/foto/media?');
  });
});
