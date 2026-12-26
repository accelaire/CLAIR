// =============================================================================
// Module Dossiers Législatifs - Routes
// =============================================================================

import { FastifyPluginAsync } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { dossiersListQuerySchema, scrutinsQuerySchema, amendementsQuerySchema, trendingQuerySchema } from './dossiers.schema';
import { chronologieDuDossier } from './chronologie';
import { ApiError } from '../../utils/errors';
import { buildMultiFieldSearchCondition } from '../../utils/search';
import { buildJournalOfficielUrl } from '../../utils/journal-officiel';
import { METADONNEES_AMENDEMENT_SELECT, avecNombreDeSousAmendements } from '../../utils/amendements';
import { avecOrigine } from '../../utils/origine-texte';
import { origineDesTextes } from '../lobbying/textes';
import { RENVOIS_SELECT, avecRenvois, renvoisDesResumes } from '../../utils/renvois-legi';
import { GROUPE_DE_L_AMENDEMENT } from '../../utils/groupe-epoque';
import { GouvernementsService } from '../gouvernements/gouvernements.service';
import { petitionsDesTextes, petitionsDuDossier } from '../petitions/petitions.service';
import { ApplicationLoisService } from '../application-lois/application-lois.service';
import { DEFINITIONS_APPLICATION } from '../application-lois/application-lois-stats';
import { jourAParis } from '../../utils/jour-paris';
import { reprisesDuDossier } from './reprises';

const CACHE_TTL_1H = 3600;

const dossierChambre = (legislature: number) => legislature === 0 ? 'senat' : 'assemblee';

export const dossiersRoutes: FastifyPluginAsync = async (fastify) => {
  // ===========================================================================
  // GET /api/v1/dossiers - Liste paginée avec filtres
  // ===========================================================================
  fastify.get('/', {
    schema: {
      tags: ['Dossiers'],
      summary: 'Liste des dossiers législatifs',
      description:
        'Retourne la liste paginée des dossiers législatifs avec filtres. `gouvernement=projets` ne garde que les projets ' +
        'de loi du Gouvernement, `gouvernement=49-3` les textes sur lesquels il a engagé sa responsabilité (depuis juin 2017).',
    },
    handler: async (request, _reply) => {
      const query = dossiersListQuerySchema.parse(request.query);
      const { page, limit, etat, chambre, procedureCode, procedureLibelle, search, dateFrom, dateTo, sort, order, gouvernement } = query;

      const cacheKey = `dossiers:list:${JSON.stringify(query)}`;
      const cached = await fastify.redis.get(cacheKey);
      if (cached) return JSON.parse(cached);

      const where: Prisma.DossierLegislatifWhereInput = {};

      if (etat) where.etat = etat;
      if (chambre === 'senat') where.legislature = 0;
      else if (chambre === 'assemblee') where.legislature = { gt: 0 };
      if (procedureCode) where.procedureCode = procedureCode;
      if (procedureLibelle) where.procedureLibelle = procedureLibelle;
      if (gouvernement === 'projets') where.projetLoi = { isNot: null };
      else if (gouvernement === '49-3') where.engagementsVisant = { some: {} };
      if (search) {
        Object.assign(where, buildMultiFieldSearchCondition(['titre', 'titreCourt'], search));
      }
      if (dateFrom || dateTo) {
        where.dateDepot = {};
        if (dateFrom) where.dateDepot.gte = dateFrom;
        if (dateTo) where.dateDepot.lte = dateTo;
      }

      // Only include dossiers that have at least one scrutin — sauf pour les
      // textes du Gouvernement : un texte passé au 49.3 est adopté sans vote, et
      // un projet jamais examiné n'en a aucun ; les écarter viderait le filtre.
      if (!gouvernement) where.scrutins = { some: {} };

      const skip = (page - 1) * limit;

      const baseSelect = {
        id: true,
        uid: true,
        titre: true,
        titreCourt: true,
        legislature: true,
        procedureCode: true,
        procedureLibelle: true,
        etat: true,
        dateDepot: true,
        loiNumero: true,
        _count: {
          select: {
            scrutins: true,
            amendements: true,
          },
        },
      } as const;

      let result;

      if (sort === 'scrutins') {
        // Sort by scrutin count — Prisma handles natively
        const [dossiers, total] = await Promise.all([
          fastify.prisma.dossierLegislatif.findMany({
            where,
            orderBy: { scrutins: { _count: order } },
            skip,
            take: limit,
            select: {
              ...baseSelect,
              scrutins: { orderBy: { date: 'desc' as const }, take: 1, select: { date: true } },
            },
          }),
          fastify.prisma.dossierLegislatif.count({ where }),
        ]);

        const totalPages = Math.ceil(total / limit);
        result = {
          data: dossiers.map(({ scrutins, ...d }) => ({
            ...d,
            chambre: dossierChambre(d.legislature),
            lastScrutinDate: scrutins[0]?.date || null,
          })),
          meta: { total, page, limit, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
        };
      } else {
        // Default: sort by most recent scrutin date (nulls last)
        const [allDossiers, total] = await Promise.all([
          fastify.prisma.dossierLegislatif.findMany({
            where,
            select: {
              ...baseSelect,
              scrutins: {
                orderBy: { date: 'desc' },
                take: 1,
                select: { date: true },
              },
            },
          }),
          fastify.prisma.dossierLegislatif.count({ where }),
        ]);

        // Sort by latest scrutin date
        allDossiers.sort((a, b) => {
          const dateA = a.scrutins[0]?.date;
          const dateB = b.scrutins[0]?.date;
          if (!dateA && !dateB) return 0;
          if (!dateA) return 1;
          if (!dateB) return -1;
          const diff = dateB.getTime() - dateA.getTime();
          return order === 'asc' ? -diff : diff;
        });

        const paginated = allDossiers.slice(skip, skip + limit);
        const totalPages = Math.ceil(total / limit);
        result = {
          data: paginated.map(({ scrutins, ...d }) => ({
            ...d,
            chambre: dossierChambre(d.legislature),
            lastScrutinDate: scrutins[0]?.date || null,
          })),
          meta: { total, page, limit, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
        };
      }

      await fastify.redis.setex(cacheKey, CACHE_TTL_1H, JSON.stringify(result));
      return result;
    },
  });

  // ===========================================================================
  // GET /api/v1/dossiers/filters - Valeurs distinctes pour les filtres
  // ===========================================================================
  fastify.get('/filters', {
    schema: {
      tags: ['Dossiers'],
      summary: 'Valeurs de filtres disponibles',
      description: 'Retourne les procedureLibelle distinctes (dossiers avec scrutins uniquement)',
    },
    handler: async (_request, _reply) => {
      const cacheKey = 'dossiers:filters';
      const cached = await fastify.redis.get(cacheKey);
      if (cached) return JSON.parse(cached);

      const procedures = await fastify.prisma.dossierLegislatif.groupBy({
        by: ['procedureLibelle'],
        where: {
          scrutins: { some: {} },
          procedureLibelle: { not: null },
        },
        _count: true,
        orderBy: { _count: { procedureLibelle: 'desc' } },
      });

      const result = {
        procedures: procedures
          .filter((p) => p.procedureLibelle)
          .map((p) => ({
            label: p.procedureLibelle!,
            count: p._count,
          })),
      };

      await fastify.redis.setex(cacheKey, CACHE_TTL_1H, JSON.stringify(result));
      return result;
    },
  });

  // ===========================================================================
  // GET /api/v1/dossiers/trending - Dossiers avec activité récente
  // ===========================================================================
  fastify.get('/trending', {
    schema: {
      tags: ['Dossiers'],
      summary: 'Dossiers législatifs en tendance',
      description: 'Retourne les dossiers avec le plus de scrutins récents (3 derniers mois)',
    },
    handler: async (request, _reply) => {
      const { limit } = trendingQuerySchema.parse(request.query);
      const cacheKey = `dossiers:trending:${limit}`;

      const cached = await fastify.redis.get(cacheKey);
      if (cached) return JSON.parse(cached);

      const threeMonthsAgo = new Date();
      threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

      // Exclure les dossiers en état terminal pour le label "Dossiers en cours"
      const terminalStates = ['promulgue', 'caduc', 'retire', 'fusionne'];

      const trendingSelect = {
        id: true,
        uid: true,
        titre: true,
        titreCourt: true,
        legislature: true,
        etat: true,
        procedureLibelle: true,
        dateDepot: true,
        _count: { select: { scrutins: true } },
        scrutins: {
          orderBy: { date: 'desc' as const },
          take: 1,
          select: { date: true },
        },
      };

      // Pool large trié par date du dernier scrutin
      const pool = await fastify.prisma.dossierLegislatif.findMany({
        where: {
          etat: { notIn: terminalStates },
          scrutins: { some: { date: { gte: threeMonthsAgo } } },
        },
        select: trendingSelect,
        take: 30,
      });

      // Tri par date du dernier scrutin (fraîcheur prime)
      pool.sort((a, b) => {
        const da = a.scrutins[0]?.date;
        const db = b.scrutins[0]?.date;
        if (!da && !db) return 0;
        if (!da) return 1;
        if (!db) return -1;
        return db.getTime() - da.getTime();
      });

      const trending = pool.slice(0, limit);

      const result = {
        data: trending.map(d => ({
          id: d.id,
          uid: d.uid,
          titre: d.titre,
          titreCourt: d.titreCourt,
          chambre: dossierChambre(d.legislature),
          etat: d.etat,
          procedureLibelle: d.procedureLibelle,
          dateDepot: d.dateDepot,
          _count: d._count,
          lastScrutinDate: d.scrutins[0]?.date || null,
        })),
      };

      await fastify.redis.setex(cacheKey, CACHE_TTL_1H, JSON.stringify(result));
      return result;
    },
  });

  // ===========================================================================
  // GET /api/v1/dossiers/:uid - Détail d'un dossier
  // ===========================================================================
  fastify.get('/:uid', {
    schema: {
      tags: ['Dossiers'],
      summary: 'Détail d\'un dossier législatif',
      description: 'Retourne le détail d\'un dossier avec ses scrutins et statistiques. `petitions` : pétitions dont ce dossier porte le rapport (procédure « Pétitions »). `petitionsVisant` : pétitions suivies qui citent ce texte (`relation: cite`) ou le désignent (`designe`, rapprochement automatique), le dossier ou un autre dossier de son sujet. `reprend` / `reprisPar` : textes déposés à l\'Assemblée avant ce texte qu\'il reprend, ou après lui qui le reprennent (`relation` : `reprend` pour l\'essentiel du texte ancien, `en_partie` pour une partie), rapprochement automatique par comparaison des dispositifs déposés, sans IA.',
    },
    handler: async (request, _reply) => {
      const { uid } = z.object({ uid: z.string() }).parse(request.params);

      const cacheKey = `dossiers:detail:${uid}`;
      const cached = await fastify.redis.get(cacheKey);
      if (cached) {
        const detail = JSON.parse(cached);
        return { ...detail, amendements: await avecOrigine(fastify.prisma, detail.amendements), origine: await origineDesTextes(fastify.prisma, [detail.id]) };
      }

      const dossier = await fastify.prisma.dossierLegislatif.findUnique({
        where: { uid },
        select: {
          id: true,
          uid: true,
          titre: true,
          titreCourt: true,
          legislature: true,
          procedureCode: true,
          procedureLibelle: true,
          urlAN: true,
          urlSenat: true,
          etat: true,
          dateDepot: true,
          dateAdoption: true,
          sujetId: true,
          loiNumero: true,
          loiTitre: true,
          loiDateJO: true,
          urlLegifrance: true,
          sourceData: true,
          resumeIA: true,
          sujet: {
            select: {
              slug: true,
              label: true,
              status: true,
            },
          },
          // Commissions saisies. Un dossier est fréquemment examiné dans les
          // deux chambres : on trie donc par chambre puis par rôle, pour que la
          // saisine au fond de chaque chambre passe avant les saisines pour avis.
          dossierCommissions: {
            select: {
              role: true,
              commission: {
                // `nomCourt` est volontairement absent : côté Assemblée il
                // contient le code brut de l'organe (CION_FIN, CION-SOC…), pas
                // un libellé affichable. Seul `nom` est présentable.
                select: { slug: true, nom: true, chambre: true, type: true },
              },
            },
            orderBy: [{ commission: { chambre: 'asc' } }],
          },
          scrutins: {
            orderBy: [{ date: 'desc' }, { numero: 'asc' }],
            take: 20,
            select: {
              id: true,
              numero: true,
              chambre: true,
              session: true,
              date: true,
              titre: true,
              sort: true,
              typeVote: true,
              natureVote: true,
              nombrePour: true,
              nombreContre: true,
              nombreAbstention: true,
              nombreVotants: true,
              amendements: {
                select: {
                  id: true,
                  numero: true,
                  auteurLibelle: true,
                  sort: true,
                },
              },
            },
          },
          amendements: {
            orderBy: [{ dateDepot: { sort: 'desc', nulls: 'last' } }, { numeroOrdre: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
            take: 20,
            select: {
              ...METADONNEES_AMENDEMENT_SELECT,
              id: true,
              uid: true,
              numero: true,
              auteurLibelle: true,
              articleVise: true,
              ...RENVOIS_SELECT,
              exposeSommaire: true,
              texteRef: true,
              sort: true,
              dateDepot: true,
              scrutins: {
                select: {
                  id: true,
                  numero: true,
                  chambre: true,
                  session: true,
                  sort: true,
                  date: true,
                },
              },
            },
          },
          _count: {
            select: {
              scrutins: true,
              amendements: true,
            },
          },
        },
      });

      if (!dossier) {
        throw new ApiError(404, 'Dossier législatif non trouvé');
      }

      // Stats aggregation + voted amendements count + groupes with amendements
      const [statsResult, naturesResult, votedAmendementsCount, amendementsGroupes] = await Promise.all([
        fastify.prisma.scrutin.groupBy({
          by: ['sort'],
          where: { dossierId: dossier.id },
          _count: true,
        }),
        // Facette des natures : les compteurs des filtres doivent porter sur tout
        // le dossier, pas sur la page chargée. Un dossier budgétaire dépasse les
        // 800 scrutins — compter côté client donnait un « 1 » là où il fallait lire
        // « 1 sur 803 ».
        fastify.prisma.scrutin.groupBy({
          by: ['natureVote'],
          where: { dossierId: dossier.id },
          _count: true,
        }),
        fastify.prisma.amendement.count({
          where: {
            dossierId: dossier.id,
            scrutins: { some: {} },
          },
        }),
        fastify.prisma.$queryRaw<Array<{
          slug: string;
          nom: string;
          couleur: string;
          count: bigint;
        }>>`
          SELECT gp.slug, COALESCE(gp.nom_court, gp.nom) as nom, gp.couleur, COUNT(*) as count
          FROM amendements a
          JOIN parlementaires p ON a.parlementaire_id = p.id
          ${GROUPE_DE_L_AMENDEMENT}
          WHERE a.dossier_id = ${dossier.id}
          GROUP BY gp.slug, gp.nom_court, gp.nom, gp.couleur
          ORDER BY count DESC
        `,
      ]);

      const stats = {
        totalAdopte: statsResult.find((s: { sort: string; _count: number }) => s.sort === 'adopte')?._count || 0,
        totalRejete: statsResult.find((s: { sort: string; _count: number }) => s.sort === 'rejete')?._count || 0,
      };

      // Les scrutins pas encore classés (natureVote NULL) sont volontairement
      // omis : la page ne propose de filtre que pour les natures qu'elle sait
      // nommer, et le backfill nocturne fait disparaître ce cas.
      const naturesCount: Record<string, number> = {};
      for (const n of naturesResult as Array<{ natureVote: string | null; _count: number }>) {
        if (n.natureVote) naturesCount[n.natureVote] = n._count;
      }

      // Agrège les infos loi à travers les dossiers du même sujet (le n° est
      // souvent porté côté Sénat, les URLs côté AN) pour une carte cohérente
      // avec la page sujet.
      let loiNumero = dossier.loiNumero;
      let loiTitre = dossier.loiTitre;
      let loiDateJO = dossier.loiDateJO;
      let urlLegifrance = dossier.urlLegifrance;
      let urlJournalOfficiel = buildJournalOfficielUrl(dossier.sourceData);

      if (dossier.sujetId) {
        const siblings = await fastify.prisma.dossierLegislatif.findMany({
          where: { sujetId: dossier.sujetId },
          select: { loiNumero: true, loiTitre: true, loiDateJO: true, urlLegifrance: true, sourceData: true },
        });
        for (const s of siblings) {
          loiNumero ??= s.loiNumero;
          loiTitre ??= s.loiTitre;
          loiDateJO ??= s.loiDateJO;
          urlLegifrance ??= s.urlLegifrance;
          urlJournalOfficiel ??= buildJournalOfficielUrl(s.sourceData);
        }
      }

      // Travaux d'application liés, dans les DEUX sens.
      //
      // La liste des dossiers exige au moins un scrutin, ce qui écarte 19 135
      // dossiers sur 21 055 — dont les rapports et missions d'application, qui
      // deviennent introuvables. Ces documents citent le numéro de la loi dans
      // leur titre (« Rapport d'information sur l'application de la loi
      // n° 2023-580 ») sans porter eux-mêmes de `loi_numero`.
      //
      // Sens 1 — on consulte la loi : lister ses travaux d'application.
      // Sens 2 — on consulte un rapport : remonter à la loi qu'il applique. Ces
      // pages sont très pauvres (aucun vote, aucun amendement), le lien retour
      // est souvent leur seul contenu exploitable.
      const loiRefDuTitre = dossier.titre.match(/n°\s*(\d{4}-\d+)/)?.[1] ?? null;

      const [travauxApplication, loiAppliquee] = await Promise.all([
        loiNumero
          ? fastify.prisma.$queryRaw<Array<{
              uid: string; titre: string; procedureLibelle: string | null;
              legislature: number; urlAN: string | null; urlSenat: string | null;
            }>>`
              SELECT doc.uid, doc.titre, doc.procedure_libelle AS "procedureLibelle",
                     doc.legislature, doc.url_an AS "urlAN", doc.url_senat AS "urlSenat"
              FROM dossiers_legislatifs doc
              WHERE substring(doc.titre from 'n°\\s*([0-9]{4}-[0-9]+)') = ${loiNumero}
                AND doc.id <> ${dossier.id}
                AND doc.loi_numero IS NULL
                AND NOT EXISTS (SELECT 1 FROM scrutins s WHERE s.dossier_id = doc.id)
              ORDER BY doc.legislature DESC, doc.uid
              LIMIT 20
            `
          : Promise.resolve([]),
        loiRefDuTitre && !dossier.loiNumero
          ? fastify.prisma.$queryRaw<Array<{
              uid: string; titre: string; loiNumero: string | null; sujetSlug: string | null;
            }>>`
              SELECT loi.uid, loi.titre, loi.loi_numero AS "loiNumero", s.slug AS "sujetSlug"
              FROM dossiers_legislatifs loi
              LEFT JOIN sujets s ON s.id = loi.sujet_id AND s.actif = true
              WHERE loi.loi_numero = ${loiRefDuTitre}
              ORDER BY (s.slug IS NULL), loi.uid
              LIMIT 5
            `
          : Promise.resolve([]),
      ]);

      const result = {
        ...dossier,
        amendements: await avecNombreDeSousAmendements(fastify.prisma, dossier.amendements.map(avecRenvois)),
        sourceData: undefined,
        // Aplati pour éviter au client de traverser la table de liaison.
        // Le rang est explicite : un tri alphabétique sur `role` placerait
        // « avis » avant « fond », alors que la saisine au fond prime.
        commissions: [...dossier.dossierCommissions]
          .sort((a, b) => (a.role === b.role ? 0 : a.role === 'fond' ? -1 : 1))
          .map((dc) => ({
            slug: dc.commission.slug,
            nom: dc.commission.nom,
            chambre: dc.commission.chambre,
            type: dc.commission.type,
            role: dc.role,
          })),
        dossierCommissions: undefined,
        loiNumero,
        loiTitre,
        loiDateJO,
        urlLegifrance,
        urlJournalOfficiel,
        travauxApplication: travauxApplication.map(t => ({
          ...t,
          chambre: dossierChambre(t.legislature),
        })),
        loiAppliquee: loiAppliquee[0] ?? null,
        // Articles et textes de loi cités par le résumé IA que le dossier cite
        // aussi (#149), liens Légifrance à la date du résumé.
        renvoisResume: (await renvoisDesResumes(fastify.prisma, 'dossier', dossier.id, { resume: dossier.resumeIA })).resume,
        chambre: dossierChambre(dossier.legislature),
        scrutinsCount: dossier._count.scrutins,
        amendementsCount: dossier._count.amendements,
        votedAmendementsCount,
        amendementsGroupes: amendementsGroupes.map(g => ({
          slug: g.slug,
          nom: g.nom,
          couleur: g.couleur,
          count: Number(g.count),
        })),
        stats,
        naturesCount,
        // Projet de loi du Gouvernement (signataires, stade) et recours au 49.3
        // sur ce texte, avec les motions de censure qu'ils ont suscitées ; sur
        // un dossier d'engagement, le texte visé. null pour les autres dossiers.
        gouvernement: await new GouvernementsService(fastify.prisma, fastify.redis).contexteDesDossiers([dossier.id]),
        // Pétitions dont ce dossier porte le rapport (procédure « Pétitions »).
        petitions: await petitionsDuDossier(fastify.prisma, dossier.id),
        // Pétitions suivies qui citent ou désignent ce texte (ce dossier ou un
        // autre dossier de son sujet) : rapprochement automatique pour `designe`.
        petitionsVisant: await petitionsDesTextes(
          fastify.prisma,
          dossier.sujetId
            ? (await fastify.prisma.dossierLegislatif.findMany({ where: { sujetId: dossier.sujetId }, select: { id: true } })).map((d) => d.id)
            : [dossier.id],
        ),
        // La loi issue du dossier, suivie par le baromètre de l'application des
        // lois : ses comptes de mesures. null pour un dossier sans loi suivie.
        application: await new ApplicationLoisService(fastify.prisma).duDossier(dossier.id),
        // Textes déposés avant celui-ci qu'il reprend, et textes déposés après
        // qui le reprennent (#165) : rapprochement automatique des dispositifs.
        ...(await reprisesDuDossier(fastify.prisma, dossier.id)),
      };

      await fastify.redis.setex(cacheKey, CACHE_TTL_1H, JSON.stringify(result));
      return { ...result, amendements: await avecOrigine(fastify.prisma, result.amendements), origine: await origineDesTextes(fastify.prisma, [dossier.id]) };
    },
  });

  // ===========================================================================
  // GET /api/v1/dossiers/:uid/scrutins - Scrutins paginés du dossier
  // ===========================================================================
  fastify.get('/:uid/chronologie', {
    schema: {
      tags: ['Dossiers'],
      summary: "Parcours d'un dossier législatif",
      description:
        'Les réunions de commission et les séances publiques où le texte a été '
        + 'examiné, dans l’ordre, avec ce que chacune a produit : prises de '
        + 'parole, avis sur amendements, votes.',
      params: {
        type: 'object',
        required: ['uid'],
        properties: { uid: { type: 'string' } },
      },
    },
    handler: async (request) => {
      const { uid } = z.object({ uid: z.string() }).parse(request.params);

      const cacheKey = `dossiers:${uid}:chronologie`;
      const cached = await fastify.redis.get(cacheKey);
      if (cached) return JSON.parse(cached);

      const dossier = await fastify.prisma.dossierLegislatif.findUnique({
        where: { uid },
        select: { id: true },
      });
      if (!dossier) throw new ApiError(404, 'Dossier législatif non trouvé');

      const data = await chronologieDuDossier(fastify.prisma, dossier.id);
      const result = { data };
      await fastify.redis.setex(cacheKey, 3600, JSON.stringify(result));
      return result;
    },
  });

  fastify.get('/:uid/scrutins', {
    schema: {
      tags: ['Dossiers'],
      summary: 'Scrutins d\'un dossier législatif',
      description: 'Retourne les scrutins paginés d\'un dossier',
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', minimum: 1, default: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          type: { type: 'string', enum: ['solennel', 'ordinaire', 'motion'], description: 'Mode de scrutin (comment on vote)' },
          nature: {
            type: 'string',
            enum: ['ensemble', 'article', 'amendement', 'credits', 'motion', 'declaration', 'autre'],
            description: 'Objet du vote (sur quoi on vote)',
          },
        },
      },
    },
    handler: async (request, _reply) => {
      const { uid } = z.object({ uid: z.string() }).parse(request.params);
      const { page, limit, type, nature } = scrutinsQuerySchema.parse(request.query);

      const cacheKey = `dossiers:${uid}:scrutins:${page}:${limit}:${type ?? 'all'}:${nature ?? 'all'}`;
      const cached = await fastify.redis.get(cacheKey);
      if (cached) return JSON.parse(cached);

      const dossier = await fastify.prisma.dossierLegislatif.findUnique({
        where: { uid },
        select: { id: true },
      });

      if (!dossier) {
        throw new ApiError(404, 'Dossier législatif non trouvé');
      }

      const skip = (page - 1) * limit;
      const whereClause: Record<string, unknown> = { dossierId: dossier.id };
      if (type) whereClause.typeVote = type;
      if (nature) whereClause.natureVote = nature;

      const [scrutins, total] = await Promise.all([
        fastify.prisma.scrutin.findMany({
          where: whereClause,
          orderBy: [{ date: 'desc' }, { numero: 'asc' }],
          skip,
          take: limit,
          select: {
            id: true,
            numero: true,
            chambre: true,
            session: true,
            date: true,
            titre: true,
            sort: true,
            typeVote: true,
            natureVote: true,
            nombrePour: true,
            nombreContre: true,
            nombreAbstention: true,
            nombreVotants: true,
          },
        }),
        fastify.prisma.scrutin.count({ where: whereClause }),
      ]);

      const totalPages = Math.ceil(total / limit);

      const result = {
        data: scrutins,
        meta: {
          total,
          page,
          limit,
          totalPages,
          hasNext: page < totalPages,
          hasPrev: page > 1,
        },
      };

      await fastify.redis.setex(cacheKey, CACHE_TTL_1H, JSON.stringify(result));
      return result;
    },
  });

  // ===========================================================================
  // GET /api/v1/dossiers/:uid/amendements - Amendements paginés du dossier
  // ===========================================================================
  fastify.get('/:uid/application', {
    schema: {
      tags: ['Dossiers', 'Application des lois'],
      summary: 'Mesures d’application de la loi issue d’un dossier',
      description:
        'Les mesures réglementaires qu’attend la loi issue du dossier, dans l’ordre de l’échéancier de Légifrance : ' +
        'article de la loi, base légale, objet, observation de la DILA, état (`etat` tel que déduit par LexImpact ; ' +
        '`statut` : appliquée, sans objet, en attente dans le délai de six mois ou en retard) et, une fois appliquée, ' +
        'le texte qui l’applique (titre et date lus dans l’index LEGI de la DILA, lien Légifrance) et sa date de ' +
        'parution. Le même pour le dossier de l’Assemblée et celui du Sénat. 404 si le dossier n’a pas de loi suivie. ' +
        DEFINITIONS_APPLICATION,
      params: {
        type: 'object',
        required: ['uid'],
        properties: { uid: { type: 'string' } },
      },
    },
    handler: async (request) => {
      const { uid } = z.object({ uid: z.string() }).parse(request.params);
      const dateCalcul = jourAParis(new Date());
      const cacheKey = `dossiers:${uid}:application:${dateCalcul}`;
      const cached = await fastify.redis.get(cacheKey);
      if (cached) return JSON.parse(cached);

      const dossier = await fastify.prisma.dossierLegislatif.findUnique({ where: { uid }, select: { id: true } });
      if (!dossier) throw new ApiError(404, 'Dossier législatif non trouvé');
      const result = await new ApplicationLoisService(fastify.prisma).mesuresDuDossier(dossier.id, dateCalcul);
      if (!result) throw new ApiError(404, 'Aucune loi suivie par le baromètre de l’application des lois pour ce dossier');

      await fastify.redis.setex(cacheKey, CACHE_TTL_1H, JSON.stringify(result));
      return result;
    },
  });

  fastify.get('/:uid/amendements', {
    schema: {
      tags: ['Dossiers'],
      summary: 'Amendements d\'un dossier législatif',
      description: 'Retourne les amendements paginés d\'un dossier',
    },
    handler: async (request, _reply) => {
      const { uid } = z.object({ uid: z.string() }).parse(request.params);
      const {
        page, limit, voted, groupe, sort: sortValue,
        racines, parentId, discussionCommune, discussionIdentique, chambre, amendement,
      } = amendementsQuerySchema.parse(request.query);

      const cacheKey = `dossiers:${uid}:amendements:${page}:${limit}:${voted ?? 'all'}:${groupe ?? 'all'}:${sortValue ?? 'all'}`
        + `:${racines ? 'racines' : 'tous'}:${parentId ?? '-'}:${discussionCommune ?? '-'}:${discussionIdentique ?? '-'}:${chambre ?? '-'}:${amendement ?? '-'}`;
      const cached = await fastify.redis.get(cacheKey);
      if (cached) {
        const liste = JSON.parse(cached);
        return { ...liste, data: await avecOrigine(fastify.prisma, liste.data) };
      }

      const dossier = await fastify.prisma.dossierLegislatif.findUnique({
        where: { uid },
        select: { id: true },
      });

      if (!dossier) {
        throw new ApiError(404, 'Dossier législatif non trouvé');
      }

      const where: Prisma.AmendementWhereInput = { dossierId: dossier.id };
      if (voted) {
        where.scrutins = { some: {} };
      }
      if (groupe) {
        // Le groupe de l'auteur au dépôt, comme la facette du détail : pas son
        // groupe d'aujourd'hui (cf. GROUPE_DE_L_AMENDEMENT).
        const duGroupe = await fastify.prisma.$queryRaw<Array<{ id: string }>>`
          SELECT a.id
          FROM amendements a
          JOIN parlementaires p ON a.parlementaire_id = p.id
          ${GROUPE_DE_L_AMENDEMENT}
          WHERE a.dossier_id = ${dossier.id} AND gp.slug = ${groupe}
        `;
        where.id = { in: duGroupe.map((r) => r.id) };
      }
      if (sortValue) {
        where.sort = sortValue;
      }
      if (racines) where.amendementParentId = null;
      if (parentId) where.amendementParentId = parentId;
      if (discussionCommune) where.idDiscussionCommune = discussionCommune;
      if (discussionIdentique) where.idDiscussionIdentique = discussionIdentique;
      if (chambre) where.chambre = chambre;
      if (amendement) where.uid = amendement;

      // Une discussion ou les sous-amendements d'un amendement se lisent dans
      // l'ordre d'appel en séance ; la liste du dossier, du plus récent au plus
      // ancien. `id` départage dans les deux cas.
      const ordreDAppel = !!(parentId || discussionCommune || discussionIdentique);
      const orderBy: Prisma.AmendementOrderByWithRelationInput[] = ordreDAppel
        ? [{ triAmendement: { sort: 'asc', nulls: 'last' } }, { numeroOrdre: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }]
        : [{ dateDepot: { sort: 'desc', nulls: 'last' } }, { numeroOrdre: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }];

      const skip = (page - 1) * limit;

      const [amendements, total] = await Promise.all([
        fastify.prisma.amendement.findMany({
          where,
          orderBy,
          skip,
          take: limit,
          select: {
            ...METADONNEES_AMENDEMENT_SELECT,
            id: true,
            uid: true,
            numero: true,
            auteurLibelle: true,
            articleVise: true,
            ...RENVOIS_SELECT,
            exposeSommaire: true,
            texteRef: true,
            sort: true,
            dateDepot: true,
            scrutins: {
              select: {
                id: true,
                numero: true,
                chambre: true,
                session: true,
                sort: true,
                date: true,
              },
            },
          },
        }),
        fastify.prisma.amendement.count({ where }),
      ]);

      const totalPages = Math.ceil(total / limit);

      const result = {
        data: await avecNombreDeSousAmendements(fastify.prisma, amendements.map(avecRenvois)),
        meta: {
          total,
          page,
          limit,
          totalPages,
          hasNext: page < totalPages,
          hasPrev: page > 1,
        },
      };

      await fastify.redis.setex(cacheKey, CACHE_TTL_1H, JSON.stringify(result));
      return { ...result, data: await avecOrigine(fastify.prisma, result.data) };
    },
  });
};
