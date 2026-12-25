// =============================================================================
// Lobbying : la page d'accueil et les deux listes qu'elle ouvre
// =============================================================================
// Déclarées seulement si `LOBBYING_PREUVES` vaut 1 : voir `utils/origine-texte`.

import type { FastifyPluginAsync } from 'fastify';
import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { ApiError } from '../../utils/errors';
import { CONCORDANCE_PUBLIEE, ORDRE_DES_SOURCES, SOURCE_PUBLIEE, SOURCE_SELECT, parRelation, versSource } from '../../utils/origine-texte';
import { GROUPE_AU_DEPOT, detailler, misEnAvant, passagesPublies } from './passages';
import { PAGE_JSON, pageQuerySchema, pagination } from './requetes';
import { ADOPTE, groupesQuiCitent, lesPlusCitees } from './textes';

const PASSAGES_EN_AVANT = 6;
const CITATIONS_EN_AVANT = 4;
const DOSSIERS_EN_AVANT = 6;
const ORGANISATIONS_EN_AVANT = 10;
/** Assez d'amendements récents pour y trouver des groupes et des organisations différents. */
const CITATIONS_LUES = 400;

const REGLE_DES_PASSAGES =
  'Un passage par activité déclarée, avec les amendements qui le contiennent en entier. Déclaré par plusieurs organisations pour les mêmes amendements, il n\'est donné qu\'une fois et `aussi` les nomme. ' +
  'Un texte commun ne dit pas qui l\'a écrit en premier, ni que l\'organisation a influencé l\'auteur.';

/** Nombres affichés avec la page. */
export async function comptesDuLobbying(prisma: PrismaClient) {
  const [citants, organisations, concordants] = await Promise.all([
    prisma.amendement.count({ where: { sourcesCitees: { some: SOURCE_PUBLIEE } } }),
    prisma.acteurCite.count({ where: { retireLe: null, sources: { some: { retireLe: null, nomTelQuel: null } } } }),
    prisma.amendement.count({ where: { concordances: { some: CONCORDANCE_PUBLIEE } } }),
  ]);
  return { amendementsCitants: citants, organisationsCitees: organisations, amendementsConcordants: concordants };
}

interface CitationSql {
  uid: string; numero: string; chambre: string; sort: string | null; date_depot: Date | null; auteur_libelle: string | null; groupe: string | null;
  relation: string; phrase: string; acteur_id: string; acteur: string; lobbyiste_id: string | null;
  d_uid: string; d_titre: string | null; d_titre_court: string | null;
}

/** Les derniers amendements adoptés dont l'auteur cite sa source, un par groupe, par organisation et par dossier. */
async function dernieresCitations(prisma: PrismaClient) {
  const lignes = await prisma.$queryRaw<CitationSql[]>`
    SELECT a.uid, a.numero, a.chambre, a.sort, a.date_depot, a.auteur_libelle, gd.nom AS groupe,
           s.relation, s.phrase, ac.id AS acteur_id, ac.nom AS acteur, ac.lobbyiste_id, d.uid AS d_uid, d.titre AS d_titre, d.titre_court AS d_titre_court
    FROM (
      SELECT a.* FROM amendements a
      WHERE a.sort ILIKE '%adopt%' AND a.date_depot IS NOT NULL AND a.id IN (SELECT amendement_id FROM amendements_sources WHERE retire_le IS NULL AND relation = 'source' AND nom_tel_quel IS NULL)
      ORDER BY a.date_depot DESC, a.id LIMIT ${CITATIONS_LUES}
    ) a
    JOIN amendements_sources s ON s.amendement_id = a.id AND s.retire_le IS NULL AND s.relation = 'source' AND s.nom_tel_quel IS NULL
    JOIN acteurs_cites ac ON ac.id = s.acteur_id AND ac.retire_le IS NULL
    JOIN dossiers_legislatifs d ON d.id = a.dossier_id
    ${GROUPE_AU_DEPOT}
    ORDER BY a.date_depot DESC, a.id, ac.nom`;
  const vus = new Set<string>();
  return lignes
    .filter((l) => {
      const cles = [`a:${l.uid}`, `g:${l.groupe}`, `o:${l.acteur_id}`, `d:${l.d_uid}`];
      if (!l.groupe || cles.some((c) => vus.has(c))) return false;
      cles.forEach((c) => vus.add(c));
      return true;
    })
    .slice(0, CITATIONS_EN_AVANT)
    .map((l) => ({
      uid: l.uid, numero: l.numero, chambre: l.chambre, sort: l.sort, dateDepot: l.date_depot, auteurLibelle: l.auteur_libelle, groupe: l.groupe,
      dossier: { uid: l.d_uid, titre: l.d_titre, titreCourt: l.d_titre_court },
      relation: l.relation, phrase: l.phrase,
      acteur: { slug: l.acteur_id, nom: l.acteur, lobbyisteId: l.lobbyiste_id, antenneLocale: false },
    }));
}

/** Les dossiers où le plus d'amendements citent une source. */
const dossiersCitants = (prisma: PrismaClient) =>
  prisma.$queryRaw<Array<{ uid: string; titre: string | null; titreCourt: string | null; chambre: string; amendements: number; organisations: number }>>`
    SELECT d.uid, d.titre, d.titre_court AS "titreCourt", MIN(a.chambre) AS chambre, COUNT(DISTINCT a.id)::int AS amendements, COUNT(DISTINCT s.acteur_id)::int AS organisations
    FROM amendements_sources s
    JOIN acteurs_cites ac ON ac.id = s.acteur_id AND ac.retire_le IS NULL
    JOIN amendements a ON a.id = s.amendement_id
    JOIN dossiers_legislatifs d ON d.id = a.dossier_id
    WHERE s.retire_le IS NULL
    GROUP BY d.id ORDER BY amendements DESC, d.uid LIMIT ${DOSSIERS_EN_AVANT}`;

const texteQuerySchema = pageQuerySchema.extend({ dossier: z.string().min(1).max(120).optional(), sujet: z.string().min(1).max(200).optional() });
const citationsQuerySchema = texteQuerySchema.extend({ adoptes: z.enum(['true', 'false']).default('false'), acteur: z.string().min(1).max(200).optional() });
const TEXTE_JSON = {
  dossier: { type: 'string', maxLength: 120, description: '`uid` d\'un dossier législatif' },
  sujet: { type: 'string', maxLength: 200, description: '`slug` d\'un sujet : tous ses dossiers' },
};

/** Les dossiers demandés, et de quoi nommer le texte en tête de liste. `null` : tous. */
async function texteDemande(prisma: PrismaClient, { dossier, sujet }: { dossier?: string; sujet?: string }) {
  if (sujet) {
    const s = await prisma.sujet.findUnique({ where: { slug: sujet }, select: { slug: true, label: true, dossiers: { select: { id: true } } } });
    return { ids: s?.dossiers.map((d) => d.id) ?? [], texte: s && { sujet: { slug: s.slug, label: s.label } } };
  }
  if (dossier) {
    const d = await prisma.dossierLegislatif.findUnique({ where: { uid: dossier }, select: { id: true, uid: true, titre: true, titreCourt: true } });
    return { ids: d ? [d.id] : [], texte: d && { dossier: { uid: d.uid, titre: d.titre, titreCourt: d.titreCourt } } };
  }
  return { ids: null, texte: null };
}

export const accueilRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/accueil', {
    schema: {
      tags: ['Lobbying'],
      summary: 'Ce que montre la page Lobbying',
      description:
        `\`passages\` : ceux qu'on lit dans les amendements du plus grand nombre de groupes politiques, un par organisation et par domaine déclaré. ${REGLE_DES_PASSAGES} ` +
        '`citations` : derniers amendements adoptés dont l\'auteur nomme sa source, un par groupe, par organisation et par dossier. `dossiers` : ceux où le plus d\'amendements citent une source. `organisations` : celles que le plus d\'amendements citent, inscrites au répertoire ou non, et les groupes des auteurs.',
    },
    handler: async () => {
      const passages = await detailler(fastify.prisma, misEnAvant(await passagesPublies(fastify.prisma), PASSAGES_EN_AVANT));
      const [citations, dossiers, organisations] = await Promise.all([
        dernieresCitations(fastify.prisma),
        dossiersCitants(fastify.prisma),
        lesPlusCitees(fastify.prisma, ORGANISATIONS_EN_AVANT),
      ]);
      return { data: { passages, citations, dossiers, organisations } };
    },
  });

  fastify.get('/passages', {
    schema: {
      tags: ['Lobbying'],
      summary: 'Passages communs aux déclarations HATVP et aux amendements',
      description: `Du plus partagé au moins partagé : nombre de groupes politiques, puis d'amendements. ${REGLE_DES_PASSAGES}`,
      querystring: { type: 'object', properties: { ...PAGE_JSON, ...TEXTE_JSON } },
    },
    handler: async (request) => {
      const { page, limit, dossier, sujet } = texteQuerySchema.parse(request.query);
      const { ids, texte } = await texteDemande(fastify.prisma, { dossier, sujet });
      const tous = await passagesPublies(fastify.prisma, ids ?? undefined);
      return { data: await detailler(fastify.prisma, tous.slice((page - 1) * limit, page * limit)), meta: { ...pagination(tous.length, page, limit), texte } };
    },
  });

  fastify.get('/acteurs/:slug', {
    schema: {
      tags: ['Lobbying'],
      summary: 'Organisation citée par des auteurs d\'amendements',
      description:
        'Inscrite au répertoire de la HATVP ou non. `lobbyisteId` : sa fiche, si CLAIR l\'y a trouvée. Nul, il ne dit pas que l\'organisation devrait s\'inscrire : la loi en dispense certaines, et `repertoireLuLe` est la date du répertoire lu. ' +
        'Ses amendements se lisent par `/lobbying/citations?acteur={slug}`.',
      params: { type: 'object', required: ['slug'], properties: { slug: { type: 'string', maxLength: 200 } } },
    },
    handler: async (request) => {
      const { slug } = z.object({ slug: z.string().min(1).max(200) }).parse(request.params);
      const [acteur, amendements, groupes, repertoire] = await Promise.all([
        fastify.prisma.acteurCite.findFirst({ where: { id: slug, retireLe: null }, select: { id: true, nom: true, lobbyisteId: true } }),
        fastify.prisma.amendementSource.count({ where: { ...SOURCE_PUBLIEE, acteurId: slug, nomTelQuel: null } }),
        groupesQuiCitent(fastify.prisma, slug),
        fastify.prisma.sourceState.findUnique({ where: { source_dataType: { source: 'hatvp', dataType: 'lobbyistes' } }, select: { lastCheckAt: true } }),
      ]);
      if (!acteur || amendements === 0) throw new ApiError(404, 'Organisation non trouvée');
      return { data: { slug: acteur.id, nom: acteur.nom, lobbyisteId: acteur.lobbyisteId, amendementsCount: amendements, groupes, repertoireLuLe: repertoire?.lastCheckAt ?? null } };
    },
  });

  fastify.get('/citations', {
    schema: {
      tags: ['Lobbying'],
      summary: 'Amendements dont l\'auteur cite une source',
      description:
        'Du plus récent au plus ancien. `sources` : organisations que l\'auteur nomme dans l\'exposé, avec la phrase exacte. L\'absence d\'un amendement ne veut pas dire qu\'il n\'a pas de source : toutes les formulations ne sont pas reconnues.',
      querystring: { type: 'object', properties: { ...PAGE_JSON, ...TEXTE_JSON, adoptes: { type: 'string', enum: ['true', 'false'], default: 'false', description: 'Les seuls amendements adoptés' }, acteur: { type: 'string', maxLength: 200, description: '`slug` d\'une organisation citée. Ses antennes locales ne sont pas comptées' } } },
    },
    handler: async (request) => {
      const { page, limit, dossier, sujet, adoptes, acteur } = citationsQuerySchema.parse(request.query);
      const { ids, texte } = await texteDemande(fastify.prisma, { dossier, sujet });
      const where: Prisma.AmendementWhereInput = { sourcesCitees: { some: { ...SOURCE_PUBLIEE, ...(acteur && { acteurId: acteur, nomTelQuel: null }) } }, ...(ids && { dossierId: { in: ids } }), ...(adoptes === 'true' && { sort: ADOPTE }) };
      const [amendements, total] = await Promise.all([
        fastify.prisma.amendement.findMany({
          where,
          select: {
            id: true, uid: true, numero: true, chambre: true, auteurLibelle: true, articleVise: true, sort: true, dateDepot: true,
            dossier: { select: { uid: true, titre: true, titreCourt: true } },
            sourcesCitees: { where: SOURCE_PUBLIEE, select: SOURCE_SELECT, orderBy: ORDRE_DES_SOURCES },
          },
          orderBy: [{ dateDepot: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        fastify.prisma.amendement.count({ where }),
      ]);
      return {
        data: amendements.map(({ sourcesCitees, ...amendement }) => ({ amendement, sources: sourcesCitees.map(versSource).sort(parRelation) })),
        meta: { ...pagination(total, page, limit), texte },
      };
    },
  });
};
