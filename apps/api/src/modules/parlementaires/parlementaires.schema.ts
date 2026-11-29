// =============================================================================
// Module Parlementaires - Schemas de validation
// Supporte les députés (chambre='assemblee') et sénateurs (chambre='senat')
// =============================================================================

import { z } from 'zod';
import { booleenDeRequete } from '../../utils/requete';

// =============================================================================
// ENUMS
// =============================================================================

export const chambreEnum = z.enum(['assemblee', 'senat']);
export type Chambre = z.infer<typeof chambreEnum>;

/**
 * Période des statistiques utilisées pour trier listes et classements.
 * `mandat` : le mandat en cours — comparer des élus entre eux exige le même
 * dénominateur de scrutins. `carriere` : tous les mandats cumulés.
 */
export const periodeStatsEnum = z.enum(['mandat', 'carriere']);
export type PeriodeStats = z.infer<typeof periodeStatsEnum>;

// =============================================================================
// PARAMS & QUERY SCHEMAS
// =============================================================================

export const parlementaireParamsSchema = z.object({
  slug: z.string().min(1).describe('Slug unique du parlementaire'),
});

export const parlementaireIdParamsSchema = z.object({
  id: z.string().uuid().describe('UUID du parlementaire'),
});

export const parlementaireQuerySchema = z.object({
  include: z
    .string()
    .optional()
    .transform((val) => val?.split(',').filter(Boolean) || [])
    .pipe(z.array(z.enum(['votes', 'interventions', 'amendements', 'stats'])))
    .describe('Relations à inclure'),
});

export const parlementairesListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1).describe('Numéro de page'),
  limit: z.coerce.number().int().min(1).max(200).default(20).describe('Nombre de résultats par page'),
  chambre: chambreEnum.optional().describe('Filtrer par chambre (assemblee ou senat)'),
  groupe: z.string().optional().describe('Filtrer par slug de groupe politique'),
  departement: z.string().optional().describe('Filtrer par numéro de département'),
  search: z.string().optional().describe('Recherche par nom/prénom'),
  legislature: z.coerce
    .number()
    .int()
    .optional()
    .describe('Filtrer les parlementaires ayant siégé sous cette législature AN (15,16,17). Renvoie le groupe/circonscription de cette période. Défaut: législature courante (actifs).'),
  session: z
    .string()
    .regex(/^\d{4}-\d{4}$/, 'Format attendu: "2024-2025"')
    .optional()
    .describe(
      "Sénat : filtrer les sénateurs ayant siégé pendant cette session ordinaire (1er oct. → 30 sept.). L'appartenance est dérivée du chevauchement avec l'intervalle du mandat ; le groupe/circonscription de la période sont renvoyés. Cf. /senateurs/sessions pour les sessions disponibles.",
    ),
  actif: booleenDeRequete.default(true).describe('Filtrer les actifs'),
  sort: z
    .enum(['nom', 'prenom', 'presence', 'loyaute', 'activite', 'amendements', 'interventions'])
    .default('nom')
    .describe('Champ de tri'),
  order: z.enum(['asc', 'desc']).default('asc').describe('Ordre de tri'),
  periode: periodeStatsEnum
    .default('mandat')
    .describe(
      "Période des stats servant au tri et renvoyées dans `stats`. 'mandat' (défaut) : le mandat en cours, seul tri qui compare les élus à dénominateur égal. 'carriere' : tous les mandats cumulés, ce qui avantage mécaniquement les réélus.",
    ),
});

export const parlementaireRankQuerySchema = z.object({
  sort: z
    .enum(['nom', 'prenom', 'presence', 'loyaute', 'activite', 'amendements', 'interventions'])
    .default('presence')
    .describe('Champ de tri du classement (doit refléter celui de la liste)'),
  order: z.enum(['asc', 'desc']).default('desc').describe('Ordre de tri'),
  periode: periodeStatsEnum
    .default('mandat')
    .describe('Période des stats (doit refléter celle de la liste, sinon le rang ne tombe pas sur la bonne page)'),
  chambre: chambreEnum.optional().describe('Chambre du classement (défaut: celle du parlementaire)'),
  groupe: z.string().optional().describe('Restreindre le classement à un slug de groupe'),
});

/** Ce sur quoi porte un scrutin (`scrutins.nature_vote`). */
export const NATURES_VOTE = ['ensemble', 'article', 'amendement', 'credits', 'motion', 'declaration', 'autre'] as const;
const natureVoteEnum = z.enum(NATURES_VOTE);

export const parlementaireVotesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  position: z.enum(['pour', 'contre', 'abstention', 'absent']).optional(),
  tag: z.string().optional().describe('Filtrer par tag de scrutin'),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  dissidentOnly: booleenDeRequete.default(false).describe('Afficher uniquement les votes dissidents (différents du groupe)'),
  chambre: chambreEnum.optional().describe('Chambre des scrutins, pour un parlementaire passé par les deux'),
  dossier: z
    .string()
    .max(64)
    .optional()
    .describe('Uid du dossier législatif des scrutins, ou `aucun` pour les scrutins sans dossier'),
  nature: natureVoteEnum.optional().describe('Ce sur quoi porte le vote'),
});

/** Votes d'un parlementaire regroupés par dossier : mêmes filtres, sans `position`, `tag`, `dossier`. */
export const parlementaireVotesParDossierQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  dissidentOnly: booleenDeRequete
    .default(false)
    .describe('Ne garder que les votes contraires à la majorité du groupe, et les dossiers qui en ont'),
  chambre: chambreEnum.optional().describe('Chambre des scrutins, pour un parlementaire passé par les deux'),
});

// =============================================================================
// RESPONSE SCHEMAS
// =============================================================================

export const groupePolitiqueSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  chambre: chambreEnum,
  nom: z.string(),
  nomComplet: z.string().nullable(),
  couleur: z.string().nullable(),
  position: z.string().nullable(),
});

export const circonscriptionSchema = z.object({
  id: z.string().uuid(),
  departement: z.string(),
  numero: z.number(),
  nom: z.string(),
  type: z.string(),
});

export const parlementaireSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  chambre: chambreEnum,
  nom: z.string(),
  prenom: z.string(),
  sexe: z.string().nullable(),
  dateNaissance: z.date().nullable(),
  profession: z.string().nullable(),
  photoUrl: z.string().nullable(),
  twitter: z.string().nullable(),
  facebook: z.string().nullable(),
  email: z.string().nullable(),
  siteWeb: z.string().nullable(),
  serie: z.string().nullable(), // Sénat only
  commissionPermanente: z.string().nullable(), // Sénat only
  actif: z.boolean(),
  groupe: groupePolitiqueSchema.nullable(),
  circonscription: circonscriptionSchema.nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const parlementaireStatsSchema = z.object({
  presence: z
    .number()
    .min(0)
    .max(100)
    .nullable()
    .describe(
      "Taux de participation aux scrutins publics en %, hors scrutins où l'élu ne pouvait pas voter (président de l'assemblée, président de séance, membre du gouvernement). Au Sénat, les scrutins ordinaires sont votés par groupe : ce taux n'y mesure pas la présence (voir presenceSolennel). Null sans aucun scrutin où il pouvait voter (président de l'assemblée, période passée au Gouvernement).",
    ),
  presenceSolennel: z
    .number()
    .min(0)
    .max(100)
    .nullable()
    .describe(
      "Taux de présence aux scrutins solennels en %. Au Sénat, seule mesure de la présence : vote en personne, un vote confié à un collègue compte comme une absence. Null sans scrutin solennel sur la période.",
    ),
  loyaute: z.number().min(0).max(100).nullable().describe('Taux de loyauté au groupe en %. Null sans vote exprimé dans un groupe'),
  participation: z.number().describe('Nombre de votes'),
  interventions: z
    .number()
    .describe(
      "Nombre de prises de parole en séance publique comme parlementaire : hors interruptions et présidence de séance, hors réponses et prises de parole tenues pendant un poste au Gouvernement (voir interventionsGouvernement)",
    ),
  interventionsGouvernement: z
    .number()
    .optional()
    .describe(
      "Prises de parole en séance publique au banc du Gouvernement : réponses de ministre et toute prise de parole tenue pendant un poste ministériel. 0 pour qui n'a jamais été membre du Gouvernement. Additionné à interventions, donne le total de la liste des interventions",
    ),
  amendements: z.object({
    proposes: z.number(),
    adoptes: z.number(),
  }),
  questions: z
    .number()
    .describe(
      "Questions au Gouvernement déposées : écrites, orales sans débat et au Gouvernement, quel que soit leur sort (Assemblée : 15e législature et suivantes ; Sénat : depuis le 21 juin 2017).",
    ),
  questionsParNature: z
    .object({ ecrite: z.number(), orale: z.number(), gouvernement: z.number() })
    .optional()
    .describe('Détail de questions par nature ; liste : /:slug/questions'),
  scrutins: z.number().nullable().optional().describe('Scrutins sur lesquels porte la présence ; sous 50, la personne ne figure pas dans les classements de loyauté, ni dans celui de la présence des députés'),
});

export const parlementaireDetailSchema = parlementaireSchema.extend({
  stats: parlementaireStatsSchema.optional(),
  listes: z
    .object({
      votes: z.number().describe('Lignes de la liste des votes : hors scrutins où il ne pouvait pas voter'),
      interventions: z.number().describe('Interventions de la liste, au banc du Gouvernement comprises'),
      amendements: z.number().describe('Amendements déposés ou cosignés'),
      amendementsDeposes: z.number().describe('Amendements dont il est l’auteur : l’onglet s’ouvre sur eux quand il y en a'),
      questions: z.number().optional().describe('Questions au Gouvernement déposées, toutes natures (liste : /:slug/questions)'),
    })
    .optional()
    .describe('Taille des listes de la fiche, avec leurs filtres par défaut : une liste vide n’a pas d’onglet'),
  votes: z.array(z.object({
    id: z.string().uuid(),
    position: z.string(),
    scrutin: z.object({
      id: z.string().uuid(),
      numero: z.number(),
      chambre: chambreEnum,
      date: z.date(),
      titre: z.string(),
      sort: z.string(),
    }),
  })).optional(),
  interventions: z.array(z.object({
    id: z.string().uuid(),
    date: z.date(),
    type: z.string(),
    contenu: z.string(),
  })).optional(),
});

export const paginationMetaSchema = z.object({
  total: z.number(),
  page: z.number(),
  limit: z.number(),
  totalPages: z.number(),
  hasNext: z.boolean(),
  hasPrev: z.boolean(),
});

export const parlementairesListResponseSchema = z.object({
  data: z.array(parlementaireSchema),
  meta: paginationMetaSchema,
});

// =============================================================================
// TYPES
// =============================================================================

export type ParlementaireParams = z.infer<typeof parlementaireParamsSchema>;
export type ParlementaireIdParams = z.infer<typeof parlementaireIdParamsSchema>;
export type ParlementaireQuery = z.infer<typeof parlementaireQuerySchema>;
export type ParlementairesListQuery = z.infer<typeof parlementairesListQuerySchema>;
export type ParlementaireVotesQuery = z.infer<typeof parlementaireVotesQuerySchema>;
export type ParlementaireVotesParDossierQuery = z.infer<typeof parlementaireVotesParDossierQuerySchema>;
export type ParlementaireRankQuery = z.infer<typeof parlementaireRankQuerySchema>;

export type GroupePolitique = z.infer<typeof groupePolitiqueSchema>;
export type Circonscription = z.infer<typeof circonscriptionSchema>;
export type Parlementaire = z.infer<typeof parlementaireSchema>;
export type ParlementaireStats = z.infer<typeof parlementaireStatsSchema>;
export type ParlementaireDetail = z.infer<typeof parlementaireDetailSchema>;
export type PaginationMeta = z.infer<typeof paginationMetaSchema>;
export type ParlementairesListResponse = z.infer<typeof parlementairesListResponseSchema>;
