// =============================================================================
// Module Homepage - Endpoint agrégé pour la page d'accueil
// Évite les 6+ appels parallèles qui peuvent surcharger le serveur
// =============================================================================

import { FastifyPluginAsync } from 'fastify';
import { INTERNAL_SECURITY_SCHEME } from '../../openapi';
import { isStrictlyInternalRequest } from '../../utils/internal-auth';
import { INTERVENTIONS_DE_FOND } from '../../utils/interventions';
import { debutDuJourAParis } from '../../utils/jour-paris';
import { dernieresEtapes } from '../petitions/petitions.service';
import { ACTIVITE_AU_REGISTRE, AU_REGISTRE } from '../lobbying/registre';
import { PLUS_RECENTES } from '../lobbying/activites';

// Cache 27h — survit au sync (CRON 5h, durée max ~2h) + marge
// Le cache est renouvelé activement par l'ingestion après chaque sync
const CACHE_TTL = 97200;

// Cache plus court pour l'agenda (change quotidiennement)
const UPCOMING_CACHE_TTL = 900;

const dossierChambre = (legislature: number) => legislature === 0 ? 'senat' : 'assemblee';

interface HomepageStats {
  deputes: number;
  senateurs: number;
  /** Toutes législatures/sessions confondues (mandats clos inclus) — met en avant
   *  la profondeur d'archive derrière le compte des seuls élus en exercice. */
  deputesTotal: number;
  senateursTotal: number;
  scrutins: number;
  dossiers: number;
  lobbyistes: number;
  actionsLobby: number;
  interventions: number;
  amendements: number;
  /** Pétitions des deux chambres, closes comprises. */
  petitions: number;
  /** Gouvernements depuis 1959, celui en fonction compris. */
  gouvernements: number;
}

/** Pétitions montrées sur l'accueil : celles dont le parcours a bougé en dernier. */
const PETITIONS_ACCUEIL = 3;

export const homepageRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * Le bloc « à venir » de l'accueil, sous sa propre clé de 15 min.
   *
   * Il était rangé dans `homepage:data` (27 h) : le planning restait celui du
   * préchauffage d'après le batch de nuit, sans les réunions ajoutées dans la
   * journée et avec celles finies le matin. Il est relu à chaque réponse.
   */
  async function chargerAVenir(): Promise<{ events: unknown[]; evenements: unknown[]; echeances: unknown[] }> {
    const upcomingCacheKey = 'homepage:upcoming';
    const cachedUpcoming = await fastify.redis.get(upcomingCacheKey);
    if (cachedUpcoming) return JSON.parse(cachedUpcoming);

    const now = new Date();
    const TARGET_DAYS = 7;
    // Les réunions commencées restent tant qu'elles peuvent être en cours :
    // c'est là que le site leur pose « En direct ». Sans heure de fin, une
    // commission est réputée durer 4 h ; une séance reste toute la journée, car
    // le Sénat n'annonce jamais la fin et sa séance de 10 h 30 court souvent
    // jusqu'au soir. Le site écarte celle qui n'est plus en direct.
    // Les séances : depuis minuit, ou depuis six heures si c'est plus tôt. Une
    // séance de 21 h 30 est souvent encore en direct à 0 h 30 ; à 8 h, celle
    // d'hier soir n'est plus « à venir ».
    const minuit = debutDuJourAParis(now).getTime();
    const ilYA = (heures: number) => new Date(now.getTime() - heures * 3_600_000);
    const debutSeances = new Date(Math.min(minuit, now.getTime() - 6 * 3_600_000));
    const allEvents = await fastify.prisma.reunion.findMany({
      where: {
        etat: 'confirme',
        type: { in: ['seance', 'commission'] },
        OR: [
          { dateDebut: { gte: now } },
          { dateDebut: { lt: now }, dateFin: { gte: now } },
          { dateDebut: { gte: ilYA(4), lt: now }, dateFin: null },
          { type: 'seance', dateDebut: { gte: debutSeances, lt: now }, dateFin: null },
        ],
      },
      orderBy: { dateDebut: 'asc' },
      take: 200,
      select: {
        id: true, uid: true, type: true, dateDebut: true, dateFin: true,
        lieu: true, odjResume: true, etat: true, captationVideo: true,
        compteRenduRef: true, urlVideo: true,
        commission: {
          select: { slug: true, nom: true, nomCourt: true, chambre: true, organeRef: true, type: true },
        },
      },
    });
    const seenDays = new Set<string>();
    const events: typeof allEvents = [];
    for (const ev of allEvents) {
      const day = ev.dateDebut.toISOString().split('T')[0]!;
      seenDays.add(day);
      if (seenDays.size > TARGET_DAYS) break;
      events.push(ev);
    }
    // Repères institutionnels. Deux listes, parce qu'elles répondent à deux
    // questions différentes : `evenements` sert à annoter les jours affichés
    // dans le planning, `echeances` à montrer les rendez-vous majeurs qui
    // tombent bien au-delà de la fenêtre de 7 jours (les sénatoriales sont à
    // six semaines et n'apparaîtraient jamais autrement).
    const evenementSelect = {
      id: true, slug: true, type: true, titre: true, description: true,
      dateDebut: true, dateFin: true, datePrecise: true, chambre: true,
      sources: true, important: true,
    } as const;

    const finFenetre = events.length > 0
      ? events[events.length - 1]!.dateDebut
      : new Date(now.getTime() + TARGET_DAYS * 86_400_000);
    const debutJour = new Date(Date.UTC(
      now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(),
    ));

    const [evenements, echeances] = await Promise.all([
      fastify.prisma.evenementInstitutionnel.findMany({
        where: {
          OR: [
            { dateFin: null, dateDebut: { gte: debutJour, lte: finFenetre } },
            { dateFin: { not: null, gte: debutJour }, dateDebut: { lte: finFenetre } },
          ],
        },
        orderBy: [{ dateDebut: 'asc' }, { titre: 'asc' }],
        select: evenementSelect,
      }),
      fastify.prisma.evenementInstitutionnel.findMany({
        where: {
          important: true,
          OR: [
            { dateFin: null, dateDebut: { gte: debutJour } },
            { dateFin: { gte: debutJour } },
          ],
        },
        orderBy: [{ dateDebut: 'asc' }, { titre: 'asc' }],
        take: 3,
        select: evenementSelect,
      }),
    ]);

    const upcoming = { events, evenements, echeances };
    await fastify.redis.setex(upcomingCacheKey, UPCOMING_CACHE_TTL, JSON.stringify(upcoming));
    return upcoming;
  }

  // ===========================================================================
  // GET /api/v1/homepage - Données agrégées pour la page d'accueil
  // ===========================================================================
  fastify.get('/', {
    schema: {
      tags: ['Homepage'],
      summary: 'Données agrégées pour la page d\'accueil',
      description: 'Retourne toutes les stats et scrutins récents en un seul appel',
    },
    handler: async (_request, _reply) => {
      const cacheKey = 'homepage:data';

      // Vérifier le cache
      const cached = await fastify.redis.get(cacheKey);
      if (cached) {
        return { ...JSON.parse(cached), upcoming: await chargerAVenir() };
      }

      // Batch 1 — counts parallèles (requêtes légères, ~2ms chacune)
      const [
        deputesCount,
        senateursCount,
        deputesTotalCount,
        senateursTotalCount,
        scrutinsCount,
        lobbyistesCount,
        actionsCount,
        interventionsCount,
        amendementsCount,
        dossiersCount,
        petitionsCount,
        gouvernementsCount,
      ] = await Promise.all([
        fastify.prisma.parlementaire.count({ where: { chambre: 'assemblee', actif: true } }),
        fastify.prisma.parlementaire.count({ where: { chambre: 'senat', actif: true } }),
        // Sans filtre `actif` : inclut les mandats clos (profondeur d'archive).
        fastify.prisma.parlementaire.count({ where: { chambre: 'assemblee' } }),
        fastify.prisma.parlementaire.count({ where: { chambre: 'senat' } }),
        fastify.prisma.scrutin.count(),
        fastify.prisma.lobbyiste.count({ where: AU_REGISTRE }),
        fastify.prisma.activiteLobby.count({ where: ACTIVITE_AU_REGISTRE }),
        fastify.prisma.intervention.count({ where: INTERVENTIONS_DE_FOND }),
        fastify.prisma.amendement.count(),
        fastify.prisma.dossierLegislatif.count({ where: { scrutins: { some: {} } } }),
        fastify.prisma.petition.count(),
        fastify.prisma.gouvernement.count(),
      ]);

      // Batch 2 — requêtes avec joins/filtres
      const twoMonthsAgo = new Date();
      twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2);

      const dossierSelect = {
        id: true,
        uid: true,
        titre: true,
        titreCourt: true,
        legislature: true,
        etat: true,
        procedureLibelle: true,
        _count: { select: { scrutins: true, amendements: true } },
        scrutins: {
          orderBy: { date: 'desc' as const },
          take: 1,
          select: { date: true },
        },
      };

      const [lastSync, recentScrutins, recentActions, bigDossiers, petitionsAuParlement] = await Promise.all([
        fastify.prisma.syncLog.findFirst({
          where: { statut: 'completed' },
          orderBy: { completedAt: 'desc' },
          select: { completedAt: true },
        }),
        fastify.prisma.scrutin.findMany({
          where: { importance: { gte: 3 } },
          select: {
            id: true, numero: true, chambre: true, session: true,
            date: true, titre: true, sort: true,
            nombrePour: true, nombreContre: true, importance: true,
          },
          orderBy: [{ date: 'desc' }, { numero: 'desc' }],
          take: 6,
        }),
        fastify.prisma.activiteLobby.findMany({
          where: ACTIVITE_AU_REGISTRE,
          select: {
            id: true, objet: true, ciblesTypes: true, datePublication: true,
            exercice: { select: { dateDebut: true, dateFin: true } },
            lobbyiste: {
              select: { id: true, nom: true, type: true, secteur: true, siteWeb: true },
            },
          },
          orderBy: PLUS_RECENTES,
          take: 6,
        }),
        fastify.prisma.dossierLegislatif.findMany({
          where: { scrutins: { some: { date: { gte: twoMonthsAgo } } } },
          select: dossierSelect,
          orderBy: { scrutins: { _count: 'desc' } },
          take: 2,
        }),
        // Même sélection que le bandeau de la liste (cf. `dernieresEtapes`).
        dernieresEtapes(fastify.prisma, PETITIONS_ACCUEIL),
      ]);

      // Batch 3 — dossiers récents par date de dernier scrutin (pas par volume)
      const threeMonthsAgo = new Date();
      threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
      const bigIds = bigDossiers.map(d => d.id);

      const recentlyVotedDossiers = await fastify.prisma.dossierLegislatif.findMany({
        where: {
          id: { notIn: bigIds },
          scrutins: { some: { date: { gte: threeMonthsAgo } } },
        },
        select: dossierSelect,
        // Prend un pool large pour trier par date côté JS
        take: 30,
      });

      // Sort by latest scrutin date desc (fraîcheur prime)
      recentlyVotedDossiers.sort((a, b) => {
        const da = a.scrutins[0]?.date;
        const db = b.scrutins[0]?.date;
        if (!da && !db) return 0;
        if (!da) return 1;
        if (!db) return -1;
        return db.getTime() - da.getTime();
      });

      const fillCount = 8 - bigDossiers.length;
      const trendingDossiers = [...bigDossiers, ...recentlyVotedDossiers.slice(0, fillCount)];


      // Fetch vote stats (adopté/rejeté) per dossier
      const dossierIds = trendingDossiers.map(d => d.id);
      const voteStats = await fastify.prisma.scrutin.groupBy({
        by: ['dossierId', 'sort'],
        where: { dossierId: { in: dossierIds } },
        _count: true,
      });

      const statsMap = new Map<string, { adopte: number; rejete: number }>();
      for (const row of voteStats) {
        if (!row.dossierId) continue;
        const entry = statsMap.get(row.dossierId) || { adopte: 0, rejete: 0 };
        if (row.sort === 'adopte') entry.adopte = row._count;
        else if (row.sort === 'rejete') entry.rejete = row._count;
        statsMap.set(row.dossierId, entry);
      }

      const stats: HomepageStats = {
        deputes: deputesCount,
        senateurs: senateursCount,
        deputesTotal: deputesTotalCount,
        senateursTotal: senateursTotalCount,
        scrutins: scrutinsCount,
        dossiers: dossiersCount,
        lobbyistes: lobbyistesCount,
        actionsLobby: actionsCount,
        interventions: interventionsCount,
        amendements: amendementsCount,
        petitions: petitionsCount,
        gouvernements: gouvernementsCount,
      };

      const result = {
        stats,
        petitionsAuParlement,
        recentScrutins,
        recentActions: recentActions.map((a) => ({
          id: a.id,
          description: a.objet,
          cible: a.ciblesTypes[0] ?? null,
          dateDebut: a.datePublication,
          exerciceDebut: a.exercice.dateDebut,
          exerciceFin: a.exercice.dateFin,
          lobbyiste: a.lobbyiste,
        })),
        trendingDossiers: trendingDossiers.map((d) => {
          const vs = statsMap.get(d.id) || { adopte: 0, rejete: 0 };
          return {
            id: d.id,
            uid: d.uid,
            titre: d.titre,
            titreCourt: d.titreCourt,
            chambre: dossierChambre(d.legislature),
            etat: d.etat,
            procedureLibelle: d.procedureLibelle,
            scrutinsCount: d._count.scrutins,
            amendementsCount: d._count.amendements,
            lastScrutinDate: d.scrutins[0]?.date || null,
            voteStats: vs,
          };
        }),
        lastUpdate: lastSync?.completedAt || null,
      };

      // Mettre en cache (27h), sans le bloc « à venir » qui vit sous sa clé.
      await fastify.redis.setex(cacheKey, CACHE_TTL, JSON.stringify(result));

      return { ...result, upcoming: await chargerAVenir() };
    },
  });

  // ===========================================================================
  // POST /api/v1/homepage/warm - Invalide et recharge le cache
  // Appelé par l'ingestion après chaque smart-sync
  // ===========================================================================
  fastify.post('/warm', {
    schema: {
      tags: ['Homepage'],
      summary: 'Invalider et recharger le cache homepage',
      description:
        'Appelé par le service d\'ingestion après la synchronisation quotidienne. Réservé au trafic ' +
        'interne de CLAIR : exige le secret interne, sans IP de visiteur relayée (`x-clair-client-ip`). ' +
        'Toute autre requête reçoit un 403.',
      security: [{ [INTERNAL_SECURITY_SCHEME]: [] }],
      response: {
        200: {
          description: 'Cache invalidé',
          type: 'object',
          properties: { ok: { type: 'boolean' }, message: { type: 'string' } },
        },
        403: {
          description: 'Requête non interne',
          type: 'object',
          properties: { error: { type: 'string' } },
        },
      },
    },
    handler: async (request, reply) => {
      // Réservé au trafic service-à-service : le secret interne SEUL ne protège
      // rien ici. Le proxy du frontend le pose sur tout ce qu'il relaie, donc
      // s'en contenter rendait cet endpoint appelable par n'importe quel
      // visiteur — un `fetch` en boucle vidait `homepage:data` et forçait la
      // réagrégation que le TTL de 27 h existe justement pour éviter.
      // `isStrictlyInternalRequest` exige en plus l'absence de `x-clair-client-ip`,
      // que le scheduler d'ingestion ne pose pas (services/ingestion/src/cli.ts).
      if (!isStrictlyInternalRequest(request)) {
        fastify.log.warn(
          { ip: request.ip, ua: request.headers['user-agent'] || 'none' },
          'Cache warm 403',
        );
        return reply.status(403).send({ error: 'Forbidden' });
      }

      // Supprimer les caches existants — le rebuild sera fait par le scheduler via GET
      await fastify.redis.del('homepage:data');
      await fastify.redis.del('homepage:upcoming');

      return { ok: true, message: 'Cache invalidated' };
    },
  });
};
