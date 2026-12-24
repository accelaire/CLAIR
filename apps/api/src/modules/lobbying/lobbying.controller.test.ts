// =============================================================================
// Tests d'intégration : routes du répertoire des représentants d'intérêts
// =============================================================================

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, closeTestApp, TestApp } from '../../test/helpers/app.helper';
import { lobbyingRoutes } from './lobbying.controller';
import { periodeDePublication } from './registre';

const ID = '49f04082-7635-412d-a76b-1cacea34230b';
const inscrite = { sortiDuRegistreLe: null };

describe('Lobbying : routes', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await buildTestApp({
      routes: async (fastify) => {
        await fastify.register(lobbyingRoutes, { prefix: '/api/v1/lobbying' });
      },
    });
  });
  afterAll(async () => {
    await closeTestApp(app);
  });
  beforeEach(() => {
    app.mockRedis._clear();
    app.mockPrisma.lobbyiste.findFirst.mockReset();
    app.mockPrisma.lobbyiste.findMany.mockReset().mockResolvedValue([]);
    app.mockPrisma.lobbyiste.count.mockResolvedValue(3981);
    app.mockPrisma.actionLobby.findMany.mockReset().mockResolvedValue([]);
    app.mockPrisma.actionLobby.count.mockReset().mockResolvedValue(1664);
  });

  it('la fiche donne le nombre réel d’activités, pas la taille de l’extrait', async () => {
    app.mockPrisma.lobbyiste.findFirst.mockResolvedValue({ id: ID, nom: 'BOURY TALLON', _count: { actions: 1664 }, secteurs: [], actions: [] });
    const r = await app.inject({ method: 'GET', url: `/api/v1/lobbying/${ID}` });
    expect(r.statusCode).toBe(200);
    expect(r.json().data.actionsCount).toBe(1664);
    expect(app.mockPrisma.lobbyiste.findFirst.mock.calls[0]![0].where).toEqual({ id: ID, ...inscrite });
  });

  it('une organisation absente du registre répond 404, activités comprises', async () => {
    app.mockPrisma.lobbyiste.findFirst.mockResolvedValue(null);
    for (const url of [`/api/v1/lobbying/${ID}`, `/api/v1/lobbying/${ID}/actions`]) {
      expect((await app.inject({ method: 'GET', url })).statusCode).toBe(404);
    }
  });

  it('filtre les dates de publication côté serveur, borne de fin incluse', async () => {
    app.mockPrisma.lobbyiste.findFirst.mockResolvedValue({ id: ID });
    const r = await app.inject({ method: 'GET', url: `/api/v1/lobbying/${ID}/actions?dateFrom=2026-01-01&dateTo=2026-03-31` });
    expect(r.json().meta).toMatchObject({ total: 1664, page: 1, limit: 20, hasNext: true });
    const { where, orderBy } = app.mockPrisma.actionLobby.findMany.mock.calls[0]![0];
    expect(where).toEqual({
      lobbyisteId: ID,
      dateDebut: { gte: new Date('2026-01-01T00:00:00Z'), lt: new Date('2026-04-01T00:00:00Z') },
    });
    expect(orderBy.at(-1)).toEqual({ id: 'asc' });
  });

  it('la liste ne porte que sur les inscrites, et accepte le type « autre »', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/v1/lobbying?type=autre&sort=budget&order=asc' });
    expect(r.statusCode).toBe(200);
    const { where, orderBy } = app.mockPrisma.lobbyiste.findMany.mock.calls[0]![0];
    expect(where).toEqual({ ...inscrite, type: 'autre' });
    expect(orderBy).toEqual([{ budgetAnnuel: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }]);
  });
});

describe('periodeDePublication', () => {
  it('ne filtre rien sans borne', () => {
    expect(periodeDePublication()).toEqual({});
  });
});
