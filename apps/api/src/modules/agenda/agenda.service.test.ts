import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import { AgendaService } from './agenda.service';

/** Juste ce que lit `getDebatDeReunion`, sans prise ni orateur rattaché. */
function prismaDuDebat({ reunion, comptes }: { reunion: unknown; comptes: number[] }) {
  const count = vi.fn();
  for (const n of comptes) count.mockResolvedValueOnce(n);
  const findMany = vi.fn(async () => []);
  const prisma = {
    reunion: { findUnique: vi.fn(async () => reunion) },
    intervention: { count, findMany },
    interventionScrutin: { findMany: vi.fn(async () => []) },
  } as unknown as PrismaClient;
  return { prisma, count, findMany };
}

const SEANCE_AN = {
  id: 'r1',
  uid: 'RUANR5L17S2027IDS31129',
  type: 'seance',
  dateDebut: new Date('2026-11-24T14:00:00Z'),
  commission: { chambre: 'assemblee' },
};

describe('getDebatDeReunion', () => {
  it('sans élu, rend tout le débat de la séance', async () => {
    const { prisma, findMany } = prismaDuDebat({ reunion: SEANCE_AN, comptes: [0] });
    const service = new AgendaService(prisma, {} as Redis);
    await service.getDebatDeReunion(SEANCE_AN.uid, { page: 1, limit: 50 });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { seanceId: SEANCE_AN.uid } }),
    );
  });

  it('avec un élu, ne rend que ses prises, hors présidence', async () => {
    const { prisma, count, findMany } = prismaDuDebat({ reunion: SEANCE_AN, comptes: [0] });
    const service = new AgendaService(prisma, {} as Redis);
    const debat = await service.getDebatDeReunion(SEANCE_AN.uid, {
      page: 1,
      limit: 200,
      parlementaire: 'jean-dupont',
    });
    const where = {
      seanceId: SEANCE_AN.uid,
      parlementaire: { slug: 'jean-dupont' },
      estPresidence: false,
    };
    expect(count).toHaveBeenCalledWith({ where });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where, take: 200 }));
    expect(debat).toEqual(expect.objectContaining({ data: [], meta: expect.objectContaining({ total: 0 }) }));
  });

  it('séance sans réunion : un élu muet donne un débat vide, pas une séance introuvable', async () => {
    const { prisma, count } = prismaDuDebat({ reunion: null, comptes: [0, 12] });
    const service = new AgendaService(prisma, {} as Redis);
    const debat = await service.getDebatDeReunion('CRSANR5L17S2027O1N100', {
      page: 1,
      limit: 200,
      parlementaire: 'jean-dupont',
    });
    expect(count).toHaveBeenLastCalledWith({ where: { seanceId: 'CRSANR5L17S2027O1N100' }, take: 1 });
    expect(debat).toEqual(expect.objectContaining({ data: [] }));
  });

  it('séance sans réunion ni prise : introuvable, avec ou sans élu', async () => {
    const sansElu = prismaDuDebat({ reunion: null, comptes: [0] });
    expect(
      await new AgendaService(sansElu.prisma, {} as Redis).getDebatDeReunion('inconnue', { page: 1, limit: 50 }),
    ).toBeNull();
    const avecElu = prismaDuDebat({ reunion: null, comptes: [0, 0] });
    expect(
      await new AgendaService(avecElu.prisma, {} as Redis).getDebatDeReunion('inconnue', {
        page: 1,
        limit: 50,
        parlementaire: 'jean-dupont',
      }),
    ).toBeNull();
  });
});
