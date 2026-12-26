import { beforeEach, describe, expect, it, vi } from 'vitest';

// Les requêtes sont enregistrées telles que Postgres les recevrait. Ce fichier
// garde deux promesses de la synchro de nuit : les lectures lourdes ne sont
// faites qu'une fois, et une passe sans écart n'écrit rien.
const { base, requetes } = vi.hoisted(() => {
  const requetes: { sorte: 'lecture' | 'ecriture'; sql: string; valeurs: unknown[] }[] = [];
  return { requetes, base: { $queryRaw: vi.fn(), $executeRaw: vi.fn() } };
});
vi.mock('@prisma/client', async (importActual) => ({
  ...(await importActual<typeof import('@prisma/client')>()),
  PrismaClient: vi.fn(() => base),
}));

import { Prisma } from '@prisma/client';
import { lierInterventionsAuxDossiers } from './link-interventions-dossiers';
import { linkAmendementsToDossiersByTexteRef } from './sync';

/** Répond à chaque lecture par la première règle dont le motif figure dans le SQL. */
function brancher(reponses: [RegExp, unknown[]][], ecrites = 0) {
  const noter = (sorte: 'lecture' | 'ecriture', strings: TemplateStringsArray, valeurs: Prisma.Sql[]) => {
    const { sql, values } = Prisma.sql(strings, ...valeurs);
    requetes.push({ sorte, sql, valeurs: values });
    return sql;
  };
  base.$queryRaw.mockImplementation(async (s: TemplateStringsArray, ...v: Prisma.Sql[]) => {
    const sql = noter('lecture', s, v);
    return reponses.find(([motif]) => motif.test(sql))?.[1] ?? [];
  });
  base.$executeRaw.mockImplementation(async (s: TemplateStringsArray, ...v: Prisma.Sql[]) => {
    noter('ecriture', s, v);
    return ecrites;
  });
}
const ecritures = () => requetes.filter((r) => r.sorte === 'ecriture');

beforeEach(() => {
  requetes.length = 0;
});

describe('lierInterventionsAuxDossiers', () => {
  const regles: [RegExp, unknown[]][] = [
    [/SELECT dossier_id, legislature FROM legislatures_dossier/, [{ dossier_id: 'fin-de-vie', legislature: 17 }]],
    [/par_amendement/, [{ legislature: '17', numero: '1364', dossier_id: 'fin-de-vie' }]],
    [/AS vus/, [{ legislature: '17', vus: 2n, resolus: 1n, interventions: 5n, corrigees: 3n, effaces: 1n }]],
    [/LEAD\(ordre\)/, [{ seance_uid: 'CRSANR5L17S1', legislature: '17', debut: 4, fin: -1, contenu: 'L’ordre du jour appelle la discussion du projet de loi (no 1364).' }]],
    [/count\(\*\) AS n/, [{ n: 7n }]],
  ];

  it.each([true, false])('ne lit qu’une fois le JSON des dossiers et les amendements (dryRun : %s)', async (dryRun) => {
    brancher(regles, 5);
    await lierInterventionsAuxDossiers({ dryRun });
    // Une fois pour les législatures, une fois pour la correspondance.
    expect(requetes.filter((r) => r.sql.includes('source_data::text'))).toHaveLength(2);
    expect(requetes.filter((r) => r.sql.includes('FROM amendements'))).toHaveLength(1);
  });

  it('n’écrit rien en simulation, et transmet la correspondance à l’ordre du jour', async () => {
    brancher(regles);
    const r = await lierInterventionsAuxDossiers({ dryRun: true });
    expect(ecritures()).toEqual([]);
    expect(r).toMatchObject({ numerosVus: 2, numerosResolus: 1, interventions: 5, corrigees: 3, effaces: 1 });
    expect(r.ordreDuJour).toMatchObject({ points: 1, rattaches: 1, interventions: 7 });
  });
});

describe('linkAmendementsToDossiersByTexteRef', () => {
  it('n’écrit rien quand chaque texte est déjà dans le dossier de la source', async () => {
    brancher([]);
    expect(await linkAmendementsToDossiersByTexteRef()).toEqual({ linked: 0, corriges: 0 });
    expect(ecritures()).toEqual([]);
  });

  it('réécrit les seuls textes en écart, et compte à part les liens faux', async () => {
    brancher([[/ranges/, [
      { texte_ref: 'PIONANR5L17B0481', voulu: 'simplification', corriges: 12n },
      { texte_ref: 'PIONANR5L17B1191', voulu: 'simplification', corriges: 0n },
    ]]], 20);
    expect(await linkAmendementsToDossiersByTexteRef()).toEqual({ linked: 40, corriges: 12 });
    expect(ecritures().map((e) => e.valeurs)).toEqual([
      ['simplification', 'PIONANR5L17B0481', 'simplification'],
      ['simplification', 'PIONANR5L17B1191', 'simplification'],
    ]);
  });
});
