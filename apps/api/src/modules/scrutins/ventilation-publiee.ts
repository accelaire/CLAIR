// =============================================================================
// Ventilation publiée — scrutins dont la source ne nomme pas tous les votants
// =============================================================================
//
// De juillet 2012 à février 2014, l'Assemblée ne publiait, pour un scrutin
// public ordinaire, que la position de chaque groupe, ses voix et ses
// dissidents (710 scrutins de la 14e législature). L'ingestion n'écrit alors
// aucun vote dans `votes` (`scrutins.votes_complets = false`) et range ce qui
// est publié dans `scrutins.ventilation_publiee`. On en tire ici les deux vues
// de la page d'un scrutin : les votants nommés, et les voix par groupe. Rien
// n'est déduit pour les membres non nommés.
// =============================================================================

import type { PrismaClient } from '@prisma/client';
import type { GroupeEpoque } from '../../utils/groupe-epoque';

export interface GroupeVentile {
  organeRef: string;
  membres: number;
  positionMajoritaire: string;
  pour: number;
  contre: number;
  abstention: number;
  nonVotant: number;
  dissidents: { pour: string[]; contre: string[]; abstention: string[] };
  nonVotants: Array<{ acteurRef: string; statut: string | null }>;
}

const texte = (v: unknown): string => (typeof v === 'string' ? v : '');
const nombre = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const refs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((r): r is string => typeof r === 'string' && r !== '') : []);
const objet = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** Les groupes de `ventilation_publiee`, lus sans faire confiance à la forme du JSON. */
export function lireVentilation(json: unknown): GroupeVentile[] {
  const groupes = objet(json).groupes;
  if (!Array.isArray(groupes)) return [];
  return groupes
    .map(objet)
    .filter((g) => texte(g.organeRef) !== '')
    .map((g) => {
      const d = objet(g.dissidents);
      return {
        organeRef: texte(g.organeRef),
        membres: nombre(g.membres),
        positionMajoritaire: texte(g.positionMajoritaire),
        pour: nombre(g.pour),
        contre: nombre(g.contre),
        abstention: nombre(g.abstention),
        nonVotant: nombre(g.nonVotant),
        dissidents: { pour: refs(d.pour), contre: refs(d.contre), abstention: refs(d.abstention) },
        nonVotants: (Array.isArray(g.nonVotants) ? g.nonVotants : [])
          .map(objet)
          .filter((n) => texte(n.acteurRef) !== '')
          .map((n) => ({ acteurRef: texte(n.acteurRef), statut: typeof n.statut === 'string' ? n.statut : null })),
      };
    });
}

type Position = 'pour' | 'contre' | 'abstention' | 'absent';

/** Un votant nommé, avec le groupe où la source le range ce jour-là. */
export interface VotantNomme {
  acteurRef: string;
  position: Position;
  groupeRef: string;
}

/** Les votants nommés, dans l'ordre des groupes puis des positions. */
export function votantsNommes(groupes: readonly GroupeVentile[]): VotantNomme[] {
  return groupes.flatMap((g) => [
    ...g.dissidents.pour.map((acteurRef) => ({ acteurRef, position: 'pour' as const, groupeRef: g.organeRef })),
    ...g.dissidents.contre.map((acteurRef) => ({ acteurRef, position: 'contre' as const, groupeRef: g.organeRef })),
    ...g.dissidents.abstention.map((acteurRef) => ({ acteurRef, position: 'abstention' as const, groupeRef: g.organeRef })),
    ...g.nonVotants.map((n) => ({ acteurRef: n.acteurRef, position: 'absent' as const, groupeRef: g.organeRef })),
  ]);
}

/**
 * Voix par groupe, sous le nom affiché du groupe (même clé que la ventilation
 * calculée depuis `votes`). `absent` = les non-votants que la source compte.
 */
export function voixParGroupe(
  groupes: readonly GroupeVentile[],
  nomDuGroupe: (organeRef: string) => string,
): Record<string, { pour: number; contre: number; abstention: number; absent: number }> {
  const resultat: Record<string, { pour: number; contre: number; abstention: number; absent: number }> = {};
  for (const g of groupes) {
    const nom = nomDuGroupe(g.organeRef);
    const cumul = resultat[nom] ?? { pour: 0, contre: 0, abstention: 0, absent: 0 };
    cumul.pour += g.pour;
    cumul.contre += g.contre;
    cumul.abstention += g.abstention;
    cumul.absent += g.nonVotant;
    resultat[nom] = cumul;
  }
  return resultat;
}

const SELECT_PARLEMENTAIRE = {
  id: true,
  slug: true,
  chambre: true,
  nom: true,
  prenom: true,
  photoUrl: true,
} as const;

interface VotantDeLaPage {
  id: string;
  position: Position;
  parlementaire: {
    id: string;
    slug: string;
    chambre: string;
    nom: string;
    prenom: string;
    photoUrl: string | null;
    groupe: GroupeEpoque | null;
  };
}

/**
 * Les vues de la page d'un scrutin aux votes incomplets, dans la forme de
 * celles d'un scrutin complet (`votesByPosition`, `votesByGroupe`). Chaque
 * votant est rangé dans le groupe où la source le compte ce jour-là. Un
 * identifiant sans fiche est omis (contrôle `ventilation_votants_sans_fiche`).
 */
export async function vuesDeLaVentilation(
  prisma: PrismaClient,
  scrutin: { id: string; ventilationPubliee: unknown },
) {
  const groupes = lireVentilation(scrutin.ventilationPubliee);
  const votants = votantsNommes(groupes);
  const acteurRefs = [...new Set(votants.map((v) => v.acteurRef))];
  const organeRefs = [...new Set(groupes.map((g) => g.organeRef))];

  const [fiches, conserves, groupesDb] = await Promise.all([
    prisma.parlementaire.findMany({
      where: { chambre: 'assemblee', sourceId: { in: acteurRefs } },
      select: { ...SELECT_PARLEMENTAIRE, sourceId: true },
    }),
    // Député devenu sénateur : sa fiche est au Sénat, son identifiant de
    // l'Assemblée est conservé à part.
    prisma.parlementaireIdentifiant.findMany({
      where: { chambre: 'assemblee', sourceId: { in: acteurRefs } },
      select: { sourceId: true, personne: { select: SELECT_PARLEMENTAIRE } },
    }),
    prisma.groupePolitique.findMany({
      where: { chambre: 'assemblee', sourceId: { in: organeRefs } },
      select: { id: true, slug: true, nom: true, couleur: true, sourceId: true },
    }),
  ]);

  const ficheParRef = new Map<string, (typeof conserves)[number]['personne']>();
  for (const c of conserves) ficheParRef.set(c.sourceId, c.personne);
  for (const { sourceId, ...fiche } of fiches) if (sourceId) ficheParRef.set(sourceId, fiche);
  const groupeParRef = new Map<string, GroupeEpoque>();
  for (const { sourceId, ...groupe } of groupesDb) if (sourceId) groupeParRef.set(sourceId, groupe);

  const votesByPosition: Record<Position, VotantDeLaPage[]> = {
    pour: [],
    contre: [],
    abstention: [],
    absent: [],
  };
  for (const v of votants) {
    const fiche = ficheParRef.get(v.acteurRef);
    if (!fiche) continue;
    votesByPosition[v.position].push({
      // Pas de ligne `votes` : l'identifiant est celui du votant dans ce scrutin.
      id: `${scrutin.id}:${v.acteurRef}`,
      position: v.position,
      parlementaire: { ...fiche, groupe: groupeParRef.get(v.groupeRef) ?? null },
    });
  }

  return {
    votesByPosition,
    votesByGroupe: voixParGroupe(groupes, (ref) => groupeParRef.get(ref)?.nom ?? ref),
  };
}
