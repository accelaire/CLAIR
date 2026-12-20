// =============================================================================
// Module « À la une au Parlement » : routes publiques, lecture seule
// =============================================================================

import { FastifyPluginAsync } from 'fastify';
import { ALaUneService } from './a-la-une.service';

/**
 * L'ingestion recalcule la une toutes les deux heures. Cinq minutes de cache
 * suffisent à absorber le trafic de l'accueil sans retarder un passage.
 */
const CACHE_TTL = 300;
export const CLE_CACHE_A_LA_UNE = 'a-la-une:v1';

const article = {
  type: 'object',
  properties: {
    titre: { type: 'string' },
    media: { type: ['string', 'null'] },
    url: { type: 'string' },
    date: { type: 'string', format: 'date-time' },
  },
};

const sujet = {
  type: 'object',
  properties: {
    slug: { type: 'string' },
    piste: { type: 'string', enum: ['chaud', 'fond'] },
    epingle: { type: 'boolean', description: 'Mis à la une à la main' },
    intitule: { type: 'string', description: 'Intitulé du sujet ou du dossier de CLAIR' },
    titre: { type: ['string', 'null'], description: 'Titre rédigé par IA à partir des faits de la base, contrôlé avant publication' },
    chapo: { type: ['string', 'null'], description: 'Chapô rédigé par IA, contrôlé avant publication' },
    ia: {
      type: ['object', 'null'],
      properties: { modele: { type: 'string' }, genereLe: { type: 'string', format: 'date-time' } },
    },
    entreeUne: { type: ['string', 'null'], format: 'date-time' },
    sujets: { type: 'array', items: { type: 'object', properties: { slug: { type: 'string' }, titre: { type: 'string' } } } },
    dossiers: {
      type: 'array',
      items: {
        type: 'object',
        properties: { uid: { type: 'string' }, titre: { type: 'string' }, chambre: { type: 'string', enum: ['assemblee', 'senat'] } },
      },
    },
    dernierVote: {
      type: ['object', 'null'],
      description: 'Dernier vote sur l\'ensemble du texte (ou d\'une de ses parties) ou sur une motion de censure, dans les 30 derniers jours',
      properties: {
        numero: { type: 'integer' },
        chambre: { type: 'string' },
        session: { type: 'string' },
        date: { type: 'string', format: 'date-time' },
        titre: { type: 'string' },
        sort: { type: 'string' },
        pour: { type: 'integer' },
        contre: { type: 'integer' },
        abstention: { type: 'integer' },
        censure: { type: 'boolean', description: 'Motion de censure : seules les voix pour comptent' },
      },
    },
    prochaineSeance: {
      type: ['object', 'null'],
      description: 'Premier point de l\'ordre du jour de la séance publique rattaché au sujet, aujourd\'hui ou plus tard',
      properties: {
        date: { type: 'string', format: 'date-time' },
        libelle: { type: 'string' },
        chambre: { type: 'string', enum: ['assemblee', 'senat'] },
      },
    },
    presse: {
      type: 'object',
      description: 'Articles des trois derniers jours rattachés au sujet, sélectionnés par Google Actualités (liens seuls)',
      properties: { medias: { type: 'integer' }, articles: { type: 'array', items: article } },
    },
  },
};

export const aLaUneRoutes: FastifyPluginAsync = async (fastify) => {
  const service = new ALaUneService(fastify.prisma);

  // ===========================================================================
  // GET /api/v1/a-la-une
  // ===========================================================================
  fastify.get('/', {
    schema: {
      // Hors de la doc OpenAPI tant que l'accueil ne l'affiche pas : la route
      // sert d'abord l'aperçu du site. La PR de l'encart la publie, avec son
      // tag « À la une » (déclaré dans openapi.ts).
      hide: true,
      summary: 'Les sujets à la une au Parlement',
      description:
        'Les sujets dont on parle et ce que le Parlement en fait, recalculés plusieurs fois par jour. La sélection est ' +
        'automatique : un score calculé sur l\'agenda, les votes, les événements du Parlement et la presse de Google ' +
        'Actualités, sans IA. Le titre et le chapô sont rédigés par IA à partir des faits de la base ; les chiffres ' +
        '(vote, séance, presse) viennent de la base.',
      response: {
        200: {
          type: 'object',
          properties: {
            misAJour: { type: ['string', 'null'], format: 'date-time', description: 'Fin du dernier calcul' },
            presseDisponible: { type: 'boolean', description: 'Google Actualités a répondu au dernier calcul' },
            aChaud: { type: 'array', items: sujet },
            deFond: { ...sujet, type: ['object', 'null'] },
          },
        },
      },
    },
    handler: async () => {
      const cached = await fastify.redis.get(CLE_CACHE_A_LA_UNE);
      if (cached) return JSON.parse(cached);
      const result = await service.lire();
      await fastify.redis.setex(CLE_CACHE_A_LA_UNE, CACHE_TTL, JSON.stringify(result));
      return result;
    },
  });
};
