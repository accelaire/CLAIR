import { FastifyPluginAsync } from 'fastify';
import { AgendaService } from './agenda.service';
import {
  agendaQuerySchema,
  reunionDetailSchema,
  prochainesEcheancesQuerySchema,
  debatDeReunionSchema,
  debatDeReunionQuerySchema,
} from './agenda.schema';
import { ApiError } from '../../utils/errors';

export const agendaRoutes: FastifyPluginAsync = async (fastify) => {
  const service = new AgendaService(fastify.prisma, fastify.redis);

  fastify.get('/', {
    schema: {
      tags: ['Agenda'],
      summary: 'Calendrier parlementaire',
      description:
        'Réunions groupées par jour pour une période donnée, plus les événements '
        + 'institutionnels (élections, sessions, suspensions, échéances budgétaires) '
        + 'chevauchant cette période (`evenements`) et les actes du Gouvernement de la '
        + 'période (`gouvernement` : nomination et fin d’un gouvernement, dépôt d’un projet '
        + 'de loi, engagement de responsabilité, vote d’une motion de censure). Chaque '
        + 'réunion porte `membresGouvernement`, les membres du Gouvernement qui y sont '
        + 'entendus d’après l’ordre du jour (règle sur /methodologie#agenda), et '
        + '`nbScrutins` ; `scrutins=nombre` omet la liste de ses scrutins.',
      querystring: {
        type: 'object',
        required: ['dateFrom'],
        properties: {
          dateFrom: { type: 'string', format: 'date', description: 'Date de début (YYYY-MM-DD)' },
          dateTo: { type: 'string', format: 'date', description: 'Date de fin (YYYY-MM-DD, défaut: fin du mois)' },
          type: {
            type: 'string',
            enum: ['commission', 'seance', 'evenement', 'gouvernement', 'tous'],
            default: 'tous',
            description: '`gouvernement` : les actes du Gouvernement et les réunions où un de ses membres est entendu',
          },
          commissionId: { type: 'string', format: 'uuid' },
          chambre: { type: 'string', enum: ['assemblee', 'senat'] },
          page: { type: 'number', default: 1 },
          limit: { type: 'number', default: 50 },
          scrutins: {
            type: 'string',
            enum: ['complet', 'nombre'],
            default: 'complet',
            description: '`nombre` : seulement `nbScrutins` pour chaque réunion, sans la liste de ses scrutins',
          },
        },
      },
    },
    handler: async (request) => {
      const parsed = agendaQuerySchema.parse(request.query);
      return service.getAgenda(parsed);
    },
  });

  // Déclarée avant `/:uid` : le segment statique doit primer sur le paramètre.
  fastify.get('/evenements', {
    schema: {
      tags: ['Agenda'],
      summary: 'Prochaines échéances institutionnelles',
      description:
        'Élections, bornes de session, suspensions de travaux et échéances budgétaires '
        + 'à venir. Une période en cours reste listée tant qu’elle n’est pas terminée. '
        + 'Quand `datePrecise` est faux, la date n’est pas encore fixée par décret : '
        + 'n’afficher que le mois.',
      querystring: {
        type: 'object',
        properties: {
          limit: { type: 'number', default: 5 },
          importantOnly: { type: 'boolean', default: false, description: 'Uniquement les échéances majeures' },
        },
      },
    },
    handler: async (request) => {
      const parsed = prochainesEcheancesQuerySchema.parse(request.query);
      return service.getProchainesEcheances(parsed);
    },
  });

  fastify.get('/:uid', {
    schema: {
      tags: ['Agenda'],
      summary: "Détail d'une réunion",
      description: 'ODJ, participants avec présence, commission associée',
      params: {
        type: 'object',
        required: ['uid'],
        properties: { uid: { type: 'string' } },
      },
    },
    handler: async (request) => {
      const { uid } = reunionDetailSchema.parse(request.params);
      const reunion = await service.getReunionByUid(uid);
      if (!reunion) throw new ApiError(404, 'Réunion non trouvée');
      return { data: reunion };
    },
  });

  fastify.get('/:uid/debat', {
    schema: {
      tags: ['Agenda'],
      summary: 'Débat d’une réunion, page par page',
      description:
        'Prises de parole dans l’ordre du compte rendu, avec les votes que '
        + 'chacune a précédés. Vaut pour une réunion de commission comme pour '
        + 'une séance publique.',
      params: {
        type: 'object',
        required: ['uid'],
        properties: { uid: { type: 'string' } },
      },
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', minimum: 1, default: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
          parlementaire: {
            type: 'string',
            description:
              'Slug d’un parlementaire : ne rend que ses prises de parole, '
              + 'sans celles qu’il a faites depuis le fauteuil de la présidence.',
          },
        },
      },
    },
    handler: async (request) => {
      const { uid } = debatDeReunionSchema.parse(request.params);
      const query = debatDeReunionQuerySchema.parse(request.query);
      const debat = await service.getDebatDeReunion(uid, query);
      if (!debat) throw new ApiError(404, 'Réunion non trouvée');
      return debat;
    },
  });
};
