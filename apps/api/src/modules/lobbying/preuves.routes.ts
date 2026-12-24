// =============================================================================
// Lobbying : d'où vient le texte d'un amendement
// =============================================================================
// Déclarées seulement si `LOBBYING_PREUVES` vaut 1 : voir `utils/origine-texte`.

import type { FastifyPluginAsync } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { ApiError } from '../../utils/errors';
import {
  CONCORDANCE_PUBLIEE,
  CONCORDANCE_SELECT,
  JUMEAU_PUBLIE,
  ORDRE_DES_SOURCES,
  SOURCE_PUBLIEE,
  SOURCE_SELECT,
  blocsDeConcordance,
  parRelation,
  versSource,
} from '../../utils/origine-texte';
import { ID_JSON, PAGE_JSON, lobbyisteParamsSchema, pageQuerySchema, pagination } from './requetes';

const CE_QUE_CELA_DIT =
  '`sources` : organisations que l\'auteur nomme lui-même dans l\'exposé, avec la phrase exacte. `relation` vaut `source` (« travaillé avec », « proposé par »), `soutenu` (« soutenu par ») ou `demande` (« répond à une demande de »). ' +
  'Une antenne locale est donnée sous le nom écrit dans la phrase, sans lien avec l\'organisation nationale. ' +
  'L\'absence de source ne veut pas dire que l\'amendement n\'en a pas : toutes les formulations ne sont pas reconnues.';
const CE_QUE_DIT_UN_PASSAGE =
  'Passages communs à un amendement et à une activité déclarée à la HATVP pour l\'exercice pendant lequel il a été déposé, relus un à un. ' +
  'Un texte commun ne dit pas qui l\'a écrit en premier, ni que l\'organisation a influencé l\'auteur. `retireeLe` : la HATVP ne publie plus cette déclaration.';

const AMENDEMENT = {
  id: true,
  uid: true,
  numero: true,
  chambre: true,
  auteurLibelle: true,
  articleVise: true,
  sort: true,
  dateDepot: true,
  dossier: { select: { uid: true, titre: true, titreCourt: true } },
} satisfies Prisma.AmendementSelect;

/** Citations d'une organisation : ses antennes locales n'en sont pas. */
const citationsDe = (lobbyisteId: string): Prisma.AmendementSourceWhereInput => ({
  retireLe: null,
  nomTelQuel: null,
  acteur: { ...SOURCE_PUBLIEE.acteur, lobbyisteId },
});

/** Pour les onglets de la fiche : nombre d'amendements, pas de déclarations. */
export async function comptesDesPreuves(prisma: Prisma.TransactionClient, lobbyisteId: string) {
  const [citations, concordants] = await Promise.all([
    prisma.amendementSource.count({ where: citationsDe(lobbyisteId) }),
    prisma.concordance.groupBy({ by: ['amendementId'], where: { ...CONCORDANCE_PUBLIEE, activite: { ...CONCORDANCE_PUBLIEE.activite, lobbyisteId } } }),
  ]);
  return { amendementsCitantsCount: citations, concordancesCount: concordants.length };
}

export const preuvesRoutes: FastifyPluginAsync = async (fastify) => {
  const organisationConnue = async (id: string) => {
    if (!(await fastify.prisma.lobbyiste.findUnique({ where: { id }, select: { id: true } }))) throw new ApiError(404, 'Lobbyiste non trouvé');
  };

  fastify.get('/amendements/:uid', {
    schema: {
      tags: ['Lobbying'],
      summary: 'D\'où vient le texte d\'un amendement',
      description:
        `${CE_QUE_CELA_DIT} \`jumeauxCitants\` : amendements de même texte, dans le même dossier, dont l'auteur cite une source. \`niveau\` vaut \`copie\` (même exposé), \`mesure\` (exposé réécrit) ` +
        `ou \`officiel\` (déclarés identiques et mis aux voix ensemble). Le fait porte sur le jumeau : il ne dit pas que la source est la même. \`concordances\` : ${CE_QUE_DIT_UN_PASSAGE}`,
      params: { type: 'object', required: ['uid'], properties: { uid: { type: 'string', maxLength: 120, description: '`uid` de l\'amendement' } } },
    },
    handler: async (request) => {
      const { uid } = z.object({ uid: z.string().min(1).max(120) }).parse(request.params);
      const amendement = await fastify.prisma.amendement.findUnique({
        where: { uid },
        select: {
          uid: true,
          auteurRef: true,
          exposeSommaire: true,
          dispositif: true,
          sourcesCitees: { where: SOURCE_PUBLIEE, select: SOURCE_SELECT, orderBy: ORDRE_DES_SOURCES },
          jumeauxCitants: {
            where: JUMEAU_PUBLIE,
            select: {
              niveau: true,
              citant: { select: { ...AMENDEMENT, auteurRef: true, sourcesCitees: { where: SOURCE_PUBLIEE, select: SOURCE_SELECT, orderBy: ORDRE_DES_SOURCES } } },
            },
            orderBy: [{ citant: { triAmendement: { sort: 'asc', nulls: 'last' } } }, { citant: { numeroOrdre: { sort: 'asc', nulls: 'last' } } }, { id: 'asc' }],
          },
          concordances: { where: CONCORDANCE_PUBLIEE, select: CONCORDANCE_SELECT },
        },
      });
      if (!amendement) throw new ApiError(404, 'Amendement non trouvé');
      return {
        data: {
          uid: amendement.uid,
          sources: amendement.sourcesCitees.map(versSource).sort(parRelation),
          jumeauxCitants: amendement.jumeauxCitants.map(({ niveau, citant: { auteurRef, sourcesCitees, ...citant } }) => ({
            ...citant,
            niveau,
            memeAuteur: auteurRef !== null && auteurRef === amendement.auteurRef,
            sources: sourcesCitees.map(versSource).sort(parRelation),
          })),
          concordances: blocsDeConcordance(amendement, amendement.concordances),
        },
      };
    },
  });

  fastify.get('/:id/amendements-citants', {
    schema: {
      tags: ['Lobbying'],
      summary: 'Amendements dont l\'auteur cite une organisation',
      description: `Du plus récent au plus ancien. L'auteur nomme l'organisation dans l'exposé : \`phrase\` est la phrase exacte, \`relation\` vaut \`source\`, \`soutenu\` ou \`demande\`. Ses antennes locales ne sont pas comptées.`,
      params: ID_JSON,
      querystring: { type: 'object', properties: PAGE_JSON },
    },
    handler: async (request) => {
      const { id } = lobbyisteParamsSchema.parse(request.params);
      const { page, limit } = pageQuerySchema.parse(request.query);
      await organisationConnue(id);
      const where = citationsDe(id);
      const [citations, total] = await Promise.all([
        fastify.prisma.amendementSource.findMany({
          where,
          select: { relation: true, phrase: true, amendement: { select: AMENDEMENT } },
          orderBy: [{ amendement: { dateDepot: { sort: 'desc', nulls: 'last' } } }, { amendementId: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        fastify.prisma.amendementSource.count({ where }),
      ]);
      return { data: citations, meta: pagination(total, page, limit) };
    },
  });

  fastify.get('/:id/concordances', {
    schema: {
      tags: ['Lobbying'],
      summary: 'Amendements qui partagent un passage avec les déclarations d\'une organisation',
      description: `Du plus récent au plus ancien, un amendement par ligne. ${CE_QUE_DIT_UN_PASSAGE}`,
      params: ID_JSON,
      querystring: { type: 'object', properties: PAGE_JSON },
    },
    handler: async (request) => {
      const { id } = lobbyisteParamsSchema.parse(request.params);
      const { page, limit } = pageQuerySchema.parse(request.query);
      await organisationConnue(id);
      const deLOrganisation: Prisma.ConcordanceWhereInput = { ...CONCORDANCE_PUBLIEE, activite: { ...CONCORDANCE_PUBLIEE.activite, lobbyisteId: id } };
      const where: Prisma.AmendementWhereInput = { concordances: { some: deLOrganisation } };
      const [amendements, total] = await Promise.all([
        fastify.prisma.amendement.findMany({
          where,
          select: { ...AMENDEMENT, exposeSommaire: true, dispositif: true, concordances: { where: deLOrganisation, select: CONCORDANCE_SELECT } },
          orderBy: [{ dateDepot: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        fastify.prisma.amendement.count({ where }),
      ]);
      return {
        data: amendements.map(({ exposeSommaire, dispositif, concordances, ...amendement }) => ({
          amendement,
          concordances: blocsDeConcordance({ exposeSommaire, dispositif }, concordances),
        })),
        meta: pagination(total, page, limit),
      };
    },
  });
};
