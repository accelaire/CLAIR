import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }));
vi.mock('@prisma/client', () => ({ PrismaClient: vi.fn(() => ({ sourceState: { findUnique } })), Prisma: {} }));

import { checkSourceFreshness } from './source-freshness';

const JOUR = 24 * 3600 * 1000;
const ilYA = (jours: number) => findUnique.mockResolvedValue({ lastSyncAt: new Date(Date.now() - jours * JOUR) });
const aRelancer = async (source: string) => (await checkSourceFreshness(source)).hasChanged;

describe('sources sans signal de fraîcheur', () => {
  beforeEach(() => findUnique.mockReset().mockResolvedValue(null));

  it('part chaque nuit par défaut', async () => {
    expect(await aRelancer('clair:preuves_lobbying')).toBe(true);
    ilYA(0.9);
    expect(await aRelancer('clair:preuves_lobbying')).toBe(true);
    ilYA(0);
    expect(await aRelancer('clair:preuves_lobbying')).toBe(true);
  });

  it('attend son intervalle quand elle en a un', async () => {
    expect(await aRelancer('clair:concordances')).toBe(true);
    ilYA(6);
    expect(await aRelancer('clair:concordances')).toBe(false);
    // La synchro peut partir un peu plus tôt que la semaine précédente.
    ilYA(6.98);
    expect(await aRelancer('clair:concordances')).toBe(true);
  });

  it('vérifie les citations tous les trois jours', async () => {
    ilYA(2);
    expect(await aRelancer('clair:garde_fou_citations')).toBe(false);
    ilYA(2.98);
    expect(await aRelancer('clair:garde_fou_citations')).toBe(true);
  });
});
