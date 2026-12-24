import { describe, expect, it, vi } from 'vitest';

vi.mock('@prisma/client', () => ({ PrismaClient: vi.fn() }));

import { composerLot, depouiller, type ARelire, type Cle, type Sens } from './relecture-concordances';

const couple = (n: number, champs: Partial<ARelire> = {}): ARelire => ({
  fiche: `F${n}`, uid: `A${n}`, dossierId: `D${n % 3}`, organisation: `O${n}`, pourLeCompteDe: [], exercice: '2025-01-01 / 2025-12-31',
  objet: `objet ${n}`, observation: null, dossier: 'PLF', article: null, dispositif: null, expose: `exposé ${n}`, ...champs,
});
const quarante = Array.from({ length: 40 }, (_, i) => couple(i));

describe('composerLot', () => {
  const { lot, elements } = composerLot(quarante, new Set());
  const leurres = Object.entries(elements).filter(([, e]) => e.couples.length === 0);

  it('cache au moins un leurre sur dix, que rien ne distingue', () => {
    expect(leurres.length * 10).toBeGreaterThanOrEqual(lot.length);
    expect(lot).toHaveLength(40 + leurres.length);
    expect(new Set(lot.map((e) => Object.keys(e).join())).size).toBe(1);
    expect(JSON.stringify(lot)).not.toMatch(/leurre|passage|"fiche"|"uid"|dossierId/);
  });

  it('ne prend pas pour leurre un couple déjà connu', () => {
    // Tout est lié, sauf la fiche 0.
    const lies = new Set(quarante.slice(1).flatMap((a) => quarante.map((b) => `${a.fiche}|${b.uid}`)));
    const r = composerLot(quarante, lies);
    const pieges = r.lot.filter((e) => r.elements[e.id]!.couples.length === 0);
    expect(new Set(pieges.map((e) => e.organisation))).toEqual(new Set(['O0']));
  });

  it('ne fait lire qu’une fois deux couples de mêmes textes', () => {
    const jumeau = couple(0, { uid: 'A0bis' });
    const r = composerLot([...quarante, jumeau], new Set());
    expect(Object.values(r.elements).map((e) => e.couples.length).filter((n) => n === 2)).toHaveLength(1);
  });

  it('refuse un lot sans leurre possible', () => {
    expect(() => composerLot(Array.from({ length: 5 }, (_, i) => couple(i, { organisation: 'O' })), new Set())).toThrow(/leurres/);
  });
});

describe('depouiller', () => {
  // 20 éléments, dont les leurres 1 à `n`.
  const cle = (n: number): Cle => ({
    genere: '',
    elements: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, { couples: i < n ? [] : [{ fiche: `F${i}`, uid: `A${i}` }], empreinte: `e${i}` }])),
  });
  const verdicts = (sens: (id: number) => string) => Array.from({ length: 20 }, (_, i) => ({ id: i + 1, sens: sens(i + 1) as Sens, motif: 'parce que' }));

  it('rend les verdicts des vrais couples', () => {
    const r = depouiller(cle(4), verdicts((id) => (id <= 4 ? 'bruit' : 'meme')));
    expect(r).toMatchObject({ leurres: 4, leurresAcceptes: 0 });
    expect(r.juges).toHaveLength(16);
    expect(r.juges[0]).toEqual({ fiche: 'F4', uid: 'A4', sens: 'meme', empreinte: 'e4' });
  });

  it('refuse le lot si trop de leurres sont acceptés', () => {
    expect(() => depouiller(cle(4), verdicts((id) => (id === 1 ? 'meme' : 'bruit')))).toThrow(/1 leurres acceptés sur 4 \(n° 1\)/);
  });

  it('refuse un lot incomplet, en double, sans motif, sans leurres ou au sens inconnu', () => {
    const v = verdicts(() => 'bruit');
    expect(() => depouiller(cle(4), v.slice(1))).toThrow(/manquent : 1/);
    expect(() => depouiller(cle(4), [...v, v[0]!])).toThrow(/en double/);
    expect(() => depouiller(cle(4), v.map((x) => ({ ...x, motif: ' ' })))).toThrow(/sans motif/);
    expect(() => depouiller(cle(1), v)).toThrow(/1 leurres seulement/);
    expect(() => depouiller(cle(4), verdicts(() => 'favorable'))).toThrow(/sens inconnu/);
  });
});
