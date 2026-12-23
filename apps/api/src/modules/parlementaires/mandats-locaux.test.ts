import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mandatsLocauxDuParlementaire } from './mandats-locaux';

const ligne = (id: string, famille: string, role: string, libelle: string, codeCollectivite: string | null) => ({
  id, famille, role, libelle, lieu: null, codeCollectivite,
  dateDebut: new Date('2026-03-27T00:00:00Z'), sourceDate: new Date('2026-11-20T00:00:00Z'),
});

describe('mandatsLocauxDuParlementaire', () => {
  const findMany = vi.fn();
  beforeEach(() => findMany.mockResolvedValue([
    ligne('1', 'departement', 'membre', 'Conseiller départemental (Alpes-Maritimes)', '06'),
    ligne('2', 'intercommunalite', 'president', "Président du conseil communautaire (Métropole Nice Côte d'Azur)", '200030195'),
    ligne('3', 'commune', 'maire', 'Maire de Nice', '06088'),
  ]));
  const prisma = { mandatLocal: { findMany } } as never;

  it('ne lit que les mandats en cours que rien ne contredit', async () => {
    await mandatsLocauxDuParlementaire(prisma, 'ciotti');
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { parlementaireId: 'ciotti', disparuLe: null, reserve: null },
    }));
  });

  it("met la mairie d'abord, et ne donne un code INSEE qu'aux communes", async () => {
    const { mandats, source } = await mandatsLocauxDuParlementaire(prisma, 'ciotti');
    expect(mandats.map((m) => [m.libelle, m.codeInsee])).toEqual([
      ['Maire de Nice', '06088'],
      ["Président du conseil communautaire (Métropole Nice Côte d'Azur)", null],
      ['Conseiller départemental (Alpes-Maritimes)', null],
    ]);
    expect(mandats[0]).toMatchObject({ debutMandat: '2026-03-27', sourceDate: '2026-11-20' });
    expect(source.nom).toContain('Répertoire national des élus');
  });
});
