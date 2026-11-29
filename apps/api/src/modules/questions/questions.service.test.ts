import { beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import { createMockPrismaClient, createMockRedisClient } from '../../test/mocks';
import { QuestionsService, dansLesDelais, delaiJours, dernierDepotHorsDelai, finDuDelai } from './questions.service';

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe('delaiJours', () => {
  it('compte les jours entre les deux JO', () => {
    expect(delaiJours(d('2025-01-14'), d('2025-05-20'))).toBe(126);
    expect(delaiJours(d('2025-03-29'), d('2025-03-31'))).toBe(2);
  });

  it('null sans réponse', () => {
    expect(delaiJours(d('2025-01-14'), null)).toBeNull();
  });
});

describe('dansLesDelais (deux mois, comme `date + interval` en SQL)', () => {
  it('le jour même de l’échéance est dans les délais, le lendemain non', () => {
    expect(dansLesDelais(d('2025-01-14'), d('2025-03-14'))).toBe(true);
    expect(dansLesDelais(d('2025-01-14'), d('2025-03-15'))).toBe(false);
  });

  it('fin de mois : le 31 décembre mène au 28 février, le 31 janvier au 31 mars', () => {
    expect(dansLesDelais(d('2024-12-31'), d('2025-02-28'))).toBe(true);
    expect(dansLesDelais(d('2024-12-31'), d('2025-03-01'))).toBe(false);
    expect(dansLesDelais(d('2023-12-31'), d('2024-02-29'))).toBe(true); // bissextile
    expect(dansLesDelais(d('2025-01-31'), d('2025-03-31'))).toBe(true);
  });

  it('null sans réponse', () => {
    expect(dansLesDelais(d('2025-01-14'), null)).toBeNull();
  });
});

describe('dernierDepotHorsDelai (en attente depuis plus de deux mois, comme `enAttenteEchues`)', () => {
  it('d ≤ limite ⇔ d + 2 mois < aujourd’hui, fins de mois et années bissextiles comprises', () => {
    const jour = 86_400_000;
    for (const aujourdhui of ['2026-11-29', '2025-03-01', '2024-02-29', '2024-03-01', '2025-04-30', '2025-05-01', '2026-01-01']) {
      const limite = dernierDepotHorsDelai(aujourdhui);
      const ref = d(aujourdhui).getTime();
      for (let t = ref - 120 * jour; t <= ref; t += jour) {
        const depot = new Date(t);
        expect(depot.getTime() <= limite.getTime(), `${aujourdhui} / ${depot.toISOString().slice(0, 10)}`).toBe(
          finDuDelai(depot).getTime() < ref,
        );
      }
    }
  });

  it('le 1er mars 2025 : jusqu’au 31 décembre 2024 (+ 2 mois = 28 février)', () => {
    expect(dernierDepotHorsDelai('2025-03-01').toISOString().slice(0, 10)).toBe('2024-12-31');
  });
});

describe('QuestionsService', () => {
  let prisma: ReturnType<typeof createMockPrismaClient>;
  let service: QuestionsService;

  beforeEach(() => {
    prisma = createMockPrismaClient();
    service = new QuestionsService(prisma as unknown as PrismaClient, createMockRedisClient() as unknown as Redis);
  });

  it('compterParNature : toutes les natures, à zéro par défaut', async () => {
    prisma.question.groupBy.mockResolvedValue([{ nature: 'orale', _count: { _all: 5 } }]);
    expect(await service.compterParNature('parl-1')).toEqual({ ecrite: 0, orale: 5, gouvernement: 0 });
  });

  it('duParlementaire : tri total (date, puis uid), filtres, pagination, sans texte ni réponse', async () => {
    prisma.question.count.mockResolvedValue(45);
    prisma.question.findMany.mockResolvedValue([
      {
        uid: 'QANR5L17QE4224',
        chambre: 'assemblee',
        nature: 'ecrite',
        legislature: 17,
        numero: '4224',
        titre: 'Prix de l’énergie',
        rubrique: 'énergie et carburants',
        dateDepot: d('2025-01-14'),
        statut: 'repondue',
        dateCloture: d('2025-05-20'),
        dateReponse: d('2025-05-20'),
        ministereReponse: null,
        groupeSource: 'LFI-NFP',
        dateSignalement: null,
        urlSource: 'https://questions.assemblee-nationale.fr/q17/17-4224QE.htm',
        attributions: [{ libelle: 'Économie, finances et souveraineté industrielle', libelleCourt: 'Économie' }],
        poste: null,
      },
    ]);

    const r = await service.duParlementaire('parl-1', { page: 3, limit: 20, nature: 'ecrite' });

    const args = prisma.question.findMany.mock.calls[0]![0];
    expect(args.where).toEqual({ parlementaireId: 'parl-1', nature: 'ecrite' });
    expect(args.orderBy).toEqual([{ dateDepot: 'desc' }, { uid: 'desc' }]);
    expect(args.skip).toBe(40);
    expect(args.select.texte).toBeUndefined();
    expect(args.select.reponseTexte).toBeUndefined();
    expect(r.meta).toEqual({ total: 45, page: 3, limit: 20, totalPages: 3, hasNext: false, hasPrev: true });
    expect(r.data[0]).toMatchObject({ dateDepot: '2025-01-14', delaiJours: 126, dansLesDelais: false, ministere: 'Économie', signalee: false });
  });

  it('recues : les postes du membre, filtre hors délai, auteur, comptes par nature du périmètre', async () => {
    prisma.posteMinisteriel.findMany.mockResolvedValue([{ id: 'p1' }, { id: 'p2' }]);
    prisma.question.count.mockResolvedValue(114);
    prisma.question.groupBy.mockResolvedValue([{ nature: 'ecrite', _count: { _all: 810 } }]);
    prisma.question.findMany.mockResolvedValue([
      {
        uid: 'QANR5L17QE100',
        chambre: 'assemblee',
        nature: 'ecrite',
        legislature: 17,
        numero: '100',
        titre: 'Prisons',
        rubrique: 'justice',
        dateDepot: d('2026-01-06'),
        statut: 'en_attente',
        dateCloture: null,
        dateReponse: null,
        ministereReponse: null,
        groupeSource: 'LR',
        dateSignalement: null,
        urlSource: null,
        attributions: [],
        poste: null,
        auteurRef: 'PA1',
        parlementaire: { slug: 'x-y', sexe: 'F', prenom: 'X', nom: 'Y', chambre: 'assemblee' },
      },
    ]);

    const r = await service.recues({ membre: 'gerald-darmanin', horsDelai: true, page: 1, limit: 20 }, '2026-11-29');

    expect(prisma.posteMinisteriel.findMany.mock.calls[0]![0].where).toEqual({ membre: { slug: 'gerald-darmanin' } });
    const where = prisma.question.findMany.mock.calls[0]![0].where;
    expect(where.posteId).toEqual({ in: ['p1', 'p2'] });
    expect(where.statut).toBe('en_attente');
    expect(where.dateDepot.lte.toISOString().slice(0, 10)).toBe('2026-09-28');
    // Les onglets comptent tout le périmètre, sans les filtres.
    expect(prisma.question.groupBy.mock.calls[0]![0].where).toEqual({ posteId: { in: ['p1', 'p2'] } });
    expect(r.parNature).toEqual({ ecrite: 810, orale: 0, gouvernement: 0 });
    expect(r.data[0].auteur).toEqual({ ref: 'PA1', groupeSource: 'LR', parlementaire: expect.objectContaining({ slug: 'x-y' }) });
    expect(r.meta.total).toBe(114);
  });

  it('recues : les postes d’un gouvernement', async () => {
    prisma.posteMinisteriel.findMany.mockResolvedValue([{ id: 'p1' }]);
    await service.recues({ gouvernement: 'lecornu-2', page: 1, limit: 20 }, '2026-11-29');
    expect(prisma.posteMinisteriel.findMany.mock.calls[0]![0].where).toEqual({ gouvernement: { slug: 'lecornu-2' } });
    await service.recues({ gouvernement: 'lecornu-2', domaine: 'economie', page: 1, limit: 20 }, '2026-11-29');
    expect(prisma.posteMinisteriel.findMany.mock.calls[1]![0].where).toEqual({
      gouvernement: { slug: 'lecornu-2' },
      domaine: 'economie',
    });
  });

  it('recues : null pour un membre inconnu', async () => {
    prisma.posteMinisteriel.findMany.mockResolvedValue([]);
    expect(await service.recues({ poste: 'PM0', page: 1, limit: 20 })).toBeNull();
    expect(prisma.question.findMany).not.toHaveBeenCalled();
  });

  it('parUid : null pour une question inconnue', async () => {
    prisma.question.findUnique.mockResolvedValue(null);
    expect(await service.parUid('QANR5L17QE0')).toBeNull();
  });

  it('parUid : réponse, rappels, transformation et séance (jour de la date stockée)', async () => {
    prisma.question.findUnique.mockImplementation(async ({ where }: { where: { uid: string } }) =>
      where.uid === 'SEQ250303984'
        ? {
            uid: 'SEQ250303984',
            chambre: 'senat',
            nature: 'ecrite',
            legislature: 17,
            numero: '03984',
            auteurRef: '21077M',
            groupeSource: 'LR',
            titre: 'Titre',
            rubrique: null,
            texte: 'Texte',
            dateDepot: d('2025-03-06'),
            statut: 'transformee',
            codeCloture: '20',
            dateCloture: d('2025-04-10'),
            reponseTexte: null,
            dateReponse: null,
            ministereReponse: null,
            liaison: 'nom_intitule',
            dateSignalement: null,
            renouvellements: [],
            questionRappeleeUid: 'SEQ150101234',
            transformeeEnUid: 'SEQ250401111',
            urlSource: 'https://www.senat.fr/questions/base/2025/qSEQ250303984.html',
            parlementaire: null,
            poste: null,
            attributions: [],
            interventions: [
              { role: 'question', intervention: { id: 'i1', chambre: 'assemblee', seanceId: 'RUANR1', seanceUid: 'CRS1', date: new Date('2025-04-09T22:30:00Z'), sourceUrl: 'https://www.assemblee-nationale.fr/dyn/17/comptes-rendus/seance/CRS1' } },
            ],
          }
        : where.uid === 'SEQ250401111'
          ? { uid: 'SEQ250401111', dateDepot: d('2025-04-10') }
          : null,
    );
    prisma.question.findMany.mockResolvedValue([{ uid: 'SEQ250505555', dateDepot: d('2025-05-15'), statut: 'en_attente' }]);
    prisma.question.findFirst.mockResolvedValue(null);

    const { data } = await service.parUid('SEQ250303984');

    expect(data.reponse).toBeNull();
    // Rappelée avant 2017 : hors de la base, la référence reste.
    expect(data.questionRappelee).toEqual({ uid: 'SEQ150101234', dateDepot: null, enBase: false });
    expect(data.transformeeEn).toEqual({ uid: 'SEQ250401111', dateDepot: '2025-04-10', enBase: true });
    expect(data.rappels).toEqual([{ uid: 'SEQ250505555', dateDepot: '2025-05-15', statut: 'en_attente' }]);
    // Séance du soir : 22 h 30 à Paris, stocké tel quel en UTC ; le jour reste le 9.
    expect(data.seance).toEqual({ reunionUid: 'RUANR1', uid: 'CRS1', date: '2025-04-09', url: 'https://www.assemblee-nationale.fr/dyn/17/comptes-rendus/seance/CRS1' });
  });

  it('parUid : QG du Sénat, échange au compte rendu sans réunion à l’agenda, prises dans l’ordre de la journée', async () => {
    prisma.question.findUnique.mockImplementation(async ({ where }: { where: { uid: string } }) =>
      where.uid === 'SEQ25010145G'
        ? {
            uid: 'SEQ25010145G', chambre: 'senat', nature: 'gouvernement', legislature: 17, numero: '0145G', auteurRef: '21077M',
            groupeSource: 'UC', titre: 'Titre', rubrique: null, texte: 'Texte', dateDepot: d('2025-01-23'), statut: 'repondue',
            codeCloture: null, dateCloture: null, reponseTexte: 'Réponse', dateReponse: d('2025-01-23'), ministereReponse: null,
            liaison: 'nom_intitule', dateSignalement: null, renouvellements: [], questionRappeleeUid: null, transformeeEnUid: null,
            urlSource: 'https://www.senat.fr/questions/base/2025/qSEQ25010145G.html', parlementaire: null, poste: null, attributions: [],
            interventions: [
              { role: 'question', intervention: { id: 'p95', chambre: 'senat', seanceId: 'd20250122', seanceUid: null, date: new Date('2025-01-22T00:00:00Z'), sourceUrl: 'https://www.senat.fr/seances/s202501/s20250122/s20250122_mono.html#par_1477' } },
              { role: 'reponse', intervention: { id: 'p96', chambre: 'senat', seanceId: 'd20250122', seanceUid: null, date: new Date('2025-01-22T00:00:00Z'), sourceUrl: 'https://www.senat.fr/seances/s202501/s20250122/s20250122_mono.html#par_1485' } },
            ],
          }
        : null,
    );
    prisma.question.findMany.mockResolvedValue([]);
    prisma.question.findFirst.mockResolvedValue(null);

    const { data } = await service.parUid('SEQ25010145G');

    expect(data.seance).toEqual({ reunionUid: null, uid: null, date: '2025-01-22', url: 'https://www.senat.fr/seances/s202501/s20250122/s20250122_mono.html#par_1477' });
    expect(data.interventions).toEqual([{ id: 'p95', role: 'question' }, { id: 'p96', role: 'reponse' }]);
    expect(prisma.question.findUnique.mock.calls[0]![0].select.interventions.orderBy).toEqual([
      { intervention: { ordreAbsolu: 'asc' } },
      { intervention: { ordre: 'asc' } },
      { interventionId: 'asc' },
    ]);
  });
});
