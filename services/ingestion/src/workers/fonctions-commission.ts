// =============================================================================
// Fonctions en commission et présidences de groupe, pour les fiches IA et leur contrôle
// =============================================================================

import type { PrismaClient } from '@prisma/client';
import {
  commissionHabituelle, domaines, estPresidence, regrouperFonctions,
  type Appartenance, type Chambre, type FonctionCommission, type FonctionsCommissionContexte, type SiegeEnCommission,
} from '../llm/presidences-commission.js';

const UN_AN = 365 * 86_400_000;
const SUCCESSION = 60 * 86_400_000;
const estFonction = (qualite: string) => /président|^rapporteure? générale?/i.test(qualite);

export interface FonctionsParFiche {
  /** Présidences, vice-présidences et rapports généraux, simples appartenances exclues. */
  parFiche: Map<string, FonctionCommission[]>;
  /** Commission où un député siège d'habitude ; `null` pour un sénateur ou un ancien. */
  habituelle(id: string): string | null;
  /**
   * Année où commence la présidence de commission en cours d'un député, si celle
   * d'une autre personne finit juste avant : sinon la date n'est que celle du
   * dernier renouvellement d'octobre, et la réponse est `null`.
   */
  presideDepuis(id: string): number | null;
  /** Préside aujourd'hui son groupe politique. */
  presideGroupe(id: string): boolean;
  contexte(parl: { id: string; groupeId: string | null }): FonctionsCommissionContexte;
}

/**
 * À l'Assemblée, le nom de la commission vient de l'organe (`commissions`) :
 * `institution` n'y dit que « Commission permanente ». La commission des affaires
 * européennes y est de type COMNL. Les présidents de groupe et de commission y sont
 * aussi ceux de la Conférence des présidents (CONFPT), dont les dates ne repartent
 * pas à chaque renouvellement d'octobre.
 */
export async function chargerFonctionsCommission(
  prisma: Pick<PrismaClient, 'mandat' | 'parlementaire'>,
  aujourdHui: Date = new Date(),
): Promise<FonctionsParFiche> {
  const [lignes, presidentsDeGroupe] = await Promise.all([
    prisma.mandat.findMany({
      where: {
        OR: [
          {
            typeOrgane: { in: ['COMPER', 'COMNL', 'COMMISSION'] },
            OR: [
              { qualite: { contains: 'président', mode: 'insensitive' } },
              { qualite: { startsWith: 'rapporteur général', mode: 'insensitive' } },
              { qualite: { startsWith: 'rapporteure générale', mode: 'insensitive' } },
              // Où la personne siège, et depuis quand au Sénat, qui publie tout.
              { typeOrgane: 'COMMISSION', parlementaire: { actif: true } },
              { dateFin: null },
              { dateFin: { gte: new Date(aujourdHui.getTime() - UN_AN) } },
            ],
          },
          { typeOrgane: 'CONFPT', qualite: { contains: 'commission', mode: 'insensitive' } },
          { typeOrgane: 'CONFPT', qualite: { startsWith: 'vice-présidents de l', mode: 'insensitive' }, dateFin: null },
        ],
      },
      select: {
        parlementaireId: true, typeOrgane: true, institution: true, qualite: true,
        dateDebut: true, dateFin: true, commission: { select: { nom: true } },
        parlementaire: { select: { actif: true, chambre: true } },
      },
      orderBy: [{ parlementaireId: 'asc' }, { dateDebut: 'asc' }, { id: 'asc' }],
    }),
    prisma.parlementaire.findMany({
      where: {
        actif: true,
        mandats: {
          some: {
            dateFin: null,
            OR: [
              { typeOrgane: 'GP', qualite: { startsWith: 'président', mode: 'insensitive' } },
              { typeOrgane: 'CONFPT', qualite: { startsWith: 'présidents des groupes', mode: 'insensitive' } },
            ],
          },
        },
      },
      select: { id: true, groupeId: true },
    }),
  ]);

  const parFiche = new Map<string, FonctionCommission[]>();
  const sieges = new Map<string, Appartenance[]>();
  const siegeA = new Map<string, SiegeEnCommission[]>();
  const entrees = new Map<string, Appartenance[]>();
  const vicePresidentsAssemblee = new Set<string>();
  const conference = new Map<string, { dateDebut: Date; dateFin: Date | null }[]>();
  const presideesAujourdHui: { chambre: Chambre; commission: string }[] = [];
  const vicePresideesAujourdHui: { chambre: Chambre; commission: string }[] = [];
  const ajouter = <T>(m: Map<string, T[]>, id: string, v: T) => m.set(id, [...(m.get(id) ?? []), v]);

  for (const l of lignes) {
    if (l.typeOrgane === 'CONFPT') {
      if (/^vice-présidents de l/i.test(l.qualite ?? '')) vicePresidentsAssemblee.add(l.parlementaireId);
      if (/^président/i.test(l.qualite ?? '')) ajouter(conference, l.parlementaireId, { dateDebut: l.dateDebut, dateFin: l.dateFin });
      continue;
    }
    const commission = l.commission?.nom ?? l.institution ?? '';
    if (!l.qualite || !/^commission/i.test(commission) || domaines(commission).length === 0) continue;
    const chambre: Chambre = l.typeOrgane === 'COMMISSION' ? 'senat' : 'assemblee';
    if (l.parlementaire.actif && l.parlementaire.chambre === chambre) {
      ajouter(entrees, l.parlementaireId, { commission, dateDebut: l.dateDebut, dateFin: l.dateFin });
      if (!l.dateFin) ajouter(siegeA, l.parlementaireId, { chambre, commission });
      if (l.typeOrgane === 'COMPER') ajouter(sieges, l.parlementaireId, { commission, dateDebut: l.dateDebut, dateFin: l.dateFin });
    }
    if (!estFonction(l.qualite)) continue;
    ajouter(parFiche, l.parlementaireId, { chambre, commission, qualite: l.qualite, dateDebut: l.dateDebut, dateFin: l.dateFin });
    if (l.dateFin) continue;
    if (estPresidence(l.qualite)) presideesAujourdHui.push({ chambre, commission });
    else if (/^vice-président/i.test(l.qualite)) vicePresideesAujourdHui.push({ chambre, commission });
  }

  const groupesPresides = new Set(presidentsDeGroupe.map(p => p.groupeId));
  const idsPresidents = new Set(presidentsDeGroupe.map(p => p.id));
  const presidenceEnCours = (id: string) => regrouperFonctions(parFiche.get(id) ?? [])
    .find(f => f.chambre === 'assemblee' && estPresidence(f.qualite) && !f.dateFin);
  const presideDepuis = (id: string) => {
    const mienne = presidenceEnCours(id);
    if (!mienne) return null;
    const succede = [...parFiche].some(([autre, fonctions]) => autre !== id && fonctions.some(f => {
      const ecart = f.dateFin ? mienne.dateDebut.getTime() - f.dateFin.getTime() : -1;
      return f.commission === mienne.commission && estPresidence(f.qualite) && ecart >= 0 && ecart < SUCCESSION;
    }));
    return succede ? mienne.dateDebut.getUTCFullYear() : null;
  };
  // Au Sénat, début de la suite sans trou jusqu'à aujourd'hui ; à l'Assemblée, qui coupe ses
  // lignes à chaque renouvellement et à chaque remplacement, la plus ancienne connue.
  const depuis = (id: string, { chambre, commission }: SiegeEnCommission) => {
    const lignesTriees = (entrees.get(id) ?? []).filter(a => a.commission === commission)
      .sort((a, b) => b.dateDebut.getTime() - a.dateDebut.getTime());
    let debut = lignesTriees[0]?.dateDebut;
    for (const a of lignesTriees) {
      if (chambre === 'senat' && a.dateFin && debut!.getTime() - a.dateFin.getTime() > SUCCESSION) break;
      debut = a.dateDebut;
    }
    return debut?.getUTCFullYear();
  };
  const habituelle = (id: string) => commissionHabituelle(sieges.get(id) ?? [], aujourdHui);

  return {
    parFiche,
    habituelle,
    presideDepuis,
    presideGroupe: id => idsPresidents.has(id),
    contexte({ id, groupeId }) {
      const fonctions = parFiche.get(id) ?? [];
      const commission = habituelle(id);
      const presidence = presidenceEnCours(id);
      // La Conférence des présidents, quand elle rejoint cette présidence sans trou.
      const debuts = presidence ? [presidence, ...(conference.get(id) ?? [])
        .filter(c => !c.dateFin || c.dateFin >= presidence.dateDebut)].map(c => c.dateDebut.getUTCFullYear()) : [];
      return {
        fonctions,
        presideesAujourdHui,
        vicePresideesAujourdHui,
        siegeA: ([
          ...(siegeA.get(id) ?? []),
          ...(commission && !siegeA.get(id)?.some(s => s.commission === commission) ? [{ chambre: 'assemblee' as const, commission }] : []),
        ] satisfies SiegeEnCommission[]).map(s => ({ ...s, depuis: depuis(id, s) })),
        ...(vicePresidentsAssemblee.size > 0 ? { vicePresideAssemblee: vicePresidentsAssemblee.has(id) } : {}),
        presideAuPlusTardDepuis: debuts.length > 0 ? Math.min(...debuts) : null,
        presideDepuis: presideDepuis(id),
        groupePresideParUnAutre: groupeId !== null && groupesPresides.has(groupeId) && !idsPresidents.has(id),
      };
    },
  };
}
