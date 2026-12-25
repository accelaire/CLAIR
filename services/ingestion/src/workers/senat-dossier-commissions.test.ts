import { beforeEach, describe, expect, it, vi } from 'vitest';

// Les pages du Sénat sont lues à plusieurs : ce fichier vérifie que le nombre
// de pages simultanées reste borné, et qu'une page en échec n'emporte ni les
// autres ni le compte des dossiers à reprendre la nuit suivante.
const { base, fetchSaisines } = vi.hoisted(() => ({
  base: {
    dossierLegislatif: { findMany: vi.fn() },
    commission: { findMany: vi.fn() },
    dossierCommission: { upsert: vi.fn() },
  },
  fetchSaisines: vi.fn(),
}));
vi.mock('@prisma/client', async (importActual) => ({
  ...(await importActual<typeof import('@prisma/client')>()),
  PrismaClient: vi.fn(() => base),
}));
vi.mock('../sources/senat/dossier-commissions-client', () => ({
  SenatDossierCommissionsClient: vi.fn(() => ({ fetchSaisines })),
}));

import { PAGES_SIMULTANEES, syncSenatDossierCommissions } from './senat-dossier-commissions';

const LOIS = { organeRef: 'COM-LOIS', role: 'fond' as const, libelle: 'Commission des lois' };
const FINANCES = { organeRef: 'COM-FINC', role: 'avis' as const, libelle: 'Commission des finances' };

function dossiers(n: number): void {
  base.dossierLegislatif.findMany.mockResolvedValue(
    Array.from({ length: n }, (_, i) => ({ id: `d${i}`, uid: `SENAT-${i}`, urlSenat: `https://senat.test/${i}` })),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  fetchSaisines.mockReset().mockResolvedValue([]);
  base.dossierCommission.upsert.mockReset().mockResolvedValue({});
  base.commission.findMany.mockResolvedValue([{ id: 'c-lois', organeRef: 'COM-LOIS' }]);
});

describe('syncSenatDossierCommissions', () => {
  it('lit toutes les pages, dans l’ordre, jamais plus de trois à la fois', async () => {
    dossiers(10);
    let enCours = 0;
    let maximum = 0;
    fetchSaisines.mockImplementation(async () => {
      maximum = Math.max(maximum, ++enCours);
      await new Promise((r) => setTimeout(r, 2));
      enCours--;
      return [];
    });

    const r = await syncSenatDossierCommissions();

    expect(PAGES_SIMULTANEES).toBe(3);
    expect(maximum).toBe(3);
    expect(fetchSaisines.mock.calls.map(([url]) => url)).toEqual(
      Array.from({ length: 10 }, (_, i) => `https://senat.test/${i}`),
    );
    expect(r).toMatchObject({ dossiersScanned: 10, dossiersWithSaisine: 0, linksCreated: 0, pagesUnreachable: 0 });
  });

  it('rattache chaque saisine à son dossier, et compte les commissions inconnues', async () => {
    dossiers(4);
    fetchSaisines.mockImplementation(async (url: string) => (url.endsWith('/2') ? [LOIS, FINANCES] : []));

    const r = await syncSenatDossierCommissions();

    expect(base.dossierCommission.upsert.mock.calls.map(([a]) => a.create)).toEqual([
      { dossierId: 'd2', commissionId: 'c-lois', role: 'fond' },
    ]);
    expect(r).toMatchObject({ dossiersScanned: 4, dossiersWithSaisine: 1, linksCreated: 1, libellesUnmapped: 1 });
  });

  it('continue après une page injoignable ou une écriture en échec', async () => {
    dossiers(5);
    fetchSaisines.mockImplementation(async (url: string) => {
      if (url.endsWith('/0')) return null;
      if (url.endsWith('/1')) throw new Error('coupure');
      return [LOIS];
    });
    base.dossierCommission.upsert.mockRejectedValueOnce(new Error('base occupée'));

    const r = await syncSenatDossierCommissions();

    expect(r).toMatchObject({ dossiersScanned: 5, pagesUnreachable: 3, linksCreated: 2 });
  });
});
