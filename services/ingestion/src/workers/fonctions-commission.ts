// =============================================================================
// Fonctions en commission permanente, pour les fiches IA et leur contrôle
// =============================================================================

import type { PrismaClient } from '@prisma/client';
import { domaines, estPresidence, type FonctionCommission, type FonctionsCommissionContexte } from '../llm/presidences-commission.js';

/**
 * Présidences, vice-présidences et rapports généraux, par fiche. À l'Assemblée,
 * le nom vient de l'organe (`commissions`) : `institution` n'y dit que
 * « Commission permanente ». La commission des affaires européennes y est de type COMNL.
 */
export async function chargerFonctionsCommission(
  prisma: Pick<PrismaClient, 'mandat'>,
): Promise<{ parFiche: Map<string, FonctionCommission[]>; presideesAujourdHui: FonctionsCommissionContexte['presideesAujourdHui'] }> {
  const lignes = await prisma.mandat.findMany({
    where: {
      typeOrgane: { in: ['COMPER', 'COMNL', 'COMMISSION'] },
      OR: [
        { qualite: { contains: 'président', mode: 'insensitive' } },
        { qualite: { startsWith: 'rapporteur général', mode: 'insensitive' } },
        { qualite: { startsWith: 'rapporteure générale', mode: 'insensitive' } },
      ],
    },
    select: {
      parlementaireId: true, typeOrgane: true, institution: true, qualite: true,
      dateDebut: true, dateFin: true, commission: { select: { nom: true } },
    },
    orderBy: [{ parlementaireId: 'asc' }, { dateDebut: 'asc' }, { id: 'asc' }],
  });
  const parFiche = new Map<string, FonctionCommission[]>();
  const presideesAujourdHui: FonctionsCommissionContexte['presideesAujourdHui'] = [];
  for (const l of lignes) {
    const commission = l.commission?.nom ?? l.institution ?? '';
    if (!l.qualite || !/^commission/i.test(commission) || domaines(commission).length === 0) continue;
    const f: FonctionCommission = {
      chambre: l.typeOrgane === 'COMMISSION' ? 'senat' : 'assemblee',
      commission, qualite: l.qualite, dateDebut: l.dateDebut, dateFin: l.dateFin,
    };
    parFiche.set(l.parlementaireId, [...(parFiche.get(l.parlementaireId) ?? []), f]);
    if (estPresidence(f.qualite) && !f.dateFin) presideesAujourdHui.push({ chambre: f.chambre, commission });
  }
  return { parFiche, presideesAujourdHui };
}
