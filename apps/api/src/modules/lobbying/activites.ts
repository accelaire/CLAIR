import type { Prisma } from '@prisma/client';

/** Types de responsables publics visés, d'après la table des libellés officiels de l'ingestion. */
export const TYPES_CIBLE = ['parlementaire', 'ministre', 'presidence', 'collectivite', 'autorite', 'administration', 'autre'] as const;

/** Natures de décision publique du répertoire, telles que la HATVP les publie. */
export const NATURES_DE_DECISION = [
  'Lois, y compris constitutionnelles',
  'Actes réglementaires',
  'Autres décisions publiques',
  "Décisions d'espèce",
  "Ordonnances de l'article 38 de la Constitution",
  "Marchés publics d'une valeur supérieure aux seuils européens",
  "Contrats de concession d'une valeur supérieure aux seuils européens",
  "Contrats valant autorisation temporaire d'occupation du domaine public",
  "Contrats de cession d'un bien du domaine privé de l'État ou de ses établissements publics",
  'Baux emphytéotiques administratifs',
  "Délibérations approuvant la constitution d'une société d'économie mixte à opération unique",
] as const;

/** Filtre sur la nature de la décision visée, par tout ou partie de son libellé. */
export function parDecision(recherche: string): Prisma.ActiviteLobbyWhereInput {
  const r = recherche.trim().toLowerCase();
  return { decisions: { hasSome: NATURES_DE_DECISION.filter((n) => n.toLowerCase().includes(r)) } };
}

/** Tri total : les fiches sont publiées en masse le même jour. */
export const PLUS_RECENTES: Prisma.ActiviteLobbyOrderByWithRelationInput[] = [{ datePublication: 'desc' }, { id: 'asc' }];

/** Une liste ne donne que les premiers mandants d'une activité : certaines en ont plus de mille. */
export const TIERS_EN_LISTE = 10;

export const CHAMPS_ACTIVITE = {
  id: true,
  lobbyisteId: true,
  objet: true,
  observation: true,
  datePublication: true,
  domaines: true,
  secteurs: true,
  cibles: true,
  ciblesTypes: true,
  ciblePrecision: true,
  decisions: true,
  actionsMenees: true,
  actionPrecision: true,
  enPropre: true,
  tiers: true,
  retireeLe: true,
  dernierePresenceLe: true,
  createdAt: true,
  updatedAt: true,
  exercice: { select: { dateDebut: true, dateFin: true } },
} satisfies Prisma.ActiviteLobbySelect;

type ActiviteLue = Prisma.ActiviteLobbyGetPayload<{ select: typeof CHAMPS_ACTIVITE }>;

interface Cible {
  type: (typeof TYPES_CIBLE)[number];
  responsable: string;
  organisme: string | null;
}

/** Libellé de chaque secteur, par identifiant. */
export type Secteurs = ReadonlyMap<string, string>;

/**
 * Une activité telle que l'API la sert. Les cinq derniers champs sont ceux
 * d'avant décembre 2026, gardés pour les clients existants : `cible` et
 * `cibleNom` ne disent que la première cible, `description` et `texteVise…`
 * abrègent `domaines` et `decisions`.
 */
export function versActivite({ exercice, secteurs, ciblesTypes, tiers, ...a }: ActiviteLue, libelles: Secteurs, tiersMax = TIERS_EN_LISTE) {
  const cibles = a.cibles as unknown as Cible[];
  return {
    ...a,
    cibles,
    tiers: tiers.slice(0, tiersMax),
    tiersCount: tiers.length,
    exerciceDebut: exercice.dateDebut,
    exerciceFin: exercice.dateFin,
    secteursList: secteurs.map((slug) => ({ slug, label: libelles.get(slug) ?? slug })),
    description: `${a.domaines.length > 0 ? `[${a.domaines.slice(0, 2).join(', ')}] ` : ''}${a.objet}`,
    dateDebut: a.datePublication,
    cible: ciblesTypes[0] ?? null,
    cibleNom: a.ciblePrecision ?? cibles[0]?.responsable.slice(0, 200) ?? null,
    texteVise: a.decisions[0] ?? null,
    texteViseNom: a.decisions.slice(0, 2).join(', ') || null,
  };
}
