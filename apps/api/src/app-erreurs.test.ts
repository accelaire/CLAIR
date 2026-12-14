// =============================================================================
// Tests - Erreurs de validation des routes de l'application (issue #155)
// Une requête invalide validée par Zod dans le contrôleur doit répondre 400.
// =============================================================================

import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';

// Les plugins qui ouvrent Prisma, Redis ou un réseau externe sont remplacés :
// seul le câblage des routes et du gestionnaire d'erreurs est testé.
vi.mock('./plugins/prisma', () => ({ prismaPlugin: async () => {} }));
vi.mock('./plugins/redis', () => ({ redisPlugin: async () => {} }));
vi.mock('./plugins/rate-limit', () => ({ rateLimitPlugin: async () => {} }));
vi.mock('./plugins/usage-analytics', () => ({ usageAnalyticsPlugin: async () => {} }));

describe("buildApp : erreurs de validation des routes", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    // index.ts démarre le serveur à l'import : on le fait écouter sur un port libre.
    vi.stubEnv('PORT', '0');
    const mod = await import('./index.js');
    app = await mod.buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it('répond 400 à un paramètre invalide validé seulement par Zod (page=-1)', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/petitions?page=-1' });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      error: 'Bad Request',
      message: 'Les données fournies sont invalides',
      details: [expect.objectContaining({ path: 'page' })],
    });
  });

  it('garde le format Fastify des erreurs validées par le schéma de la route (page=0)', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/scrutins?page=0' });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      statusCode: 400,
      code: 'FST_ERR_VALIDATION',
      error: 'Bad Request',
      message: expect.any(String),
    });
  });
});
