import 'dotenv/config';
import { buildApp } from './app';
import { INTERNAL_HEADER } from './utils/internal-auth';
import { logger } from './utils/logger';

// =============================================================================
// CACHE WARMING - Prevents cold start OOM on Railway
// =============================================================================

async function warmCache(fastifyApp: Awaited<ReturnType<typeof buildApp>>) {
  logger.info('Starting cache warming...');

  // Routes to warm - executed SEQUENTIALLY to avoid OOM
  // Homepage first (most important for cold start)
  const routesToWarm = [
    '/api/v1/homepage',           // Agrège stats + scrutins importants
    '/api/v1/deputes?limit=20',
    '/api/v1/senateurs?limit=20',
    '/api/v1/scrutins?limit=20',
    '/api/v1/deputes/groupes',
    '/api/v1/senateurs/groupes',
    '/api/v1/lobbying/stats',     // Stats lobbying (requêtes séquentielles)
    '/api/v1/lobbying/secteurs',  // Liste des secteurs
    '/api/v1/lobbying?limit=20',  // Liste des lobbyistes
  ];

  // Le préchauffage est du trafic interne. Sans le secret, `inject` arrivait
  // en accès direct anonyme : compté comme un client (« lightMyRequest ») dans
  // la mesure d'usage, et soumis au plafond de 10 req/min, sur un compteur
  // 127.0.0.1 que les instances partagent via Redis au démarrage.
  const secret = (process.env.CLAIR_INTERNAL_SECRET || '').trim();
  const headers: Record<string, string> = {
    'user-agent': 'CLAIR-API-Warmup/1.0',
    ...(secret ? { [INTERNAL_HEADER]: secret } : {}),
  };

  for (const route of routesToWarm) {
    try {
      const response = await fastifyApp.inject({
        method: 'GET',
        url: route,
        headers,
      });
      logger.info({ route, status: response.statusCode }, 'Cache warmed');

      // Force garbage collection between routes if available
      if (global.gc) {
        global.gc();
      }

      // Small delay to let memory settle
      await new Promise(resolve => setTimeout(resolve, 100));
    } catch (error) {
      logger.warn({ route, error }, 'Failed to warm cache for route');
    }
  }

  logger.info('Cache warming complete');
}

// =============================================================================
// START SERVER
// =============================================================================

let app: Awaited<ReturnType<typeof buildApp>> | null = null;
let memoryMonitorInterval: NodeJS.Timeout | null = null;

// Memory monitoring - helps diagnose OOM kills
function logMemoryUsage() {
  const used = process.memoryUsage();
  const formatMB = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);
  logger.info({
    memory: {
      heapUsed: `${formatMB(used.heapUsed)}MB`,
      heapTotal: `${formatMB(used.heapTotal)}MB`,
      rss: `${formatMB(used.rss)}MB`,
      external: `${formatMB(used.external)}MB`,
    },
    uptime: `${process.uptime().toFixed(0)}s`,
  }, 'Memory usage');
}

async function start() {
  app = await buildApp();

  const port = parseInt(process.env.PORT || '3001', 10);
  const host = process.env.HOST || '0.0.0.0';
  const isProduction = process.env.NODE_ENV === 'production';

  try {
    await app.listen({ port, host });
    logger.info(`🚀 Server running at http://${host}:${port}`);
    logger.info(`📚 Documentation at http://${host}:${port}/docs`);

    // Log initial memory usage
    logMemoryUsage();

    // Warm cache in production to prevent cold start OOM
    if (isProduction) {
      // Run cache warming in background (don't block server startup)
      warmCache(app).catch((err) => {
        logger.error({ err }, 'Cache warming failed');
      });

      // Monitor memory every 5 minutes
      memoryMonitorInterval = setInterval(logMemoryUsage, 5 * 60 * 1000);
    }
  } catch (err) {
    logger.error(err);
    process.exit(1);
  }
}

// Graceful shutdown
async function gracefulShutdown(signal: string) {
  logger.info(`Received ${signal}, shutting down gracefully...`);

  // Clear memory monitor
  if (memoryMonitorInterval) {
    clearInterval(memoryMonitorInterval);
  }

  try {
    if (app) {
      // Log final memory usage before shutdown
      logMemoryUsage();
      await app.close();
      logger.info('Server closed');
    }
    process.exit(0);
  } catch (err) {
    logger.error({ err }, 'Error during shutdown');
    process.exit(1);
  }
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// Handle uncaught errors to prevent silent crashes
process.on('uncaughtException', (err) => {
  logger.error({ err }, 'Uncaught exception - process will exit');
  gracefulShutdown('uncaughtException');
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error({ reason, promise }, 'Unhandled rejection');
  // Don't exit on unhandled rejection, just log it
});

start();

export { buildApp };
