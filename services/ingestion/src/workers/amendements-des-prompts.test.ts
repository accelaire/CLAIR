import { describe, expect, it, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@prisma/client';
import {
  choisirAmendementsParDossier,
  choisirAmendementsParGroupe,
  lireTextesAmendements,
} from './amendements-des-prompts';

/** Une base qui rend ces lignes, et garde le SQL tel que Postgres le recevrait. */
function base(lignes: unknown[]) {
  const requetes: string[] = [];
  const $queryRaw = vi.fn(async (strings: TemplateStringsArray, ...valeurs: Prisma.Sql[]) => {
    requetes.push(Prisma.sql(strings, ...valeurs).sql.replace(/\s+/g, ' '));
    return lignes;
  });
  const findMany = vi.fn(async () => lignes);
  return { requetes, findMany, prisma: { $queryRaw, amendement: { findMany } } as unknown as PrismaClient };
}

describe('amendements des prompts IA', () => {
  it('les choisit pour tous les dossiers en une seule requête, dans l’ordre rendu', async () => {
    const { prisma, requetes } = base([
      { dossier_id: 'd1', id: 'a2', numero: '12', sort: 'Adopté' },
      { dossier_id: 'd1', id: 'a1', numero: '7', sort: null },
      { dossier_id: 'd2', id: 'a3', numero: '1', sort: 'Rejeté' },
    ]);

    const parDossier = await choisirAmendementsParDossier(prisma);

    expect(requetes).toHaveLength(1);
    expect([...parDossier]).toEqual([
      ['d1', [{ id: 'a2', numero: '12', sort: 'Adopté' }, { id: 'a1', numero: '7', sort: null }]],
      ['d2', [{ id: 'a3', numero: '1', sort: 'Rejeté' }]],
    ]);
  });

  it('les choisit pour tous les groupes de tous les sujets en une seule requête', async () => {
    const groupe = { nom: 'SOC', slug: 'soc', chambre: 'senat', ids: ['a1'], numeros: ['1'] };
    const { prisma, requetes } = base([
      { sujet_id: 's1', ...groupe, chambre: 'assemblee' },
      { sujet_id: 's1', ...groupe },
    ]);

    const parSujet = await choisirAmendementsParGroupe(prisma);

    expect(requetes).toHaveLength(1);
    expect(parSujet.get('s1')?.map((g) => g.chambre)).toEqual(['assemblee', 'senat']);
  });

  // L'ordre entre dans l'empreinte des résumés : sans départage par `id`, deux
  // dépôts ex æquo qui permutent feraient régénérer un résumé pour rien.
  it('impose un ordre total, et ne lit jamais les textes pour choisir', async () => {
    const { prisma, requetes } = base([]);
    await choisirAmendementsParDossier(prisma);
    await choisirAmendementsParGroupe(prisma);

    expect(requetes[0]).toContain('ORDER BY a.sort ASC, a.date_depot DESC, a.id ASC');
    expect(requetes[1]).toContain('ORDER BY a.date_depot DESC NULLS LAST, a.id');
    for (const sql of requetes) {
      expect(sql.replace(/expose_sommaire (IS NOT NULL|!= '')/g, '')).not.toContain('expose_sommaire');
    }
  });

  it('lit les textes des seuls amendements demandés', async () => {
    const { prisma, findMany } = base([{ id: 'a1', numero: '1', exposeSommaire: 'Motif', auteurLibelle: null, sort: null }]);

    expect((await lireTextesAmendements(prisma, ['a1'])).get('a1')).toEqual({
      numero: '1', exposeSommaire: 'Motif', auteurLibelle: null, sort: null,
    });
    findMany.mockClear();
    expect((await lireTextesAmendements(prisma, [])).size).toBe(0);
    expect(findMany).not.toHaveBeenCalled();
  });
});
