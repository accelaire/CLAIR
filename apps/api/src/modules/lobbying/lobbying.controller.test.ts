// =============================================================================
// Tests d'intégration : routes du répertoire des représentants d'intérêts
// =============================================================================

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, closeTestApp, TestApp } from '../../test/helpers/app.helper';
import { lobbyingRoutes } from './lobbying.controller';
import { parDecision } from './activites';
import { periodeDePublication } from './registre';

const ID = '49f04082-7635-412d-a76b-1cacea34230b';
const inscrite = { sortiDuRegistreLe: null };
const publiee = { retireeLe: null, lobbyiste: inscrite };
const retiree = { retireeLe: { not: null }, masquee: null };
const jour = (j: string) => new Date(`${j}T00:00:00Z`);

const organisation = (champs: object = {}) => ({
  id: ID, nom: 'BOURY TALLON & ASSOCIES', budgetAnnuel: 0, budgetLibelle: '< 10 000 euros', effectifDeclare: 14, sourceData: { brut: true },
  dateCessation: null, sortiDuRegistreLe: null, secteurs: [], nbActivites: 1713, _count: { activites: 4, clients: 80, mandats: 0 }, ...champs,
});
const activite = (champs: object = {}) => ({
  id: 'GVTUKD23', lobbyisteId: ID, objet: 'Défendre la filière', observation: 'Réunion', datePublication: jour('2026-03-28'),
  domaines: ['Agriculture', 'Santé', 'Eau'], secteurs: ['agriculture-agroalimentaire'],
  cibles: [
    { type: 'parlementaire', responsable: 'Député, sénateur…', organisme: null },
    { type: 'ministre', responsable: 'Membre du Gouvernement', organisme: 'Environnement, énergie et mer' },
  ],
  ciblesTypes: ['parlementaire', 'ministre'], ciblePrecision: null, decisions: ['Lois, y compris constitutionnelles'], actionsMenees: [], actionPrecision: null,
  enPropre: false, tiers: Array.from({ length: 12 }, (_, i) => `CLIENT ${i}`), createdAt: jour('2026-12-25'), updatedAt: jour('2026-12-25'),
  exercice: { dateDebut: jour('2025-04-01'), dateFin: jour('2026-03-31') }, ...champs,
});
const exercice = (id: number, fin: string, montantLibelle: string | null, montantMin: number | null) => ({
  id, dateDebut: jour(`${Number(fin.slice(0, 4)) - 1}-04-01`), dateFin: jour(fin), montantLibelle, montantMin, montantMax: null, effectif: 2,
  sansActivite: false, defautDeclaration: false, datePublication: null, _count: { activites: 3 },
});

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
    const { lobbyiste, activiteLobby, exerciceLobby, clientLobby, secteur } = app.mockPrisma;
    lobbyiste.findUnique.mockReset().mockResolvedValue(organisation());
    lobbyiste.findMany.mockReset().mockResolvedValue([]);
    lobbyiste.count.mockResolvedValue(3981);
    activiteLobby.findMany.mockReset().mockResolvedValue([activite()]);
    activiteLobby.findFirst.mockReset().mockResolvedValue(null);
    activiteLobby.count.mockReset().mockResolvedValue(1713);
    exerciceLobby.findMany.mockReset().mockResolvedValue([]);
    clientLobby.findMany.mockReset().mockResolvedValue([]);
    clientLobby.count.mockReset().mockResolvedValue(0);
    secteur.findMany.mockReset().mockResolvedValue([{ id: 'agriculture-agroalimentaire', label: 'Agriculture, agroalimentaire' }]);
  });
  const lire = async (url: string) => {
    const r = await app.inject({ method: 'GET', url: `/api/v1/lobbying${url}` });
    return { statut: r.statusCode, corps: r.json() };
  };

  it('la fiche donne le nombre réel d’activités et le dernier exercice déclaré', async () => {
    app.mockPrisma.exerciceLobby.findMany.mockResolvedValue([
      exercice(3, '2027-03-31', null, null),
      exercice(2, '2026-03-31', '< 10 000 euros', 0),
      exercice(1, '2023-03-31', '> = 4 750 000 euros et < 5 000 000 euros', 4_750_000),
    ]);
    const { statut, corps } = await lire(`/${ID}`);
    expect(statut).toBe(200);
    expect(corps.data).toMatchObject({ actionsCount: 1713, clientsCount: 80, mandatsCount: 0, activitesRetireesCount: 4 });
    expect(corps.data.dernierExercice).toMatchObject({ id: 2, montantMin: 0, montantLibelle: '< 10 000 euros', activitesCount: 3 });
    expect(corps.data.exercices).toHaveLength(3);
    expect(corps.data).not.toHaveProperty('sourceData');
  });

  it('une organisation sortie du répertoire dit sa sortie, et rien de ses déclarations', async () => {
    app.mockPrisma.lobbyiste.findUnique.mockResolvedValue(
      organisation({ sortiDuRegistreLe: jour('2026-12-24'), dateCessation: jour('2020-12-31'), motifCessation: 'CESSATION' }),
    );
    const { statut, corps } = await lire(`/${ID}`);
    expect(statut).toBe(200);
    expect(corps.data).toMatchObject({
      sortiDuRegistreLe: '2026-12-24T00:00:00.000Z', dateCessation: '2020-12-31T00:00:00.000Z', motifCessation: 'CESSATION',
      budgetAnnuel: null, budgetLibelle: null, dernierExercice: null, exercices: [], actions: [], actionsCount: 0, activitesRetireesCount: 4,
    });
    expect(app.mockPrisma.activiteLobby.findMany).not.toHaveBeenCalled();
  });

  it('une organisation inconnue répond 404 partout', async () => {
    app.mockPrisma.lobbyiste.findUnique.mockResolvedValue(null);
    for (const suite of ['', '/activites', '/actions', '/clients', '/mandats']) expect((await lire(`/${ID}${suite}`)).statut).toBe(404);
    expect((await lire('/activites/INCONNUE')).statut).toBe(404);
  });

  it('une activité montre toutes ses cibles, et ni « resultat », ni « budget », ni « dateFin »', async () => {
    const a = (await lire(`/${ID}/activites`)).corps.data[0];
    expect(a.cibles.map((c: { type: string }) => c.type)).toEqual(['parlementaire', 'ministre']);
    expect(a).toMatchObject({
      id: 'GVTUKD23', observation: 'Réunion', exerciceDebut: '2025-04-01T00:00:00.000Z', exerciceFin: '2026-03-31T00:00:00.000Z', tiersCount: 12,
      secteursList: [{ slug: 'agriculture-agroalimentaire', label: 'Agriculture, agroalimentaire' }],
    });
    expect(a.tiers).toHaveLength(10);
    for (const champ of ['resultat', 'budget', 'dateFin', 'parlementaire', 'empreinte']) expect(a).not.toHaveProperty(champ);
  });

  it('les anciens champs et les anciennes adresses répondent encore', async () => {
    for (const url of ['/actions', '/actions/recent', `/${ID}/actions`]) {
      const { statut, corps } = await lire(url);
      expect(statut).toBe(200);
      expect(corps.data[0]).toMatchObject({
        description: '[Agriculture, Santé] Défendre la filière', dateDebut: '2026-03-28T00:00:00.000Z', cible: 'parlementaire', cibleNom: 'Député, sénateur…',
        texteVise: 'Lois, y compris constitutionnelles', texteViseNom: 'Lois, y compris constitutionnelles',
      });
    }
  });

  it('une fiche d’activité donne tous ses mandants', async () => {
    app.mockPrisma.activiteLobby.findFirst.mockResolvedValue(activite());
    const { corps } = await lire('/activites/GVTUKD23');
    expect(corps.data.tiers).toHaveLength(12);
    expect(app.mockPrisma.activiteLobby.findFirst.mock.calls[0]![0].where).toEqual({ id: 'GVTUKD23', OR: [publiee, retiree] });
  });

  it('filtre les dates de publication côté serveur, bornes incluses, tri total', async () => {
    const { corps } = await lire(`/${ID}/activites?dateFrom=2026-01-01&dateTo=2026-03-31&cible=ministre`);
    expect(corps.meta).toMatchObject({ total: 1713, page: 1, limit: 20, hasNext: true });
    const { where, orderBy } = app.mockPrisma.activiteLobby.findMany.mock.calls[0]![0];
    expect(where).toEqual({
      lobbyisteId: ID,
      ...publiee,
      ciblesTypes: { has: 'ministre' },
      datePublication: { gte: jour('2026-01-01'), lte: jour('2026-03-31') },
    });
    expect(orderBy.at(-1)).toEqual({ id: 'asc' });
  });

  it('les fiches retirées se demandent à part, organisation sortie comprise, sans les masquées', async () => {
    app.mockPrisma.activiteLobby.findMany.mockResolvedValue([activite({ retireeLe: jour('2026-12-24'), dernierePresenceLe: jour('2026-08-26') })]);
    const { corps } = await lire(`/${ID}/activites?retirees=true`);
    expect(app.mockPrisma.activiteLobby.findMany.mock.calls[0]![0].where).toEqual({ lobbyisteId: ID, ...retiree });
    expect(corps.data[0]).toMatchObject({ retireeLe: '2026-12-24T00:00:00.000Z', dernierePresenceLe: '2026-08-26T00:00:00.000Z' });
  });

  it('la liste des activités filtre par domaines, décision et type de cible', async () => {
    expect((await lire('/activites?secteurs=eau,sante&decision=lois&cible=autorite&sort=lobbyiste')).statut).toBe(200);
    const { where, orderBy } = app.mockPrisma.activiteLobby.findMany.mock.calls[0]![0];
    expect(where).toEqual({
      ...publiee,
      secteurs: { hasEvery: ['eau', 'sante'] },
      ciblesTypes: { has: 'autorite' },
      decisions: { hasSome: ['Lois, y compris constitutionnelles'] },
    });
    expect(orderBy).toEqual([{ lobbyiste: { nom: 'desc' } }, { id: 'asc' }]);
    expect((await lire('/activites?cible=api')).statut).toBe(400);
  });

  it('les clients : lien vers les seuls inscrits, relation terminée signalée', async () => {
    const lie = { id: 'x', nom: 'EDF', categorieLibelle: null, siteWeb: null };
    const client = (champs: object) => ({ id: '1', nom: 'CLIENT', ancien: false, dateAjout: null, dateCessation: null, lobbyiste: null, cabinet: lie, ...champs });
    app.mockPrisma.clientLobby.findMany.mockResolvedValue([
      client({ nom: 'EDF SA', lobbyiste: { ...lie, sortiDuRegistreLe: null } }),
      client({ dateCessation: jour('2020-01-01'), lobbyiste: { ...lie, sortiDuRegistreLe: jour('2026-12-24') } }),
    ]);
    const { corps } = await lire(`/${ID}/clients`);
    expect(corps.data[0]).toMatchObject({ nom: 'EDF SA', ancien: false, lobbyiste: { id: 'x', nom: 'EDF' } });
    expect(corps.data[1]).toMatchObject({ ancien: true, lobbyiste: null });
    expect(app.mockPrisma.clientLobby.findMany.mock.calls[0]![0].where).toEqual({ cabinetId: ID, retireLe: null, cabinet: inscrite });
    await lire(`/${ID}/mandats`);
    expect(app.mockPrisma.clientLobby.findMany.mock.calls[1]![0].where).toEqual({ lobbyisteId: ID, retireLe: null, cabinet: inscrite });
  });

  it('la liste ne porte que sur les inscrites, et cherche aussi le nom d’usage et le sigle', async () => {
    expect((await lire('?type=autre&sort=budget&order=asc&search=unapei')).statut).toBe(200);
    const { where, orderBy } = app.mockPrisma.lobbyiste.findMany.mock.calls[0]![0];
    const contient = { contains: 'unapei', mode: 'insensitive' };
    expect(where).toEqual({ ...inscrite, type: 'autre', OR: [{ nom: contient }, { nomUsage: contient }, { sigle: contient }] });
    expect(orderBy).toEqual([{ budgetAnnuel: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }]);
  });
});

describe('filtres', () => {
  it('pas de borne, pas de filtre de dates', () => {
    expect(periodeDePublication()).toEqual({});
  });
  it('une décision se cherche par une partie de son libellé, une inconnue ne trouve rien', () => {
    expect(parDecision('marchés')).toEqual({ decisions: { hasSome: ["Marchés publics d'une valeur supérieure aux seuils européens"] } });
    expect(parDecision('loi de finances')).toEqual({ decisions: { hasSome: [] } });
  });
});
