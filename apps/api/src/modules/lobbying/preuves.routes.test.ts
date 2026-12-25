import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTestApp, closeTestApp, type TestApp } from '../../test/helpers/app.helper';
import { lobbyingRoutes } from './lobbying.controller';

const ID = '49f04082-7635-412d-a76b-1cacea34230b';
const construire = () => buildTestApp({ routes: async (f) => void (await f.register(lobbyingRoutes, { prefix: '/api/v1/lobbying' })) });
const lire = async (app: TestApp, url: string) => {
  const r = await app.inject({ method: 'GET', url: `/api/v1/lobbying${url}` });
  return { statut: r.statusCode, corps: r.json() };
};
const organisation = { id: ID, nom: 'FNSEA', sortiDuRegistreLe: null, secteurs: [], nbActivites: 0, _count: { activites: 0, clients: 0, mandats: 0 } };
const amendement = { uid: 'A1', numero: 'I-62', auteurLibelle: 'Mme Vignon', dossier: { uid: 'D1', titre: 'PLF', titreCourt: null } };

describe('Preuves : drapeau baissé', () => {
  let app: TestApp;
  beforeAll(async () => {
    vi.stubEnv('LOBBYING_PREUVES', '');
    app = await construire();
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await closeTestApp(app);
  });

  it('aucune route, aucun compteur sur la fiche', async () => {
    app.mockPrisma.lobbyiste.findUnique.mockResolvedValue(organisation);
    app.mockPrisma.exerciceLobby.findMany.mockResolvedValue([]);
    app.mockPrisma.activiteLobby.findMany.mockResolvedValue([]);
    app.mockPrisma.secteur.findMany.mockResolvedValue([]);
    for (const url of ['/amendements/A1', `/${ID}/amendements-citants`, `/${ID}/concordances`]) expect((await lire(app, url)).statut).toBe(404);
    expect((await lire(app, `/${ID}`)).corps.data).not.toHaveProperty('amendementsCitantsCount');
  });
});

describe('Preuves : drapeau levé', () => {
  let app: TestApp;
  beforeAll(async () => {
    vi.stubEnv('LOBBYING_PREUVES', '1');
    app = await construire();
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await closeTestApp(app);
  });
  beforeEach(() => {
    vi.stubEnv('LOBBYING_PREUVES', '1');
    app.mockPrisma.lobbyiste.findUnique.mockReset().mockResolvedValue(organisation);
    app.mockPrisma.amendementSource.count.mockReset().mockResolvedValue(627);
    app.mockPrisma.amendementSource.findMany.mockReset().mockResolvedValue([{ relation: 'source', phrase: 'Travaillé avec la FNSEA.', amendement }]);
    app.mockPrisma.concordance.groupBy.mockReset().mockResolvedValue([{ amendementId: 'a' }, { amendementId: 'b' }]);
  });

  it('les statistiques portent les nombres de la page, relus à chaque appel', async () => {
    vi.mocked(app.mockRedis.get).mockResolvedValueOnce(JSON.stringify({ data: { totalLobbyistes: 10 } }));
    app.mockPrisma.amendement.count.mockResolvedValueOnce(12000).mockResolvedValueOnce(1100);
    app.mockPrisma.acteurCite.count.mockResolvedValueOnce(800);
    expect((await lire(app, '/stats')).corps.data).toEqual({ totalLobbyistes: 10, amendementsCitants: 12000, amendementsConcordants: 1100, organisationsCitees: 800 });
  });

  it('les citations se filtrent par dossier, avec leur phrase', async () => {
    const source = { relation: 'source', phrase: 'Travaillé avec la FNSEA.', nomTelQuel: null, acteur: { id: 'fnsea', nom: 'FNSEA', lobbyisteId: ID } };
    app.mockPrisma.amendement.findMany.mockResolvedValueOnce([{ ...amendement, sourcesCitees: [source] }]);
    app.mockPrisma.amendement.count.mockResolvedValueOnce(1);
    app.mockPrisma.dossierLegislatif.findUnique.mockResolvedValueOnce({ id: 'd1', uid: 'D1', titre: 'PLF', titreCourt: null });
    const { corps } = await lire(app, '/citations?dossier=D1&adoptes=true');
    expect(app.mockPrisma.amendement.findMany.mock.lastCall![0].where).toEqual({ sourcesCitees: { some: { retireLe: null, acteur: { retireLe: null } } }, dossierId: { in: ['d1'] }, sort: { contains: 'adopt', mode: 'insensitive' } });
    expect(corps.data[0]).toMatchObject({ amendement: { uid: 'A1' }, sources: [{ phrase: 'Travaillé avec la FNSEA.', acteur: { slug: 'fnsea' } }] });
    expect(corps.meta).toMatchObject({ total: 1, texte: { dossier: { uid: 'D1' } } });
  });

  it('la liste se trie par amendements qui citent, puis par passages communs, et porte les deux nombres', async () => {
    const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id, nom: id, nbActivites: 0, secteurs: [] }));
    app.mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: 'c', citations: 9, passages: 0 }, { id: 'b', citations: 0, passages: 2 }]);
    app.mockPrisma.lobbyiste.findMany.mockResolvedValueOnce([a, b, c]).mockResolvedValueOnce([b, c]);
    app.mockPrisma.lobbyiste.count.mockResolvedValueOnce(3);
    const { corps } = await lire(app, '/?sort=citations&order=desc&limit=2');
    expect(app.mockPrisma.lobbyiste.findMany.mock.lastCall![0].where).toEqual({ id: { in: ['c', 'b'] } });
    expect(corps.data.map((l: { id: string; citationsCount: number; passagesCount: number }) => [l.id, l.citationsCount, l.passagesCount])).toEqual([['c', 9, 0], ['b', 0, 2]]);
  });

  it('une organisation non inscrite : ses amendements, ses groupes et la date du répertoire lu', async () => {
    app.mockPrisma.acteurCite.findFirst.mockResolvedValueOnce({ id: 'amf', nom: 'AMF', lobbyisteId: null });
    app.mockPrisma.$queryRaw.mockResolvedValueOnce([{ groupe: 'UCI', chambre: 'senat', amendements: 3 }]);
    app.mockPrisma.sourceState.findUnique.mockResolvedValueOnce({ lastCheckAt: '2026-12-25T04:26:15.000Z' });
    expect((await lire(app, '/acteurs/amf')).corps.data).toEqual({
      slug: 'amf', nom: 'AMF', lobbyisteId: null, amendementsCount: 627, groupes: [{ groupe: 'UCI', chambre: 'senat', amendements: 3 }], repertoireLuLe: '2026-12-25T04:26:15.000Z',
    });
    app.mockPrisma.acteurCite.findFirst.mockResolvedValueOnce(null);
    expect((await lire(app, '/acteurs/inconnue')).statut).toBe(404);
  });

  it('la fiche compte des amendements', async () => {
    app.mockPrisma.exerciceLobby.findMany.mockResolvedValue([]);
    app.mockPrisma.activiteLobby.findMany.mockResolvedValue([]);
    app.mockPrisma.secteur.findMany.mockResolvedValue([]);
    expect((await lire(app, `/${ID}`)).corps.data).toMatchObject({ amendementsCitantsCount: 627, concordancesCount: 2 });
  });

  it('les amendements citants excluent les antennes locales et les retraits', async () => {
    const { corps } = await lire(app, `/${ID}/amendements-citants?page=2&limit=10`);
    expect(corps.meta).toMatchObject({ total: 627, page: 2, hasNext: true });
    expect(corps.data[0]).toMatchObject({ phrase: 'Travaillé avec la FNSEA.', amendement: { uid: 'A1' } });
    expect(app.mockPrisma.amendementSource.findMany.mock.calls[0][0]).toMatchObject({
      where: { retireLe: null, nomTelQuel: null, acteur: { retireLe: null, lobbyisteId: ID } },
      skip: 10,
    });
  });

  it('les concordances ne sont que les relues « même mesure » de l’organisation', async () => {
    app.mockPrisma.amendement.findMany.mockResolvedValue([{ ...amendement, exposeSommaire: 'secret', dispositif: null, concordances: [] }]);
    app.mockPrisma.amendement.count.mockResolvedValue(1);
    const { corps } = await lire(app, `/${ID}/concordances`);
    expect(app.mockPrisma.amendement.findMany.mock.calls[0][0].where).toEqual({
      concordances: { some: { sens: 'meme', retireLe: null, activite: { masquee: null, lobbyisteId: ID } } },
    });
    expect(corps.data[0].amendement).not.toHaveProperty('exposeSommaire');
  });

  it('un amendement : le fait porte sur le jumeau, avec son auteur', async () => {
    const source = { relation: 'source', phrase: 'Travaillé avec la FNSEA.', nomTelQuel: null, acteur: { id: 'fnsea', nom: 'FNSEA', lobbyisteId: ID } };
    app.mockPrisma.amendement.findUnique.mockResolvedValue({
      uid: 'A0', auteurRef: 'PA1', exposeSommaire: null, dispositif: null, sourcesCitees: [], concordances: [],
      jumeauxCitants: [
        { niveau: 'copie', citant: { ...amendement, auteurRef: 'PA2', sourcesCitees: [source] } },
        { niveau: 'mesure', citant: { ...amendement, uid: 'A2', auteurRef: 'PA1', sourcesCitees: [source] } },
      ],
    });
    const { data } = (await lire(app, '/amendements/A0')).corps;
    expect(data.sources).toEqual([]);
    expect(data.jumeauxCitants.map((j: { uid: string; niveau: string; memeAuteur: boolean }) => [j.uid, j.niveau, j.memeAuteur])).toEqual([['A1', 'copie', false], ['A2', 'mesure', true]]);
    expect(data.jumeauxCitants[0].sources[0].acteur.slug).toBe('fnsea');
    expect(data.jumeauxCitants[0]).not.toHaveProperty('auteurRef');
  });

  it('404 sur un amendement ou une organisation inconnus', async () => {
    app.mockPrisma.amendement.findUnique.mockResolvedValue(null);
    app.mockPrisma.lobbyiste.findUnique.mockResolvedValue(null);
    expect((await lire(app, '/amendements/inconnu')).statut).toBe(404);
    expect((await lire(app, `/${ID}/amendements-citants`)).statut).toBe(404);
    expect((await lire(app, `/${ID}/concordances`)).statut).toBe(404);
  });
});
