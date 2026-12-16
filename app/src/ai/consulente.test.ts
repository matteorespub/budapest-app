import { beforeEach, describe, expect, it, vi } from 'vitest';
import { chiediJSON } from './claude';
import { chiarisci, proponi, rivedi, type Quadro } from './consulente';
vi.mock('./claude', () => ({ chiediJSON: vi.fn() }));

const giorno = '2026-12-17';
const quadro: Quadro = { citta: 'Budapest', persone: 2, zonaAlloggio: 'Centro', luoghi: [], idee: [], giorni: [{ data: giorno }] };
const base = { chiave: '', livello: 'bilanciato' as const, quadro };
const pianoAI = { giorni: [{ data: giorno, titolo: 'Itinerario', tema: 'A piedi', voci: [] }], inizio: '10:00', limite_piedi: 15, note: [], fuori: [] };
const museo = { id: 'web-museo', nome: 'Museo esempio', zona: 'Centro', lat: 47.5, lng: 19, tipo: 'museo', durata: 60, nota: 'Al coperto', fonte_url: 'https://example.test/museo' };

describe('Prepara: controlli sulle risposte dell’assistente', () => {
  beforeEach(() => vi.resetAllMocks());

  it('conserva una sostituzione motivata fuori dal piano, ma non un punto senza fonte', async () => {
    vi.mocked(chiediJSON).mockResolvedValue({
      ...pianoAI,
      fuori: [{ luogo_id: museo.id, motivo: 'Al posto della passeggiata in caso di pioggia' }, { luogo_id: 'web-falso', motivo: 'Altra opzione' }],
      nuovi_luoghi: [museo, { ...museo, id: 'web-falso', fonte_url: null }, { ...museo, nome: 'Doppione da non usare' }],
    });
    const r = await proponi({ ...base, risposte: '', giorniViaggio: [giorno], taglio: 'Poche camminate' });
    expect(r.nuovi.map((x) => x.nome)).toEqual([museo.nome]);
    expect(r.fuori.map((x) => x.luogoId)).toEqual([museo.id]);
    expect(r.piano.note.join(' ')).toContain('fonte');
    expect(r.piano.giorni[0].voci.every((v) => v.luogoId !== museo.id)).toBe(true);
    expect(vi.mocked(chiediJSON).mock.calls[0][0].contenuto[0]).toMatchObject({ text: expect.stringContaining('Poche camminate') });
  });

  it('non perde le risposte se il modello ripete un ID già usato', async () => {
    const d = { id: 'd2', testo: 'Quale visita?', perche: 'Esigenze', multipla: false, opzioni: [{ id: 'o2', testo: 'A', sotto: null }, { id: 'o2', testo: 'B', sotto: null }] };
    vi.mocked(chiediJSON).mockResolvedValue({ domande: [d, d], criteri: [] });
    const r = await chiarisci({ ...base, osservazioni: '' });
    expect(new Set(r.domande.map((x) => x.id)).size).toBe(2);
    expect(r.domande.every((x) => new Set(x.opzioni.map((y) => y.id)).size === 2)).toBe(true);
  });

  it('non offre di applicare giorni fuori dal viaggio', async () => {
    const p = await (vi.mocked(chiediJSON).mockResolvedValue({ ...pianoAI, nuovi_luoghi: [] }), proponi({ ...base, risposte: '', giorniViaggio: [giorno] }));
    vi.mocked(chiediJSON).mockResolvedValue({ giorni: [{ ...pianoAI.giorni[0], data: '2026-12-21' }] });
    const r = await rivedi({ ...base, piano: p.piano, richiesta: 'Sposta una visita', giorniViaggio: [giorno] });
    expect(r.giorni).toEqual([]);
    expect(r.errori[0]).toContain('Il piano non è cambiato');
  });
});
