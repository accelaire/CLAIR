// =============================================================================
// Tests d'intégration : routes du comparateur des gouvernements (G5, #157)
// =============================================================================

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, closeTestApp, TestApp } from '../../test/helpers/app.helper';
import { gouvernementsRoutes } from './gouvernements.controller';

const d = (j: string) => new Date(`${j}T00:00:00Z`);
const pm = { slug: 'pm', acteurUid: 'PA1', civilite: 'M.', prenom: 'P', nom: 'PM', parlementaire: null, photoUrl: null, photoAuteur: null, photoLicence: null, photoLicenceUrl: null, photoSource: null };
const gouvernement = (id: string, slug: string, debut: string, fin: string | null) => ({
  id,
  uid: id,
  slug,
  numero: 1,
  dateDebut: d(debut),
  dateFin: fin ? d(fin) : null,
  postes: [{ rangProtocolaire: 1, dateDebut: d(debut), uid: `PM-${id}`, membreId: `M-${id}`, membre: { ...pm, acteurUid: `PA-${id}`, nom: slug } }],
});

describe('Comparateur des gouvernements : routes', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await buildTestApp({
      routes: async (fastify) => {
        await fastify.register(gouvernementsRoutes, { prefix: '/api/v1/gouvernements' });
      },
    });
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  beforeEach(() => {
    app.mockRedis._clear();
    app.mockPrisma.gouvernement.findMany.mockResolvedValue([
      gouvernement('G1', 'fillon-2', '2007-06-18', '2010-11-13'),
      gouvernement('G2', 'barnier', '2024-09-06', '2024-12-13'),
    ]);
    app.mockPrisma.presidence.findMany.mockResolvedValue([]);
    app.mockPrisma.membreGouvernement.findMany.mockResolvedValue([]);
    app.mockPrisma.posteMinisteriel.findMany.mockResolvedValue([]);
    app.mockPrisma.sourceState.findUnique.mockResolvedValue(null);
    app.mockPrisma.$queryRaw.mockResolvedValue([]);
  });

  it.each([
    ['un seul gouvernement', 'barnier'],
    ['deux fois le même', 'barnier,barnier'],
    ['plus de quatre', 'a,b,c,d,e'],
  ])('refuse %s (400)', async (_cas, slugs) => {
    const r = await app.inject({ method: 'GET', url: `/api/v1/gouvernements/comparer?slugs=${slugs}` });
    expect(r.statusCode).toBe(400);
  });

  it('refuse un gouvernement inconnu et le nomme (400)', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/v1/gouvernements/comparer?slugs=barnier,inconnu' });
    expect(r.statusCode).toBe(400);
    expect(JSON.parse(r.body).message).toContain('inconnu');
  });

  it('rend les gouvernements dans l’ordre demandé, chaque bloc avec sa couverture', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/v1/gouvernements/comparer?slugs=barnier,fillon-2' });
    expect(r.statusCode).toBe(200);
    const body = JSON.parse(r.body);
    expect(body.data.map((x: { gouvernement: { slug: string } }) => x.gouvernement.slug)).toEqual(['barnier', 'fillon-2']);
    const [barnier, fillon] = body.data;
    expect(barnier.textes.couverture.etat).toBe('complete');
    expect(barnier.textes.valeurs.portes).toBe(0);
    // Avant juin 2017 : les textes de DOSLEG, partiels (G6, étape 3) ; la censure depuis 1959 (étape 5).
    expect(fillon.textes.couverture).toEqual({ etat: 'partielle', perimetre: 'projets déposés au Sénat, et projets de l’Assemblée transmis au Sénat' });
    expect(fillon.censure.couverture).toEqual({ etat: 'complete', perimetre: null });
    expect(fillon.censure.valeurs).not.toBeNull();
    // Questions : le Sénat seul avant juin 2017 (G6, étape 2), partielles.
    expect(fillon.questions.couverture).toEqual({ etat: 'partielle', perimetre: 'Sénat seul' });
    expect(fillon.composition.couverture.etat).toBe('complete');
    expect(body.couvertures.map((c: { indicateur: string }) => c.indicateur)).toContain('questions');
  });

  it('refuse un membre inconnu (400)', async () => {
    app.mockPrisma.membreGouvernement.findMany.mockResolvedValue([]);
    const r = await app.inject({ method: 'GET', url: '/api/v1/gouvernements/membres/comparer?slugs=a,b' });
    expect(r.statusCode).toBe(400);
  });
});
