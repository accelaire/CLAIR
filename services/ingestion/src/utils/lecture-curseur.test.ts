import { Prisma, type PrismaClient } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { lireParCurseur } from './lecture-curseur';

/** Une base qui note les ordres reçus et rend les lots prévus. */
function fausseBase(lots: object[][]) {
  const ordres: string[] = [];
  const noter = (s: TemplateStringsArray, ...v: unknown[]) => Prisma.sql(s, ...v).sql;
  const tx = {
    $executeRaw: vi.fn(async (s: TemplateStringsArray, ...v: unknown[]) => void ordres.push(noter(s, ...v))),
    $queryRaw: vi.fn(async (s: TemplateStringsArray, ...v: unknown[]) => (ordres.push(noter(s, ...v)), lots.shift() ?? [])),
  };
  const $transaction = vi.fn(async (f: (t: typeof tx) => unknown) => f(tx));
  return { db: { $transaction } as unknown as PrismaClient, ordres, $transaction };
}

describe('lireParCurseur', () => {
  it('ouvre un curseur sur la requête, rend chaque lot, le ferme, dans une seule transaction', async () => {
    const { db, ordres, $transaction } = fausseBase([[{ id: 'b' }, { id: 'a' }], [{ id: 'c' }]]);
    const lus = await lireParCurseur(db, Prisma.sql`SELECT id FROM t WHERE x = ${1}`, async (lots: AsyncIterable<{ id: string }[]>) => {
      const ids: string[] = [];
      for await (const lot of lots) ids.push(...lot.map((l) => l.id));
      return ids;
    });
    expect(lus).toEqual(['b', 'a', 'c']);
    expect(ordres).toEqual(['DECLARE lecture NO SCROLL CURSOR FOR SELECT id FROM t WHERE x = ?', ...Array(3).fill('FETCH 5000 FROM lecture'), 'CLOSE lecture']);
    expect($transaction).toHaveBeenCalledTimes(1);
  });

  it('laisse remonter une erreur du traitement', async () => {
    const { db } = fausseBase([[{ id: 'a' }]]);
    const lecture = lireParCurseur(db, Prisma.sql`SELECT 1`, async (lots) => {
      for await (const _ of lots) throw new Error('règle cassée');
    });
    await expect(lecture).rejects.toThrow('règle cassée');
  });
});
