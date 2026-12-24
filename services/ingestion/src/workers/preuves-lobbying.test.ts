import { beforeEach, describe, expect, it, vi } from 'vitest';

const { base } = vi.hoisted(() => {
  const table = () => ({ findMany: vi.fn(), updateMany: vi.fn() });
  return { base: { amendementSource: table(), concordance: table(), acteurCite: table(), amendementJumeau: table() } };
});
vi.mock('@prisma/client', () => ({ PrismaClient: vi.fn(() => base), Prisma: {} }));

import { depublierPreuve, TEXTE_CHANGE, verifierPreuves } from './preuves-lobbying';

const source = (id: string, phrase: string, exposeSommaire: string, retireLe: Date | null = null) => ({ id, phrase, retireLe, amendement: { exposeSommaire } });
const concordance = (id: string, champs: object = {}) => ({
  id,
  retireLe: null,
  champHatvp: 'objet',
  passageHatvp: 'maintenir le budget',
  champAmendement: 'expose',
  passageAmendement: 'maintenir le budget',
  activite: { objet: 'PLF : maintenir le budget', observation: null },
  amendement: { exposeSommaire: 'Il vise à maintenir le budget.', dispositif: null },
  ...champs,
});

beforeEach(() => {
  for (const t of Object.values(base)) {
    t.findMany.mockReset().mockResolvedValue([]);
    t.updateMany.mockReset().mockResolvedValue({ count: 1 });
  }
});

describe('verifierPreuves', () => {
  it('retire une phrase disparue, rétablit celle qui revient, laisse le reste', async () => {
    base.amendementSource.findMany.mockResolvedValue([
      source('tient', 'Travaillé avec la FNSEA.', 'Exposé. Travaillé avec la\u00a0FNSEA.'),
      source('disparue', 'Travaillé avec la FNSEA.', 'Exposé réécrit.'),
      source('revenue', 'Travaillé avec la FNSEA.', 'Travaillé avec la FNSEA.', new Date()),
    ]);
    const b = await verifierPreuves();
    expect(b.sources).toEqual({ verifiees: 3, retirees: 1, retablies: 1 });
    expect(base.amendementSource.updateMany.mock.calls).toEqual([
      [{ where: { id: { in: ['disparue'] } }, data: { retireLe: expect.any(Date), motifRetrait: TEXTE_CHANGE } }],
      [{ where: { id: { in: ['revenue'] } }, data: { retireLe: null, motifRetrait: null } }],
    ]);
  });

  it('ne relit pas un retrait fait à la main', async () => {
    await verifierPreuves();
    for (const t of [base.amendementSource, base.concordance]) {
      expect(t.findMany.mock.calls[0][0].where).toMatchObject({ OR: [{ motifRetrait: null }, { motifRetrait: TEXTE_CHANGE }] });
    }
  });

  it('exige le passage des deux côtés, dans le champ annoncé', async () => {
    base.concordance.findMany.mockResolvedValue([
      concordance('tient'),
      concordance('declaration', { activite: { objet: 'Autre chose', observation: 'maintenir le budget' } }),
      concordance('amendement', { amendement: { exposeSommaire: null, dispositif: 'maintenir le budget' } }),
    ]);
    const b = await verifierPreuves();
    expect(b.concordances).toEqual({ verifiees: 3, retirees: 2, retablies: 0 });
    expect(base.concordance.updateMany.mock.calls[0][0].where).toEqual({ id: { in: ['declaration', 'amendement'] } });
  });
});

describe('depublierPreuve', () => {
  it("retire toutes les mentions d'un acteur par l'acteur seul", async () => {
    await depublierPreuve({ type: 'acteur', acteur: 'fnsea' }, 'demande du 3 janvier');
    expect(base.acteurCite.updateMany).toHaveBeenCalledWith({ where: { id: 'fnsea' }, data: { retireLe: expect.any(Date), motifRetrait: 'demande du 3 janvier' } });
    expect(base.amendementSource.updateMany).not.toHaveBeenCalled();
  });

  it('republie', async () => {
    await depublierPreuve({ type: 'concordance', amendement: 'A', fiche: 'F' }, null);
    expect(base.concordance.updateMany).toHaveBeenCalledWith({ where: { amendement: { uid: 'A' }, activiteId: 'F' }, data: { retireLe: null, motifRetrait: null } });
  });

  it('refuse une cible trop large, incomplète ou inconnue', async () => {
    await expect(depublierPreuve({ type: 'source', acteur: 'fnsea' }, 'x')).rejects.toThrow(/amendement/);
    await expect(depublierPreuve({ type: 'concordance' }, 'x')).rejects.toThrow(/fiche/);
    await expect(depublierPreuve({ type: 'jumeau', amendement: 'A', acteur: 'fnsea' }, 'x')).rejects.toThrow();
    await expect(depublierPreuve({ type: 'acteur', acteur: 'fnsea' }, TEXTE_CHANGE)).rejects.toThrow(/réservé/);
    base.acteurCite.updateMany.mockResolvedValue({ count: 0 });
    await expect(depublierPreuve({ type: 'acteur', acteur: 'inconnu' }, 'x')).rejects.toThrow(/Rien ne correspond/);
  });
});
