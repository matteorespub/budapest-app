import 'fake-indexeddb/auto';
import { it, expect } from 'vitest';
import { salvaPiano, leggiPiano } from './db';
import { CRITERI_BASE, type Piano } from '../motore/piano';
it('riapre la giornata modificata anche quando chi salva conserva la conferma', async () => {
  const p: Piano = { giorni: [{ data: '2026-12-16', titolo: 'Prova', voci: [{ id: 'a', testo: 'Pranzo', durata: 60 }] }], criteri: CRITERI_BASE, confermati: [], note: [], aggiornato: '' };
  await salvaPiano(p, { testo: 'Prova', da: 'voi' });
  await salvaPiano({ ...p, confermati: ['2026-12-16'] }, { testo: 'Conferma', da: 'voi' });
  expect((await leggiPiano())!.confermati).toEqual(['2026-12-16']);
  await salvaPiano({ ...p, confermati: ['2026-12-16'], giorni: [{ ...p.giorni[0], voci: [{ ...p.giorni[0].voci[0], durata: 45 }] }] }, { testo: 'Durata', da: 'voi' });
  expect((await leggiPiano())!.confermati).toEqual([]);
});
