// =============================================================================
// Module Scrutins - Controller (Routes)
// =============================================================================

import { FastifyPluginAsync } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { ApiError } from '../../utils/errors';
import { GouvernementsService } from '../gouvernements/gouvernements.service';
import { buildTextSearchCondition } from '../../utils/search';
import { INTERVENTIONS_DE_FOND, jourDeSeanceSenat, journeeDeSeance } from '../../utils/interventions';
import { defensesDesAmendements, numeroCite } from './defense-amendement';
import { METADONNEES_AMENDEMENT_SELECT, avecNombreDeSousAmendements } from '../../utils/amendements';
import { avecOrigine } from '../../utils/origine-texte';
import { RENVOIS_SELECT, avecRenvois, renvoisDesResumes, renvoisDuTitre } from '../../utils/renvois-legi';
import {
  avecGroupeDuJour,
  joinMandatEpoque,
  chargerGroupesEpoque,
  votantsDuGroupeAuScrutin,
} from '../../utils/groupe-epoque';
import { vuesDeLaVentilation } from './ventilation-publiee';
import { lienSourceScrutin } from './source-url';

// Cache TTL
const CACHE_TTL_1H = 3600;

// Longueur max du preview d'intervention (le reste est chargé à la demande)
const CONTENU_PREVIEW_LENGTH = 500;

/**
 * Ce qu'il faut d'une intervention pour afficher un débat.
 *
 * Les quatre derniers champs sont la segmentation que le compte rendu déclare :
 * l'article et l'amendement discutés, le texte en cours d'examen, et le code de
 * grammaire qui dit la nature du paragraphe. Sans eux le client ne peut que
 * dérouler une liste à plat, alors que le débat est structuré par article puis
 * par amendement.
 */
const INTERVENTION_DEBAT_SELECT = {
  id: true,
  type: true,
  contenu: true,
  date: true,
  ordre: true,
  // La séance de la prise : son rang n'a de sens que dans celle-ci. Le lien
  // de la défense d'un amendement vers la page de la séance s'en sert.
  seanceId: true,
  sourceUrl: true,
  orateurNom: true,
  orateurPrenom: true,
  orateurQualite: true,
  articleVise: true,
  amendementsVises: true,
  texteNumero: true,
  codeGrammaire: true,
  parlementaire: {
    select: {
      id: true,
      slug: true,
      nom: true,
      prenom: true,
      photoUrl: true,
      groupe: {
        select: {
          nom: true,
          couleur: true,
        },
      },
    },
  },
} satisfies Prisma.InterventionSelect;

/**
 * La finesse du rattachement d'un débat à son scrutin, du plus fin au plus
 * large. Le client s'en sert pour dire au lecteur ce qu'il regarde.
 *
 * Les deux chambres ne se rattachent pas de la même façon, et l'ordre les mêle
 * par finesse réelle plutôt que par provenance. `amendement` et `article`
 * valent pour les deux. Les trois suivants sont propres au Sénat, dont le
 * compte rendu se découpe en sections typées : `ensemble` désigne les
 * explications de vote, `motion` la section de la motion, `finances` le
 * fascicule budgétaire — un texte de finances ne se discutant pas par
 * articles, c'est la lecture la plus large. `fenetre`, propre à l'Assemblée,
 * est ce qui a été dit entre deux votes, sans autre indice.
 */
const PRECISIONS_RATTACHEMENT = [
  'amendement',
  'article',
  'ensemble',
  'motion',
  'fenetre',
  'finances',
] as const;

/** Tronque le contenu et ajoute hasMore si nécessaire */
function truncateContenu(intervention: { contenu: string; [key: string]: unknown }) {
  const { contenu, ...rest } = intervention;
  return {
    ...rest,
    contenu: contenu.length > CONTENU_PREVIEW_LENGTH
      ? contenu.substring(0, CONTENU_PREVIEW_LENGTH)
      : contenu,
    hasMore: contenu.length > CONTENU_PREVIEW_LENGTH,
  };
}

/** Borne haute inclusive : `dateTo` désigne un jour entier, pas son instant zéro. */
const endOfDay = (date: Date): Date => {
  const d = new Date(date);
  d.setUTCHours(23, 59, 59, 999);
  return d;
};

// Schemas
/** Vrai quand `/reunions/<uid>` a quelque chose à montrer pour cette séance. */
async function seanceAUnePage(prisma: PrismaClient, uid: string): Promise<boolean> {
  const [reunion, prise] = await Promise.all([
    prisma.reunion.findUnique({ where: { uid }, select: { id: true } }),
    prisma.intervention.findFirst({ where: { seanceId: uid }, select: { id: true } }),
  ]);
  return reunion !== null || prise !== null;
}

const scrutinsListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  chambre: z.enum(['assemblee', 'senat', 'congres']).optional(),
  type: z.enum(['solennel', 'ordinaire', 'motion']).optional(),
  // `type` dit comment on vote (mode de scrutin), `nature` sur quoi porte le vote.
  nature: z
    .enum(['ensemble', 'article', 'amendement', 'credits', 'motion', 'declaration', 'autre'])
    .optional(),
  sort: z.enum(['adopte', 'rejete']).optional(),
  tag: z.string().optional(),
  importance: z.coerce.number().int().min(1).max(5).optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  search: z.string().optional(),
  // Motions de censure : toutes, ou celles de l'alinéa 2 (spontanées) ou 3
  // (en réponse à un 49.3). Table `motions_censure` (bilan des gouvernements).
  censure: z.enum(['toutes', 'alinea2', 'alinea3']).optional(),
});

// Note: scrutinParamsSchema moved inline to handlers to avoid unused variable warning

export const scrutinsRoutes: FastifyPluginAsync = async (fastify) => {
  // ===========================================================================
  // GET /api/v1/scrutins - Liste des scrutins
  // ===========================================================================
  fastify.get('/', {
    schema: {
      tags: ['Scrutins'],
      summary: 'Liste des scrutins',
      description: 'Retourne la liste paginée des scrutins (votes) à l\'Assemblée nationale et au Sénat',
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', minimum: 1, default: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          chambre: {
            type: 'string',
            enum: ['assemblee', 'senat', 'congres'],
            description: 'Filtrer par chambre (`congres` : votes du Congrès du Parlement)',
          },
          type: { type: 'string', enum: ['solennel', 'ordinaire', 'motion'], description: 'Mode de scrutin (comment on vote)' },
          nature: {
            type: 'string',
            enum: ['ensemble', 'article', 'amendement', 'credits', 'motion', 'declaration', 'autre'],
            description: "Objet du vote (sur quoi on vote) : ensemble du texte, article, amendement, crédits budgétaires, motion ou procédure, déclaration du Gouvernement",
          },
          sort: { type: 'string', enum: ['adopte', 'rejete'] },
          tag: { type: 'string', description: 'Filtrer par thématique' },
          importance: { type: 'integer', minimum: 1, maximum: 5 },
          dateFrom: { type: 'string', format: 'date' },
          dateTo: { type: 'string', format: 'date' },
          search: { type: 'string', description: 'Recherche dans le titre' },
          censure: {
            type: 'string',
            enum: ['toutes', 'alinea2', 'alinea3'],
            description: "Motions de censure seulement : toutes, spontanées (article 49, alinéa 2) ou en réponse à un 49.3 (alinéa 3)",
          },
        },
      },
    },
    handler: async (request, _reply) => {
      const query = scrutinsListQuerySchema.parse(request.query);
      const { page, limit, chambre, type, nature, sort, tag, importance, dateFrom, dateTo, search, censure } = query;

      // Cache key based on query params
      const cacheKey = `scrutins:list:${JSON.stringify(query)}`;

      // Check cache first
      const cached = await fastify.redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }

      const skip = (page - 1) * limit;

      // Build search condition: search in title OR by numero if numeric
      let searchCondition = {};
      if (search) {
        const searchTrimmed = search.trim();
        const searchAsNumber = parseInt(searchTrimmed, 10);

        if (!isNaN(searchAsNumber) && searchTrimmed === String(searchAsNumber)) {
          // If search is a valid number, search by numero "starts with" OR title contains
          // For "493", we want: 493, 4930-4939, 49300-49399, etc.
          // This is done by range queries: numero >= N*10^k AND numero < (N+1)*10^k
          const numericConditions = [];
          let multiplier = 1;

          // Generate range conditions for different digit lengths (up to 6 digits total)
          for (let i = 0; i < 4; i++) {
            const lower = searchAsNumber * multiplier;
            const upper = (searchAsNumber + 1) * multiplier;
            if (lower <= 999999) { // Max reasonable scrutin number
              numericConditions.push({
                AND: [
                  { numero: { gte: lower } },
                  { numero: { lt: upper } },
                ],
              });
            }
            multiplier *= 10;
          }

          searchCondition = {
            OR: [
              ...numericConditions,
              { titre: { contains: searchTrimmed, mode: 'insensitive' as const } },
            ],
          };
        } else {
          // Otherwise, search in title with multi-word support
          searchCondition = buildTextSearchCondition('titre', searchTrimmed);
        }
      }

      // Combine date conditions properly (don't overwrite gte with lte).
      // `dateTo` est une date (sans heure) : on borne à la fin de la journée,
      // sinon tout scrutin horodaté après minuit ce jour-là serait exclu — ce
      // qui coupait notamment le dernier jour des scrutins Sénat (stockés à
      // 22:00 UTC = minuit à Paris).
      const dateCondition = (dateFrom || dateTo) ? {
        date: {
          ...(dateFrom && { gte: dateFrom }),
          ...(dateTo && { lte: endOfDay(dateTo) }),
        },
      } : {};

      const where = {
        ...(chambre && { chambre }),
        ...(type && { typeVote: type }),
        ...(nature && { natureVote: nature }),
        ...(sort && { sort }),
        ...(tag && { tags: { has: tag } }),
        ...(importance && { importance }),
        ...(censure && {
          motionCensure: censure === 'toutes' ? { isNot: null } : { is: { alinea: censure === 'alinea2' ? 2 : 3 } },
        }),
        ...dateCondition,
        ...searchCondition,
      };

      const [scrutins, total] = await Promise.all([
        fastify.prisma.scrutin.findMany({
          where,
          orderBy: [{ date: 'desc' }, { numero: 'desc' }],
          skip,
          take: limit,
          // `select` explicite plutôt qu'`include` : sourceData est le blob brut de
          // l'API source (~37 Ko/scrutin), inutile en liste. L'écarter du payload
          // en JS ne suffisait pas — Postgres lisait quand même la colonne sur
          // disque à chaque page. Elle reste disponible sur le détail.
          select: {
            id: true,
            numero: true,
            chambre: true,
            session: true,
            legislature: true,
            date: true,
            titre: true,
            typeVote: true,
            natureVote: true,
            sort: true,
            nombreVotants: true,
            nombrePour: true,
            nombreContre: true,
            nombreAbstention: true,
            // Faux : seuls les dissidents sont publiés (14e, 2012-2014), `votesCount` ne compte rien.
            votesComplets: true,
            tags: true,
            importance: true,
            texteId: true,
            texteNumero: true,
            texteTitre: true,
            objetLibelle: true,
            demandeurTexte: true,
            seanceRef: true,
            dossierId: true,
            resumeIA: true,
            iaContentHash: true,
            iaGeneratedAt: true,
            sourceUrl: true,
            createdAt: true,
          },
        }),
        fastify.prisma.scrutin.count({ where }),
      ]);

      // Comptage des votes borné aux scrutins de la page.
      // `_count: { select: { votes: true } }` faisait générer à Prisma un LEFT JOIN
      // sur un GROUP BY de TOUTE la table votes (3,9 M lignes, sans filtre) à chaque
      // appel, pour n'en conserver que les lignes affichées : 94 % du spill temporaire
      // de la base venait de cette seule requête. Ici on borne aux ids de la page.
      const voteCounts = scrutins.length
        ? await fastify.prisma.vote.groupBy({
            by: ['scrutinId'],
            where: { scrutinId: { in: scrutins.map((s) => s.id) } },
            _count: { _all: true },
          })
        : [];
      const votesCountByScrutin = new Map(
        voteCounts.map((v) => [v.scrutinId, v._count._all]),
      );

      const totalPages = Math.ceil(total / limit);

      const result = {
        data: scrutins.map((s) => ({
          ...s,
          votesCount: votesCountByScrutin.get(s.id) ?? 0,
        })),
        meta: {
          total,
          page,
          limit,
          totalPages,
          hasNext: page < totalPages,
          hasPrev: page > 1,
        },
      };

      // Cache for 1 hour
      await fastify.redis.setex(cacheKey, CACHE_TTL_1H, JSON.stringify(result));

      return result;
    },
  });

  // ===========================================================================
  // GET /api/v1/scrutins/tags - Tags disponibles
  // ===========================================================================
  fastify.get('/tags', {
    schema: {
      tags: ['Scrutins'],
      summary: 'Liste des tags',
      description: 'Retourne tous les tags de scrutins avec leur count',
    },
    handler: async (_request, _reply) => {
      // Cache TTL: 12 hours
      const CACHE_TTL_12H = 43200;
      const cacheKey = 'scrutins:tags:all';

      // Check Redis cache first
      const cached = await fastify.redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }

      // Optimized: Use SQL UNNEST to count tags directly in database
      // This prevents loading all scrutins into memory
      // Note: Use actual PostgreSQL table names (snake_case) not Prisma model names
      const tagCounts = await fastify.prisma.$queryRaw<Array<{ name: string; count: bigint }>>`
        SELECT tag as name, COUNT(*) as count
        FROM scrutins, LATERAL unnest(tags) AS tag
        GROUP BY tag
        ORDER BY count DESC
      `;

      const tags = tagCounts.map((t) => ({
        name: t.name,
        count: Number(t.count),
      }));

      const response = { data: tags };

      // Cache for 12 hours
      await fastify.redis.setex(cacheKey, CACHE_TTL_12H, JSON.stringify(response));

      return response;
    },
  });

  // ===========================================================================
  // GET /api/v1/scrutins/annees - Années disponibles avec comptage
  // ===========================================================================
  fastify.get('/annees', {
    schema: {
      tags: ['Scrutins'],
      summary: 'Années disponibles',
      description: 'Retourne les années pour lesquelles des scrutins existent, avec leur nombre, triées décroissantes.',
    },
    handler: async (_request, _reply) => {
      const cacheKey = 'scrutins:annees';
      const cached = await fastify.redis.get(cacheKey);
      if (cached) return JSON.parse(cached);

      const rows = await fastify.prisma.$queryRaw<{ year: number; count: bigint }[]>`
        SELECT EXTRACT(YEAR FROM date)::int AS year, COUNT(*) AS count
        FROM scrutins
        GROUP BY year
        ORDER BY year DESC
      `;

      const data = rows.map((r) => ({ year: r.year, count: Number(r.count) }));
      const response = { data };

      await fastify.redis.setex(cacheKey, 86400, JSON.stringify(response));
      return response;
    },
  });

  // ===========================================================================
  // GET /api/v1/scrutins/periodes - Périodes institutionnelles disponibles
  // ===========================================================================
  fastify.get('/periodes', {
    schema: {
      tags: ['Scrutins'],
      summary: 'Périodes institutionnelles disponibles',
      description:
        "Retourne les périodes pour lesquelles des scrutins existent : législature à l'AN, session ordinaire au Sénat. " +
        'Les bornes de dates sont calculées sur les scrutins réellement en base : filtrer sur [dateDebut, dateFin] ' +
        'renvoie donc exactement les scrutins de la période. Une période absente de la base n\'est pas exposée.',
    },
    handler: async (request, _reply) => {
      const { chambre } = z
        .object({ chambre: z.enum(['assemblee', 'senat', 'congres']).optional() })
        .parse(request.query);

      const cacheKey = `scrutins:periodes:v2:${chambre ?? 'all'}`;
      const cached = await fastify.redis.get(cacheKey);
      if (cached) return JSON.parse(cached);

      // Bornes renvoyées en jours ('YYYY-MM-DD') et non en instants : un instant
      // ISO serait réinterprété dans le fuseau du navigateur et décalerait la
      // borne d'un jour (les scrutins Sénat sont horodatés à 22:00 UTC).
      const rows = await fastify.prisma.$queryRaw<
        {
          chambre: string;
          legislature: number | null;
          session: string;
          date_debut: string;
          date_fin: string;
          count: bigint;
        }[]
      >`
        SELECT chambre, legislature, session,
               MIN(date)::date::text AS date_debut,
               MAX(date)::date::text AS date_fin,
               COUNT(*) AS count
        FROM scrutins
        WHERE (${chambre ?? null}::text IS NULL OR chambre = ${chambre ?? null}::text)
          -- Le Congrès n'est pas une période : ses votes restent dans la liste sans filtre.
          AND chambre <> 'congres'
        GROUP BY chambre, legislature, session
        ORDER BY MAX(date) DESC
      `;

      const data = rows.map((r) => ({
        chambre: r.chambre,
        legislature: r.legislature,
        session: r.session,
        dateDebut: r.date_debut,
        dateFin: r.date_fin,
        count: Number(r.count),
      }));
      const response = { data };

      await fastify.redis.setex(cacheKey, 86400, JSON.stringify(response));
      return response;
    },
  });

  // ===========================================================================
  // GET /api/v1/scrutins/importants - Scrutins importants récents
  // ===========================================================================
  fastify.get('/importants', {
    schema: {
      tags: ['Scrutins'],
      summary: 'Scrutins importants',
      description: 'Retourne les scrutins les plus importants récents',
      querystring: {
        type: 'object',
        properties: {
          limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
        },
      },
    },
    handler: async (request, _reply) => {
      const { limit = 10 } = request.query as { limit?: number };
      const cacheKey = `scrutins:importants:${limit}`;

      // Check cache first
      const cached = await fastify.redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }

      // Only show scrutins from the last 6 months
      const sixMonthsAgo = new Date();
      sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

      const scrutins = await fastify.prisma.scrutin.findMany({
        where: {
          importance: { gte: 3 },
          date: { gte: sixMonthsAgo },
        },
        orderBy: [{ date: 'desc' }, { importance: 'desc' }],
        take: limit,
      });

      // sourceData retiré : voir la liste principale des scrutins.
      const response = { data: scrutins.map((s) => ({ ...s, sourceData: undefined })) };

      // Cache for 12 hours
      await fastify.redis.setex(cacheKey, 43200, JSON.stringify(response));

      return response;
    },
  });

  // ===========================================================================
  // GET /api/v1/scrutins/:numero - Détail d'un scrutin
  // ===========================================================================
  fastify.get('/:numero', {
    schema: {
      tags: ['Scrutins'],
      summary: 'Détail d\'un scrutin',
      description: 'Retourne les informations détaillées d\'un scrutin avec tous les votes',
      params: {
        type: 'object',
        required: ['numero'],
        properties: {
          numero: { type: 'integer', description: 'Numéro du scrutin' },
        },
      },
      querystring: {
        type: 'object',
        properties: {
          chambre: {
            type: 'string',
            enum: ['assemblee', 'senat', 'congres'],
            default: 'assemblee',
            description: '`congres` : vote du Congrès du Parlement, numéroté à part (session = législature AN)',
          },
          session: { type: 'string', description: 'Session parlementaire (ex: 2024 pour Sénat, 17 pour AN)' },
        },
      },
    },
    handler: async (request, _reply) => {
      const { numero } = z.object({ numero: z.coerce.number().int().positive() }).parse(request.params);
      const { chambre = 'assemblee', session } = request.query as { chambre?: string; session?: string };

      // Build where clause - session is required for unique lookup in multi-session scenario
      const whereClause: { numero: number; chambre: string; session?: string } = { numero, chambre };
      if (session) {
        whereClause.session = session;
      }

      // Requête scrutin SANS les votes (optimisation mémoire)
      // orderBy déterministe : au Sénat le numéro se répète chaque session ; sans
      // session fournie (lien legacy/externe), on résout vers la plus récente plutôt
      // qu'un résultat arbitraire.
      const scrutin = await fastify.prisma.scrutin.findFirst({
        where: whereClause,
        orderBy: { date: 'desc' },
        include: {
          dossier: {
            select: {
              id: true,
              uid: true,
              titre: true,
              titreCourt: true,
              procedureLibelle: true,
              urlAN: true,
              urlSenat: true,
              etat: true,
              dateDepot: true,
              loiNumero: true,
              loiTitre: true,
              urlLegifrance: true,
              _count: {
                select: { scrutins: true, amendements: true },
              },
            },
          },
          amendements: {
            select: {
              ...METADONNEES_AMENDEMENT_SELECT,
              id: true,
              uid: true,
              numero: true,
              articleVise: true,
              ...RENVOIS_SELECT,
              exposeSommaire: true,
              auteurLibelle: true,
              sort: true,
              dateDepot: true,
              // Les sous-amendements et les discussions se lisent dans le
              // dossier de l'amendement, qui n'est pas toujours celui du scrutin.
              dossier: { select: { uid: true } },
            },
          },
          renvoisLegi: { select: { renvois: true, empreinteTitre: true } },
        },
      });

      if (!scrutin) {
        throw new ApiError(404, 'Scrutin non trouvé');
      }

      // Même règle que sur l'onglet des débats : le rattachement fin quand il
      // existe, la journée en repli. Voir GET /:numero/interventions.
      const debatsDuScrutin = await fastify.prisma.interventionScrutin.count({
        where: { scrutinId: scrutin.id },
      });
      const seanceWhere = debatsDuScrutin > 0
        ? { scrutinsLies: { some: { scrutinId: scrutin.id } }, ...INTERVENTIONS_DE_FOND }
        : {
            date: journeeDeSeance(scrutin.date),
            chambre: scrutin.chambre,
            ...INTERVENTIONS_DE_FOND,
          };

      // La séance désignée par `seanceRef` a-t-elle une page chez nous ? Tous
      // les scrutins de l'Assemblée portent une référence, mais 79 % seulement
      // mènent à une séance dont nous avons les prises de parole, et le Sénat
      // n'en nomme aucune. Sans ce drapeau, la date renverrait vers une page
      // vide dans 3 524 cas.
      //
      // Même règle que le parcours d'un dossier (`chronologie.ts`) : la page
      // existe si une réunion de l'agenda porte cet uid, ou si des prises de
      // parole s'y rattachent. Ne compter que les prises laissait la date en
      // texte pour une séance déjà à l'agenda dont le compte rendu n'est pas
      // encore paru, quand le parcours menait à la même page.
      //
      // Faute de séance nommée, le Sénat range ses prises de parole sous leur
      // journée (`d20260721`), qui a sa page : c'est le repli du parcours d'un
      // dossier, et le seul chemin d'un vote du Sénat vers son débat complet.
      const seanceUid = scrutin.seanceRef
        ?? (scrutin.chambre === 'senat' ? jourDeSeanceSenat(scrutin.date) : null);
      const numerosCites = scrutin.amendements.map((a) => numeroCite(a.numero)).filter(Boolean);
      const [
        seanceInterventions,
        totalSeanceInterventions,
        seanceConsultable,
        debutDansLaSeance,
        prisesQuiNommentLAmendement,
      ] = await Promise.all([
        fastify.prisma.intervention.findMany({
          where: seanceWhere,
          take: 5,
          orderBy: [{ date: 'asc' }, { ordre: 'asc' }],
          select: INTERVENTION_DEBAT_SELECT,
        }),
        fastify.prisma.intervention.count({ where: seanceWhere }),
        seanceUid
          ? seanceAUnePage(fastify.prisma, seanceUid)
          : Promise.resolve(false),
        // Où le débat de ce vote commence dans le déroulé de la séance. La page
        // de la séance y descend directement : sans ce rang, le lecteur devait
        // chercher la 600e prise d'une séance servie par tranches de cinquante.
        // Seules comptent les prises de CETTE séance : un débat repris après
        // une levée de séance a son rang dans une autre numérotation.
        seanceUid && debatsDuScrutin > 0
          ? fastify.prisma.intervention.aggregate({
              where: { seanceId: seanceUid, scrutinsLies: { some: { scrutinId: scrutin.id } } },
              _min: { ordre: true },
            })
          : Promise.resolve(null),
        // Les prises qui nomment un amendement mis aux voix, prises dans le
        // seul débat rattaché au vote. Voir `defense-amendement.ts`.
        debatsDuScrutin > 0 && numerosCites.length > 0
          ? fastify.prisma.intervention.findMany({
              where: {
                scrutinsLies: { some: { scrutinId: scrutin.id } },
                amendementsVises: { hasSome: numerosCites },
                ...INTERVENTIONS_DE_FOND,
              },
              select: INTERVENTION_DEBAT_SELECT,
            })
          : Promise.resolve([]),
      ]);
      // Les orateurs sous le groupe de leur mandat AU JOUR de la prise, pas
      // sous celui d'aujourd'hui : voir `avecGroupeDuJour`.
      const [prisesDeLaSeance, prisesDeDefense] = await Promise.all([
        avecGroupeDuJour(fastify.prisma, seanceInterventions),
        avecGroupeDuJour(fastify.prisma, prisesQuiNommentLAmendement),
      ]);
      const defenses = defensesDesAmendements(scrutin.amendements, prisesDeDefense);

      // Sélection des champs votes communs
      const voteSelect = {
        id: true,
        position: true,
        parlementaire: {
          select: {
            id: true,
            slug: true,
            chambre: true,
            nom: true,
            prenom: true,
            photoUrl: true,
            groupe: {
              select: {
                id: true,
                slug: true,
                nom: true,
                couleur: true,
              },
            },
          },
        },
      };

      // Charger les votes par position + agrégation par groupe EN PARALLÈLE
      // ~600 votes max par scrutin (577 AN / 348 Sénat) — pas de cap nécessaire
      const [votesPour, votesContre, votesAbstention, votesAbsent, votesByGroupeRaw] = await Promise.all([
        fastify.prisma.vote.findMany({
          where: { scrutinId: scrutin.id, position: 'pour' },
          select: voteSelect,
        }),
        fastify.prisma.vote.findMany({
          where: { scrutinId: scrutin.id, position: 'contre' },
          select: voteSelect,
        }),
        fastify.prisma.vote.findMany({
          where: { scrutinId: scrutin.id, position: 'abstention' },
          select: voteSelect,
        }),
        fastify.prisma.vote.findMany({
          where: { scrutinId: scrutin.id, position: 'absent' },
          select: voteSelect,
        }),
        // Requête SQL groupée pour votesByGroupe (évite de charger tous les votes
        // en mémoire). Le groupe retenu est celui du MANDAT couvrant le scrutin
        // (cf. groupe-epoque.ts) : joindre `p.groupe_id` renverrait le groupe
        // actuel du parlementaire, faux dès qu'on remonte d'une législature.
        fastify.prisma.$queryRawUnsafe<{ groupe_nom: string | null; position: string; count: bigint }[]>(
          `
          SELECT COALESCE(gm.nom_court, gm.nom, gp.nom_court, gp.nom) as groupe_nom, v.position, COUNT(*) as count
          FROM "votes" v
          JOIN "scrutins" s ON s.id = v.scrutin_id
          JOIN "parlementaires" p ON v.parlementaire_id = p.id
          ${joinMandatEpoque('v', 's', 'm')}
          LEFT JOIN "groupes_politiques" gm ON m.groupe_id = gm.id
          LEFT JOIN "groupes_politiques" gp ON p.groupe_id = gp.id
          WHERE v.scrutin_id = $1
          GROUP BY COALESCE(gm.nom_court, gm.nom, gp.nom_court, gp.nom), v.position
          `,
          scrutin.id,
        ),
      ]);

      // Construire votesByGroupe à partir de la requête agrégée
      let votesByGroupe: Record<string, { pour: number; contre: number; abstention: number; absent: number }> = {};
      for (const row of votesByGroupeRaw) {
        const groupeNom = row.groupe_nom || 'Non inscrit';
        if (!votesByGroupe[groupeNom]) {
          votesByGroupe[groupeNom] = { pour: 0, contre: 0, abstention: 0, absent: 0 };
        }
        votesByGroupe[groupeNom][row.position as keyof typeof votesByGroupe[string]] = Number(row.count);
      }

      // Chaque votant est présenté avec le groupe où il siégeait AU MOMENT du
      // scrutin, pas celui où il siège aujourd'hui (une seule requête pour les
      // quatre listes). Sans mandat sur la période, on garde le groupe courant.
      const tousLesVotes = [...votesPour, ...votesContre, ...votesAbstention, ...votesAbsent];
      const groupesEpoque = await chargerGroupesEpoque(
        fastify.prisma,
        scrutin,
        tousLesVotes.map((v) => v.parlementaire.id),
      );
      const avecGroupeEpoque = <T extends { parlementaire: { id: string; groupe: unknown } }>(votes: T[]): T[] =>
        votes.map((v) => {
          const groupe = groupesEpoque.get(v.parlementaire.id);
          return groupe ? { ...v, parlementaire: { ...v.parlementaire, groupe } } : v;
        });

      let votesByPosition: Record<'pour' | 'contre' | 'abstention' | 'absent', unknown[]> = {
        pour: avecGroupeEpoque(votesPour),
        contre: avecGroupeEpoque(votesContre),
        abstention: avecGroupeEpoque(votesAbstention),
        absent: avecGroupeEpoque(votesAbsent),
      };

      // Votes incomplets (14e, juillet 2012 à février 2014) : aucune ligne dans
      // `votes`. Les votants nommés (dissidents, non-votants) et les voix par
      // groupe viennent de ce que l'Assemblée a publié, sous le groupe où elle
      // les compte ce jour-là.
      if (!scrutin.votesComplets) {
        ({ votesByPosition, votesByGroupe } = await vuesDeLaVentilation(fastify.prisma, scrutin));
      }

      const { renvoisLegi: _renvoisLegi, ...champsDuScrutin } = scrutin;
      return {
        data: {
          ...champsDuScrutin,
          // Articles et textes de loi cités dans le titre (« l'article 49,
          // alinéa 3, de la Constitution »), liens Légifrance à la date du vote.
          renvoisTitre: await renvoisDuTitre(fastify.prisma, scrutin),
          // Articles et textes de loi cités par le résumé IA que sa source cite
          // aussi (#149), liens Légifrance à la date du vote.
          renvoisResume: (await renvoisDesResumes(fastify.prisma, 'scrutin', scrutin.id, { resume: scrutin.resumeIA })).resume,
          // Chaque amendement porte la prise où il a été défendu, quand le
          // compte rendu permet de la reconnaître.
          amendements: (await avecOrigine(fastify.prisma, await avecNombreDeSousAmendements(fastify.prisma, scrutin.amendements.map(avecRenvois)))).map((a) => {
            const defense = defenses.get(a.id);
            return { ...a, defense: defense ? truncateContenu(defense) : null };
          }),
          interventions: prisesDeLaSeance.map(truncateContenu),
          sourceUrl: lienSourceScrutin(scrutin.sourceUrl, scrutin.chambre, scrutin.numero),
          votesByPosition,
          votesByGroupe,
          totalVotes: scrutin.nombrePour + scrutin.nombreContre + scrutin.nombreAbstention,
          totalInterventions: totalSeanceInterventions,
          // Ce que compte `totalInterventions` : le débat de ce vote, ou faute
          // de rattachement celui de toute la journée. L'onglet le dit dès le
          // premier rendu, sans attendre la liste.
          debatRattache: debatsDuScrutin > 0,
          seanceADesDebats: seanceConsultable,
          // La séance où le vote a eu lieu, quand elle a une page chez nous, et
          // le rang où son débat y commence — null quand aucune prise de cette
          // séance n'est rattachée au vote : la page s'ouvre alors en haut.
          seance: seanceUid && seanceConsultable
            ? { uid: seanceUid, rang: debutDansLaSeance?._min.ordre ?? null }
            : null,
          // Une motion de censure : le gouvernement visé (celui en fonction le
          // jour du vote), l'alinéa, le 49.3 auquel elle répond et la majorité
          // requise. null pour tout autre scrutin.
          motionCensure: await new GouvernementsService(fastify.prisma, fastify.redis).motionDuScrutin(scrutin.id),
        },
      };
    },
  });

  // ===========================================================================
  // GET /api/v1/scrutins/:numero/interventions - Interventions d'un scrutin
  // ===========================================================================
  fastify.get('/:numero/interventions', {
    schema: {
      tags: ['Scrutins'],
      summary: 'Interventions d\'un scrutin',
      description: 'Retourne la liste paginée des interventions (débats, explications de vote) pour un scrutin',
      params: {
        type: 'object',
        required: ['numero'],
        properties: {
          numero: { type: 'integer' },
        },
      },
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', minimum: 1, default: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
          chambre: {
            type: 'string',
            enum: ['assemblee', 'senat', 'congres'],
            default: 'assemblee',
            description: '`congres` : vote du Congrès du Parlement, numéroté à part (session = législature AN)',
          },
          session: { type: 'string', description: 'Session parlementaire (ex: 2024 pour Sénat)' },
          sort: { type: 'string', enum: ['asc', 'desc'], default: 'asc' },
          search: { type: 'string', description: 'Recherche dans le contenu ou le nom du parlementaire', maxLength: 200 },
          type: {
            type: 'string',
            enum: ['intervention', 'question', 'reponse_gouvernement', 'explication_vote'],
            description: 'Nature de la prise de parole. Le décompte par nature est toujours rendu dans `meta.parType`.',
          },
        },
      },
    },
    handler: async (request, _reply) => {
      const { numero } = z.object({ numero: z.coerce.number().int().positive() }).parse(request.params);
      const { page = 1, limit = 10, chambre = 'assemblee', session, sort = 'asc', search, type } =
        request.query as {
          page?: number; limit?: number; chambre?: string;
          session?: string; sort?: 'asc' | 'desc'; search?: string; type?: string;
        };
      const skip = (page - 1) * limit;

      // Build where clause with optional session
      const whereClause: { numero: number; chambre: string; session?: string } = { numero, chambre };
      if (session) {
        whereClause.session = session;
      }

      const scrutin = await fastify.prisma.scrutin.findFirst({
        where: whereClause,
        orderBy: { date: 'desc' },
        select: { id: true, date: true, chambre: true },
      });

      if (!scrutin) {
        throw new ApiError(404, 'Scrutin non trouvé');
      }

      // Interventions de la séance (même date + chambre).
      const searchTerm = search?.trim();

      // Le débat propre à ce scrutin, quand on le connaît.
      //
      // Le compte rendu de l'Assemblée annonce chaque vote au perchoir puis en
      // proclame les chiffres : `intervention_scrutin` en tire, pour un scrutin
      // donné, les prises de parole qui l'ont précédé et portent bien sur ce
      // qui est mis aux voix. Sans cette table, on ne savait sélectionner que
      // par la journée — et les 995 journées qui portent plusieurs scrutins
      // (jusqu'à 195) montraient le même débat sur chacune de leurs pages.
      //
      // Le repli sur la journée reste nécessaire : le Sénat n'a pas ce
      // rattachement, et 1,4 % des mises aux voix de l'Assemblée ne trouvent
      // pas leur scrutin de façon certaine. Mieux vaut alors le débat du jour
      // qu'une page vide.
      const liensDuScrutin = await fastify.prisma.interventionScrutin.groupBy({
        by: ['via'],
        where: { scrutinId: scrutin.id },
        _count: { _all: true },
      });
      const rattachementFin = liensDuScrutin.reduce((n, l) => n + l._count._all, 0);
      // La finesse annoncée est la meilleure que porte le rattachement : un
      // débat rattaché à l'amendement vaut mieux qu'un débat rattaché à la
      // seule fenêtre, et c'est celle-là qu'il faut dire au lecteur.
      const precision = PRECISIONS_RATTACHEMENT.find((p) =>
        liensDuScrutin.some((l) => l.via === p),
      );

      const interventionWhere: Prisma.InterventionWhereInput = rattachementFin > 0
        ? { scrutinsLies: { some: { scrutinId: scrutin.id } }, ...INTERVENTIONS_DE_FOND }
        : {
            date: journeeDeSeance(scrutin.date),
            chambre: scrutin.chambre,
            ...INTERVENTIONS_DE_FOND,
          };
      if (searchTerm) {
        interventionWhere.OR = [
          { contenu: { contains: searchTerm, mode: 'insensitive' } },
          { parlementaire: { nom: { contains: searchTerm, mode: 'insensitive' } } },
          { parlementaire: { prenom: { contains: searchTerm, mode: 'insensitive' } } },
          { orateurNom: { contains: searchTerm, mode: 'insensitive' } },
          { orateurPrenom: { contains: searchTerm, mode: 'insensitive' } },
        ];
      }

      // Le décompte par nature se calcule AVANT le filtre de nature : c'est lui
      // qui peuple le sélecteur, et une option ne peut pas disparaître dès
      // qu'on la choisit. Seules 965 pages de scrutin sur 18 389 portent une
      // explication de vote — sans ce décompte, le lecteur cliquerait à
      // l'aveugle et tomberait sur une liste vide dix-neuf fois sur vingt.
      //
      // Calculé sur la PREMIÈRE page seulement : le front ne lit ce décompte
      // que sur `pages[0]`, et le rejouer à chaque page du défilement infini
      // relançait, sur le chemin de repli `journee`, un balayage jour+chambre
      // non indexé d'`interventions` — pour un résultat jeté aussitôt.
      const parNature = page === 1
        ? await fastify.prisma.intervention.groupBy({
            by: ['type'],
            where: interventionWhere,
            _count: { _all: true },
          })
        : null;

      const whereFiltree: Prisma.InterventionWhereInput = type
        ? { ...interventionWhere, type }
        : interventionWhere;

      const [interventions, total] = await Promise.all([
        fastify.prisma.intervention.findMany({
          where: whereFiltree,
          // Départage par l'identifiant : le rang a longtemps été partagé par
          // plusieurs prises d'une même journée du Sénat, et un tri non total
          // fait sauter des lignes d'une page à l'autre.
          orderBy: [{ date: sort }, { ordre: sort }, { id: sort }],
          skip,
          take: limit,
          select: INTERVENTION_DEBAT_SELECT,
        }),
        fastify.prisma.intervention.count({ where: whereFiltree }),
      ]);

      const totalPages = Math.ceil(total / limit);

      return {
        data: (await avecGroupeDuJour(fastify.prisma, interventions)).map(truncateContenu),
        meta: {
          total,
          page,
          limit,
          totalPages,
          hasNext: page < totalPages,
          /**
           * Nombre de prises de parole par nature, filtre de nature exclu.
           * Servi avec la première page ; absent des suivantes, qui n'en ont
           * pas l'usage.
           */
          parType: parNature
            ? Object.fromEntries(parNature.map((l) => [l.type, l._count._all]))
            : undefined,
          hasPrev: page > 1,
          // Dit au lecteur ce qu'il regarde : le débat de ce vote, ou faute de
          // mieux celui de la journée, qui peut porter sur de tout autres textes.
          rattachement: rattachementFin > 0 ? 'scrutin' : 'journee',
          // Et, quand c'est bien le débat de ce vote, à quelle finesse il a été
          // reconnu : sur l'amendement, sur l'article, ou sur la seule fenêtre
          // qui précède le vote.
          precision: precision ?? null,
        },
      };
    },
  });

  // ===========================================================================
  // GET /api/v1/scrutins/interventions/:id - Contenu complet d'une intervention
  // ===========================================================================
  fastify.get('/interventions/:id', {
    schema: {
      tags: ['Scrutins'],
      summary: 'Contenu complet d\'une intervention',
      description: 'Retourne le texte intégral d\'une intervention par son ID',
      params: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', format: 'uuid' },
        },
      },
    },
    handler: async (request, _reply) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);

      // Un lien « lire la suite » ne peut mener qu'à une intervention de fond
      // déjà filtrée en amont ; défense en profondeur contre un id de
      // mécanique de séance ou d'interruption deviné/forgé.
      const intervention = await fastify.prisma.intervention.findFirst({
        where: { id, ...INTERVENTIONS_DE_FOND },
        select: { id: true, contenu: true, sourceUrl: true },
      });

      if (!intervention) {
        throw new ApiError(404, 'Intervention non trouvée');
      }

      return { data: intervention };
    },
  });

  // ===========================================================================
  // GET /api/v1/scrutins/:numero/votes - Votes d'un scrutin
  // ===========================================================================
  fastify.get('/:numero/votes', {
    schema: {
      tags: ['Scrutins'],
      summary: 'Votes d\'un scrutin',
      description:
        'Retourne la liste paginée des votes pour un scrutin. Vide pour un scrutin aux votes incomplets ' +
        '(`meta.votesComplets` faux : 14e législature, juillet 2012 à février 2014, seuls les dissidents ' +
        'sont publiés) : ses votants nommés sont sur le détail du scrutin (`ventilationPubliee`, `votesByPosition`).',
      params: {
        type: 'object',
        required: ['numero'],
        properties: {
          numero: { type: 'integer' },
        },
      },
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', minimum: 1, default: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
          chambre: {
            type: 'string',
            enum: ['assemblee', 'senat', 'congres'],
            default: 'assemblee',
            description: '`congres` : vote du Congrès du Parlement, numéroté à part (session = législature AN)',
          },
          session: { type: 'string', description: 'Session parlementaire (ex: 2024 pour Sénat)' },
          position: { type: 'string', enum: ['pour', 'contre', 'abstention', 'absent'] },
          groupe: { type: 'string', description: 'Slug du groupe politique' },
        },
      },
    },
    handler: async (request, _reply) => {
      const { numero } = z.object({ numero: z.coerce.number().int().positive() }).parse(request.params);
      const { page = 1, limit = 50, chambre = 'assemblee', session, position, groupe } =
        request.query as {
          page?: number; limit?: number; chambre?: string;
          session?: string; position?: string; groupe?: string;
        };
      const skip = (page - 1) * limit;

      // Build where clause with optional session
      const whereClause: { numero: number; chambre: string; session?: string } = { numero, chambre };
      if (session) {
        whereClause.session = session;
      }

      // Use findFirst instead of findUnique to avoid composite key issues.
      // chambre/legislature/date situent le scrutin dans le temps : sans elles,
      // impossible de résoudre le groupe d'époque des votants.
      const scrutin = await fastify.prisma.scrutin.findFirst({
        where: whereClause,
        orderBy: { date: 'desc' },
        select: { id: true, chambre: true, legislature: true, date: true, votesComplets: true },
      });

      if (!scrutin) {
        throw new ApiError(404, 'Scrutin non trouvé');
      }

      const where = {
        scrutinId: scrutin.id,
        ...(position && { position }),
        // Filtrer sur le groupe d'époque : `parlementaire.groupe` désignerait le
        // groupe actuel, ce qui ferait disparaître d'un groupe les députés qui
        // l'ont quitté depuis — et y ferait apparaître ceux qui l'ont rejoint.
        // Même résolution que l'affichage plus bas (votantsDuGroupeAuScrutin).
        ...(groupe && { parlementaireId: { in: await votantsDuGroupeAuScrutin(fastify.prisma, scrutin, groupe) } }),
      };

      const [votes, total] = await Promise.all([
        fastify.prisma.vote.findMany({
          where,
          include: {
            parlementaire: {
              select: {
                id: true,
                slug: true,
                chambre: true,
                nom: true,
                prenom: true,
                photoUrl: true,
                groupe: {
                  select: { slug: true, nom: true, couleur: true },
                },
              },
            },
          },
          orderBy: { parlementaire: { nom: 'asc' } },
          skip,
          take: limit,
        }),
        fastify.prisma.vote.count({ where }),
      ]);

      const totalPages = Math.ceil(total / limit);

      // Groupe d'époque : le groupe stocké sur le parlementaire est le groupe
      // courant, faux pour tout scrutin antérieur à un changement de groupe.
      const groupesEpoque = await chargerGroupesEpoque(
        fastify.prisma,
        scrutin,
        votes.map((v) => v.parlementaire.id),
      );

      return {
        data: votes.map((v) => {
          const groupe = groupesEpoque.get(v.parlementaire.id);
          return groupe ? { ...v, parlementaire: { ...v.parlementaire, groupe } } : v;
        }),
        meta: {
          total,
          page,
          limit,
          totalPages,
          hasNext: page < totalPages,
          hasPrev: page > 1,
          votesComplets: scrutin.votesComplets,
        },
      };
    },
  });
};
