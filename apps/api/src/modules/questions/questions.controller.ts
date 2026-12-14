// =============================================================================
// Module Questions - Routes
// Routes: /api/v1/questions
// =============================================================================

import { FastifyPluginAsync } from 'fastify';
import { ApiError } from '../../utils/errors';
import { questionParamsSchema, questionsRecuesQuerySchema } from './questions.schema';
import { NATURES_QUESTION, STATUTS_QUESTION } from './questions-stats';
import { QuestionsService } from './questions.service';

export const questionsRoutes: FastifyPluginAsync = async (fastify) => {
  const service = new QuestionsService(fastify.prisma, fastify.redis);

  fastify.get('/', {
    schema: {
      tags: ['Questions'],
      summary: 'Questions reçues par un membre du Gouvernement, un gouvernement ou un poste ministériel',
      description:
        'Les questions écrites, orales sans débat et au Gouvernement reçues par un membre du Gouvernement (`membre`, ' +
        'son slug, tous ses postes), par un gouvernement (`gouvernement`, son slug, tous ses postes) ou par un poste ' +
        '(`poste`, son uid PM…), de la plus récente à la plus ancienne : celles que comptent ses statistiques ' +
        '(`/gouvernements/membres/:slug/questions`, `/gouvernements/:slug/questions`). Une question compte pour le ' +
        'poste qui y a répondu ; en attente, pour celui de son dernier attributaire ; close sans réponse, pour celui en ' +
        'fonction à sa clôture. `horsDelai=true` : en attente depuis plus de deux mois au jour `dateCalcul`. Chaque ' +
        'ligne donne son auteur ; ni le texte ni la réponse : `/questions/:uid` les donne. `parNature` compte toutes ' +
        'les questions reçues, sans les filtres.',
      querystring: {
        type: 'object',
        properties: {
          membre: { type: 'string', description: 'Slug du membre (`/gouvernements/membres/:slug`)' },
          gouvernement: { type: 'string', description: 'Slug du gouvernement (`/gouvernements/:slug`)' },
          domaine: {
            type: 'string',
            maxLength: 64,
            description: 'Avec `gouvernement` : les postes d’un domaine (`domaines[].cle` de `/gouvernements/:slug/questions`)',
          },
          poste: { type: 'string', description: 'Uid du poste ministériel (PM…)' },
          page: { type: 'integer', minimum: 1, default: 1 },
          limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
          nature: { type: 'string', enum: [...NATURES_QUESTION] },
          statut: { type: 'string', enum: [...STATUTS_QUESTION] },
          horsDelai: { type: 'string', enum: ['true', 'false'], description: 'En attente depuis plus de deux mois' },
          chambre: { type: 'string', enum: ['assemblee', 'senat'] },
        },
      },
    },
    handler: async (request) => {
      // safeParse et un 400 explicite : une ZodError levée ici n'atteint pas le
      // gestionnaire d'erreurs (posé après l'enregistrement des routes) et
      // sortait en 500.
      const lu = questionsRecuesQuerySchema.safeParse(request.query);
      if (!lu.success) throw new ApiError(400, lu.error.issues.map((i) => i.message).join(' ; '));
      const questions = await service.recues(lu.data);
      if (!questions) throw new ApiError(404, 'Membre du Gouvernement, gouvernement ou poste non trouvé');
      return questions;
    },
  });

  fastify.get('/:uid', {
    schema: {
      tags: ['Questions'],
      summary: 'Une question au Gouvernement et sa réponse',
      description:
        'Une question écrite, orale sans débat ou au Gouvernement, de l’Assemblée nationale (14e législature et ' +
        'suivantes ; en 14e, sans texte, à lire sur le site de l’Assemblée par `urlSource`) ou du Sénat (depuis 1978 ; ' +
        'avant le 21 juin 2017, sans texte, à lire sur senat.fr par `urlSource`) : ' +
        'texte, réponse publiée au Journal officiel, délai de ' +
        'réponse en jours (dates de JO), `dansLesDelais` (réponse au plus tard deux mois après la question), ' +
        'attributions successives aux ministères, poste ministériel qui a répondu (`poste` ; pour une question en ' +
        'attente, celui du dernier attributaire à ce jour ; `liaison` dit comment il a été trouvé, `theme_date` quand ' +
        'le ministre est déduit du thème de la réponse et de la date, au Sénat avant le 17 juin 2002), signalement et ' +
        'renouvellements (Assemblée), rappels et transformation en question orale (Sénat). Pour une question au ' +
        'Gouvernement de l’Assemblée, `texte` est null : la source publie l’échange en séance dans la réponse, et ' +
        '`seance` donne la séance (`reunionUid`, à lire sous /agenda/:uid) et son compte rendu (`uid`). Textes en clair, sans HTML.',
      params: {
        type: 'object',
        required: ['uid'],
        properties: { uid: { type: 'string', minLength: 1, maxLength: 64, description: 'QANR5L17QE4224 (Assemblée), SEQ250303984 (Sénat)' } },
      },
    },
    handler: async (request) => {
      const { uid } = questionParamsSchema.parse(request.params);
      const question = await service.parUid(uid);
      if (!question) throw new ApiError(404, 'Question non trouvée');
      return question;
    },
  });
};
