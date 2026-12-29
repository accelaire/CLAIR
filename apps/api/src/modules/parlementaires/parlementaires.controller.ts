// =============================================================================
// Module Parlementaires - Controller (Routes)
// Routes: /api/v1/parlementaires, /api/v1/deputes, /api/v1/senateurs
// =============================================================================

import { FastifyPluginAsync } from 'fastify';
import { ParlementairesService } from './parlementaires.service';
import {
  parlementaireParamsSchema,
  parlementaireQuerySchema,
  parlementairesListQuerySchema,
  parlementaireVotesQuerySchema,
  parlementaireVotesParDossierQuerySchema,
  NATURES_VOTE,
  parlementaireRankQuerySchema,
  Chambre,
} from './parlementaires.schema';
import { ApiError } from '../../utils/errors';
import { ROLES_AMENDEMENT, type RoleAmendement } from '../../utils/amendements-role';
import { avecOrigine } from '../../utils/origine-texte';
import { QuestionsService } from '../questions/questions.service';
import { questionsParlementaireQuerySchema } from '../questions/questions.schema';
import { NATURES_QUESTION, STATUTS_QUESTION } from '../questions/questions-stats';
import { DeclarationsHatvpService, DEFINITIONS_DECLARATIONS } from '../declarations-hatvp/declarations-hatvp.service';
import { DEFINITION_FICHE } from './fiche';
import { DEFINITION_MANDATS_LOCAUX } from './mandats-locaux';
import {
  INTERVENTIONS_DE_FOND,
  journeeDeSeance,
  ANNONCE_ORDRE_DU_JOUR,
  titreDOrdreDuJour,
} from '../../utils/interventions';

// ===========================================================================
// FACTORY pour créer des routes avec chambre optionnelle
// ===========================================================================

function createParlementairesRoutes(forcedChambre?: Chambre): FastifyPluginAsync {
  return async (fastify) => {
    const service = new ParlementairesService(fastify.prisma, fastify.redis);
    const questions = new QuestionsService(fastify.prisma, fastify.redis);
    const declarationsHatvp = new DeclarationsHatvpService(fastify.prisma, fastify.redis);

    const chambreLabel = forcedChambre === 'assemblee' ? 'Députés' :
                         forcedChambre === 'senat' ? 'Sénateurs' : 'Parlementaires';

    // ===========================================================================
    // GET / - Liste des parlementaires
    // ===========================================================================
    fastify.get('/', {
      schema: {
        tags: [chambreLabel],
        summary: `Liste des ${chambreLabel.toLowerCase()}`,
        description: `Retourne la liste paginée des ${chambreLabel.toLowerCase()} avec filtres et tri`,
        querystring: {
          type: 'object',
          properties: {
            page: { type: 'integer', minimum: 1, default: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 200, default: 20 },
            chambre: { type: 'string', enum: ['assemblee', 'senat'], description: 'Filtrer par chambre' },
            groupe: { type: 'string', description: 'Slug du groupe politique' },
            departement: { type: 'string', description: 'Numéro du département' },
            search: { type: 'string', description: 'Recherche par nom/prénom' },
            actif: { type: 'boolean', default: true },
            sort: { type: 'string', enum: ['nom', 'prenom', 'presence', 'loyaute', 'activite', 'amendements', 'interventions'], default: 'nom' },
            order: { type: 'string', enum: ['asc', 'desc'], default: 'asc' },
          },
        },
      },
      handler: async (request, _reply) => {
        const query = parlementairesListQuerySchema.parse(request.query);
        const result = await service.getParlementaires(query, forcedChambre);
        return result;
      },
    });

    // ===========================================================================
    // GET /groupes - Liste des groupes politiques
    // ===========================================================================
    fastify.get('/groupes', {
      schema: {
        tags: [chambreLabel],
        summary: 'Liste des groupes politiques',
        description:
          `Retourne les groupes politiques${forcedChambre ? ` de ${chambreLabel.toLowerCase()}` : ''} d'une période, avec leur effectif. ` +
          "Un sigle de groupe n'existe qu'à un instant donné : par défaut, seule la législature courante de l'Assemblée est renvoyée. Le Sénat n'a pas de législature.",
        querystring: {
          type: 'object',
          properties: {
            legislature: {
              type: 'integer',
              description: 'Législature AN (15, 16, 17). Défaut : la plus récente en base.',
            },
            session: {
              type: 'string',
              description:
                'Session Sénat (année de début, ex. "2020"). Défaut : la session courante. ' +
                "L'effectif renvoyé est la composition du groupe à cette session.",
            },
          },
        },
      },
      handler: async (request, _reply) => {
        const { legislature, session } = request.query as { legislature?: string; session?: string };
        const groupes = await service.getGroupes(
          forcedChambre,
          legislature !== undefined ? Number(legislature) : undefined,
          session,
        );
        return { data: groupes };
      },
    });

    // ===========================================================================
    // GET /legislatures - Législatures disponibles (sélecteur de période)
    // ===========================================================================
    fastify.get('/legislatures', {
      schema: {
        tags: [chambreLabel],
        summary: 'Législatures disponibles',
        description: `Liste des législatures pour lesquelles des mandats existent${forcedChambre ? ` (${chambreLabel.toLowerCase()})` : ''}, de la plus récente à la plus ancienne, avec le nombre de mandats.`,
      },
      handler: async (_request, _reply) => {
        const legislatures = await service.getLegislatures(forcedChambre);
        return { data: legislatures };
      },
    });

    // ===========================================================================
    // GET /sessions - Sessions Sénat disponibles (axe temporel de la chambre haute)
    // ===========================================================================
    fastify.get('/sessions', {
      schema: {
        tags: [chambreLabel],
        summary: 'Sessions disponibles (Sénat)',
        description:
          "Sessions ordinaires (1er oct. → 30 sept.) pour lesquelles la composition du Sénat est connue de façon fiable, de la plus récente à la plus ancienne. Le Sénat n'ayant pas de législature (renouvellement par moitiés), la session est le seul axe décrivant la chambre à un instant donné. Vide pour l'Assemblée (utiliser /legislatures).",
      },
      handler: async (_request, _reply) => {
        if (forcedChambre === 'assemblee') return { data: [] };
        const sessions = await service.getSessionsSenat();
        return { data: sessions };
      },
    });

    // ===========================================================================
    // GET /historique-carriere - Le tri « carrière » est-il pertinent ?
    // ===========================================================================
    fastify.get('/historique-carriere', {
      schema: {
        tags: [chambreLabel],
        summary: 'Historique de carrière disponible',
        description:
          "Indique si le tri « carrière complète » diffère du tri « mandat en cours » " +
          `dans cette chambre${forcedChambre ? ` (${chambreLabel.toLowerCase()})` : ''} : ` +
          'vrai seulement s\'il existe un élu en fonction réélu (≥ 2 mandats). Sert à ' +
          'afficher le sélecteur de période des classements uniquement quand il départage ' +
          'réellement les élus.',
      },
      handler: async (_request, _reply) => {
        const present = await service.hasCarriereHistorique(forcedChambre);
        return { data: { present } };
      },
    });

    // ===========================================================================
    // GET /compare - Comparer des parlementaires
    // ===========================================================================
    fastify.get('/compare', {
      schema: {
        tags: [chambreLabel],
        summary: `Comparer des ${chambreLabel.toLowerCase()}`,
        description: `Compare 2 à 4 ${chambreLabel.toLowerCase()} par leurs statistiques`,
        querystring: {
          type: 'object',
          required: ['slugs'],
          properties: {
            slugs: {
              type: 'string',
              description: `Slugs des ${chambreLabel.toLowerCase()} séparés par des virgules (2-4)`
            },
          },
        },
      },
      handler: async (request, _reply) => {
        const { slugs } = request.query as { slugs: string };
        const slugList = slugs.split(',').map((s) => s.trim()).filter(Boolean);

        if (slugList.length < 2 || slugList.length > 4) {
          throw new ApiError(400, `Veuillez fournir entre 2 et 4 slugs de ${chambreLabel.toLowerCase()}`);
        }

        try {
          const parlementaires = await service.compareParlementaires(slugList);
          return { data: parlementaires };
        } catch (error) {
          fastify.log.error({ error, slugList }, 'Error in compareParlementaires');
          throw error;
        }
      },
    });

    // ===========================================================================
    // GET /:slug - Détail d'un parlementaire
    // ===========================================================================
    fastify.get('/:slug', {
      schema: {
        tags: [chambreLabel],
        summary: `Détail d'un ${chambreLabel.toLowerCase().slice(0, -1)}`,
        description: `Retourne les informations détaillées d'un ${chambreLabel.toLowerCase().slice(0, -1)}. ${DEFINITION_MANDATS_LOCAUX} ${DEFINITION_FICHE}`,
        params: {
          type: 'object',
          required: ['slug'],
          properties: {
            slug: { type: 'string', description: 'Slug unique du parlementaire' },
          },
        },
        querystring: {
          type: 'object',
          properties: {
            include: {
              type: 'string',
              description: 'Relations à inclure (votes,interventions,amendements,stats)'
            },
          },
        },
      },
      handler: async (request, _reply) => {
        const { slug } = parlementaireParamsSchema.parse(request.params);
        const { include } = parlementaireQuerySchema.parse(request.query);

        const parlementaire = await service.getParlementaireBySlug(slug, include);

        if (!parlementaire) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        // Vérifier la chambre si forcée
        if (forcedChambre && parlementaire.chambre !== forcedChambre) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        return { data: parlementaire };
      },
    });

    // ===========================================================================
    // GET /:slug/stats - Statistiques d'un parlementaire
    // ===========================================================================
    fastify.get('/:slug/stats', {
      schema: {
        tags: [chambreLabel],
        summary: `Statistiques d'un ${chambreLabel.toLowerCase().slice(0, -1)}`,
        description: `Retourne les statistiques calculées d'un ${chambreLabel.toLowerCase().slice(0, -1)}`,
        params: {
          type: 'object',
          required: ['slug'],
          properties: {
            slug: { type: 'string' },
          },
        },
      },
      handler: async (request, _reply) => {
        const { slug } = parlementaireParamsSchema.parse(request.params);

        const parlementaire = await fastify.prisma.parlementaire.findUnique({
          where: { slug },
          select: { id: true, chambre: true },
        });

        if (!parlementaire) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        if (forcedChambre && parlementaire.chambre !== forcedChambre) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        const stats = await service.getParlementaireStats(parlementaire.id, parlementaire.chambre as Chambre);
        return { data: stats };
      },
    });

    // ===========================================================================
    // GET /:slug/rank - Rang dans le classement (pour deep-link + highlight)
    // ===========================================================================
    fastify.get('/:slug/rank', {
      schema: {
        tags: [chambreLabel],
        summary: `Rang d'un ${chambreLabel.toLowerCase().slice(0, -1)} dans le classement`,
        description: `Retourne la position (1-based) du parlementaire dans le classement trié et le total, pour le deep-link vers /classements.`,
        params: {
          type: 'object',
          required: ['slug'],
          properties: {
            slug: { type: 'string' },
          },
        },
        querystring: {
          type: 'object',
          properties: {
            sort: {
              type: 'string',
              enum: ['nom', 'prenom', 'presence', 'loyaute', 'activite', 'amendements', 'interventions'],
              default: 'presence',
            },
            order: { type: 'string', enum: ['asc', 'desc'], default: 'desc' },
            chambre: { type: 'string', enum: ['assemblee', 'senat'] },
            groupe: { type: 'string' },
          },
        },
      },
      handler: async (request, _reply) => {
        const { slug } = parlementaireParamsSchema.parse(request.params);
        const query = parlementaireRankQuerySchema.parse(request.query);

        const parlementaire = await fastify.prisma.parlementaire.findUnique({
          where: { slug },
          select: { chambre: true },
        });

        if (!parlementaire) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        if (forcedChambre && parlementaire.chambre !== forcedChambre) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        const chambre = (forcedChambre || query.chambre || parlementaire.chambre) as Chambre;
        const result = await service.getParlementaireRank(slug, {
          sort: query.sort,
          order: query.order,
          chambre,
          groupe: query.groupe,
          periode: query.periode,
        });

        return { data: result };
      },
    });

    // ===========================================================================
    // GET /:slug/votes - Votes d'un parlementaire
    // ===========================================================================
    fastify.get('/:slug/votes', {
      schema: {
        tags: [chambreLabel],
        summary: `Votes d'un ${chambreLabel.toLowerCase().slice(0, -1)}`,
        description: `Retourne l'historique des votes d'un ${chambreLabel.toLowerCase().slice(0, -1)}`,
        params: {
          type: 'object',
          required: ['slug'],
          properties: {
            slug: { type: 'string' },
          },
        },
        querystring: {
          type: 'object',
          properties: {
            page: { type: 'integer', minimum: 1, default: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
            position: { type: 'string', enum: ['pour', 'contre', 'abstention', 'absent'] },
            tag: { type: 'string', description: 'Filtrer par tag de scrutin' },
            dateFrom: { type: 'string', format: 'date' },
            dateTo: { type: 'string', format: 'date' },
            dissidentOnly: { type: 'boolean', default: false, description: 'Afficher uniquement les votes dissidents' },
            chambre: {
              type: 'string',
              enum: ['assemblee', 'senat'],
              description: 'Chambre, pour un parlementaire passé par les deux',
            },
            dossier: {
              type: 'string',
              maxLength: 64,
              description: 'Uid du dossier législatif des scrutins (`DLR5L17N…`), ou `aucun` pour les scrutins sans dossier',
            },
            nature: {
              type: 'string',
              enum: [...NATURES_VOTE],
              description: 'Ce sur quoi porte le vote : ensemble du texte, article, amendement, crédits, motion…',
            },
          },
        },
      },
      handler: async (request, _reply) => {
        const { slug } = parlementaireParamsSchema.parse(request.params);
        const query = parlementaireVotesQuerySchema.parse(request.query);

        const parlementaire = await fastify.prisma.parlementaire.findUnique({
          where: { slug },
          select: { id: true, chambre: true, groupeId: true },
        });

        if (!parlementaire) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        if (forcedChambre && parlementaire.chambre !== forcedChambre) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        const result = await service.getParlementaireVotes(parlementaire.id, parlementaire.groupeId, query);
        return result;
      },
    });

    // ===========================================================================
    // GET /:slug/votes/dossiers - Votes d'un parlementaire regroupés par dossier
    // ===========================================================================
    fastify.get('/:slug/votes/dossiers', {
      schema: {
        tags: [chambreLabel],
        summary: `Votes d'un ${chambreLabel.toLowerCase().slice(0, -1)}, par dossier législatif`,
        description:
          `Résume les votes d'un ${chambreLabel.toLowerCase().slice(0, -1)} dossier par dossier, du plus récemment voté au plus ancien : ` +
          'nombre de votes, positions, votes contraires à la majorité de son groupe, répartition par nature et votes sur ' +
          "l'ensemble du texte. Les scrutins sans dossier (motions de censure, demandes de suspension…) forment un dernier " +
          'groupe, `dossier: null`. Le détail d\'un dossier : `/votes?dossier=<uid>` (ou `dossier=aucun`).',
        params: {
          type: 'object',
          required: ['slug'],
          properties: {
            slug: { type: 'string' },
          },
        },
        querystring: {
          type: 'object',
          properties: {
            page: { type: 'integer', minimum: 1, default: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
            dateFrom: { type: 'string', format: 'date' },
            dateTo: { type: 'string', format: 'date' },
            dissidentOnly: {
              type: 'boolean',
              default: false,
              description: 'Ne garder que les votes contraires à la majorité du groupe, et les dossiers qui en ont',
            },
            chambre: {
              type: 'string',
              enum: ['assemblee', 'senat'],
              description: 'Chambre, pour un parlementaire passé par les deux',
            },
          },
        },
      },
      handler: async (request, _reply) => {
        const { slug } = parlementaireParamsSchema.parse(request.params);
        const query = parlementaireVotesParDossierQuerySchema.parse(request.query);

        const parlementaire = await fastify.prisma.parlementaire.findUnique({
          where: { slug },
          select: { id: true, chambre: true, groupeId: true },
        });

        if (!parlementaire) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        if (forcedChambre && parlementaire.chambre !== forcedChambre) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        return service.getParlementaireVotesParDossier(parlementaire.id, parlementaire.groupeId, query);
      },
    });

    // ===========================================================================
    // GET /:slug/amendements - Amendements d'un parlementaire
    // ===========================================================================
    fastify.get('/:slug/amendements', {
      schema: {
        tags: [chambreLabel],
        summary: `Amendements d'un ${chambreLabel.toLowerCase().slice(0, -1)}`,
        description:
          `Retourne les amendements d'un ${chambreLabel.toLowerCase().slice(0, -1)}, du dépôt le plus récent au plus ancien : ` +
          'déposés et cosignés par défaut, `role` pour ne garder que les uns ou les autres.',
        params: {
          type: 'object',
          required: ['slug'],
          properties: {
            slug: { type: 'string' },
          },
        },
        querystring: {
          type: 'object',
          properties: {
            page: { type: 'integer', minimum: 1, default: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
            sort: { type: 'string', enum: ['Adopté', 'Rejeté', 'Retiré', 'Non soutenu', 'Tombé'] },
            dateFrom: { type: 'string', format: 'date' },
            dateTo: { type: 'string', format: 'date' },
            votedOnly: { type: 'boolean', default: false },
            chambre: {
              type: 'string',
              enum: ['assemblee', 'senat'],
              description: 'Chambre, pour un parlementaire passé par les deux',
            },
            dossier: {
              type: 'string',
              maxLength: 64,
              description: 'Uid du dossier législatif (`DLR5L17N…`), ou `aucun` pour les amendements sans dossier',
            },
            role: {
              type: 'string',
              enum: [...ROLES_AMENDEMENT],
              default: 'tous',
              description:
                '`depose` : ceux dont il est l\'auteur (premier signataire, tel que publié par la source) ; ' +
                '`cosigne` : ceux qu\'il a seulement cosignés ; `tous` : les deux',
            },
          },
        },
      },
      handler: async (request, _reply) => {
        const { slug } = parlementaireParamsSchema.parse(request.params);
        const { page = 1, limit = 20, sort, dateFrom, dateTo, votedOnly, chambre, dossier, role } = request.query as {
        page?: number; limit?: number; sort?: string;
        dateFrom?: string; dateTo?: string; votedOnly?: boolean; chambre?: Chambre; dossier?: string;
        role?: RoleAmendement;
      };

        const parlementaire = await fastify.prisma.parlementaire.findUnique({
          where: { slug },
          select: { id: true, chambre: true },
        });

        if (!parlementaire) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        if (forcedChambre && parlementaire.chambre !== forcedChambre) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        const amendements = await service.getParlementaireAmendements(parlementaire.id, {
          page,
          limit,
          sort,
          dateFrom,
          dateTo,
          votedOnly,
          chambre,
          dossier,
          role,
        });
        return { ...amendements, data: await avecOrigine(fastify.prisma, amendements.data) };
      },
    });

    // ===========================================================================
    // GET /:slug/amendements/dossiers - Amendements regroupés par dossier
    // ===========================================================================
    fastify.get('/:slug/amendements/dossiers', {
      schema: {
        tags: [chambreLabel],
        summary: `Amendements d'un ${chambreLabel.toLowerCase().slice(0, -1)}, par dossier législatif`,
        description:
          `Résume les amendements d'un ${chambreLabel.toLowerCase().slice(0, -1)} (déposés et cosignés par défaut, voir \`role\`), dossier par dossier, ` +
          'du dépôt le plus récent au plus ancien : nombre d\'amendements et ce qu\'il en est advenu, en quatre familles ' +
          '(`adopte`, `rejete`, `non_vote` : retiré, tombé, non soutenu ou irrecevable, `attente` : pas encore examiné ou sort ' +
          'inconnu). Les amendements sans dossier forment un dernier groupe, `dossier: null`. Le détail d\'un dossier : ' +
          '`/amendements?dossier=<uid>` (ou `dossier=aucun`).',
        params: {
          type: 'object',
          required: ['slug'],
          properties: {
            slug: { type: 'string' },
          },
        },
        querystring: {
          type: 'object',
          properties: {
            page: { type: 'integer', minimum: 1, default: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
            dateFrom: { type: 'string', format: 'date' },
            dateTo: { type: 'string', format: 'date' },
            votedOnly: { type: 'boolean', default: false, description: 'Seulement les amendements mis aux voix par scrutin public' },
            chambre: {
              type: 'string',
              enum: ['assemblee', 'senat'],
              description: 'Chambre, pour un parlementaire passé par les deux',
            },
            role: {
              type: 'string',
              enum: [...ROLES_AMENDEMENT],
              default: 'tous',
              description:
                '`depose` : ceux dont il est l\'auteur (premier signataire, tel que publié par la source) ; ' +
                '`cosigne` : ceux qu\'il a seulement cosignés ; `tous` : les deux',
            },
          },
        },
      },
      handler: async (request, _reply) => {
        const { slug } = parlementaireParamsSchema.parse(request.params);
        const { page = 1, limit = 20, dateFrom, dateTo, votedOnly, chambre, role } = request.query as {
          page?: number; limit?: number; dateFrom?: string; dateTo?: string; votedOnly?: boolean; chambre?: Chambre;
          role?: RoleAmendement;
        };

        const parlementaire = await fastify.prisma.parlementaire.findUnique({
          where: { slug },
          select: { id: true, chambre: true },
        });

        if (!parlementaire) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        if (forcedChambre && parlementaire.chambre !== forcedChambre) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        return service.getParlementaireAmendementsParDossier(parlementaire.id, {
          page,
          limit,
          dateFrom,
          dateTo,
          votedOnly,
          chambre,
          role,
        });
      },
    });

    // ===========================================================================
    // GET /:slug/interventions - Interventions d'un parlementaire groupées par séance
    // ===========================================================================
    fastify.get('/:slug/questions', {
      schema: {
        tags: [chambreLabel, 'Questions'],
        summary: `Questions au Gouvernement d'un ${chambreLabel.toLowerCase().slice(0, -1)}`,
        description:
          'Ses questions écrites, orales sans débat et au Gouvernement (Assemblée : 14e législature et suivantes ; ' +
          'Sénat : depuis 1978), de la plus récente à la plus ancienne : statut, ministère, délai de ' +
          'réponse en jours (dates de JO) et `dansLesDelais` (réponse au plus tard deux mois après la question). ' +
          'Ni le texte ni la réponse : `/questions/:uid` les donne. `parNature` compte toutes ses questions, sans ' +
          'les filtres.',
        params: {
          type: 'object',
          required: ['slug'],
          properties: { slug: { type: 'string' } },
        },
        querystring: {
          type: 'object',
          properties: {
            page: { type: 'integer', minimum: 1, default: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
            nature: { type: 'string', enum: [...NATURES_QUESTION], description: '`ecrite`, `orale` (sans débat), `gouvernement` (en séance)' },
            statut: { type: 'string', enum: [...STATUTS_QUESTION] },
            chambre: {
              type: 'string',
              enum: ['assemblee', 'senat'],
              description: 'Chambre, pour un parlementaire passé par les deux',
            },
          },
        },
      },
      handler: async (request) => {
        const { slug } = parlementaireParamsSchema.parse(request.params);
        const filtres = questionsParlementaireQuerySchema.parse(request.query);
        const parlementaire = await fastify.prisma.parlementaire.findUnique({
          where: { slug },
          select: { id: true, chambre: true },
        });
        if (!parlementaire || (forcedChambre && parlementaire.chambre !== forcedChambre)) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }
        return questions.duParlementaire(parlementaire.id, filtres);
      },
    });

    // ===========================================================================
    // GET /:slug/declarations - Déclarations HATVP (G4, #127)
    // ===========================================================================
    fastify.get('/:slug/declarations', {
      schema: {
        tags: [chambreLabel, 'Déclarations HATVP'],
        summary: `Déclarations HATVP d'un ${chambreLabel.toLowerCase().slice(0, -1)}`,
        description:
          'Ses déclarations d’intérêts et de situation patrimoniale telles que la HATVP les liste, de son mandat ' +
          'et, s’il a été membre du Gouvernement, de sa fonction ; les plus récentes d’abord. ' + DEFINITIONS_DECLARATIONS,
        params: {
          type: 'object',
          required: ['slug'],
          properties: { slug: { type: 'string' } },
        },
        querystring: {
          type: 'object',
          properties: {
            contenu: {
              type: 'string',
              enum: ['tous', 'dernier'],
              default: 'tous',
              description: '`dernier` : le contenu de la seule déclaration d’intérêts la plus récente de chaque fonction',
            },
          },
        },
      },
      handler: async (request) => {
        const { slug } = parlementaireParamsSchema.parse(request.params);
        const parlementaire = await fastify.prisma.parlementaire.findUnique({
          where: { slug },
          select: { id: true, chambre: true },
        });
        if (!parlementaire || (forcedChambre && parlementaire.chambre !== forcedChambre)) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }
        const { contenu } = request.query as { contenu?: 'tous' | 'dernier' };
        return declarationsHatvp.duParlementaire(parlementaire.id, contenu === 'dernier' ? 'dernier' : 'tous');
      },
    });

    fastify.get('/:slug/interventions', {
      schema: {
        tags: [chambreLabel],
        summary: `Interventions d'un ${chambreLabel.toLowerCase().slice(0, -1)} groupées par séance`,
        description: `Retourne les interventions groupées par séance avec scrutins liés`,
        params: {
          type: 'object',
          required: ['slug'],
          properties: {
            slug: { type: 'string' },
          },
        },
        querystring: {
          type: 'object',
          properties: {
            page: { type: 'integer', minimum: 1, default: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
            type: {
              type: 'string',
              enum: ['question', 'intervention', 'explication_vote', 'reponse_gouvernement', 'interruption'],
            },
            dateFrom: { type: 'string', format: 'date' },
            dateTo: { type: 'string', format: 'date' },
            chambre: {
              type: 'string',
              enum: ['assemblee', 'senat'],
              description: 'Chambre, pour un parlementaire passé par les deux',
            },
          },
        },
      },
      handler: async (request, _reply) => {
        const { slug } = parlementaireParamsSchema.parse(request.params);
        const { page = 1, limit = 10, type, dateFrom, dateTo, chambre } = request.query as {
        page?: number; limit?: number; type?: string; dateFrom?: string; dateTo?: string; chambre?: Chambre;
      };

        const parlementaire = await fastify.prisma.parlementaire.findUnique({
          where: { slug },
          select: { id: true, chambre: true },
        });

        if (!parlementaire) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        if (forcedChambre && parlementaire.chambre !== forcedChambre) {
          throw new ApiError(404, `${chambreLabel.slice(0, -1)} non trouvé`);
        }

        const skip = (page - 1) * limit;

        const dateFilter = (dateFrom || dateTo) ? {
          date: {
            ...(dateFrom && { gte: new Date(dateFrom) }),
            ...(dateTo && { lte: new Date(dateTo) }),
          },
        } : {};

        // INTERVENTIONS_DE_FOND en premier : un `type` explicitement demandé
        // doit pouvoir l'emporter — c'est ainsi qu'on sert la section
        // « interruptions en séance », qui appelle avec type=interruption.
        const baseWhere = {
          parlementaireId: parlementaire.id,
          seanceId: { not: null },
          ...INTERVENTIONS_DE_FOND,
          ...(type && { type }),
          ...(chambre && { chambre }),
          ...dateFilter,
        };

        // 1. Get distinct seance pages (paginated)
        const seanceRows = await fastify.prisma.intervention.findMany({
          where: baseWhere,
          distinct: ['seanceId'],
          orderBy: { date: 'desc' },
          skip,
          take: limit,
          select: { seanceId: true, date: true },
        });

        const seanceIds = seanceRows.map(s => s.seanceId).filter(Boolean) as string[];

        if (seanceIds.length === 0) {
          return {
            data: [],
            meta: { total: 0, page, limit, totalPages: 0, hasNext: false, hasPrev: page > 1 },
          };
        }

        // 2. Get all interventions for these seances by this parlementaire
        const interventions = await fastify.prisma.intervention.findMany({
          where: {
            parlementaireId: parlementaire.id,
            seanceId: { in: seanceIds },
            ...INTERVENTIONS_DE_FOND,
            ...(type && { type }),
          },
          orderBy: [{ date: 'asc' }, { ordre: 'asc' }],
          select: {
            id: true,
            seanceId: true,
            date: true,
            type: true,
            contenu: true,
            motsCles: true,
            sourceUrl: true,
            ordre: true,
            // La segmentation que le compte rendu déclare : sans elle, le
            // client ne peut grouper les prises de parole que par date, alors
            // qu'elles s'ordonnent par texte, puis par article et amendement.
            articleVise: true,
            amendementsVises: true,
            texteNumero: true,
            // Le texte discuté, résolu à l'ingestion : le compte rendu ne le
            // nomme que par son numéro de dépôt, qui ne dit rien au lecteur.
            //
            // `titreCourt` n'est PAS un titre court : il vaut l'uid sur 1 966
            // dossiers et, au Sénat, porte un mot-clé thématique (« Justice »,
            // « agriculture ») qui ne nomme pas le texte. On ne le sert pas.
            dossier: { select: { uid: true, titre: true } },
          },
        });

        // 3. Les votes auxquels ces prises de parole se rapportent.
        //
        // `intervention_scrutin` dit, pour chaque intervention, le vote qu'elle
        // a précédé et sur lequel elle porte. Sans cette table on ne savait
        // rattacher les scrutins qu'à la séance entière, par `seanceRef` ou par
        // date : Jean-Noël Barrot, le 23 juin, montrait 17 votes sous une seule
        // prise de parole, dont aucun ne s'y rapportait forcément.
        const liensFins = await fastify.prisma.interventionScrutin.findMany({
          where: { interventionId: { in: interventions.map((i) => i.id) } },
          select: { interventionId: true, scrutinId: true },
        });
        const scrutinsParIntervention = new Map<string, string[]>();
        for (const lien of liensFins) {
          const deja = scrutinsParIntervention.get(lien.interventionId) ?? [];
          deja.push(lien.scrutinId);
          scrutinsParIntervention.set(lien.interventionId, deja);
        }

        const CONTENU_PREVIEW_LENGTH = 500;
        const scrutins = await fastify.prisma.scrutin.findMany({
          where: {
            chambre: parlementaire.chambre,
            OR: [
              // Les votes rattachés nommément, d'abord : c'est la seule branche
              // qui garantit qu'un vote lié à une intervention sera bien chargé,
              // les suivantes ne servant qu'au repli.
              { id: { in: liensFins.map((l) => l.scrutinId) } },
              { seanceRef: { in: seanceIds } },
              // Le repli se cadre sur la journée, jamais sur l'horodatage : les
              // scrutins sont datés à minuit et les interventions à l'heure
              // d'ouverture de leur séance, si bien qu'une égalité stricte ne
              // rapprochait jamais rien côté Assemblée — une séance sans
              // `seanceRef` correspondant n'affichait aucun vote.
              ...seanceRows.map((r) => ({ date: journeeDeSeance(r.date) })),
            ],
          },
          select: {
            id: true,
            numero: true,
            titre: true,
            date: true,
            sort: true,
            chambre: true,
            session: true,
            seanceRef: true,
          },
        });

        // 3 bis. Les annonces d'ordre du jour de ces séances.
        //
        // « L'ordre du jour appelle la discussion, sur le rapport de la
        // commission mixte paritaire, de la proposition de loi visant à
        // moderniser la gestion du patrimoine immobilier de l'État. » La
        // présidence ouvre ainsi chaque point de la journée, et le filtre des
        // prises de fond les écarte — à raison, c'est de la mécanique de
        // séance. Mais elles portent l'ÉTAPE de lecture du texte, que le lien
        // vers le dossier ne dit pas, et elles découpent la journée.
        //
        // Elles ne sont pas du parlementaire dont on lit la fiche : on les
        // interroge à part, sur les séances déjà retenues, et le front les
        // replace par leur rang.
        const annonces = await fastify.prisma.intervention.findMany({
          where: {
            seanceId: { in: seanceIds },
            estPresidence: true,
            contenu: { startsWith: ANNONCE_ORDRE_DU_JOUR },
          },
          select: { seanceId: true, ordre: true, contenu: true },
          orderBy: { ordre: 'asc' },
        });

        // 4. Group by seanceId
        // Formes réellement poussées dans les groupes (dérivées des requêtes ci-dessus).
        type SeanceIntervention = Omit<(typeof interventions)[number], 'seanceId'> & {
          hasMore: boolean;
          /** Les votes que cette prise de parole a précédés, quand on le sait. */
          scrutinIds: string[];
        };
        type SeanceScrutin = Omit<(typeof scrutins)[number], 'seanceRef'>;

        /** Un point de l'ordre du jour, situé par le rang où la présidence l'annonce. */
        type PointDeLOrdreDuJour = { ordre: number; titre: string };

        const seanceMap = new Map<string, {
          seanceId: string;
          date: string;
          interventions: SeanceIntervention[];
          scrutins: SeanceScrutin[];
          ordreDuJour: PointDeLOrdreDuJour[];
        }>();

        // Init with seance order from pagination
        for (const s of seanceRows) {
          if (s.seanceId) {
            seanceMap.set(s.seanceId, {
              seanceId: s.seanceId,
              date: s.date.toISOString(),
              interventions: [],
              scrutins: [],
              ordreDuJour: [],
            });
          }
        }

        for (const a of annonces) {
          const group = a.seanceId ? seanceMap.get(a.seanceId) : null;
          if (!group) continue;
          // Sans rang, on ne saurait pas où replacer l'annonce dans la séance :
          // mieux vaut ne pas l'annoncer que l'annoncer au mauvais endroit.
          if (a.ordre === null) continue;
          const titre = titreDOrdreDuJour(a.contenu);
          if (titre.length > 0) group.ordreDuJour.push({ ordre: a.ordre, titre });
        }

        // Assign interventions with truncation
        for (const i of interventions) {
          const group = i.seanceId ? seanceMap.get(i.seanceId) : null;
          if (!group) continue;
          const { contenu, seanceId: _s, ...rest } = i;
          group.interventions.push({
            ...rest,
            contenu: contenu.length > CONTENU_PREVIEW_LENGTH
              ? contenu.substring(0, CONTENU_PREVIEW_LENGTH)
              : contenu,
            hasMore: contenu.length > CONTENU_PREVIEW_LENGTH,
            scrutinIds: scrutinsParIntervention.get(i.id) ?? [],
          });
        }

        // Les votes de chaque séance : ceux que les interventions du
        // parlementaire ont précédés, quand on le sait.
        //
        // Le repli sur la séance entière reste nécessaire — le Sénat n'a pas ce
        // rattachement, et une partie des votes de l'Assemblée ne trouve pas le
        // sien de façon certaine. Il se décide séance par séance : une séance
        // dont au moins une intervention est rattachée n'affiche que ses votes,
        // les autres continuent de montrer ceux de la journée.
        const scrutinsRattaches = new Map<string, Set<string>>();
        for (const [seanceId, group] of seanceMap) {
          const ids = new Set<string>();
          for (const i of group.interventions) {
            for (const scrutinId of scrutinsParIntervention.get(i.id) ?? []) ids.add(scrutinId);
          }
          if (ids.size > 0) scrutinsRattaches.set(seanceId, ids);
        }

        for (const s of scrutins) {
          for (const [seanceId, group] of seanceMap) {
            const rattaches = scrutinsRattaches.get(seanceId);
            const retenu = rattaches
              ? rattaches.has(s.id)
              : s.seanceRef === seanceId ||
                new Date(s.date).toDateString() === new Date(group.date).toDateString();
            if (!retenu) continue;
            // Avoid duplicate scrutins in same group
            if (!group.scrutins.some((gs) => gs.id === s.id)) {
              const { seanceRef: _r, ...scrutinData } = s;
              group.scrutins.push(scrutinData);
            }
          }
        }

        // Sort scrutins by numero within each seance
        for (const group of seanceMap.values()) {
          group.scrutins.sort((a, b) => a.numero - b.numero);
        }

        // 5. Count total distinct seances for pagination
        const totalSeances = await fastify.prisma.intervention.groupBy({
          by: ['seanceId'],
          where: baseWhere,
          _count: true,
        });
        const total = totalSeances.length;
        const totalPages = Math.ceil(total / limit);

        return {
          data: Array.from(seanceMap.values()),
          meta: {
            total,
            page,
            limit,
            totalPages,
            hasNext: page < totalPages,
            hasPrev: page > 1,
          },
        };
      },
    });
  };
}

// ===========================================================================
// ROUTES EXPORTS
// ===========================================================================

// Routes génériques pour tous les parlementaires
export const parlementairesRoutes = createParlementairesRoutes();

// Routes spécifiques pour les députés (backwards compatible)
export const deputesRoutes = createParlementairesRoutes('assemblee');

// Routes spécifiques pour les sénateurs
export const senateursRoutes = createParlementairesRoutes('senat');
