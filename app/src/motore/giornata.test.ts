import { describe, it, expect } from 'vitest';
import { calcolaGiorno, hm, CRITERI_BASE, type Luogo, type Voce, type ContestoGiorno } from './piano';
import { conAnticipo, statoAdesso, daSapere, momenti, statoTransito, ANTICIPO, giornoInCorso } from './giornata';

const L = (id: string, nome: string, lat: number, lng: number, durata: number, x: Partial<Luogo> = {}): Luogo => ({ id, nome, lat, lng, tipo: 'monumento', durata, orari: null, allAperto: false, prenotare: false, fonte: 'ai', verificato: false, stato: 'parco', aggiunto: '2026-12-14', ...x });
const luoghi: Record<string, Luogo> = {
  par: L('par', 'Parlamento ungherese', 47.5071, 19.0457, 90, { orari: [0, 1, 2, 3, 4, 5, 6].map((g) => ({ giorno: g, apre: 480, chiude: 1080 })) }),
  bas: L('bas', 'Basilica di Santo Stefano', 47.5008, 19.0539, 60),
  ope: L('ope', 'Opera di Stato ungherese', 47.5025, 19.0583, 60),
  cro: L('cro', 'Crociera sul Danubio', 47.4955, 19.0485, 60),
};
const voci: Voce[] = [
  { id: 'v1', luogoId: 'par', durata: 90, bloccata: 600 },
  { id: 'v2', luogoId: 'bas', durata: 60 },
  { id: 'v3', luogoId: 'ope', durata: 60 },
  { id: 'v4', luogoId: 'cro', durata: 60, bloccata: 18 * 60, sera: true },
];
const ctx: ContestoGiorno = { data: '2026-12-16', alloggio: { lat: 47.5003, lng: 19.0689, nome: 'Alloggio' }, luoghi, criteri: CRITERI_BASE };
const calc = conAnticipo(calcolaGiorno(voci, ctx));
const h = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const nome = (r: { luogo?: Luogo }) => r.luogo?.nome ?? '';

describe('la giornata: tabella ora → stato', () => {
  it('si arriva 15 minuti prima degli orari fissi', () => {
    const v1 = calc.righe.findIndex((r) => r.t === 'voce' && r.voce.id === 'v1');
    const s = calc.righe[v1 - 1];
    expect(s.t).toBe('spost');
    if (s.t === 'spost') expect(s.ora + s.s.minuti).toBeLessThanOrEqual(600 - ANTICIPO);
    expect(calc.righe[0].ora).toBeLessThanOrEqual(600 - ANTICIPO - (s.t === 'spost' ? s.s.minuti : 0));
  });
  const casi: [string, string, string?][] = [
    ['08:30', 'prima'],
    ['09:40', 'spost', 'Parlamento ungherese'],
    ['09:55', 'attesa', 'Parlamento ungherese'],
    ['10:30', 'voce', 'Parlamento ungherese'],
    ['13:00', 'pasto'],
    ['16:00', 'libero'],
    ['18:20', 'voce', 'Crociera sul Danubio'],
    ['21:30', 'sera'],
  ];
  for (const [ora, tipo, luogo] of casi) {
    it(`${ora} → ${tipo}${luogo ? ` (${luogo})` : ''}`, () => {
      const s = statoAdesso(calc, h(ora));
      expect(s.tipo).toBe(tipo);
      if (luogo) {
        const r = s.riga!;
        const dest = r.t === 'voce' ? r.luogo?.nome : r.t === 'spost' ? r.verso : undefined;
        expect(dest).toContain(luogo);
      }
    });
  }
  it('il rientro in alloggio è uno stato a sé', () => {
    const sp = [...calc.righe].reverse().find((r) => r.t === 'spost')!;
    expect(statoAdesso(calc, sp.ora + 1).tipo).toBe('rientro');
  });
  it('giorno senza tappe: vuoto', () => {
    expect(statoAdesso(calcolaGiorno([], ctx), 600).tipo).toBe('vuoto');
  });
  it('i momenti del selettore cadono negli stati giusti', () => {
    const m = momenti(calc, nome);
    expect(m[0].n).toBe('Prima di uscire');
    expect(statoAdesso(calc, m[0].t).tipo).toBe('prima');
    expect(m.some((x) => x.n === 'Pranzo')).toBe(true);
    expect(m.at(-1)!.n).toBe('La sera, a casa');
    expect(statoAdesso(calc, m.at(-1)!.t).tipo).toBe('sera');
  });
});

describe('Da sapere', () => {
  it('al massimo due avvisi, prima l\'orario fisso in arrivo', () => {
    const a = daSapere(calc, h('08:30'), { nome, pioggia: [9, 10, 11], tramonto: h('15:54') });
    expect(a.length).toBeLessThanOrEqual(2);
    expect(a[0].titolo).toBe('Parlamento ungherese alle 10:00');
    expect(a[0].testo).toContain('09:45');
  });
  it('il tramonto si annuncia nelle due ore prima', () => {
    const a = daSapere(calc, h('14:30'), { nome, tramonto: h('15:54') });
    expect(a.some((x) => x.titolo === 'Tramonto alle 15:54')).toBe(true);
    expect(daSapere(calc, h('11:00'), { nome, tramonto: h('15:54') }).some((x) => /Tramonto/.test(x.titolo))).toBe(false);
  });
});

describe('giorno di viaggio: la catena', () => {
  const T = (id: string, mezzo: 'treno' | 'aereo' | 'bus', da: string, a: string, p: string, ar: string) => ({ id, verso: 'andata' as const, mezzo, da, a, partenza: p, arrivo: ar, fisso: true });
  const c = [T('t', 'treno', 'Gioia del Colle', 'Bari Centrale', '2026-12-15T13:10:00Z', '2026-12-15T13:52:00Z'), T('n', 'treno', 'Bari Centrale', 'Aeroporto di Bari', '2026-12-15T14:20:00Z', '2026-12-15T14:42:00Z'), T('v', 'aereo', 'BRI', 'BUD', '2026-12-15T17:40:00Z', '2026-12-15T19:15:00Z')];
  it('prima, in treno, in aeroporto, arrivati', () => {
    expect(statoTransito(c, new Date('2026-12-15T12:00:00Z'))!.tipo).toBe('prima');
    const s = statoTransito(c, new Date('2026-12-15T13:30:00Z'))!;
    expect(s.tipo === 'in' && s.tratta.id === 't' && s.mancano === 22).toBe(true);
    const a = statoTransito(c, new Date('2026-12-15T15:00:00Z'))!;
    expect(a.tipo === 'attesa' && a.prossima.mezzo === 'aereo' && a.tra === 160).toBe(true);
    expect(statoTransito(c, new Date('2026-12-15T20:00:00Z'))!.tipo).toBe('arrivati');
  });
});

// tabella stampata per la documentazione
it('tabella', () => { console.log(calc.righe.map((r) => `${hm(r.ora)} ${r.t} ${r.t === 'voce' ? r.luogo?.nome : r.t === 'spost' ? `${r.s.modo} ${r.s.minuti}′ → ${r.verso}` : r.t === 'pasto' ? r.tipo : r.t === 'libero' ? r.minuti : ''}`).join('\n')); });

describe('dopo mezzanotte: la serata del giorno prima continua', () => {
  // un locale bloccato alle 23:00 per 90 minuti: si rientra dopo l'una
  const tardi = conAnticipo(calcolaGiorno([{ id: 's1', luogoId: 'ope', durata: 90, bloccata: 23 * 60, sera: true }], ctx));
  it('il rientro supera la mezzanotte', () => { expect(tardi.rientro!).toBeGreaterThan(24 * 60); });
  it('alle 00:20 ancora fuori: resta il giorno prima, con i minuti oltre le 24', () => {
    const g = giornoInCorso('2026-12-17', 20, { data: '2026-12-16', calc: tardi });
    expect(g).toEqual({ data: '2026-12-16', t: 24 * 60 + 20 });
    expect(statoAdesso(tardi, g.t).tipo).toBe('voce');
  });
  it('dopo le 04:00 è il giorno nuovo', () => {
    expect(giornoInCorso('2026-12-17', 4 * 60 + 5, { data: '2026-12-16', calc: tardi })).toEqual({ data: '2026-12-17', t: 245 });
  });
  it('se la sera prima si è rientrati presto, a mezzanotte e venti è già il giorno nuovo', () => {
    expect(giornoInCorso('2026-12-17', 20, { data: '2026-12-16', calc })).toEqual({ data: '2026-12-17', t: 20 });
  });
  it('senza piano il giorno prima: il giorno nuovo', () => {
    expect(giornoInCorso('2026-12-17', 20, null)).toEqual({ data: '2026-12-17', t: 20 });
  });
});
