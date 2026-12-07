import { FastifyPluginAsync } from 'fastify';
import { GouvernementsService } from './gouvernements.service';
import { gouvernementDetailSchema } from './gouvernements.schema';
import { ApiError } from '../../utils/errors';
import { DEFINITIONS_APPLICATION } from '../application-lois/application-lois-stats';
import { DeclarationsHatvpService, DEFINITIONS_DECLARATIONS } from '../declarations-hatvp/declarations-hatvp.service';

const DEFINITIONS_QUESTIONS =
  'Une question compte pour le poste qui y a répondu ; en attente, pour celui de son dernier attributaire à ce jour ; ' +
  'close sans réponse, pour celui de sa date de clôture. Par nature (`ecrites`, `orales` sans débat, `gouvernement` ' +
  'en séance) : `tauxReponse` = répondues / (répondues + en attente depuis plus de deux mois, le délai réglementaire), ' +
  'en %, null sans question comptée ; hors du taux, les questions retirées, transformées, closes par la fin du ' +
  'mandat de leur auteur, les séances annulées et les `caduques` (closes sans réponse par la fin de la législature ou ' +
  'un changement de gouvernement), dont le nombre accompagne toujours le taux. `tauxReponseCaduquesComprises` les ' +
  'compte en non-réponses : pour un poste terminé, `tauxReponse` vaut presque toujours 100 %, ce qui n’a pas eu de ' +
  'réponse étant devenu caduc ou passé au gouvernement suivant. Une caduque compte pour le poste en fonction à sa ' +
  'clôture. `delaiMedianJours` : médiane des ' +
  'délais des répondues (dates de JO). `reponduesDansLesDelais` : au plus tard deux mois après la question. ' +
  '`signalement` (Assemblée) : questions signalées, réponse attendue sous dix jours. `dateCalcul` : le jour qui fait ' +
  'passer une question en attente hors délai. Les questions au Gouvernement, posées et répondues en séance, ne sont ' +
  'que comptées.';

export const gouvernementsRoutes: FastifyPluginAsync = async (fastify) => {
  const service = new GouvernementsService(fastify.prisma, fastify.redis);
  const declarationsHatvp = new DeclarationsHatvpService(fastify.prisma, fastify.redis);

  fastify.get('/', {
    schema: {
      tags: ['Gouvernements'],
      summary: 'Liste des gouvernements depuis 2007',
      description:
        'Les gouvernements de la Ve République publiés par l’Assemblée nationale (depuis Fillon I, mai 2007), ' +
        'du plus récent au plus ancien : Premier ministre, présidence de la République au début du gouvernement ' +
        '(avec la fiche parlementaire ou le slug de membre du président, null sans page), ' +
        'dates telles que publiées par la source, nombre de postes et de membres, nombre de recours au 49.3 et de ' +
        'motions de censure (`bilan`, null avant juin 2017).',
    },
    handler: async () => service.getGouvernements(),
  });

  fastify.get('/application-lois', {
    schema: {
      tags: ['Gouvernements', 'Application des lois'],
      summary: 'Application des lois de chaque gouvernement',
      description:
        'Pour chaque gouvernement depuis 2007, du plus récent au plus ancien, l’application des lois promulguées sous ' +
        'lui. Un gouvernement en cours ne se compare pas à un gouvernement fini : ses lois les plus récentes sont ' +
        'encore dans le délai. ' + DEFINITIONS_APPLICATION,
    },
    handler: async () => service.getApplicationDesGouvernements(),
  });

  fastify.get('/membres', {
    schema: {
      tags: ['Gouvernements'],
      summary: 'Liste des membres du Gouvernement depuis 2007',
      description:
        'Toutes les personnes qui ont occupé au moins un poste ministériel depuis mai 2007, par ordre alphabétique : ' +
        'slug de membre (`/gouvernements/membres/:slug`), fiche parlementaire quand elles en ont une (`parlementaire`), ' +
        'nombre de postes, date du premier poste et fin du dernier (`dateFin` null pour un membre en fonction).',
    },
    handler: async () => service.getMembres(),
  });

  fastify.get('/membres/:slug', {
    schema: {
      tags: ['Gouvernements'],
      summary: "Un membre du Gouvernement et son bilan",
      description:
        'Une personne qui a occupé au moins un poste ministériel depuis 2007, qu’elle ait une fiche parlementaire ou non : ' +
        'sa date de naissance, ses présidences de la République (`presidences`), ses postes, et pour chaque poste depuis juin 2017 les projets de loi signés (chef de file ou cosignataire, avec leur ' +
        'stade), le nombre de réponses en séance par chambre et, pour un Premier ministre, ses recours au 49.3 et les ' +
        'motions de censure votées contre son gouvernement. `bilan` vaut null pour un poste fini avant juin 2017.',
      params: {
        type: 'object',
        required: ['slug'],
        properties: { slug: { type: 'string' } },
      },
    },
    handler: async (request) => {
      const { slug } = gouvernementDetailSchema.parse(request.params);
      const membre = await service.getMembreBySlug(slug);
      if (!membre) throw new ApiError(404, 'Membre du Gouvernement non trouvé');
      return membre;
    },
  });

  fastify.get('/membres/:slug/application-lois', {
    schema: {
      tags: ['Gouvernements', 'Application des lois'],
      summary: 'Application des lois issues des projets d’un membre du Gouvernement',
      description:
        'Les lois promulguées issues des projets de loi dont le membre a été chef de file (`chefDeFile`) ou ' +
        'cosignataire (`cosignataire`), depuis juin 2017 ; une loi ne compte que dans un rôle, le plus fort. Les ' +
        'propositions de loi ne sont à aucun ministre. `lois` : chacune avec ses comptes, celles qui ont le plus de ' +
        'mesures en retard en tête. ' + DEFINITIONS_APPLICATION,
      params: {
        type: 'object',
        required: ['slug'],
        properties: { slug: { type: 'string' } },
      },
    },
    handler: async (request) => {
      const { slug } = gouvernementDetailSchema.parse(request.params);
      const application = await service.getApplicationDuMembre(slug);
      if (!application) throw new ApiError(404, 'Membre du Gouvernement non trouvé');
      return application;
    },
  });

  fastify.get('/membres/:slug/declarations', {
    schema: {
      tags: ['Gouvernements', 'Déclarations HATVP'],
      summary: 'Déclarations HATVP d’un membre du Gouvernement',
      description:
        'Ses déclarations d’intérêts et de situation patrimoniale telles que la HATVP les liste : celles de sa ' +
        'fonction au Gouvernement et, s’il est parlementaire, celles de son mandat ; les plus récentes d’abord. La ' +
        'HATVP retire les déclarations d’un ancien ministre à la fin de ses fonctions. ' + DEFINITIONS_DECLARATIONS,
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
      const { slug } = gouvernementDetailSchema.parse(request.params);
      const membre = await fastify.prisma.membreGouvernement.findUnique({
        where: { slug },
        select: { id: true, parlementaireId: true },
      });
      if (!membre) throw new ApiError(404, 'Membre du Gouvernement non trouvé');
      const { contenu } = request.query as { contenu?: 'tous' | 'dernier' };
      return declarationsHatvp.duMembre(membre, contenu === 'dernier' ? 'dernier' : 'tous');
    },
  });

  fastify.get('/membres/:slug/questions', {
    schema: {
      tags: ['Gouvernements', 'Questions'],
      summary: 'Questions reçues par un membre du Gouvernement',
      description:
        'Les questions écrites, orales et au Gouvernement des parlementaires reçues par un membre, poste par poste ' +
        '(depuis juin 2017 : `questions` null pour un poste fini avant), et sur l’ensemble de ses postes (`total`). ' +
        DEFINITIONS_QUESTIONS,
      params: {
        type: 'object',
        required: ['slug'],
        properties: { slug: { type: 'string' } },
      },
    },
    handler: async (request) => {
      const { slug } = gouvernementDetailSchema.parse(request.params);
      const questions = await service.getQuestionsDuMembre(slug);
      if (!questions) throw new ApiError(404, 'Membre du Gouvernement non trouvé');
      return questions;
    },
  });

  fastify.get('/:slug/application-lois', {
    schema: {
      tags: ['Gouvernements', 'Application des lois'],
      summary: 'Application des lois promulguées sous un gouvernement',
      description:
        'L’application des lois promulguées sous le gouvernement (`application`), et chacune de ces lois avec ses ' +
        'comptes (`lois`), celles qui ont le plus de mesures en retard en tête. ' + DEFINITIONS_APPLICATION,
      params: {
        type: 'object',
        required: ['slug'],
        properties: { slug: { type: 'string' } },
      },
    },
    handler: async (request) => {
      const { slug } = gouvernementDetailSchema.parse(request.params);
      const application = await service.getApplicationDuGouvernement(slug);
      if (!application) throw new ApiError(404, 'Gouvernement non trouvé');
      return application;
    },
  });

  fastify.get('/:slug/questions', {
    schema: {
      tags: ['Gouvernements', 'Questions'],
      summary: 'Questions reçues par un gouvernement et par chacun de ses postes',
      description:
        'Les questions écrites, orales et au Gouvernement des parlementaires reçues par le gouvernement (`total`), ' +
        'par domaine de portefeuille (`domaines`, dans l’ordre de présentation d’un gouvernement, avec les `uid` de ' +
        'leurs postes) et par chacun de ses postes, dans l’ordre protocolaire. Pour un gouvernement fini avant juin 2017, `couverture` ' +
        'vaut « avant_2017 » et les statistiques null : pas de données, et non zéro. ' +
        DEFINITIONS_QUESTIONS,
      params: {
        type: 'object',
        required: ['slug'],
        properties: { slug: { type: 'string' } },
      },
    },
    handler: async (request) => {
      const { slug } = gouvernementDetailSchema.parse(request.params);
      const questions = await service.getQuestionsDuGouvernement(slug);
      if (!questions) throw new ApiError(404, 'Gouvernement non trouvé');
      return questions;
    },
  });

  fastify.get('/:slug', {
    schema: {
      tags: ['Gouvernements'],
      summary: "Détail d'un gouvernement",
      description:
        'Les postes ministériels dans l’ordre protocolaire, avec les dates de chaque titulaire (remaniements compris) ' +
        'avec le slug de membre de chaque titulaire et le lien vers sa fiche parlementaire quand il en a une. `bilan` (depuis juin 2017) : les projets de ' +
        'loi déposés, leur nature et leur stade (promulgué, adopté, examiné, déposé sans examen), les recours au 49.3 et ' +
        'les motions de censure. Pour un gouvernement fini avant juin 2017, `bilan` vaut null et `couverture` ' +
        '« avant_2017 » : pas de données, et non zéro.',
      params: {
        type: 'object',
        required: ['slug'],
        properties: { slug: { type: 'string' } },
      },
    },
    handler: async (request) => {
      const { slug } = gouvernementDetailSchema.parse(request.params);
      const gouvernement = await service.getGouvernementBySlug(slug);
      if (!gouvernement) throw new ApiError(404, 'Gouvernement non trouvé');
      return gouvernement;
    },
  });
};
