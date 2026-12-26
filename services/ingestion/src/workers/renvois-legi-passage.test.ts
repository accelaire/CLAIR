import { beforeEach, describe, expect, it, vi } from 'vitest';

// Les amendements à recalculer sont choisis en une lecture de la table, puis
// lus lot par lot. Ce fichier vérifie ce passage (ordre, bornes, rattrapage
// après le courant, lignes effacées) sur une base factice ; la requête de choix
// elle-même se vérifie sur une vraie base.
interface Choix { apres: string; rattrapage: boolean; limite: number }
const { base, etat } = vi.hoisted(() => ({
  base: { $queryRaw: vi.fn(), $executeRaw: vi.fn(), texteArticle: { findMany: vi.fn() } },
  etat: {
    courant: [] as string[],
    rattrapage: [] as string[],
    sansDispositif: new Set<string>(),
    choix: [] as { apres: string; rattrapage: boolean; limite: number }[],
    lots: [] as string[][],
    ecrits: [] as string[],
    effaces: [] as string[],
  },
}));
vi.mock('@prisma/client', async (importActual) => ({
  ...(await importActual<typeof import('@prisma/client')>()),
  PrismaClient: vi.fn(() => base),
}));

import { synchroniserRenvoisLegi } from './renvois-legi';

const ids = (prefixe: string, n: number): string[] =>
  Array.from({ length: n }, (_, i) => `${prefixe}${String(i).padStart(6, '0')}`);

beforeEach(() => {
  Object.assign(etat, {
    courant: [], rattrapage: [], sansDispositif: new Set(), choix: [], lots: [], ecrits: [], effaces: [],
  });
  base.texteArticle.findMany.mockResolvedValue([]);
  base.$queryRaw.mockImplementation(async (sql: TemplateStringsArray, ...valeurs: unknown[]) => {
    const requete = sql.join('?');
    if (requete.includes('WITH choisis')) {
      const choix: Choix = {
        apres: valeurs[0] as string,
        rattrapage: valeurs.find((v) => typeof v === 'boolean') as boolean,
        limite: valeurs.at(-1) as number,
      };
      etat.choix.push(choix);
      return (choix.rattrapage ? etat.rattrapage : etat.courant)
        .filter((id) => id > choix.apres).slice(0, choix.limite).map((id) => ({ id }));
    }
    if (requete.includes('FROM amendements a')) {
      const lot = valeurs[0] as string[];
      etat.lots.push(lot);
      return lot.map((id) => ({
        id, dispositif: etat.sansDispositif.has(id) ? null : 'Supprimer cet article.',
        expose: null, date: '2026-12-01', texteRef: null, articleVise: null,
      }));
    }
    return [];
  });
  base.$executeRaw.mockImplementation(async (sql: TemplateStringsArray, ...valeurs: unknown[]) => {
    if (sql.join('?').includes('DELETE')) etat.effaces.push(...(valeurs[0] as string[]));
    else {
      const json = valeurs.find((v) => typeof v === 'string' && v.startsWith('[')) as string;
      etat.ecrits.push(...(JSON.parse(json) as { amendementId: string }[]).map((l) => l.amendementId));
    }
    return 0;
  });
});

describe('passage des renvois LEGI sur les amendements', () => {
  it('choisit une fois, lit par lots de 500, et ne rattrape qu’après le courant', async () => {
    etat.courant = ids('c', 1200);
    etat.rattrapage = ids('b', 700);

    const r = await synchroniserRenvoisLegi({ seulement: 'amendements', rattrapage: 600 });

    expect(etat.choix.map((c) => c.rattrapage)).toEqual([false, true]);
    expect(etat.lots.map((l) => l.length)).toEqual([500, 500, 200, 500, 100]);
    expect(etat.ecrits).toEqual([...etat.courant, ...etat.rattrapage.slice(0, 600)]);
    expect(r).toMatchObject({ amendements: 1800, rattrapes: 600, erreurs: 0, effaces: 0 });
  });

  it('respecte la limite totale, courant et rattrapage confondus', async () => {
    etat.courant = ids('c', 30);
    etat.rattrapage = ids('b', 30);

    await synchroniserRenvoisLegi({ seulement: 'amendements', limite: 40 });

    expect(etat.ecrits).toEqual([...etat.courant, ...etat.rattrapage.slice(0, 10)]);
  });

  it('efface la ligne d’un amendement sans dispositif, sans le compter comme lu', async () => {
    etat.courant = ids('c', 3);
    etat.sansDispositif = new Set(['c000001']);

    const r = await synchroniserRenvoisLegi({ seulement: 'amendements' });

    expect(etat.effaces).toEqual(['c000001']);
    expect(etat.ecrits).toEqual(['c000000', 'c000002']);
    expect(r).toMatchObject({ amendements: 2, effaces: 1 });
  });

  it('reprend après le dernier identifiant quand un choix est plein', async () => {
    etat.courant = ids('c', 50_010);
    etat.sansDispositif = new Set(etat.courant);

    const r = await synchroniserRenvoisLegi({ seulement: 'amendements', rattrapage: 0 });

    expect(etat.choix.map((c) => c.apres)).toEqual(['', 'c049999']);
    expect(etat.effaces).toEqual(etat.courant);
    expect(r.effaces).toBe(50_010);
  });
});
