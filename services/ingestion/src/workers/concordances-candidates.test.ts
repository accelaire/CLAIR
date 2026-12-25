import { beforeEach, describe, expect, it, vi } from 'vitest';

const { base } = vi.hoisted(() => ({
  base: {
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
    amendement: { findMany: vi.fn() },
    concordance: { findMany: vi.fn(), createMany: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
  },
}));
vi.mock('@prisma/client', () => ({ PrismaClient: vi.fn(() => base), Prisma: { sql: vi.fn() } }));
vi.mock('../utils/lecture-curseur', () => ({
  lireParCurseur: (_db: unknown, _requete: unknown, traiter: (l: AsyncIterable<object[]>) => unknown) =>
    traiter((async function* () { yield [{ id: 'A', dateDepot: '2025-10-20', dossierId: 'D', dispositif: null, expose: MESURE }]; })()),
}));

import { rechercherConcordances } from './concordances-candidates';

const MESURE = "porter le taux réduit de TVA à 5,5 % sur les travaux d'isolation des logements sociaux situés en zone rurale dès le premier euro";
const enBase = (activiteId: string, champs: object = {}) => ({
  id: `c-${activiteId}`, activiteId, amendementId: 'A', sens: null, relecture: null, retireLe: null, motifRetrait: null,
  passageHatvp: MESURE, passageAmendement: MESURE, motsPropres: 26, nbOrganisations: 1, ...champs,
});

beforeEach(() => {
  vi.clearAllMocks();
  const fiche = (id: string) => ({ id, organisation: 'O', objet: MESURE, observation: null, debut: '2025-01-01', fin: '2025-12-31' });
  base.$queryRaw
    .mockReset()
    .mockResolvedValueOnce(['nouvelle', 'attente', 'jugee', 'demande', 'changee'].map(fiche))
    .mockResolvedValueOnce([]);
  base.amendement.findMany.mockResolvedValue([{ id: 'A', dispositif: null, exposeSommaire: MESURE }]);
  base.$transaction.mockImplementation((f: (tx: typeof base) => unknown) => f(base));
  base.concordance.findMany.mockResolvedValue([
    enBase('attente', { passageHatvp: 'autre passage' }),
    enBase('jugee', { sens: 'meme', relecture: 'aveugle' }),
    enBase('demande', { sens: 'meme', relecture: 'aveugle', retireLe: new Date(), motifRetrait: 'demande de rectification' }),
    enBase('changee', { sens: 'meme', relecture: 'aveugle', retireLe: new Date(), motifRetrait: 'texte_change' }),
    enBase('disparue'),
  ]);
});

describe('rechercherConcordances', () => {
  it('ne pose jamais de verdict, et ne touche ni un verdict ni un retrait à la main', async () => {
    const b = await rechercherConcordances();
    expect(b).toMatchObject({ candidats: 5, nouveaux: 1, modifies: 1, dejaJuges: 2, aRejuger: 1, abandonnes: 1, aRelire: 3 });
    const [cree] = base.concordance.createMany.mock.calls[0]![0].data;
    expect(cree).toMatchObject({ activiteId: 'nouvelle', amendementId: 'A', passageHatvp: MESURE, passageAmendement: MESURE });
    expect(cree).not.toHaveProperty('sens');
    const modifiees = new Map(base.concordance.update.mock.calls.map(([a]) => [a.where.id, a.data]));
    expect([...modifiees.keys()].sort()).toEqual(['c-attente', 'c-changee']);
    expect(modifiees.get('c-changee')).toMatchObject({ sens: null, relecture: null, retireLe: null, motifRetrait: null });
    expect(base.concordance.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['c-disparue'] }, sens: null } });
  });

  it('n’écrit rien à blanc', async () => {
    expect(await rechercherConcordances({ dryRun: true })).toMatchObject({ nouveaux: 1 });
    expect(base.$transaction).not.toHaveBeenCalled();
  });
});
