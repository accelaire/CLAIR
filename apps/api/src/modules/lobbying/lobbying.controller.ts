// =============================================================================
// Module Lobbying - Controller (Routes)
// =============================================================================

import { FastifyPluginAsync } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { ApiError } from '../../utils/errors';
import { preuvesOuvertes } from '../../utils/origine-texte';
import { buildTextSearchCondition } from '../../utils/search';
import { accueilRoutes, comptesDuLobbying } from './accueil.routes';
import { CHAMPS_ACTIVITE, parDecision, PLUS_RECENTES, TYPES_CIBLE, versActivite, type Secteurs } from './activites';
import { comptesDesPreuves, preuvesRoutes } from './preuves.routes';
import { ACTIVITE_AU_REGISTRE, ACTIVITE_RETIREE, AU_REGISTRE, periodeDePublication } from './registre';
import { ID_JSON, PAGE_JSON, lobbyisteParamsSchema, pageQuerySchema, pagination } from './requetes';
import { comptesParOrganisation } from './textes';

// Cache TTL: 12 hours
const CACHE_TTL_12H = 43200;

const TYPES_LOBBYISTE = ['entreprise', 'association', 'cabinet', 'syndicat', 'organisation_pro', 'autre'] as const;

// Schemas
const lobbyistesListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  type: z.enum(TYPES_LOBBYISTE).optional(),
  secteur: z.string().optional(),
  secteurs: z.string().optional(), // comma-separated secteur slugs
  search: z.string().optional(),
  sort: z.enum(['nom', 'budget', 'actions', 'citations']).default('nom'),
  order: z.enum(['asc', 'desc']).default('asc'),
});

const jourSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();

const activitesLobbyisteQuerySchema = pageQuerySchema.extend({
  cible: z.enum(TYPES_CIBLE).optional(),
  dateFrom: jourSchema,
  dateTo: jourSchema,
});

const activitesDeLaFicheQuerySchema = activitesLobbyisteQuerySchema.extend({
  retirees: z.enum(['true', 'false']).default('false'),
});

const activitesQuerySchema = activitesLobbyisteQuerySchema.extend({
  decision: z.string().optional(),
  texteVise: z.string().optional(),
  secteur: z.string().optional(),
  secteurs: z.string().optional(),
  search: z.string().optional(),
  sort: z.enum(['datePublication', 'dateDebut', 'lobbyiste']).default('datePublication'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

const activitesRecentesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  secteur: z.string().optional(),
  secteurs: z.string().optional(),
});

const ficheParamsSchema = z.object({ fiche: z.string().min(1).max(40) });

/** Extrait servi par la fiche ; le total est dans `actionsCount`, la suite sur `/:id/activites`. */
const ACTIVITES_DE_LA_FICHE = 50;

const listeDeSlugs = (secteurs: string | undefined): string[] =>
  (secteurs ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const contient = (texte: string) => ({ contains: texte, mode: 'insensitive' as const });

/** Le nom du registre est souvent abrégé (« UN NAT ASS PARENT… ») : le nom d'usage et le sigle (UNAPEI) comptent aussi. */
const parNom = (recherche: string): Prisma.LobbyisteWhereInput => ({
  OR: [
    buildTextSearchCondition('nom', recherche),
    buildTextSearchCondition('nomUsage', recherche),
    { sigle: contient(recherche.trim()) },
  ],
});

/** Filtres communs aux listes d'activités, sur les seules organisations inscrites. */
function filtreActivites({ secteur, secteurs }: { secteur?: string; secteurs?: string }): Prisma.ActiviteLobbyWhereInput {
  const slugs = listeDeSlugs(secteurs);
  return {
    retireeLe: null,
    lobbyiste: { ...AU_REGISTRE, ...(secteur && { secteur: contient(secteur) }) },
    ...(slugs.length > 0 && { secteurs: { hasEvery: slugs } }),
  };
}

const PERIODE_JSON = {
  dateFrom: { type: 'string', format: 'date', description: 'Publiées à partir de cette date' },
  dateTo: { type: 'string', format: 'date', description: 'Publiées jusqu\'à cette date incluse' },
};
const CIBLE_JSON = { type: 'string', enum: [...TYPES_CIBLE], description: 'Au moins un responsable public visé de ce type' };

const DESCRIPTION_ACTIVITE =
  'Une ligne par fiche d\'activité de la HATVP (`id` est son identifiant). `datePublication` est la date de publication de la fiche : la HATVP ne publie pas celle de l\'action, ' +
  'seulement l\'exercice (`exerciceDebut` → `exerciceFin`). `cibles` donne tous les types de responsables publics visés. `objet` et `observation` sont des textes libres de l\'organisation, qui y nomme parfois des personnes. `tiers` donne les organisations pour le compte desquelles l\'activité est menée ' +
  '(les 10 premières, `tiersCount` est leur nombre), `enPropre` dit si l\'organisation agit aussi ou seulement pour elle-même. ' +
  'Dépréciés, gardés pour compatibilité : `description`, `dateDebut`, `cible`, `cibleNom` (la première cible seulement), `texteVise`, `texteViseNom`.';

export const lobbyingRoutes: FastifyPluginAsync = async (fastify) => {
  if (preuvesOuvertes()) {
    await fastify.register(preuvesRoutes);
    await fastify.register(accueilRoutes);
  }

  const libellesDesSecteurs = async (): Promise<Secteurs> =>
    new Map((await fastify.prisma.secteur.findMany({ select: { id: true, label: true } })).map((s) => [s.id, s.label]));

  // ===========================================================================
  // GET /api/v1/lobbying - Liste des lobbyistes
  // ===========================================================================
  fastify.get('/', {
    schema: {
      tags: ['Lobbying'],
      summary: 'Liste des représentants d\'intérêts',
      description:
        'Organisations inscrites au répertoire de la HATVP, paginées. La HATVP publie une tranche de dépenses, jamais un montant : ' +
        '`budgetLibelle` la donne telle quelle, pour l\'exercice `exerciceDebut` → `exerciceFin`. `budgetAnnuel` (déprécié) n\'en est que la borne basse, ' +
        '0 pour « < 10 000 euros ». `effectifDeclare` est l\'effectif du même exercice, `nbLobbyistes` le nombre de personnes nommées au registre.',
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', minimum: 1, default: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          type: { type: 'string', enum: [...TYPES_LOBBYISTE], description: 'Regroupement de la catégorie officielle (`categorieLibelle`)' },
          secteur: { type: 'string', description: 'Secteur d\'activité (legacy, string contains)' },
          secteurs: { type: 'string', description: 'Secteur slugs séparés par virgule (intersection AND)' },
          search: { type: 'string', description: 'Recherche par nom, nom d\'usage ou sigle' },
          sort: { type: 'string', enum: ['nom', 'budget', 'actions', ...(preuvesOuvertes() ? ['citations'] : [])], default: 'nom' },
          order: { type: 'string', enum: ['asc', 'desc'], default: 'asc' },
        },
      },
    },
    handler: async (request, _reply) => {
      const query = lobbyistesListQuerySchema.parse(request.query);
      const { page, limit, type, secteur, secteurs, search, sort, order } = query;

      // Cache key based on query params
      const cacheKey = `lobbying:list:${JSON.stringify(query)}`;

      // Check cache first
      // Les amendements qui citent chaque organisation, hors du cache : une
      // rectification prend effet tout de suite.
      const comptes = preuvesOuvertes() ? await comptesParOrganisation(fastify.prisma) : null;
      const avecComptes = <T extends { data: Array<{ id: string }> }>(liste: T): T =>
        comptes
          ? { ...liste, data: liste.data.map((l) => ({ ...l, citationsCount: comptes.get(l.id)?.citations ?? 0, passagesCount: comptes.get(l.id)?.passages ?? 0 })) }
          : liste;
      const parCitations = comptes !== null && sort === 'citations';

      const cached = parCitations ? null : await fastify.redis.get(cacheKey);
      if (cached) {
        return avecComptes(JSON.parse(cached));
      }

      const skip = (page - 1) * limit;

      // Parse secteurs param (comma-separated slugs) for intersection filter
      const secteurSlugs = listeDeSlugs(secteurs);

      const where: Prisma.LobbyisteWhereInput = {
        ...AU_REGISTRE,
        ...(type && { type }),
        ...(secteur && { secteur: { contains: secteur, mode: 'insensitive' as const } }),
        ...(search && parNom(search)),
        ...(secteurSlugs.length > 0 && {
          AND: secteurSlugs.map((slug) => ({
            secteurs: { some: { secteurId: slug } },
          })),
        }),
      };

      // Build orderBy based on sort field
      // Toujours départagé par `id` : sans lui, les pages sautent des lignes
      // entre organisations de même tranche ou de même nom.
      let orderBy: Prisma.LobbyisteOrderByWithRelationInput;
      switch (sort) {
        case 'budget':
          orderBy = { budgetAnnuel: { sort: order, nulls: 'last' } };
          break;
        case 'actions':
          orderBy = { nbActivites: order };
          break;
        default:
          orderBy = { nom: order };
      }

      // Quelques milliers d'organisations : elles se trient ici, sur des nombres que la table ne porte pas.
      let idsDeLaPage: string[] | null = null;
      if (parCitations) {
        const toutes = await fastify.prisma.lobbyiste.findMany({ where, select: { id: true }, orderBy: [{ nom: 'asc' }, { id: 'asc' }] });
        const rang = (id: string) => comptes.get(id) ?? { citations: 0, passages: 0 };
        const sens = order === 'asc' ? 1 : -1;
        idsDeLaPage = toutes
          .map((l) => l.id)
          .sort((a, b) => sens * (rang(a).citations - rang(b).citations || rang(a).passages - rang(b).passages))
          .slice(skip, skip + limit);
      }

      const [lobbyistesLus, total] = await Promise.all([
        fastify.prisma.lobbyiste.findMany({
          where: idsDeLaPage ? { id: { in: idsDeLaPage } } : where,
          include: {
            secteurs: {
              include: { secteur: true },
            },
          },
          orderBy: [orderBy, { id: 'asc' }],
          ...(!idsDeLaPage && { skip, take: limit }),
        }),
        fastify.prisma.lobbyiste.count({ where }),
      ]);
      const lobbyistes = idsDeLaPage ? idsDeLaPage.flatMap((id) => lobbyistesLus.find((l) => l.id === id) ?? []) : lobbyistesLus;

      const result = {
        data: lobbyistes.map((l) => ({
          ...l,
          actionsCount: l.nbActivites,
          nbActivites: undefined,
          secteursList: l.secteurs.map((ls) => ({
            slug: ls.secteur.id,
            label: ls.secteur.label,
          })),
          secteurs: undefined,
          // sourceData retiré des listes par cohérence avec scrutins et
          // parlementaires. Il est null en base aujourd'hui, mais rien ne
          // garantit qu'il le restera.
          sourceData: undefined,
        })),
        meta: pagination(total, page, limit),
      };

      // Cache for 12 hours
      if (!parCitations) await fastify.redis.setex(cacheKey, CACHE_TTL_12H, JSON.stringify(result));

      return avecComptes(result);
    },
  });

  // ===========================================================================
  // GET /api/v1/lobbying/secteurs - Liste des secteurs (normalized)
  // ===========================================================================
  fastify.get('/secteurs', {
    schema: {
      tags: ['Lobbying'],
      summary: 'Liste des secteurs',
      description: 'Retourne tous les secteurs normalisés avec counts lobbyistes et actions',
    },
    handler: async (_request, _reply) => {
      const cacheKey = 'lobbying:secteurs';

      // Check cache first
      const cached = await fastify.redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }

      const [secteurs, activites] = await Promise.all([
        fastify.prisma.secteur.findMany({
          include: { _count: { select: { lobbyistes: { where: { lobbyiste: AU_REGISTRE } } } } },
        }),
        fastify.prisma.$queryRaw<{ slug: string; nombre: number }[]>`
          SELECT s.slug, COUNT(*)::int AS nombre
          FROM activites_lobby a
          JOIN lobbyistes l ON l.id = a.lobbyiste_id AND l.sorti_du_registre_le IS NULL
          CROSS JOIN LATERAL UNNEST(a.secteurs) AS s(slug)
          WHERE a.retiree_le IS NULL
          GROUP BY s.slug`,
      ]);
      const activitesParSecteur = new Map(activites.map((a) => [a.slug, a.nombre]));
      secteurs.sort((a, b) => b._count.lobbyistes - a._count.lobbyistes || a.id.localeCompare(b.id));

      const result = {
        data: secteurs.map((s) => ({
          slug: s.id,
          name: s.label,
          lobbyistesCount: s._count.lobbyistes,
          actionsCount: activitesParSecteur.get(s.id) ?? 0,
          count: s._count.lobbyistes, // backward compat with old frontend
        })),
      };

      // Cache for 12 hours
      await fastify.redis.setex(cacheKey, CACHE_TTL_12H, JSON.stringify(result));

      return result;
    },
  });

  // ===========================================================================
  // GET /api/v1/lobbying/stats - Statistiques globales
  // ===========================================================================
  fastify.get('/stats', {
    schema: {
      tags: ['Lobbying'],
      summary: 'Statistiques du lobbying',
      description: 'Retourne des statistiques globales sur le lobbying en France',
    },
    handler: async (_request, _reply) => {
      const cacheKey = 'lobbying:stats';

      // Check cache first
      const cached = await fastify.redis.get(cacheKey);
      // Une rectification prend effet tout de suite : ces nombres-là ne sont pas mis en cache.
      const preuves = preuvesOuvertes() ? await comptesDuLobbying(fastify.prisma) : {};
      if (cached) {
        const { data } = JSON.parse(cached);
        return { data: { ...data, ...preuves } };
      }

      // Exécuter les requêtes SÉQUENTIELLEMENT pour éviter de saturer le pool
      const totalLobbyistes = await fastify.prisma.lobbyiste.count({ where: AU_REGISTRE });
      const totalActions = await fastify.prisma.activiteLobby.count({ where: ACTIVITE_AU_REGISTRE });

      const byType = await fastify.prisma.lobbyiste.groupBy({
        by: ['type'],
        where: AU_REGISTRE,
        _count: { type: true },
      });

      // Use normalized secteurs table
      const secteurs = await fastify.prisma.secteur.findMany({
        include: {
          _count: { select: { lobbyistes: { where: { lobbyiste: AU_REGISTRE } } } },
        },
      });
      const totalSecteurs = secteurs.length;
      const topSecteursRaw = secteurs
        .sort((a, b) => b._count.lobbyistes - a._count.lobbyistes || a.id.localeCompare(b.id))
        .slice(0, 10);

      const response = {
        data: {
          totalLobbyistes,
          totalActions,
          totalSecteurs,
          byType: byType.map((t) => ({ type: t.type, count: t._count.type })),
          topSecteurs: topSecteursRaw.map((s) => ({
            secteur: s.label,
            slug: s.id,
            count: s._count.lobbyistes,
          })),
        },
      };

      // Cache for 12 hours
      await fastify.redis.setex(cacheKey, CACHE_TTL_12H, JSON.stringify(response));

      return { data: { ...response.data, ...preuves } };
    },
  });

  // ===========================================================================
  // GET /api/v1/lobbying/:id - Détail d'un lobbyiste
  // ===========================================================================
  fastify.get('/:id', {
    schema: {
      tags: ['Lobbying'],
      summary: 'Détail d\'un lobbyiste',
      description:
        'Fiche d\'une organisation. `exercices` les donne tous, du plus récent au plus ancien ; `dernierExercice` est le dernier dont la tranche de dépenses est publiée. ' +
        '`actions` ne donne que les 50 activités les plus récentes : `actionsCount` est le total, `/lobbying/{id}/activites` la liste complète. ' +
        'Une organisation désinscrite porte `dateCessation` et `motifCessation`. Si elle ne figure plus au répertoire, `sortiDuRegistreLe` est la date où CLAIR l\'a constaté, ' +
        'et `actionsCount` vaut 0. `activitesRetireesCount` compte les fiches que la HATVP ne publie plus et que CLAIR a gardées (`/lobbying/{id}/activites?retirees=true`).',
      params: ID_JSON,
    },
    handler: async (request, _reply) => {
      const { id } = lobbyisteParamsSchema.parse(request.params);

      const lobbyiste = await fastify.prisma.lobbyiste.findUnique({
        where: { id },
        include: {
          secteurs: { include: { secteur: true } },
          _count: { select: { activites: { where: ACTIVITE_RETIREE }, clients: { where: { retireLe: null } }, mandats: { where: { retireLe: null, cabinet: AU_REGISTRE } } } },
        },
      });

      if (!lobbyiste) {
        throw new ApiError(404, 'Lobbyiste non trouvé');
      }

      const { _count: comptes, secteurs, sourceData: _sourceData, nbActivites, ...champs } = lobbyiste;
      const identite = {
        ...champs,
        secteursList: secteurs.map((ls) => ({ slug: ls.secteur.id, label: ls.secteur.label })),
        activitesRetireesCount: comptes.activites,
        ...(preuvesOuvertes() && (await comptesDesPreuves(fastify.prisma, id))),
      };

      // Hors du répertoire : le budget et les compteurs en base datent du dernier
      // fichier où elle figurait. Restent ses fiches retirées, servies à part.
      if (lobbyiste.sortiDuRegistreLe) {
        return {
          data: {
            ...identite,
            budgetAnnuel: null,
            budgetLibelle: null,
            exerciceDebut: null,
            exerciceFin: null,
            effectifDeclare: null,
            defautDeclaration: false,
            nbLobbyistes: null,
            dernierExercice: null,
            exercices: [],
            clientsCount: 0,
            mandatsCount: 0,
            actionsCount: 0,
            actions: [],
          },
        };
      }

      const [exercices, activites, libelles] = await Promise.all([
        fastify.prisma.exerciceLobby.findMany({
          where: { lobbyisteId: id, retireLe: null },
          orderBy: [{ dateFin: 'desc' }, { dateDebut: 'desc' }, { id: 'desc' }],
          include: { _count: { select: { activites: { where: { retireeLe: null } } } } },
        }),
        fastify.prisma.activiteLobby.findMany({
          where: { lobbyisteId: id, retireeLe: null },
          select: CHAMPS_ACTIVITE,
          orderBy: PLUS_RECENTES,
          take: ACTIVITES_DE_LA_FICHE,
        }),
        libellesDesSecteurs(),
      ]);

      const exercicesServis = exercices.map((e) => ({
        id: e.id,
        debut: e.dateDebut,
        fin: e.dateFin,
        montantLibelle: e.montantLibelle,
        montantMin: e.montantMin,
        montantMax: e.montantMax,
        effectif: e.effectif,
        sansActivite: e.sansActivite,
        defautDeclaration: e.defautDeclaration,
        datePublication: e.datePublication,
        activitesCount: e._count.activites,
      }));

      return {
        data: {
          ...identite,
          dernierExercice: exercicesServis.find((e) => e.montantLibelle !== null) ?? null,
          exercices: exercicesServis,
          clientsCount: comptes.clients,
          mandatsCount: comptes.mandats,
          actionsCount: nbActivites,
          actions: activites.map((a) => versActivite(a, libelles)),
        },
      };
    },
  });

  // ===========================================================================
  // GET /api/v1/lobbying/:id/activites - Activités déclarées par une organisation
  // (`/:id/actions` : ancienne adresse, gardée pour les clients existants)
  // ===========================================================================
  for (const [url, deprecated] of [['/:id/activites', false], ['/:id/actions', true]] as const) {
    fastify.get(url, {
      schema: {
        tags: ['Lobbying'],
        summary: `Activités déclarées par une organisation${deprecated ? ' (ancienne adresse)' : ''}`,
        description: `De la plus récemment publiée à la plus ancienne. ${DESCRIPTION_ACTIVITE}`,
        deprecated,
        params: ID_JSON,
        querystring: {
          type: 'object',
          properties: {
            ...PAGE_JSON,
            cible: CIBLE_JSON,
            ...PERIODE_JSON,
            retirees: {
              type: 'string',
              enum: ['true', 'false'],
              default: 'false',
              description: '`true` : à la place, les fiches que la HATVP ne publie plus et que CLAIR a gardées. `retireeLe` est le jour où leur absence a été constatée, `dernierePresenceLe` celui où elles y figuraient encore, s\'il est plus ancien que la veille. La HATVP ne dit pas pourquoi elle les retire',
            },
          },
        },
      },
      handler: async (request, _reply) => {
        const { id } = lobbyisteParamsSchema.parse(request.params);
        const { page, limit, cible, dateFrom, dateTo, retirees } = activitesDeLaFicheQuerySchema.parse(request.query);

        const lobbyiste = await fastify.prisma.lobbyiste.findUnique({ where: { id }, select: { id: true } });
        if (!lobbyiste) {
          throw new ApiError(404, 'Lobbyiste non trouvé');
        }

        const where: Prisma.ActiviteLobbyWhereInput = {
          lobbyisteId: id,
          ...(retirees === 'true' ? ACTIVITE_RETIREE : ACTIVITE_AU_REGISTRE),
          ...(cible && { ciblesTypes: { has: cible } }),
          ...periodeDePublication(dateFrom, dateTo),
        };
        const [activites, total, libelles] = await Promise.all([
          fastify.prisma.activiteLobby.findMany({ where, select: CHAMPS_ACTIVITE, orderBy: PLUS_RECENTES, skip: (page - 1) * limit, take: limit }),
          fastify.prisma.activiteLobby.count({ where }),
          libellesDesSecteurs(),
        ]);

        return { data: activites.map((a) => versActivite(a, libelles)), meta: pagination(total, page, limit) };
      },
    });
  }

  // ===========================================================================
  // GET /api/v1/lobbying/:id/clients et /:id/mandats
  // ===========================================================================
  const CLIENTS = [
    {
      url: '/:id/clients',
      summary: 'Clients déclarés par une organisation',
      description: 'Organisations pour lesquelles elle déclare agir. `lobbyiste` est renseigné si le client est lui-même au répertoire (rapproché par identifiant national).',
      where: (id: string): Prisma.ClientLobbyWhereInput => ({ cabinetId: id, retireLe: null, cabinet: AU_REGISTRE }),
      cote: 'client',
    },
    {
      url: '/:id/mandats',
      summary: 'Organisations qui déclarent celle-ci comme cliente',
      description: 'Cabinets et autres représentants d\'intérêts, inscrits au répertoire, qui la déclarent comme cliente.',
      where: (id: string): Prisma.ClientLobbyWhereInput => ({ lobbyisteId: id, retireLe: null, cabinet: AU_REGISTRE }),
      cote: 'cabinet',
    },
  ] as const;
  for (const { url, summary, description, where: filtre, cote } of CLIENTS) {
    fastify.get(url, {
      schema: {
        tags: ['Lobbying'],
        summary,
        description: `${description} Les relations en cours d'abord ; \`ancien\` vaut vrai si la HATVP les signale comme anciennes ou si leur \`dateCessation\` est passée.`,
        params: ID_JSON,
        querystring: { type: 'object', properties: PAGE_JSON },
      },
      handler: async (request, _reply) => {
        const { id } = lobbyisteParamsSchema.parse(request.params);
        const { page, limit } = pageQuerySchema.parse(request.query);
        const lobbyiste = await fastify.prisma.lobbyiste.findUnique({ where: { id }, select: { id: true } });
        if (!lobbyiste) {
          throw new ApiError(404, 'Lobbyiste non trouvé');
        }
        const where = filtre(id);
        const organisation = { select: { id: true, nom: true, categorieLibelle: true, siteWeb: true, sortiDuRegistreLe: true } };

        const [relations, total] = await Promise.all([
          fastify.prisma.clientLobby.findMany({
            where,
            include: { lobbyiste: organisation, cabinet: organisation },
            orderBy: [{ ancien: 'asc' }, { dateCessation: { sort: 'asc', nulls: 'first' } }, cote === 'client' ? { nom: 'asc' } : { cabinet: { nom: 'asc' } }, { id: 'asc' }],
            skip: (page - 1) * limit,
            take: limit,
          }),
          fastify.prisma.clientLobby.count({ where }),
        ]);

        const maintenant = new Date();
        return {
          data: relations.map((r) => {
            const autre = cote === 'client' ? r.lobbyiste : r.cabinet;
            return {
              id: r.id,
              nom: cote === 'client' ? r.nom : r.cabinet.nom,
              ancien: r.ancien || (r.dateCessation !== null && r.dateCessation <= maintenant),
              dateAjout: r.dateAjout,
              dateCessation: r.dateCessation,
              lobbyiste: autre && !autre.sortiDuRegistreLe
                ? { id: autre.id, nom: autre.nom, categorieLibelle: autre.categorieLibelle, siteWeb: autre.siteWeb }
                : null,
            };
          }),
          meta: pagination(total, page, limit),
        };
      },
    });
  }

  // ===========================================================================
  // GET /api/v1/lobbying/activites - Toutes les activités déclarées
  // (`/actions` : ancienne adresse, gardée pour les clients existants)
  // ===========================================================================
  for (const [url, deprecated] of [['/activites', false], ['/actions', true]] as const) {
    fastify.get(url, {
      schema: {
        tags: ['Lobbying'],
        summary: `Toutes les activités déclarées${deprecated ? ' (ancienne adresse)' : ''}`,
        description: `Activités des organisations inscrites au répertoire, paginées. ${DESCRIPTION_ACTIVITE}`,
        deprecated,
        querystring: {
          type: 'object',
          properties: {
            ...PAGE_JSON,
            cible: CIBLE_JSON,
            decision: { type: 'string', description: 'Nature de la décision visée, par tout ou partie de son libellé (« Lois »)' },
            texteVise: { type: 'string', description: 'Ancien nom de `decision`' },
            secteur: { type: 'string', description: 'Secteur d\'activité de l\'organisation (texte contenu)' },
            secteurs: { type: 'string', description: 'Slugs de domaines d\'intervention séparés par virgule : l\'activité les porte tous' },
            search: { type: 'string', description: 'Dans l\'objet, l\'observation, ou le nom de l\'organisation' },
            ...PERIODE_JSON,
            sort: { type: 'string', enum: ['datePublication', 'dateDebut', 'lobbyiste'], default: 'datePublication', description: '`dateDebut` : ancien nom de `datePublication`' },
            order: { type: 'string', enum: ['asc', 'desc'], default: 'desc' },
          },
        },
      },
      handler: async (request, _reply) => {
        const query = activitesQuerySchema.parse(request.query);
        const { page, limit, cible, search, dateFrom, dateTo, sort, order } = query;
        const decision = query.decision ?? query.texteVise;

        const cacheKey = `lobbying:activites:${JSON.stringify(query)}`;
        const cached = await fastify.redis.get(cacheKey);
        if (cached) {
          return JSON.parse(cached);
        }

        const where: Prisma.ActiviteLobbyWhereInput = {
          ...filtreActivites(query),
          ...(cible && { ciblesTypes: { has: cible } }),
          ...(decision && parDecision(decision)),
          ...periodeDePublication(dateFrom, dateTo),
          ...(search && { OR: [{ objet: contient(search) }, { observation: contient(search) }, { lobbyiste: parNom(search) }] }),
        };

        const [activites, total, libelles] = await Promise.all([
          fastify.prisma.activiteLobby.findMany({
            where,
            select: {
              ...CHAMPS_ACTIVITE,
              lobbyiste: {
                select: { id: true, nom: true, type: true, categorieLibelle: true, secteur: true, siteWeb: true },
              },
            },
            orderBy: [sort === 'lobbyiste' ? { lobbyiste: { nom: order } } : { datePublication: order }, { id: 'asc' }],
            skip: (page - 1) * limit,
            take: limit,
          }),
          fastify.prisma.activiteLobby.count({ where }),
          libellesDesSecteurs(),
        ]);

        const result = { data: activites.map((a) => versActivite(a, libelles)), meta: pagination(total, page, limit) };

        // Cache for 12 hours
        await fastify.redis.setex(cacheKey, CACHE_TTL_12H, JSON.stringify(result));

        return result;
      },
    });
  }

  // ===========================================================================
  // GET /api/v1/lobbying/activites/recentes - Dernières activités publiées
  // (`/actions/recent` : ancienne adresse)
  // ===========================================================================
  for (const [url, deprecated] of [['/activites/recentes', false], ['/actions/recent', true]] as const) {
    fastify.get(url, {
      schema: {
        tags: ['Lobbying'],
        summary: `Dernières activités publiées${deprecated ? ' (ancienne adresse)' : ''}`,
        description: DESCRIPTION_ACTIVITE,
        deprecated,
        querystring: {
          type: 'object',
          properties: {
            limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
            secteur: { type: 'string', description: 'Secteur d\'activité de l\'organisation (texte contenu)' },
            secteurs: { type: 'string', description: 'Slugs de domaines d\'intervention séparés par virgule' },
          },
        },
      },
      handler: async (request, _reply) => {
        const query = activitesRecentesQuerySchema.parse(request.query);
        const [activites, libelles] = await Promise.all([
          fastify.prisma.activiteLobby.findMany({
            where: filtreActivites(query),
            select: {
              ...CHAMPS_ACTIVITE,
              lobbyiste: {
                select: { id: true, nom: true, type: true, categorieLibelle: true, secteur: true, siteWeb: true },
              },
            },
            orderBy: PLUS_RECENTES,
            take: query.limit,
          }),
          libellesDesSecteurs(),
        ]);
        return { data: activites.map((a) => versActivite(a, libelles)) };
      },
    });
  }

  // ===========================================================================
  // GET /api/v1/lobbying/activites/:fiche - Une fiche d'activité
  // ===========================================================================
  fastify.get('/activites/:fiche', {
    schema: {
      tags: ['Lobbying'],
      summary: 'Une fiche d\'activité',
      description: `Avec tous ses \`tiers\`. ${DESCRIPTION_ACTIVITE}`,
      params: {
        type: 'object',
        required: ['fiche'],
        properties: { fiche: { type: 'string', maxLength: 40, description: 'Identifiant de la fiche à la HATVP' } },
      },
    },
    handler: async (request, _reply) => {
      const { fiche } = ficheParamsSchema.parse(request.params);
      const [activite, libelles] = await Promise.all([
        fastify.prisma.activiteLobby.findFirst({
          where: { id: fiche, OR: [ACTIVITE_AU_REGISTRE, ACTIVITE_RETIREE] },
          select: { ...CHAMPS_ACTIVITE, lobbyiste: { select: { id: true, nom: true, type: true, categorieLibelle: true, secteur: true, siteWeb: true } } },
        }),
        libellesDesSecteurs(),
      ]);
      if (!activite) {
        throw new ApiError(404, 'Fiche d\'activité non trouvée');
      }
      return { data: versActivite(activite, libelles, Infinity) };
    },
  });
};
