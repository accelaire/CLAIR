import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { createMockPrismaClient } from '../../test/mocks';
import { BilanGouvernements } from './gouvernements-bilan';

const d = (jour: string) => new Date(`${jour}T00:00:00Z`);

describe('BilanGouvernements.desPostes (G6, D17.7)', () => {
  it('avant juin 2017 : des textes partiels, mais ni réponses en séance ni censure, et non zéro', async () => {
    const prisma = createMockPrismaClient();
    prisma.posteMinisteriel.findMany.mockResolvedValue([
      // Premier ministre de Jospin, puis Premier ministre de Philippe II.
      { id: 'jospin', rangProtocolaire: 1, gouvernementId: 'g-jospin', dateDebut: d('1997-06-02'), dateFin: d('2002-05-06') },
      { id: 'philippe', rangProtocolaire: 1, gouvernementId: 'g-philippe', dateDebut: d('2017-06-20'), dateFin: d('2020-07-03') },
      // Debré : aucune donnée de bilan.
      { id: 'debre', rangProtocolaire: 1, gouvernementId: 'g-debre', dateDebut: d('1959-01-08'), dateFin: d('1962-04-14') },
    ]);
    prisma.projetLoiSignataire.findMany.mockResolvedValue([]);
    prisma.engagementResponsabilite.findMany.mockResolvedValue([]);
    prisma.$queryRaw.mockResolvedValue([]);

    const bilans = await new BilanGouvernements(prisma as unknown as PrismaClient).desPostes(['jospin', 'philippe', 'debre'], false);

    const jospin = bilans.get('jospin')!;
    expect(jospin.textes?.couverture).toEqual({
      etat: 'partielle',
      perimetre: 'projets déposés au Sénat, et projets de l’Assemblée transmis au Sénat',
    });
    expect(jospin.reponses).toBeNull();
    expect(jospin.premierMinistre).toBeNull();

    const philippe = bilans.get('philippe')!;
    expect(philippe.textes?.couverture).toEqual({ etat: 'complete', perimetre: null });
    expect(philippe.reponses).toEqual({ assemblee: 0, senat: 0 });
    expect(philippe.premierMinistre).toMatchObject({ engagements: 0, motions: 0 });

    expect(bilans.has('debre')).toBe(false);
  });
});
