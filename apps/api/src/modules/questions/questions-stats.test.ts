import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { createMockPrismaClient } from '../../test/mocks';
import { QuestionsStats, statsNature, statsQuestions, type LigneStatsQuestions } from './questions-stats';

const ligne = (l: Partial<LigneStatsQuestions>): LigneStatsQuestions => ({
  posteId: null,
  groupe: 'p1',
  nature: 'ecrite',
  horsPoste: 1,
  horsGroupe: 0,
  recues: 0,
  deduites: 0,
  assemblee: 0,
  senat: 0,
  repondues: 0,
  enAttente: 0,
  enAttenteEchues: 0,
  caduques: 0,
  retirees: 0,
  transformees: 0,
  finMandat: 0,
  annulees: 0,
  dansLesDelais: 0,
  delaiMedian: null,
  signalees: 0,
  signaleesRepondues: 0,
  signaleesDansLesDixJours: 0,
  delaiMedianSignalement: null,
  ...l,
});

describe('statsNature', () => {
  it('taux = répondues / (répondues + en attente hors délai) ; caduques hors du taux mais rendues (D3)', () => {
    // Ordres de grandeur du Sénat (QE depuis 2017) : ~93 % sans les caduques, ~72 % avec.
    const s = statsNature(ligne({ recues: 49_591, repondues: 35_533, caduques: 11_323, enAttente: 2_735, enAttenteEchues: 2_735 }));
    expect(s.tauxReponse).toBe(92.9);
    expect(s.tauxReponseCaduquesComprises).toBe(71.7);
    expect(s.caduques).toBe(11_323);
    expect(s.enAttenteHorsDelai).toBe(2_735);
  });

  it('une question en attente depuis moins de deux mois ne pèse pas sur le taux', () => {
    expect(statsNature(ligne({ repondues: 3, enAttente: 5, enAttenteEchues: 0 })).tauxReponse).toBe(100);
  });

  it('retirées, transformées, fin de mandat et annulées restent hors du taux', () => {
    const s = statsNature(ligne({ repondues: 1, enAttenteEchues: 1, retirees: 7, transformees: 2, finMandat: 3, annulees: 1 }));
    expect(s.tauxReponse).toBe(50);
    expect(s.closesSansReponse).toEqual({ retirees: 7, transformees: 2, finMandat: 3, annulees: 1 });
  });

  it('99,6 % ne s’arrondit pas en 100 %', () => {
    expect(statsNature(ligne({ repondues: 996, enAttenteEchues: 4 })).tauxReponse).toBe(99.6);
  });

  it('gouvernement fini : 100 % hors caduques, le taux caduques comprises dit le reste', () => {
    // Borne, questions écrites (mesure locale du 28/11/2026).
    const s = statsNature(ligne({ repondues: 16_090, caduques: 16_440 }));
    expect(s.tauxReponse).toBe(100);
    expect(s.tauxReponseCaduquesComprises).toBe(49.5);
  });

  it('sans question comptée : taux et médiane null, pas 0', () => {
    const s = statsNature(ligne({ recues: 2, retirees: 2 }));
    expect(s.tauxReponseCaduquesComprises).toBeNull();
    expect(s.tauxReponse).toBeNull();
    expect(s.delaiMedianJours).toBeNull();
    expect(s.partDansLesDelais).toBeNull();
    expect(statsNature(undefined).recues).toBe(0);
  });

  it('médianes arrondies au jour, part dans les délais sur les répondues', () => {
    const s = statsNature(
      ligne({ repondues: 4, dansLesDelais: 1, delaiMedian: 126.5, signalees: 2, signaleesRepondues: 2, delaiMedianSignalement: 70 }),
    );
    expect(s.delaiMedianJours).toBe(127);
    expect(s.partDansLesDelais).toBe(25);
    expect(s.signalement).toEqual({ signalees: 2, repondues: 2, reponduesDansLesDixJours: 0, delaiMedianJours: 70 });
  });
});

describe('statsQuestions', () => {
  it('range les lignes par nature ; les questions au Gouvernement ne sont que comptées', () => {
    const s = statsQuestions([
      ligne({ nature: 'ecrite', recues: 10, repondues: 8 }),
      ligne({ nature: 'gouvernement', recues: 6, assemblee: 4, senat: 2, repondues: 6 }),
    ]);
    expect(s.ecrites.recues).toBe(10);
    expect(s.orales.recues).toBe(0);
    expect(s.gouvernement).toEqual({ recues: 6, parChambre: { assemblee: 4, senat: 2 } });
  });
});

describe('QuestionsStats.desPostes', () => {
  it('sépare les lignes par poste et la ligne de total (GROUPING SETS)', async () => {
    const prisma = createMockPrismaClient();
    prisma.$queryRaw.mockResolvedValue([
      ligne({ groupe: 'p1', nature: 'ecrite', recues: 3 }),
      ligne({ groupe: 'p2', nature: 'ecrite', recues: 5 }),
      ligne({ groupe: null, horsGroupe: 1, nature: 'ecrite', recues: 8, delaiMedian: 40 }),
    ]);
    const { parPoste, total } = await new QuestionsStats(prisma as unknown as PrismaClient).desPostes(['p1', 'p2', 'p3'], '2026-11-28');

    expect(parPoste.get('p1')!.ecrites.recues).toBe(3);
    expect(parPoste.get('p2')!.ecrites.recues).toBe(5);
    // Un poste sans question : des zéros, pas d'absence.
    expect(parPoste.get('p3')!.ecrites.recues).toBe(0);
    // La médiane du total vient de SQL : elle ne s'additionne pas.
    expect(total.ecrites).toMatchObject({ recues: 8, delaiMedianJours: 40 });

    // Le texte de la requête, fragments imbriqués (Prisma.sql, Prisma.raw) compris.
    const [morceaux, ...valeurs] = prisma.$queryRaw.mock.calls[0] as [string[], ...unknown[]];
    const fragment = (v: unknown) => (v && typeof v === 'object' && 'sql' in v ? String((v as { sql: string }).sql) : '?');
    const sql = morceaux.map((m, i) => m + (i < valeurs.length ? fragment(valeurs[i]) : '')).join('');
    expect(sql).toContain('GROUPING SETS ((g.groupe, q.nature), (q.nature))');
    expect(sql).toContain('unnest(');
    expect(sql).toContain("interval '2 months'");
    expect(prisma.$queryRaw.mock.calls[0]).toContain('2026-11-28');
  });

  it('desGroupes : un groupe par domaine, chaque poste, et le total, chacun sa médiane', async () => {
    const prisma = createMockPrismaClient();
    prisma.$queryRaw.mockResolvedValue([
      // Poste p1 (domaine justice), poste p2 et p3 (domaine economie)
      ligne({ posteId: 'p1', groupe: null, horsPoste: 0, horsGroupe: 1, recues: 810, delaiMedian: 133 }),
      ligne({ posteId: 'p2', groupe: null, horsPoste: 0, horsGroupe: 1, recues: 100, delaiMedian: 90 }),
      ligne({ posteId: 'p3', groupe: null, horsPoste: 0, horsGroupe: 1, recues: 50, delaiMedian: 200 }),
      ligne({ groupe: 'justice', recues: 810, delaiMedian: 133 }),
      ligne({ groupe: 'economie', recues: 150, delaiMedian: 120 }),
      ligne({ groupe: null, horsGroupe: 1, recues: 960, delaiMedian: 130 }),
    ]);
    const r = await new QuestionsStats(prisma as unknown as PrismaClient).desGroupes(
      [
        { posteId: 'p1', groupe: 'justice' },
        { posteId: 'p2', groupe: 'economie' },
        { posteId: 'p3', groupe: 'economie' },
      ],
      '2026-11-29',
      { parPoste: true },
    );
    expect(r.parGroupe.get('economie')!.ecrites).toMatchObject({ recues: 150, delaiMedianJours: 120 });
    expect(r.parPoste.get('p3')!.ecrites).toMatchObject({ recues: 50, delaiMedianJours: 200 });
    expect(r.total.ecrites).toMatchObject({ recues: 960, delaiMedianJours: 130 });
    const [morceaux, ...valeurs] = prisma.$queryRaw.mock.calls[0] as [string[], ...unknown[]];
    const fragment = (v: unknown) => (v && typeof v === 'object' && 'sql' in v ? String((v as { sql: string }).sql) : '?');
    expect(morceaux.map((m, i) => m + (i < valeurs.length ? fragment(valeurs[i]) : '')).join('')).toContain(
      'GROUPING SETS ((q.poste_id, q.nature), (g.groupe, q.nature), (q.nature))',
    );
  });

  it('questions au ministre déduit : comptées pour un domaine, à part pour une personne (D16.5)', async () => {
    const prisma = createMockPrismaClient();
    // Comptées : la colonne `deduites` des lignes, dans les chiffres.
    prisma.$queryRaw.mockResolvedValueOnce([
      ligne({ groupe: 'agriculture', recues: 40, deduites: 30 }),
      ligne({ groupe: 'agriculture', nature: 'orale', recues: 2, deduites: 2 }),
      ligne({ groupe: null, horsGroupe: 1, recues: 40, deduites: 30 }),
      ligne({ groupe: null, horsGroupe: 1, nature: 'orale', recues: 2, deduites: 2 }),
    ]);
    const stats = new QuestionsStats(prisma as unknown as PrismaClient);
    const comptees = await stats.desGroupes([{ posteId: 'p1', groupe: 'agriculture' }], '2026-12-13');
    expect(comptees.parGroupe.get('agriculture')!.deduites).toEqual({ nombre: 32, comptees: true });
    expect(comptees.total.ecrites.recues).toBe(40);

    // À part : hors de la requête des chiffres, comptées par une seconde.
    prisma.$queryRaw.mockResolvedValueOnce([ligne({ groupe: 'p1', recues: 10 }), ligne({ groupe: null, horsGroupe: 1, recues: 10 })]);
    prisma.$queryRaw.mockResolvedValueOnce([{ posteId: 'p1', n: 32 }]);
    const aPart = await stats.desPostes(['p1', 'p2'], '2026-12-13', { deduites: 'a_part' });
    expect(aPart.parPoste.get('p1')!.ecrites.recues).toBe(10);
    expect(aPart.parPoste.get('p1')!.deduites).toEqual({ nombre: 32, comptees: false });
    expect(aPart.parPoste.get('p2')!.deduites).toEqual({ nombre: 0, comptees: false });
    expect(aPart.total.deduites).toEqual({ nombre: 32, comptees: false });
    const [morceaux, ...valeurs] = prisma.$queryRaw.mock.calls[1] as [string[], ...unknown[]];
    const fragment = (v: unknown) => (v && typeof v === 'object' && 'sql' in v ? String((v as { sql: string }).sql) : '?');
    expect(morceaux.map((m, i) => m + (i < valeurs.length ? fragment(valeurs[i]) : '')).join('')).toContain(
      "WHERE q.liaison IS DISTINCT FROM 'theme_date'",
    );
  });

  it('sans poste : aucune requête', async () => {
    const prisma = createMockPrismaClient();
    const { parPoste, total } = await new QuestionsStats(prisma as unknown as PrismaClient).desPostes([]);
    expect(parPoste.size).toBe(0);
    expect(total.ecrites.recues).toBe(0);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
