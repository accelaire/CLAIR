import { FastifyPluginAsync } from 'fastify';
import { GouvernementsService } from './gouvernements.service';
import { COMPARER_MAX, COMPARER_MIN, comparerSchema, gouvernementDetailSchema } from './gouvernements.schema';
import { DOMAINES } from './gouvernements.service';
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
  'que comptées. Avant juin 2017, sans texte : le Sénat depuis 1978, et l’Assemblée depuis juin 2012 (14e législature) ; ' +
  'avant le 19 juin 2012, le Sénat seul. Avant le 17 juin 2002, le Sénat ne ' +
  'nomme pas le ministre qui répond : CLAIR le déduit du thème de la réponse et de la composition du gouvernement à ' +
  'sa date (`liaison` = `theme_date`). `deduites` : ces questions, comptées pour un gouvernement et un domaine ' +
  '(`comptees` = true), tenues à part, hors des chiffres, pour une personne (`comptees` = false).';

const DEFINITIONS_COMPARER =
  'Chaque bloc (`composition`, `textes`, `censure`, `questions`, `reponsesSeance`, `application`) porte sa ' +
  '`couverture` : `complete`, `partielle` (`perimetre` dit ce que couvrent les chiffres) ou `aucune` (`valeurs` vaut ' +
  'alors null : pas de données, et non zéro). `couvertures` donne, pour chaque indicateur, ses sources et ses ' +
  'périodes. Les définitions sont celles des pages d’un gouvernement et d’un membre. Ajouts du comparateur : les ' +
  'rapports au mois d’exercice (`…ParMois`, `parMois`), null sous 90 jours ; aucun pourcentage sur moins de 20 ' +
  'éléments (null, les nombres restent) ; `heritees` : questions reçues mais déposées avant la nomination (du ' +
  'gouvernement, ou du poste pour un membre), et celles d’entre elles closes sans réponse. Un gouvernement en ' +
  'fonction (`enCours`) a des chiffres provisoires : projets en navette, questions en attente.';

/** Les couvertures d'un gouvernement, telles que ses pages les servent. */
const DEFINITION_COUVERTURES =
  '`couvertures` : pour chaque indicateur (composition, textes, censure, questions, réponses en séance, ' +
  'application des lois), sa couverture sur les jours du gouvernement (`complete`, `partielle` avec son ' +
  '`perimetre`, ou `aucune`), d’après la table de couverture que publie `/gouvernements/comparer`. `couverture` ' +
  '(« avant_2017 » : aucun projet de loi connu) est gardé pour la compatibilité.';

const slugsQuery = {
  type: 'object',
  required: ['slugs'],
  properties: {
    slugs: { type: 'string', description: `${COMPARER_MIN} à ${COMPARER_MAX} slugs distincts, séparés par des virgules` },
  },
} as const;

export const gouvernementsRoutes: FastifyPluginAsync = async (fastify) => {
  const service = new GouvernementsService(fastify.prisma, fastify.redis);
  const declarationsHatvp = new DeclarationsHatvpService(fastify.prisma, fastify.redis);

  /** Les slugs du comparateur ; 400 hors de 2 à 4 ou sur un slug inconnu. */
  const lireSlugs = (query: unknown): string[] => {
    const lu = comparerSchema.safeParse(query);
    if (!lu.success) throw new ApiError(400, lu.error.issues.map((i) => i.message).join(' ; '));
    return lu.data.slugs;
  };
  const sansInconnus = <R>(reponse: R | { inconnus: string[] }, quoi: string): R => {
    if (reponse && typeof reponse === 'object' && 'inconnus' in reponse) {
      throw new ApiError(400, `${quoi} inconnu(s) : ${reponse.inconnus.join(', ')}`);
    }
    return reponse as R;
  };

  fastify.get('/comparer', {
    schema: {
      tags: ['Gouvernements'],
      summary: 'Comparer des gouvernements',
      description:
        `Les chiffres de ${COMPARER_MIN} à ${COMPARER_MAX} gouvernements, dans l’ordre demandé : composition (membres, ` +
        'femmes, postes, changements de composition, membres ayant une fiche de parlementaire), textes portés (projets ' +
        'de loi, comptés comme sur la page du gouvernement), 49.3 et motions de censure, questions reçues (écrites, ' +
        'orales, au Gouvernement), réponses en séance, application des lois promulguées sous lui. ' +
        DEFINITIONS_COMPARER + ' ' + DEFINITIONS_QUESTIONS + ' ' + DEFINITIONS_APPLICATION,
      querystring: slugsQuery,
    },
    handler: async (request) => sansInconnus(await service.comparerGouvernements(lireSlugs(request.query)), 'Gouvernement(s)'),
  });

  fastify.get('/membres/comparer', {
    schema: {
      tags: ['Gouvernements'],
      summary: 'Comparer des membres du Gouvernement',
      description:
        `Les chiffres de ${COMPARER_MIN} à ${COMPARER_MAX} membres du Gouvernement, dans l’ordre demandé, sur leurs ` +
        'seuls postes au Gouvernement (le bilan d’un parlementaire se compare sur sa fiche) : postes (avec les ' +
        'questions de chacun), projets de loi (chef de file, sinon cosignataire : un projet ne compte que dans un ' +
        'rôle), réponses en séance, questions reçues, application des lois issues de leurs projets et, pour un ' +
        'Premier ministre, 49.3 et motions de censure (`premierMinistre`, null pour qui ne l’a pas été). `jours` ne ' +
        'compte pas deux fois des postes simultanés. Une question est héritée quand elle précède le début du poste. ' +
        DEFINITIONS_COMPARER + ' ' + DEFINITIONS_QUESTIONS + ' ' + DEFINITIONS_APPLICATION,
      querystring: slugsQuery,
    },
    handler: async (request) => sansInconnus(await service.comparerMembres(lireSlugs(request.query)), 'Membre(s) du Gouvernement'),
  });

  fastify.get('/', {
    schema: {
      tags: ['Gouvernements'],
      summary: 'Liste des gouvernements depuis 1959',
      description:
        'Les gouvernements de la Ve République, de Debré (janvier 1959) à aujourd’hui : avant Fillon I (mai 2007), ' +
        'd’après les décrets de composition (relevé data.gouv.fr corrigé par CLAIR, identifiants `HIST-…`), ensuite ' +
        'd’après l’open data de l’Assemblée nationale, ' +
        'du plus récent au plus ancien : Premier ministre, présidence de la République au début du gouvernement ' +
        '(avec la fiche parlementaire ou le slug de membre du président, null sans page), ' +
        'dates telles que publiées par la source (le décret avant 2007), nombre de postes et de membres, nombre de recours au 49.3 et de ' +
        'motions de censure (`bilan`, null sans données). ' +
        DEFINITION_COUVERTURES,
    },
    handler: async () => service.getGouvernements(),
  });

  fastify.get('/application-lois', {
    schema: {
      tags: ['Gouvernements', 'Application des lois'],
      summary: 'Application des lois de chaque gouvernement',
      description:
        'Pour chaque gouvernement, du plus récent au plus ancien, l’application des lois promulguées sous ' +
        'lui. Un gouvernement en cours ne se compare pas à un gouvernement fini : ses lois les plus récentes sont ' +
        'encore dans le délai. ' + DEFINITIONS_APPLICATION,
    },
    handler: async () => service.getApplicationDesGouvernements(),
  });

  fastify.get('/membres', {
    schema: {
      tags: ['Gouvernements'],
      summary: 'Liste des membres du Gouvernement depuis 1959',
      description:
        'Toutes les personnes qui ont occupé au moins un poste ministériel depuis janvier 1959, par ordre alphabétique : ' +
        'slug de membre (`/gouvernements/membres/:slug`), fiche parlementaire quand elles en ont une (`parlementaire`), ' +
        'nombre de postes, date du premier poste et fin du dernier (`dateFin` null pour un membre en fonction), et ' +
        'ses postes, le plus récent d’abord (`postes` : qualité, intitulé, gouvernement, dates, et `domaine`, clé de la ' +
        `liste \`domaines\` de la réponse : ${DOMAINES.map((d) => d.cle).join(', ')} ; null hors classement).`,
    },
    handler: async () => service.getMembres(),
  });

  fastify.get('/membres/:slug', {
    schema: {
      tags: ['Gouvernements'],
      summary: "Un membre du Gouvernement et son bilan",
      description:
        'Une personne qui a occupé au moins un poste ministériel depuis 1959, qu’elle ait une fiche parlementaire ou non : ' +
        'sa date de naissance, ses présidences de la République (`presidences`), ses postes, et pour chaque poste son bilan : ' +
        'les projets de loi signés (`textes` : chef de file ou cosignataire, avec leur stade, depuis octobre 1977, et la ' +
        '`couverture` des textes sur les jours du poste, partielle avant juin 2012), le nombre de réponses en séance par ' +
        'chambre (`reponses`, depuis juin 2017) et, pour un Premier ministre, ses recours au 49.3 et les motions de censure ' +
        'votées contre son gouvernement (`premierMinistre`, depuis juin 2017). Chaque bloc vaut null hors de sa couverture ' +
        '(pas de données, et non zéro) ; `bilan` vaut null pour un poste fini avant octobre 1977.',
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

  fastify.get('/membres/:slug/auditions', {
    schema: {
      tags: ['Gouvernements', 'Agenda'],
      summary: 'Auditions d’un membre du Gouvernement par les organes parlementaires',
      description:
        'Les réunions de commission, de mission ou de délégation (Assemblée et Sénat) où le membre a été entendu, ' +
        'les plus récentes d’abord, avec le poste qu’il occupait ce jour-là. Calculé par CLAIR d’après l’ordre du ' +
        'jour : son prénom et son nom y figurent pendant qu’il était en fonction ; un cabinet entendu, un ' +
        'remplacement à la commission ou un texte dont il est l’auteur ne comptent pas (règle sur /methodologie#agenda). ' +
        '`depuis` : la plus ancienne réunion en base, avant laquelle aucune audition n’est connue.',
      params: {
        type: 'object',
        required: ['slug'],
        properties: { slug: { type: 'string' } },
      },
    },
    handler: async (request) => {
      const { slug } = gouvernementDetailSchema.parse(request.params);
      const auditions = await service.getAuditionsDuMembre(slug);
      if (!auditions) throw new ApiError(404, 'Membre du Gouvernement non trouvé');
      return auditions;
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
        '(`questions` null pour un poste fini avant 1978), et sur l’ensemble de ses postes (`total`). ' +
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
        'leurs postes) et par chacun de ses postes, dans l’ordre protocolaire. `couvertureQuestions` : ce que couvrent ses ' +
        'questions (`complete`, `partielle` avec son `perimetre`, ou `aucune` : statistiques null, pas de données, et non zéro). ' +
        '`couverture` (« avant_2017 » : aucun projet de loi connu) est gardé pour la compatibilité. ' +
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
        'avec le slug de membre de chaque titulaire et le lien vers sa fiche parlementaire quand il en a une. `bilan` : les projets de ' +
        'loi déposés, leur nature et leur stade (promulgué, adopté, examiné, déposé sans examen), depuis octobre 1977 ' +
        '(partiels avant juin 2012, voir `couvertures.textes`), puis les recours au 49.3 (`engagements`) et les motions ' +
        'de censure (`motions`), null avant juin 2017. Pour un gouvernement sans données de bilan (avant octobre 1977), ' +
        '`bilan` vaut null et `couverture` « avant_2017 » (nom gardé : « sans données de bilan ») : pas de données, et non ' +
        'zéro. ' + DEFINITION_COUVERTURES,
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
