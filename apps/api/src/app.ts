// =============================================================================
// CLAIR API - Entry Point
// =============================================================================

import Fastify from 'fastify';
import compress from '@fastify/compress';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';

import { prismaPlugin } from './plugins/prisma';
import { redisPlugin } from './plugins/redis';
import { rateLimitPlugin } from './plugins/rate-limit';
import { usageAnalyticsPlugin } from './plugins/usage-analytics';


import { deputesRoutes, senateursRoutes, parlementairesRoutes } from './modules/parlementaires/parlementaires.controller';
import { scrutinsRoutes } from './modules/scrutins/scrutins.controller';
import { lobbyingRoutes } from './modules/lobbying/lobbying.controller';
import { searchRoutes } from './modules/search/search.controller';
import { healthRoutes } from './modules/health/health.controller';
import { analyticsRoutes } from './modules/analytics/analytics.controller';
import { groupesRoutes } from './modules/groupes/groupes.controller';
import { commissionsRoutes } from './modules/commissions/commissions.controller';
import { gouvernementsRoutes } from './modules/gouvernements/gouvernements.controller';
import { agendaRoutes } from './modules/agenda/agenda.controller';
import { senatorialesRoutes } from './modules/senatoriales/senatoriales.controller';
import { homepageRoutes } from './modules/homepage/homepage.controller';
import { aLaUneRoutes } from './modules/a-la-une/a-la-une.controller';
import { dossiersRoutes } from './modules/dossiers/dossiers.controller';
import { sujetsRoutes } from './modules/sujets/sujets.controller';
import { petitionsRoutes } from './modules/petitions/petitions.controller';
import { questionsRoutes } from './modules/questions/questions.controller';
import { feedbackRoutes } from './modules/feedback/feedback.controller';
import { sitemapRoutes } from './modules/sitemap/sitemap.controller';

import { openapiDocument } from './openapi';
import { errorHandler } from './utils/errors';


const envToLogger: Record<string, object | boolean> = {
  development: {
    transport: {
      target: 'pino-pretty',
      options: {
        translateTime: 'HH:MM:ss Z',
        ignore: 'pid,hostname',
      },
    },
  },
  production: true,
  test: false,
};

async function buildApp() {
  const app = Fastify({
    logger: envToLogger[process.env.NODE_ENV ?? 'development'] ?? true,
    trustProxy: true,
  });

  const isProduction = process.env.NODE_ENV === 'production';

  // ==========================================================================
  // PLUGINS GLOBAUX
  // ==========================================================================

  // Compression des réponses.
  //
  // Le proxy edge de Railway gzippe déjà ce qu'il envoie au client, mais il
  // facture l'egress mesuré EN SORTIE DE CONTENEUR, donc avant sa propre
  // compression. Compresser ici divise la ligne facturée par ~8 sur les
  // réponses JSON volumineuses (mesuré : /scrutins?limit=50 passe de 725 Ko à
  // 47 Ko, /parlementaires?limit=100 de 1,34 Mo à 192 Ko).
  //
  // Doit être enregistré avant les routes pour que le hook onSend s'applique
  // globalement. Volontairement limité à gzip/deflate : brotli compresse mieux
  // mais coûte plus de CPU, et l'edge ne sert de toute façon que du gzip.
  await app.register(compress, {
    global: true,
    encodings: ['gzip', 'deflate'],
    threshold: 1024,
  });

  // Sécurité
  await app.register(helmet, {
    contentSecurityPolicy: isProduction ? {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "https:"],
        fontSrc: ["'self'", "data:"],
        connectSrc: ["'self'", "https://cdn.jsdelivr.net"],
      },
    } : false,
  });

  // Parse CORS origins from comma-separated string
  const getCorsOrigins = (): string[] | boolean => {
    if (!isProduction) return true;
    const origins = process.env.CORS_ORIGIN?.split(',').map(o => o.trim()).filter(Boolean) || [];
    return origins.length > 0 ? origins : false;
  };

  await app.register(cors, {
    origin: getCorsOrigins(),
    credentials: true,
  });

  // Documentation API
  await app.register(swagger, {
    openapi: openapiDocument(isProduction, process.env.API_URL),
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: true,
    },
  });

  // ==========================================================================
  // ERROR HANDLER (avant les routes : couvre toutes les erreurs)
  // ==========================================================================

  app.setErrorHandler(errorHandler);

  // ==========================================================================
  // PLUGINS PERSONNALISÉS
  // ==========================================================================

  await app.register(prismaPlugin);
  await app.register(redisPlugin);
  await app.register(rateLimitPlugin); // Depends on redis — must come after
  await app.register(usageAnalyticsPlugin); // Inactif sans PLAUSIBLE_EVENTS_URL

  // ==========================================================================
  // ROUTES
  // ==========================================================================

  // robots.txt — block all crawlers on the API domain
  app.get('/robots.txt', async (_request, reply) => {
    return reply
      .type('text/plain')
      .send('User-agent: *\nDisallow: /\n');
  });

  // Health check (pas de préfixe)
  await app.register(healthRoutes);

  // API v1
  await app.register(
    async (api) => {
      await api.register(parlementairesRoutes, { prefix: '/parlementaires' });
      await api.register(deputesRoutes, { prefix: '/deputes' });
      await api.register(senateursRoutes, { prefix: '/senateurs' });
      await api.register(groupesRoutes, { prefix: '/groupes' });
      await api.register(commissionsRoutes, { prefix: '/commissions' });
      await api.register(gouvernementsRoutes, { prefix: '/gouvernements' });
      await api.register(questionsRoutes, { prefix: '/questions' });
      await api.register(agendaRoutes, { prefix: '/agenda' });
      await api.register(senatorialesRoutes, { prefix: '/senatoriales' });
      await api.register(scrutinsRoutes, { prefix: '/scrutins' });
      await api.register(lobbyingRoutes, { prefix: '/lobbying' });
      await api.register(searchRoutes, { prefix: '/search' });
      await api.register(analyticsRoutes, { prefix: '/analytics' });
      await api.register(homepageRoutes, { prefix: '/homepage' });
      await api.register(aLaUneRoutes, { prefix: '/a-la-une' });
      await api.register(dossiersRoutes, { prefix: '/dossiers' });
      await api.register(sujetsRoutes, { prefix: '/sujets' });
      await api.register(petitionsRoutes, { prefix: '/petitions' });
      await api.register(feedbackRoutes, { prefix: '/feedback' });
      await api.register(sitemapRoutes, { prefix: '/sitemap' });
    },
    { prefix: '/api/v1' }
  );

  // ==========================================================================
  // HOOKS
  // ==========================================================================

  // Log des requêtes (using elapsedTime instead of deprecated getResponseTime)
  app.addHook('onResponse', (request, reply, done) => {
    const duration = reply.elapsedTime.toFixed(2);
    request.log.info(
      {
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
        duration: `${duration}ms`,
      },
      'Request completed'
    );
    done();
  });

  return app;
}

export { buildApp };
