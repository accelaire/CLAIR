// =============================================================================
// Tests unitaires - Service Parlementaires
// =============================================================================

import { describe, it, expect, beforeEach } from 'vitest';
import { ParlementairesService } from './parlementaires.service';
import { createMockPrismaClient, createMockRedisClient } from '../../test/mocks';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import { INTERVENTIONS_DE_FOND } from '../../utils/interventions';
import {
  mockParlementaireWithRelations,
  mockParlementaireList,
  mockVote,
} from '../../test/fixtures';

describe('ParlementairesService', () => {
  let service: ParlementairesService;
  let mockPrisma: ReturnType<typeof createMockPrismaClient>;
  let mockRedis: ReturnType<typeof createMockRedisClient>;

  beforeEach(() => {
    mockPrisma = createMockPrismaClient();
    mockRedis = createMockRedisClient();
    service = new ParlementairesService(
      mockPrisma as unknown as PrismaClient,
      mockRedis as unknown as Redis,
    );

    // Clear Redis mock store between tests
    mockRedis._clear();
  });

  describe('getParlementaires', () => {
    const defaultQuery = {
      page: 1,
      limit: 20,
      actif: true,
      sort: 'nom' as const,
      order: 'asc' as const,
      periode: 'mandat' as const,
    };

    it('devrait retourner la liste paginée des parlementaires', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue(mockParlementaireList);
      mockPrisma.parlementaire.count.mockResolvedValue(2);

      const result = await service.getParlementaires(defaultQuery);

      expect(result.data).toHaveLength(2);
      expect(result.meta.total).toBe(2);
      expect(result.meta.page).toBe(1);
      expect(result.meta.limit).toBe(20);
      expect(result.meta.hasNext).toBe(false);
      expect(result.meta.hasPrev).toBe(false);
    });

    it('classe d’abord les élus notés sur assez de scrutins, dans les deux sens de tri', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue(mockParlementaireList);
      mockPrisma.parlementaire.count.mockResolvedValue(2);

      for (const [order, periode, cle] of [
        ['desc', 'mandat', 'statsClassable'],
        ['asc', 'mandat', 'statsClassable'],
        ['desc', 'carriere', 'statsCarriereClassable'],
      ] as const) {
        mockPrisma.parlementaire.findMany.mockClear();
        await service.getParlementaires({ ...defaultQuery, sort: 'presence', order, periode });
        const { orderBy } = mockPrisma.parlementaire.findMany.mock.calls[0]![0] as { orderBy: object[] };
        expect(orderBy[0]).toEqual({ [cle]: 'desc' });
      }

      // Un tri sans taux n'en dépend pas.
      mockPrisma.parlementaire.findMany.mockClear();
      await service.getParlementaires({ ...defaultQuery, sort: 'nom' });
      const { orderBy } = mockPrisma.parlementaire.findMany.mock.calls[0]![0] as { orderBy: object[] };
      expect(orderBy[0]).toEqual({ nom: 'asc' });
    });

    it('devrait retourner les données du cache si disponibles', async () => {
      const cachedData = {
        data: [{ id: 'cached-1', nom: 'Cached' }],
        meta: { total: 1, page: 1, limit: 20, totalPages: 1, hasNext: false, hasPrev: false },
      };

      // Pre-populate cache
      const cacheKey = `parlementaires:list:${JSON.stringify(defaultQuery)}`;
      await mockRedis.set(cacheKey, JSON.stringify(cachedData));

      const result = await service.getParlementaires(defaultQuery);

      expect(result).toEqual(cachedData);
      expect(mockPrisma.parlementaire.findMany).not.toHaveBeenCalled();
    });

    it('devrait filtrer par groupe', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue([]);
      mockPrisma.parlementaire.count.mockResolvedValue(0);

      await service.getParlementaires({ ...defaultQuery, groupe: 'renaissance' });

      expect(mockPrisma.parlementaire.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            groupe: { slug: 'renaissance' },
          }),
        })
      );
    });

    it('devrait filtrer par département', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue([]);
      mockPrisma.parlementaire.count.mockResolvedValue(0);

      await service.getParlementaires({ ...defaultQuery, departement: '75' });

      expect(mockPrisma.parlementaire.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            circonscription: { departement: '75' },
          }),
        })
      );
    });

    it('devrait appliquer la recherche textuelle', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue([]);
      mockPrisma.parlementaire.count.mockResolvedValue(0);

      await service.getParlementaires({ ...defaultQuery, search: 'dupont' });

      expect(mockPrisma.parlementaire.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.any(Array),
          }),
        })
      );
    });

    it('trie la présence des sénateurs sur les votes solennels, sans seuil de scrutins, sans valeur en dernier (#108)', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue([]);
      mockPrisma.parlementaire.count.mockResolvedValue(0);

      await service.getParlementaires({ ...defaultQuery, sort: 'presence', order: 'desc' }, 'senat');

      expect(mockPrisma.parlementaire.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ chambre: 'senat' }),
          orderBy: [{ statsPresenceSolennel: { sort: 'desc', nulls: 'last' } }, { nom: 'asc' }, { id: 'asc' }],
        })
      );

      // La loyauté des sénateurs garde le seuil.
      mockPrisma.parlementaire.findMany.mockClear();
      await service.getParlementaires({ ...defaultQuery, sort: 'loyaute', order: 'desc' }, 'senat');
      const { orderBy } = mockPrisma.parlementaire.findMany.mock.calls[0]![0] as { orderBy: object[] };
      expect(orderBy[0]).toEqual({ statsClassable: 'desc' });
    });

    it('en période carrière, trie et affiche les chiffres de carrière, ceux de la fiche (#108)', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue([
        {
          id: 'p1',
          chambre: 'senat',
          statsPresence: 100,
          statsPresenceSolennel: 85,
          statsLoyaute: 97,
          statsParticipation: 120,
          statsScrutins: 120,
          statsClassable: true,
          statsCarrierePresence: 99,
          statsCarrierePresenceSolennel: 89,
          statsCarriereLoyaute: 98,
          statsCarriereParticipation: 1621,
          statsCarriereScrutins: 1631,
          statsCarriereClassable: true,
          statsInterventions: 560,
          statsAmendements: 370,
          statsCalculatedAt: new Date(),
        },
      ]);
      mockPrisma.parlementaire.count.mockResolvedValue(1);

      const res = await service.getParlementaires({ ...defaultQuery, sort: 'presence', order: 'desc', periode: 'carriere' }, 'senat');

      const { orderBy } = mockPrisma.parlementaire.findMany.mock.calls[0]![0] as { orderBy: object[] };
      expect(orderBy[0]).toEqual({ statsCarrierePresenceSolennel: { sort: 'desc', nulls: 'last' } });
      expect(res.data[0]!.stats).toMatchObject({ presence: 99, presenceSolennel: 89, loyaute: 98, participation: 1621, scrutins: 1631 });
    });

    it('ne classe que les députés par présence toutes chambres confondues (#108)', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue([]);
      mockPrisma.parlementaire.count.mockResolvedValue(0);

      await service.getParlementaires({ ...defaultQuery, sort: 'presence', order: 'desc' });

      expect(mockPrisma.parlementaire.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ chambre: 'assemblee' }),
          orderBy: [
            { statsClassable: 'desc' },
            { statsPresence: { sort: 'desc', nulls: 'last' } },
            { nom: 'asc' },
            { id: 'asc' },
          ],
        })
      );
    });

    it('garde les deux chambres pour un autre tri', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue([]);
      mockPrisma.parlementaire.count.mockResolvedValue(0);

      await service.getParlementaires({ ...defaultQuery, sort: 'loyaute', order: 'desc' });

      const where = mockPrisma.parlementaire.findMany.mock.calls[0]![0].where;
      expect(where).not.toHaveProperty('chambre');
    });

    it('devrait forcer la chambre si spécifiée', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue([]);
      mockPrisma.parlementaire.count.mockResolvedValue(0);

      await service.getParlementaires(defaultQuery, 'senat');

      expect(mockPrisma.parlementaire.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            chambre: 'senat',
          }),
        })
      );
    });

    it('devrait calculer correctement la pagination', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue([]);
      mockPrisma.parlementaire.count.mockResolvedValue(100);

      const result = await service.getParlementaires({ ...defaultQuery, page: 3, limit: 20 });

      expect(result.meta.totalPages).toBe(5);
      expect(result.meta.hasNext).toBe(true);
      expect(result.meta.hasPrev).toBe(true);
    });

    it('devrait exposer les compteurs de relations en propriétés nommées', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue(mockParlementaireList);
      mockPrisma.parlementaire.count.mockResolvedValue(2);
      mockPrisma.vote.groupBy.mockResolvedValue([
        { parlementaireId: 'parl-1', _count: { _all: 150 } },
        { parlementaireId: 'parl-2', _count: { _all: 145 } },
      ]);
      mockPrisma.intervention.groupBy.mockResolvedValue([
        { parlementaireId: 'parl-1', _count: { _all: 42 } },
      ]);
      mockPrisma.amendement.groupBy.mockResolvedValue([
        { parlementaireId: 'parl-1', _count: { _all: 25 } },
      ]);

      const result = await service.getParlementaires(defaultQuery);

      expect(result.data[0]).toHaveProperty('votesCount', 150);
      expect(result.data[0]).toHaveProperty('interventionsCount', 42);
      expect(result.data[0]).toHaveProperty('amendementsCount', 25);
      expect(result.data[1]).toHaveProperty('votesCount', 145);
      // Absent du groupBy = 0, jamais undefined : Postgres n'émet pas de ligne
      // pour un parlementaire sans aucune intervention.
      expect(result.data[1]).toHaveProperty('interventionsCount', 0);
      expect(result.data[1]).toHaveProperty('amendementsCount', 0);
    });

    it('devrait borner les compteurs aux parlementaires de la page', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue(mockParlementaireList);
      mockPrisma.parlementaire.count.mockResolvedValue(2);

      await service.getParlementaires(defaultQuery);

      // Le garde-fou du correctif : sans le `where`, Prisma agrège la TOTALITÉ de
      // votes / interventions / amendements à chaque appel (cf. countRelationsForPage).
      const pageIds = mockParlementaireList.map((p) => p.id);
      for (const model of [mockPrisma.vote, mockPrisma.amendement]) {
        expect(model.groupBy).toHaveBeenCalledWith(
          expect.objectContaining({
            by: ['parlementaireId'],
            where: { parlementaireId: { in: pageIds } },
          })
        );
      }

      // Les interventions portent en plus le filtre des interventions de fond :
      // la mécanique de séance (syceron) et le chahut ne doivent jamais compter
      // dans le total affiché.
      expect(mockPrisma.intervention.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          by: ['parlementaireId'],
          where: { parlementaireId: { in: pageIds }, ...INTERVENTIONS_DE_FOND },
        })
      );
    });

    it('devrait mettre en cache le résultat', async () => {
      mockPrisma.parlementaire.findMany.mockResolvedValue(mockParlementaireList);
      mockPrisma.parlementaire.count.mockResolvedValue(2);

      await service.getParlementaires(defaultQuery);

      expect(mockRedis.setex).toHaveBeenCalledWith(
        expect.stringContaining('parlementaires:list'),
        3600, // CACHE_TTL
        expect.any(String)
      );
    });
  });

  describe('getParlementaireBySlug', () => {
    it('devrait retourner un parlementaire par son slug', async () => {
      mockPrisma.parlementaire.findUnique.mockResolvedValue(mockParlementaireWithRelations);

      const result = await service.getParlementaireBySlug('jean-dupont');

      expect(result).toBeDefined();
      expect(result?.slug).toBe('jean-dupont');
      expect(mockPrisma.parlementaire.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { slug: 'jean-dupont' },
        })
      );
    });

    it('donne la taille de ses listes, votes empêchés exclus (#129)', async () => {
      mockPrisma.parlementaire.findUnique.mockResolvedValue(mockParlementaireWithRelations);
      mockPrisma.intervention.count.mockResolvedValue(167);
      mockPrisma.amendement.count.mockResolvedValue(3);
      mockPrisma.question.count.mockResolvedValue(9);
      const sql: string[] = [];
      mockPrisma.$queryRawUnsafe.mockImplementation((q: string) => {
        sql.push(q);
        return Promise.resolve([{ n: q.includes('FROM votes v') ? 0 : 12 }]);
      });

      const result = await service.getParlementaireBySlug(mockParlementaireWithRelations.slug);

      expect(result.listes).toEqual({ votes: 0, interventions: 167, amendements: 12, amendementsDeposes: 3, questions: 9 });
      expect(mockPrisma.question.count).toHaveBeenCalledWith({ where: { parlementaireId: mockParlementaireWithRelations.id } });
      expect(mockPrisma.amendement.count).toHaveBeenCalledWith({ where: { parlementaireId: mockParlementaireWithRelations.id } });
      const votes = sql.find((q) => q.includes('FROM votes v'))!;
      expect(votes).toContain("v.position = 'absent'");
      // Tous les votes (lus dans l'index) moins les absences excusées : le
      // scrutin n'est joint que pour ces dernières.
      expect(votes).toContain('(SELECT COUNT(*) FROM votes WHERE parlementaire_id = $1)');
      expect(votes).toMatch(/- \(SELECT COUNT\(\*\)\s+FROM votes v\s+JOIN scrutins s/);
      expect(votes).not.toContain('NOT (');
      // Le WHERE de la liste écarte aussi une absence dont la condition vaut
      // NULL (sans statut_votant) : le retrait doit la compter.
      expect(votes).toContain('IS NOT FALSE');
      expect(sql.find((q) => q.includes('_AmendementCosignataires'))).toContain('UNION');
      expect(mockPrisma.intervention.count).toHaveBeenCalledWith({
        where: { parlementaireId: mockParlementaireWithRelations.id, seanceId: { not: null }, ...INTERVENTIONS_DE_FOND },
      });
    });

    it('devrait retourner null si non trouvé', async () => {
      mockPrisma.parlementaire.findUnique.mockResolvedValue(null);

      const result = await service.getParlementaireBySlug('inconnu');

      expect(result).toBeNull();
    });

    it('devrait retourner les données du cache si disponibles', async () => {
      const cachedData = { ...mockParlementaireWithRelations, cached: true };
      const cacheKey = 'parlementaire:jean-dupont:base';
      await mockRedis.set(cacheKey, JSON.stringify(cachedData));

      const result = await service.getParlementaireBySlug('jean-dupont');

      expect(result).toHaveProperty('cached', true);
      expect(mockPrisma.parlementaire.findUnique).not.toHaveBeenCalled();
    });

    it('devrait inclure les votes si demandé', async () => {
      mockPrisma.parlementaire.findUnique.mockResolvedValue({
        ...mockParlementaireWithRelations,
        votes: [mockVote],
      });

      await service.getParlementaireBySlug('jean-dupont', ['votes']);

      expect(mockPrisma.parlementaire.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            votes: expect.any(Object),
          }),
        })
      );
    });

    it('range ses présidences de l’Assemblée parmi ses fonctions, à la place de la ligne de l’enrichissement', async () => {
      const commission = {
        id: 'm-com', typeOrgane: 'COMPER', qualite: 'Membre', dateDebut: new Date('2024-07-10'), dateFin: null,
      };
      const bureau = {
        id: 'm-bureau', typeOrgane: 'BUREAU', qualite: "Président de l'Assemblée nationale",
        dateDebut: new Date('2024-07-18'), dateFin: null,
      };
      mockPrisma.parlementaire.findUnique.mockResolvedValue({
        ...mockParlementaireWithRelations,
        sexe: 'F',
        mandats: [bureau, commission],
      });
      mockPrisma.presidenceChambre.findMany.mockImplementation(async () => [
        {
          uid: 'PM845400', chambre: 'assemblee', sourceId: 'PA721908', dateDebut: new Date('2024-07-18'), dateFin: null,
          createdAt: new Date(), updatedAt: new Date(),
        },
        {
          uid: 'PM800479', chambre: 'assemblee', sourceId: 'PA721908', dateDebut: new Date('2022-06-28'), dateFin: new Date('2024-06-09'),
          createdAt: new Date(), updatedAt: new Date(),
        },
      ]);

      const result = await service.getParlementaireBySlug('jean-dupont');

      type Ligne = { id: string; qualite: string | null; sourceUid?: string | null };
      expect((result?.mandats as Ligne[]).map((m) => [m.id, m.qualite, m.sourceUid])).toEqual([
        ['presidence-assemblee-PM845400', 'Présidente de l’Assemblée nationale', 'PM845400'],
        ['m-com', 'Membre', undefined],
        ['presidence-assemblee-PM800479', 'Présidente de l’Assemblée nationale', 'PM800479'],
      ]);
    });
  });

  describe('getParlementaireById', () => {
    it('devrait retourner un parlementaire par son ID', async () => {
      mockPrisma.parlementaire.findUnique.mockResolvedValue(mockParlementaireWithRelations);

      const result = await service.getParlementaireById('parl-1');

      expect(result).toBeDefined();
      expect(mockPrisma.parlementaire.findUnique).toHaveBeenCalledWith({
        where: { id: 'parl-1' },
        include: {
          groupe: true,
          circonscription: true,
        },
      });
    });
  });

  describe('getParlementaireStats', () => {
    it('devrait retourner les stats pré-calculées si disponibles', async () => {
      mockPrisma.parlementaire.findUnique.mockResolvedValue({
        statsPresence: 85,
        statsPresenceSolennel: 92,
        statsLoyaute: 90,
        statsParticipation: 150,
        statsInterventions: 42,
        statsAmendements: 25,
        statsAmendementsAdoptes: 10,
        statsQuestions: 15,
        statsCalculatedAt: new Date(),
      });
      mockPrisma.question.groupBy.mockResolvedValue([
        { nature: 'ecrite', _count: { _all: 9 } },
        { nature: 'gouvernement', _count: { _all: 4 } },
      ]);

      const result = await service.getParlementaireStats('parl-1', 'assemblee');

      expect(result.presence).toBe(85);
      expect(result.presenceSolennel).toBe(92);
      expect(result.loyaute).toBe(90);
      expect(result.participation).toBe(150);
      expect(result.interventions).toBe(42);
      expect(result.amendements.proposes).toBe(25);
      expect(result.amendements.adoptes).toBe(10);
      // Questions au Gouvernement déposées (D4), comptées comme la liste de
      // l'onglet, et non la colonne du batch.
      expect(result.questions).toBe(13);
      expect(result.questionsParNature).toEqual({ ecrite: 9, orale: 0, gouvernement: 4 });
      expect(mockPrisma.question.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({ by: ['nature'], where: { parlementaireId: 'parl-1' } }),
      );
    });

    it('donne à part les prises de parole au banc du Gouvernement (#129)', async () => {
      mockPrisma.parlementaire.findUnique.mockResolvedValue({
        statsInterventions: 62,
        statsCalculatedAt: new Date(),
      });
      const sql: string[] = [];
      mockPrisma.$queryRawUnsafe.mockImplementation((q: string) => {
        sql.push(q);
        return Promise.resolve([{ n: 1025 }]);
      });

      const result = await service.getParlementaireStats('parl-1', 'assemblee');

      expect(result.interventions).toBe(62);
      expect(result.interventionsGouvernement).toBe(1025);
      expect(sql[0]).toContain("i.type = 'reponse_gouvernement'");
      expect(sql[0]).toContain('FROM postes_ministeriels pm');
      expect(sql[0]).toContain('i.reunion_id IS NULL');
    });

    it('devrait retourner les stats du cache si disponibles', async () => {
      const cachedStats = {
        presence: 80,
        presenceSolennel: 88,
        loyaute: 85,
        participation: 100,
        interventions: 30,
        amendements: { proposes: 20, adoptes: 5 },
        questions: 10,
      };

      await mockRedis.set('parlementaire:stats:parl-1', JSON.stringify(cachedStats));

      const result = await service.getParlementaireStats('parl-1', 'assemblee');

      expect(result).toEqual(cachedStats);
      expect(mockPrisma.parlementaire.findUnique).not.toHaveBeenCalled();
    });

    it('rend un taux sans scrutin à évaluer comme null, pas comme 0 %', async () => {
      // Sébastien Lecornu : sénateur un mois en 2020 sans quitter le
      // Gouvernement. Lui afficher 0 % de présence et de loyauté était faux.
      mockPrisma.parlementaire.findUnique.mockResolvedValue({
        statsPresence: null,
        statsPresenceSolennel: null,
        statsLoyaute: null,
        statsParticipation: null,
        statsInterventions: null,
        statsAmendements: null,
        statsAmendementsAdoptes: null,
        statsQuestions: null,
        statsCalculatedAt: new Date(),
      });

      const result = await service.getParlementaireStats('parl-1', 'assemblee');

      // Null : aucun scrutin où il pouvait voter, pas 0 % (#108).
      expect(result.presence).toBeNull();
      expect(result.presenceSolennel).toBeNull();
      expect(result.loyaute).toBeNull();
      // Les compteurs, eux, valent bien 0.
      expect(result.participation).toBe(0);
      expect(result.questions).toBe(0);
    });
  });

  // ===========================================================================
  // VOTES D'UN PARLEMENTAIRE
  // ===========================================================================

  describe('getParlementaireVotes', () => {
    const PARL = 'ac08f258-d040-4a0b-93c0-ebbe55dc9aec';
    const GROUPE = '4a306451-bd1f-4879-b9d1-56cc19bdd862';
    const baseQuery = { page: 1, limit: 20, dissidentOnly: false };

    /** Une ligne telle que la renvoie le SQL brut. */
    const voteRow = (overrides: Record<string, unknown> = {}) => ({
      id: 'vote-1',
      position: 'contre',
      groupe_position: 'pour',
      scrutin_id: 'scrutin-1',
      scrutin_numero: 1234,
      scrutin_chambre: 'assemblee',
      scrutin_session: null,
      scrutin_date: new Date('2024-03-14'),
      scrutin_titre: 'Titre du scrutin',
      scrutin_sort: 'adopte',
      scrutin_type_vote: 'ordinaire',
      scrutin_tags: ['sante'],
      scrutin_importance: 3,
      scrutin_nombre_pour: 100,
      scrutin_nombre_contre: 50,
      scrutin_nombre_abstention: 10,
      ...overrides,
    });

    /**
     * Les deux requêtes lancées en Promise.all : page puis comptage.
     * Le discriminant vise `COUNT(*)::int as total` et non `COUNT(*)` : la CTE
     * de majorité compte elle aussi, et confondrait les deux requêtes.
     */
    const mockQueries = (rows: unknown[], total: number) => {
      const sql: string[] = [];
      mockPrisma.$queryRawUnsafe.mockImplementation((q: string) => {
        sql.push(q);
        return Promise.resolve(q.includes('COUNT(*)::int as total') ? [{ total }] : rows);
      });
      return sql;
    };

    it('retourne les votes paginés avec la position du groupe', async () => {
      mockQueries([voteRow()], 42);

      const result = await service.getParlementaireVotes(PARL, GROUPE, baseQuery);

      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toMatchObject({
        id: 'vote-1',
        position: 'contre',
        groupePosition: 'pour',
      });
      expect(result.data[0].scrutin).toMatchObject({ id: 'scrutin-1', numero: 1234 });
      expect(result.meta).toMatchObject({ total: 42, page: 1, totalPages: 3, hasNext: true });
    });

    it('transmet une majorité absente telle quelle (groupe ex æquo)', async () => {
      mockQueries([voteRow({ groupe_position: null })], 1);

      const result = await service.getParlementaireVotes(PARL, GROUPE, baseQuery);

      // null ⇒ le front n'affiche pas de badge « dissident ».
      expect(result.data[0].groupePosition).toBeNull();
    });

    it('écarte des deux requêtes les absences d’un élu qui ne pouvait pas voter (#129)', async () => {
      for (const dissidentOnly of [false, true]) {
        const sql = mockQueries([voteRow()], 1);
        mockRedis._clear();
        await service.getParlementaireVotes(PARL, GROUPE, { ...baseQuery, dissidentOnly });
        expect(sql).toHaveLength(2);
        for (const q of sql) {
          // Seules les lignes « absent » sont visées, sur les trois sources d'EMPECHEMENTS.
          expect(q).toContain("NOT (\n    v.position = 'absent'");
          expect(q).toContain("v.statut_votant IN ('president_seance', 'gouvernement', 'president_assemblee')");
          expect(q).toContain('FROM presidences_chambre pc');
          expect(q).toContain('FROM postes_ministeriels pm');
        }
      }
    });

    it('retourne vide sans requête SQL si dissidentOnly et pas de groupe', async () => {
      const result = await service.getParlementaireVotes(PARL, null, {
        ...baseQuery,
        dissidentOnly: true,
      });

      expect(result.data).toEqual([]);
      expect(result.meta.total).toBe(0);
      expect(mockPrisma.$queryRawUnsafe).not.toHaveBeenCalled();
    });

    // -------------------------------------------------------------------------
    // Les deux régimes de requête
    // -------------------------------------------------------------------------

    it('sélectionne la page AVANT de calculer la majorité en affichage simple', async () => {
      const sql = mockQueries([voteRow()], 1);

      await service.getParlementaireVotes(PARL, GROUPE, baseQuery);

      const [votes, count] = sql;
      expect(votes).toContain('WITH page AS');
      expect(votes).toContain('AND gv.scrutin_id IN (SELECT scrutin_id FROM page)');
      // Le comptage n'a aucune condition sur la majorité : la CTE y serait un
      // agrégat calculé pour rien.
      expect(count).not.toContain('group_majority');
    });

    it('garde la CTE complète des deux côtés quand dissidentOnly filtre dessus', async () => {
      const sql = mockQueries([voteRow()], 1);

      await service.getParlementaireVotes(PARL, GROUPE, {
        ...baseQuery,
        dissidentOnly: true,
      });

      const [votes, count] = sql;
      // Un filtre s'applique avant la pagination : borner la CTE à la page
      // écarterait des votes dissidents des pages suivantes.
      expect(votes).not.toContain('IN (SELECT scrutin_id FROM page)');
      expect(votes).toContain('group_majority');
      expect(count).toContain('group_majority');
      expect(count).toContain('gm.majority_position IS NOT NULL');
    });

    it('applique les filtres position, tag et dates en paramètres liés', async () => {
      const sql = mockQueries([voteRow()], 1);

      await service.getParlementaireVotes(PARL, GROUPE, {
        ...baseQuery,
        position: 'contre',
        tag: 'sante',
        dateFrom: new Date('2024-01-01'),
        dateTo: new Date('2024-12-31'),
      });

      expect(sql[0]).toContain('v.position = $2');
      expect(sql[0]).toContain('$3 = ANY(s.tags)');
      expect(sql[0]).toContain('s.date >= $4');
      expect(sql[0]).toContain('s.date <= $5');
      const params = mockPrisma.$queryRawUnsafe.mock.calls[0].slice(1);
      expect(params[0]).toBe(PARL);
      expect(params[1]).toBe('contre');
      expect(params[2]).toBe('sante');
    });

    // -------------------------------------------------------------------------
    // Cache
    // -------------------------------------------------------------------------

    it('sert le cache sans toucher à la base', async () => {
      mockQueries([voteRow()], 1);
      await service.getParlementaireVotes(PARL, GROUPE, baseQuery);
      mockPrisma.$queryRawUnsafe.mockClear();

      const result = await service.getParlementaireVotes(PARL, GROUPE, baseQuery);

      expect(mockPrisma.$queryRawUnsafe).not.toHaveBeenCalled();
      expect(result.data).toHaveLength(1);
    });

    it('sépare les entrées de cache par page et par filtre', async () => {
      mockQueries([voteRow()], 1);

      await service.getParlementaireVotes(PARL, GROUPE, baseQuery);
      await service.getParlementaireVotes(PARL, GROUPE, { ...baseQuery, page: 2 });
      await service.getParlementaireVotes(PARL, GROUPE, { ...baseQuery, position: 'pour' });
      await service.getParlementaireVotes(PARL, GROUPE, { ...baseQuery, dissidentOnly: true });

      const cles = [...mockRedis._store.keys()].filter((k) => k.startsWith('parlementaire:votes:'));
      expect(cles).toHaveLength(4);
    });

    it('distingue deux groupes courants : ils servent de repli au mandat d’époque', async () => {
      mockQueries([voteRow()], 1);

      await service.getParlementaireVotes(PARL, GROUPE, baseQuery);
      await service.getParlementaireVotes(PARL, '99999999-8888-7777-6666-555555555555', baseQuery);

      const cles = [...mockRedis._store.keys()].filter((k) => k.startsWith('parlementaire:votes:'));
      expect(cles).toHaveLength(2);
    });

    it('purge le cache des votes à l’invalidation du parlementaire', async () => {
      mockQueries([voteRow()], 1);
      await service.getParlementaireVotes(PARL, GROUPE, baseQuery);
      await service.getParlementaireVotes(PARL, GROUPE, { ...baseQuery, page: 2 });
      mockPrisma.parlementaire.findUnique.mockResolvedValue({ slug: 'un-depute' });

      await service.invalidateCache(PARL);

      const restants = [...mockRedis._store.keys()].filter((k) =>
        k.startsWith(`parlementaire:votes:${PARL}:`),
      );
      expect(restants).toEqual([]);
    });

    it('ne purge pas les votes d’un autre parlementaire (cas témoin)', async () => {
      mockQueries([voteRow()], 1);
      const AUTRE = '11111111-2222-3333-4444-555555555555';
      await service.getParlementaireVotes(PARL, GROUPE, baseQuery);
      await service.getParlementaireVotes(AUTRE, GROUPE, baseQuery);
      mockPrisma.parlementaire.findUnique.mockResolvedValue({ slug: 'un-depute' });

      await service.invalidateCache(PARL);

      const restants = [...mockRedis._store.keys()].filter((k) =>
        k.startsWith('parlementaire:votes:'),
      );
      expect(restants).toHaveLength(1);
      expect(restants[0]).toContain(AUTRE);
    });
  });

  describe('getParlementaireVotesParDossier', () => {
    const PARL = 'ac08f258-d040-4a0b-93c0-ebbe55dc9aec';
    const GROUPE = '4a306451-bd1f-4879-b9d1-56cc19bdd862';
    const baseQuery = { page: 1, limit: 20, dissidentOnly: false };

    /** Une ligne telle que la renvoie le SQL brut. */
    const groupeRow = (overrides: Record<string, unknown> = {}) => ({
      dossier_id: 'dossier-1',
      dossier_uid: 'DLR5L17N54951',
      dossier_titre: 'Projet de loi de finances',
      dossier_titre_court: 'PLF 2026',
      nb_votes: 12,
      pour: 7,
      contre: 3,
      abstention: 1,
      absent: 1,
      dissidents: 2,
      sur_ensemble: 1,
      sur_articles: 4,
      sur_amendements: 6,
      sur_motions: 0,
      dernier_vote: new Date('2025-12-10'),
      ensemble: [
        {
          scrutinId: 'scrutin-1',
          numero: 1234,
          chambre: 'assemblee',
          session: null,
          date: '2025-12-10',
          titre: 'Ensemble du projet de loi',
          sort: 'adopte',
          position: 'pour',
          groupePosition: 'contre',
        },
      ],
      total: 41,
      total_dossiers: 40,
      total_votes: 512,
      ...overrides,
    });

    const mockQuery = (rows: unknown[]) => {
      const sql: string[] = [];
      mockPrisma.$queryRawUnsafe.mockImplementation((q: string) => {
        sql.push(q);
        return Promise.resolve(rows);
      });
      return sql;
    };

    it('regroupe les votes par dossier', async () => {
      mockQuery([groupeRow()]);

      const result = await service.getParlementaireVotesParDossier(PARL, GROUPE, baseQuery);

      expect(result.data[0]).toMatchObject({
        dossier: { uid: 'DLR5L17N54951', titre: 'Projet de loi de finances', titreCourt: 'PLF 2026' },
        nbVotes: 12,
        positions: { pour: 7, contre: 3, abstention: 1, absent: 1 },
        dissidents: 2,
        parNature: { ensemble: 1, article: 4, amendement: 6, motion: 0, autre: 1 },
      });
      expect(result.data[0].ensemble[0]).toMatchObject({
        position: 'pour',
        groupePosition: 'contre',
        scrutin: { id: 'scrutin-1', numero: 1234 },
      });
      expect(result.meta).toMatchObject({ total: 41, totalDossiers: 40, totalVotes: 512, totalPages: 3, hasNext: true });
    });

    it('pagine les dossiers AVANT de calculer la majorité en affichage simple', async () => {
      const sql = mockQuery([groupeRow()]);

      await service.getParlementaireVotesParDossier(PARL, GROUPE, baseQuery);

      expect(sql).toHaveLength(1);
      const q = sql[0]!;
      // La majorité ne porte que sur les scrutins des dossiers de la page :
      // calculée sur toute la carrière, elle relisait les votes de tous les
      // collègues sur des milliers de scrutins.
      expect(q).toContain('AND gv.scrutin_id IN (SELECT scrutin_id FROM votes_page)');
      expect(q.indexOf('page AS')).toBeLessThan(q.indexOf('group_majority AS'));
      // Le dossier n'est lu que pour les lignes de la page.
      const page = q.slice(q.indexOf('page AS'), q.indexOf('votes_page AS'));
      expect(page).toContain('LIMIT 20 OFFSET 0');
      expect(page).not.toContain('dossiers_legislatifs');
      expect(q.slice(q.indexOf('votes_page AS'))).toContain('LEFT JOIN dossiers_legislatifs d ON d.id = p.dossier_id');
    });

    it('garde la CTE complète quand dissidentOnly filtre dessus', async () => {
      const sql = mockQuery([groupeRow()]);

      await service.getParlementaireVotesParDossier(PARL, GROUPE, { ...baseQuery, dissidentOnly: true });

      const q = sql[0]!;
      // Un filtre s'applique avant le regroupement et la pagination : borner la
      // CTE à la page écarterait des votes dissidents des pages suivantes.
      expect(q).not.toContain('votes_page');
      expect(q).toContain('group_majority');
      expect(q).toContain("AND (gm.majority_position IS NOT NULL AND v.position <> 'absent'");
    });

    it('écarte les absences d’un élu qui ne pouvait pas voter, dans les deux régimes (#129)', async () => {
      for (const dissidentOnly of [false, true]) {
        const sql = mockQuery([groupeRow()]);
        mockRedis._clear();
        await service.getParlementaireVotesParDossier(PARL, GROUPE, { ...baseQuery, dissidentOnly });
        expect(sql[0]).toContain("NOT (\n    v.position = 'absent'");
      }
    });
  });

  // ===========================================================================
  // AMENDEMENTS D'UN PARLEMENTAIRE
  // ===========================================================================

  describe('getParlementaireAmendements', () => {
    const PARL = 'ac08f258-d040-4a0b-93c0-ebbe55dc9aec';
    const baseQuery = { page: 1, limit: 20 };

    /** Page d'ids (SQL brut) + total (SQL brut) ; le détail vient de Prisma. */
    const mockQueries = (ids: string[], total: number) => {
      const sql: string[] = [];
      mockPrisma.$queryRawUnsafe.mockImplementation((q: string) => {
        sql.push(q);
        return Promise.resolve(
          q.includes('COUNT(*)::int as total') ? [{ total }] : ids.map((id) => ({ id })),
        );
      });
      // Prisma renvoie volontairement dans le désordre : `IN` ne trie pas.
      mockPrisma.amendement.findMany.mockImplementation(({ where }: never) =>
        Promise.resolve(
          [...((where as { id: { in: string[] } }).id.in)]
            .reverse()
            .map((id) => ({ id, numero: `n-${id}` })),
        ),
      );
      return sql;
    };

    it('remet la page dans l’ordre décidé par le SQL, pas celui de Prisma', async () => {
      mockQueries(['a', 'b', 'c'], 3);

      const result = await service.getParlementaireAmendements(PARL, baseQuery);

      expect(result.data.map((a: { id: string }) => a.id)).toEqual(['a', 'b', 'c']);
    });

    it('remplace le OR par une UNION de deux branches indexables', async () => {
      const sql = mockQueries(['a'], 1);

      await service.getParlementaireAmendements(PARL, baseQuery);

      const [pageSql] = sql;
      expect(pageSql).toContain('UNION');
      expect(pageSql).toContain('SELECT id FROM amendements WHERE parlementaire_id = $1');
      expect(pageSql).toContain('SELECT "A" AS id FROM "_AmendementCosignataires" WHERE "B" = $1');
      expect(pageSql).not.toMatch(/parlementaire_id = \$1\s+OR/);
    });

    it('départage le tri par id, sans quoi la pagination saute des lignes', async () => {
      const sql = mockQueries(['a'], 1);

      await service.getParlementaireAmendements(PARL, baseQuery);

      expect(sql[0]).toContain('a.numero_ordre DESC NULLS LAST, a.id ASC');
    });

    it('compte à part, pour garder le total sur une page hors bornes', async () => {
      // `COUNT(*) OVER ()` ne renvoie aucune ligne quand la page est vide :
      // le total serait tombé à 0 alors que le jeu en compte 17 902.
      mockQueries([], 17902);

      const result = await service.getParlementaireAmendements(PARL, { page: 9999, limit: 20 });

      expect(result.data).toEqual([]);
      expect(result.meta.total).toBe(17902);
      expect(mockPrisma.amendement.findMany).not.toHaveBeenCalled();
    });

    it('lie les filtres en paramètres et non par interpolation', async () => {
      const sql = mockQueries(['a'], 1);

      await service.getParlementaireAmendements(PARL, {
        ...baseQuery,
        sort: 'Rejeté',
        dateFrom: '2024-01-01',
        dateTo: '2024-12-31',
        votedOnly: true,
      });

      expect(sql[0]).toContain('a.sort = $2');
      expect(sql[0]).toContain('a.date_depot >= $3');
      expect(sql[0]).toContain('a.date_depot <= $4');
      expect(sql[0]).toContain('EXISTS (SELECT 1 FROM "_AmendementToScrutin"');
      const params = mockPrisma.$queryRawUnsafe.mock.calls[0].slice(1);
      expect(params[0]).toBe(PARL);
      expect(params[1]).toBe('Rejeté');
      expect(params[2]).toBeInstanceOf(Date);
    });

    it('n’ajoute aucune clause WHERE quand aucun filtre n’est passé', async () => {
      const sql = mockQueries(['a'], 1);

      await service.getParlementaireAmendements(PARL, baseQuery);

      expect(sql[0]).not.toContain('WHERE a.');
    });

    it('sert le cache sans retoucher à la base', async () => {
      mockQueries(['a'], 1);
      await service.getParlementaireAmendements(PARL, baseQuery);
      mockPrisma.$queryRawUnsafe.mockClear();
      mockPrisma.amendement.findMany.mockClear();

      const result = await service.getParlementaireAmendements(PARL, baseQuery);

      expect(mockPrisma.$queryRawUnsafe).not.toHaveBeenCalled();
      expect(mockPrisma.amendement.findMany).not.toHaveBeenCalled();
      expect(result.data).toHaveLength(1);
    });

    it('role=depose : filtre sur l’auteur, sans toucher aux cosignatures', async () => {
      const sql = mockQueries(['a'], 1);

      await service.getParlementaireAmendements(PARL, { ...baseQuery, role: 'depose', sort: 'Adopté' });

      for (const q of sql) {
        expect(q).toContain('WHERE a.parlementaire_id = $1 AND a.sort = $2');
        expect(q).not.toContain('_AmendementCosignataires');
      }
    });

    it('role=cosigne : retire les amendements dont il est l’auteur', async () => {
      const sql = mockQueries(['a'], 1);

      await service.getParlementaireAmendements(PARL, { ...baseQuery, role: 'cosigne' });

      expect(sql[0]).toContain('"_AmendementCosignataires"');
      expect(sql[0]).toContain('EXCEPT');
      expect(sql[0]).not.toContain('UNION');
    });

    it('distingue les rôles dans la clé de cache', async () => {
      mockQueries(['a'], 1);
      await service.getParlementaireAmendements(PARL, { ...baseQuery, role: 'depose' });
      mockPrisma.$queryRawUnsafe.mockClear();

      await service.getParlementaireAmendements(PARL, { ...baseQuery, role: 'cosigne' });

      expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalled();
    });

    it('calcule la pagination à partir du total', async () => {
      mockQueries(['a'], 45);

      const result = await service.getParlementaireAmendements(PARL, { page: 2, limit: 20 });

      expect(result.meta).toMatchObject({
        total: 45,
        page: 2,
        totalPages: 3,
        hasNext: true,
        hasPrev: true,
      });
    });
  });

  // ===========================================================================
  // VUES PAR DOSSIER (#fiches par dossier)
  // ===========================================================================

  describe('getParlementaireVotes : filtres dossier et nature', () => {
    const PARL = 'ac08f258-d040-4a0b-93c0-ebbe55dc9aec';
    const GROUPE = '4a306451-bd1f-4879-b9d1-56cc19bdd862';
    const baseQuery = { page: 1, limit: 20, dissidentOnly: false };

    const capturer = () => {
      const appels: Array<{ sql: string; params: unknown[] }> = [];
      mockPrisma.$queryRawUnsafe.mockImplementation((sql: string, ...params: unknown[]) => {
        appels.push({ sql, params });
        return Promise.resolve(sql.includes('COUNT(*)::int as total') ? [{ total: 0 }] : []);
      });
      return appels;
    };

    it('filtre sur un dossier par son uid, ou sur les scrutins sans dossier', async () => {
      let appels = capturer();
      await service.getParlementaireVotes(PARL, GROUPE, { ...baseQuery, dossier: 'DLR5L17N54951' });
      for (const a of appels) {
        expect(a.sql).toContain('s.dossier_id = (SELECT d.id FROM dossiers_legislatifs d WHERE d.uid = $2)');
        expect(a.params).toEqual([PARL, 'DLR5L17N54951']);
      }

      mockRedis._clear();
      appels = capturer();
      await service.getParlementaireVotes(PARL, GROUPE, { ...baseQuery, dossier: 'aucun' });
      for (const a of appels) {
        expect(a.sql).toContain('s.dossier_id IS NULL');
        expect(a.params).toEqual([PARL]);
      }
    });

    it('filtre sur la nature et la renvoie', async () => {
      const appels = capturer();
      await service.getParlementaireVotes(PARL, GROUPE, { ...baseQuery, nature: 'ensemble' });
      for (const a of appels) expect(a.sql).toContain('s.nature_vote = $2');
      expect(appels[0]!.sql).toContain('s.nature_vote as scrutin_nature');
    });

    it("ne compte pas une absence comme une dissidence", async () => {
      const appels = capturer();
      await service.getParlementaireVotes(PARL, GROUPE, { ...baseQuery, dissidentOnly: true });
      expect(appels).toHaveLength(2);
      for (const a of appels) expect(a.sql).toContain("v.position <> 'absent'");
    });
  });

  describe('getParlementaireVotesParDossier', () => {
    const PARL = 'ac08f258-d040-4a0b-93c0-ebbe55dc9aec';
    const GROUPE = '4a306451-bd1f-4879-b9d1-56cc19bdd862';
    const baseQuery = { page: 1, limit: 20, dissidentOnly: false };

    const ligne = (overrides: Record<string, unknown> = {}) => ({
      dossier_uid: 'DLR5L17N54951',
      dossier_titre: 'Projet de loi de financement de la sécurité sociale pour 2027',
      dossier_titre_court: 'PLFSS_2027',
      nb_votes: 10,
      pour: 6,
      contre: 3,
      abstention: 1,
      absent: 0,
      dissidents: 2,
      sur_ensemble: 1,
      sur_articles: 2,
      sur_amendements: 5,
      sur_motions: 1,
      dernier_vote: new Date('2026-10-21'),
      ensemble: [
        {
          scrutinId: 's-1', numero: 9000, chambre: 'assemblee', session: '17', date: '2026-10-21T00:00:00',
          titre: 'l\'ensemble du projet de loi', sort: 'adopte', position: 'pour', groupePosition: 'contre',
        },
      ],
      total: 2,
      total_dossiers: 1,
      total_votes: 13,
      ...overrides,
    });

    it('résume chaque dossier : positions, natures, vote sur l’ensemble', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([
        ligne(),
        ligne({ dossier_uid: null, dossier_titre: null, dossier_titre_court: null, nb_votes: 3, sur_ensemble: 0, sur_articles: 0, sur_amendements: 0, sur_motions: 2, ensemble: [] }),
      ]);

      const result = await service.getParlementaireVotesParDossier(PARL, GROUPE, baseQuery);

      expect(result.data[0]).toMatchObject({
        dossier: { uid: 'DLR5L17N54951', titreCourt: 'PLFSS_2027' },
        nbVotes: 10,
        positions: { pour: 6, contre: 3, abstention: 1, absent: 0 },
        dissidents: 2,
        parNature: { ensemble: 1, article: 2, amendement: 5, motion: 1, autre: 1 },
      });
      expect(result.data[0].ensemble[0]).toMatchObject({
        position: 'pour',
        groupePosition: 'contre',
        scrutin: { id: 's-1', numero: 9000, sort: 'adopte' },
      });
      expect(result.data[1].dossier).toBeNull();
      expect(result.data[1].parNature.autre).toBe(1);
      expect(result.meta).toMatchObject({ total: 2, totalDossiers: 1, totalVotes: 13, hasNext: false });
    });

    it('tient compte des empêchements et ne compte pas une absence comme une dissidence', async () => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
      await service.getParlementaireVotesParDossier(PARL, GROUPE, { ...baseQuery, dissidentOnly: true });
      const sql = mockPrisma.$queryRawUnsafe.mock.calls[0]![0] as string;
      expect(sql).toContain("NOT (\n    v.position = 'absent'");
      expect(sql).toContain("v.position <> 'absent' AND v.position <> gm.majority_position");
      // Dossiers sans dossier en dernier, ordre total.
      expect(sql).toContain('ORDER BY (g.dossier_id IS NULL), g.dernier_vote DESC, g.dossier_id');
    });

    it('renvoie vide sans requête si dissidentOnly et pas de groupe', async () => {
      const result = await service.getParlementaireVotesParDossier(PARL, null, { ...baseQuery, dissidentOnly: true });
      expect(result.data).toEqual([]);
      expect(mockPrisma.$queryRawUnsafe).not.toHaveBeenCalled();
    });
  });

  describe('getParlementaireAmendementsParDossier', () => {
    const PARL = 'ac08f258-d040-4a0b-93c0-ebbe55dc9aec';
    const d = (iso: string) => new Date(iso);

    beforeEach(() => {
      mockPrisma.$queryRawUnsafe.mockResolvedValue([
        { dossier_id: 'id-a', date_depot: d('2026-01-10'), sort: 'Adopté' },
        { dossier_id: 'id-a', date_depot: d('2026-01-05'), sort: 'Tombé' },
        { dossier_id: null, date_depot: d('2026-03-01'), sort: null },
        { dossier_id: 'id-b', date_depot: d('2026-02-01'), sort: 'rejete' },
        { dossier_id: 'id-b', date_depot: d('2026-02-01'), sort: 'En traitement' },
        { dossier_id: 'id-c', date_depot: d('2026-02-01'), sort: 'Charge' },
      ]);
      mockPrisma.dossierLegislatif.findMany.mockImplementation(({ where }: { where: { id: { in: string[] } } }) =>
        Promise.resolve(
          where.id.in.map((id) => ({ id, uid: `UID-${id}`, titre: `Titre ${id}`, titreCourt: null })),
        ),
      );
    });

    it('regroupe par dossier, du dépôt le plus récent au plus ancien, sans dossier en dernier', async () => {
      const result = await service.getParlementaireAmendementsParDossier(PARL, { page: 1, limit: 20 });

      // id-b et id-c ex æquo (2026-02-01) : départagés par l'identifiant.
      expect(result.data.map((g: { dossier: { uid: string } | null }) => g.dossier?.uid ?? null)).toEqual([
        'UID-id-b',
        'UID-id-c',
        'UID-id-a',
        null,
      ]);
      expect(result.data[0]).toMatchObject({
        nbAmendements: 2,
        sorts: { adopte: 0, rejete: 1, non_vote: 0, attente: 1 },
      });
      expect(result.data[2].sorts).toEqual({ adopte: 1, rejete: 0, non_vote: 1, attente: 0 });
      expect(result.data[3]).toMatchObject({ dossier: null, nbAmendements: 1, sorts: { attente: 1 } });
      expect(result.meta).toMatchObject({ total: 4, totalAmendements: 6, totalDossiers: 3, totalPages: 1 });
    });

    it('pagine les dossiers et ne charge que les titres de la page', async () => {
      const result = await service.getParlementaireAmendementsParDossier(PARL, { page: 2, limit: 2 });

      expect(result.data.map((g: { dossier: { uid: string } | null }) => g.dossier?.uid ?? null)).toEqual(['UID-id-a', null]);
      expect(result.meta).toMatchObject({ page: 2, totalPages: 2, hasNext: false, hasPrev: true });
      expect(mockPrisma.dossierLegislatif.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ['id-a'] } } }),
      );
    });

    it('garde le périmètre auteur ou cosignataire et applique les filtres', async () => {
      await service.getParlementaireAmendementsParDossier(PARL, {
        page: 1,
        limit: 20,
        dateFrom: '2026-01-01',
        votedOnly: true,
        chambre: 'assemblee',
      });
      const [sql, ...params] = mockPrisma.$queryRawUnsafe.mock.calls[0]! as [string, ...unknown[]];
      expect(sql).toContain('SELECT "A" AS id FROM "_AmendementCosignataires" WHERE "B" = $1');
      expect(sql).toContain('a.date_depot >= $2');
      expect(sql).toContain('"_AmendementToScrutin"');
      expect(sql).toContain('a.chambre = $3');
      expect(params).toEqual([PARL, new Date('2026-01-01'), 'assemblee']);
    });

    it('role=depose : les seuls amendements dont il est l’auteur', async () => {
      await service.getParlementaireAmendementsParDossier(PARL, { page: 1, limit: 20, role: 'depose', chambre: 'senat' });
      const [sql, ...params] = mockPrisma.$queryRawUnsafe.mock.calls[0]! as [string, ...unknown[]];
      expect(sql).toContain('WHERE a.parlementaire_id = $1 AND a.chambre = $2');
      expect(sql).not.toContain('_AmendementCosignataires');
      expect(params).toEqual([PARL, 'senat']);
    });
  });
});
