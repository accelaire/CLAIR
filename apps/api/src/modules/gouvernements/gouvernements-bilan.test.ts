import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { createMockPrismaClient } from '../../test/mocks';
import { BilanGouvernements } from './gouvernements-bilan';

const d = (jour: string) => new Date(`${jour}T00:00:00Z`);

describe('BilanGouvernements.desPostes (G6, D17.7)', () => {
  it('avant juin 2017 : des textes partiels et la censure, mais pas de réponses en séance, et non zéro', async () => {
    const prisma = createMockPrismaClient();
    prisma.posteMinisteriel.findMany.mockResolvedValue([
      // Premier ministre de Jospin, puis Premier ministre de Philippe II.
      { id: 'jospin', rangProtocolaire: 1, gouvernementId: 'g-jospin', dateDebut: d('1997-06-02'), dateFin: d('2002-05-06') },
      { id: 'philippe', rangProtocolaire: 1, gouvernementId: 'g-philippe', dateDebut: d('2017-06-20'), dateFin: d('2020-07-03') },
      // Debré : la censure seule (G6, étape 5), pas de textes avant 1977.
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
    expect(jospin.premierMinistre).toMatchObject({ engagements: 0, motions: 0 });

    const philippe = bilans.get('philippe')!;
    expect(philippe.textes?.couverture).toEqual({ etat: 'complete', perimetre: null });
    expect(philippe.reponses).toEqual({ assemblee: 0, senat: 0 });
    expect(philippe.premierMinistre).toMatchObject({ engagements: 0, motions: 0 });

    const debre = bilans.get('debre')!;
    expect(debre.textes).toBeNull();
    expect(debre.reponses).toBeNull();
    expect(debre.premierMinistre).toMatchObject({ engagements: 0, motions: 0, motionsAdoptees: 0 });
  });

  it('un Premier ministre d’avant 2017 : ses recours sans dossier (titre publié) et ses motions sans scrutin', async () => {
    const prisma = createMockPrismaClient();
    prisma.posteMinisteriel.findMany.mockResolvedValue([
      { id: 'pompidou', rangProtocolaire: 1, gouvernementId: 'g-pompidou', dateDebut: d('1962-04-14'), dateFin: d('1962-11-28') },
    ]);
    prisma.projetLoiSignataire.findMany.mockResolvedValue([]);
    prisma.engagementResponsabilite.findMany.mockResolvedValue([
      { posteId: 'pompidou', date: d('1962-07-17'), texteTitre: 'Programmation militaire', dossier: null, dossierTexte: null },
    ]);
    // Réponses en séance (aucune), puis les motions du Premier ministre.
    prisma.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        scrutinId: null, numero: null, chambre: null, session: null, date: d('1962-10-04'), adoptee: true,
        nombrePour: 280, majoriteRequise: 241, alinea: 2, premierSignataire: 'Paul Reynaud',
        engagementId: null, engagementDossierUid: null, gouvernementId: 'g-pompidou',
        engagementDate: null, texteUid: null, texteTitre: null,
      },
    ]);

    const bilans = await new BilanGouvernements(prisma as unknown as PrismaClient).desPostes(['pompidou'], true);

    const pm = bilans.get('pompidou')!.premierMinistre!;
    expect(pm.motionsAdoptees).toBe(1);
    expect(pm.listeEngagements).toEqual([{ date: '1962-07-17', dossier: null, texte: { uid: null, titre: 'Programmation militaire' } }]);
    expect(pm.listeMotions).toEqual([
      expect.objectContaining({ date: '1962-10-04', pour: 280, majoriteRequise: 241, adoptee: true, scrutin: null, engagementIdentifie: false }),
    ]);
  });
});
