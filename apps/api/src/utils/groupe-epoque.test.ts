// =============================================================================
// Tests unitaires - Groupe d'époque (CTE de majorité de groupe)
// =============================================================================

import { describe, it, expect } from 'vitest';
import { CTE_GROUP_MAJORITY_EPOQUE, avecGroupeDuJour, joinMandatEpoque, mandatDuJour, periodeALaDate } from './groupe-epoque';

const PARLEMENTAIRE = 'ac08f258-d040-4a0b-93c0-ebbe55dc9aec';
const GROUPE = '4a306451-bd1f-4879-b9d1-56cc19bdd862';

/** Compresse les espaces pour comparer du SQL sans dépendre de l'indentation. */
const norm = (sql: string) => sql.replace(/\s+/g, ' ').trim();

describe('CTE_GROUP_MAJORITY_EPOQUE', () => {
  it('rejette un identifiant qui n’est pas un UUID', () => {
    expect(() => CTE_GROUP_MAJORITY_EPOQUE("'; DROP TABLE votes; --", GROUPE)).toThrow(
      /UUID attendu/,
    );
    expect(() => CTE_GROUP_MAJORITY_EPOQUE(PARLEMENTAIRE, 'not-a-uuid')).toThrow(/UUID attendu/);
  });

  it('interpole les deux identifiants dans la CTE', () => {
    const sql = CTE_GROUP_MAJORITY_EPOQUE(PARLEMENTAIRE, GROUPE);
    expect(sql).toContain(`mv.parlementaire_id = '${PARLEMENTAIRE}'`);
    expect(sql).toContain(`COALESCE(mm.groupe_id, '${GROUPE}')`);
  });

  it('n’utilise aucun paramètre $n, pour ne pas décaler ceux de l’appelant', () => {
    const sql = CTE_GROUP_MAJORITY_EPOQUE(PARLEMENTAIRE, GROUPE);
    expect(sql).not.toMatch(/\$\d/);
  });

  it('exclut les absents du calcul de la majorité', () => {
    expect(norm(CTE_GROUP_MAJORITY_EPOQUE(PARLEMENTAIRE, GROUPE))).toContain(
      "gv.position != 'absent'",
    );
  });

  // ---------------------------------------------------------------------------
  // Ex æquo → pas de majorité
  // ---------------------------------------------------------------------------

  it('annule la majorité quand plusieurs positions sont ex æquo en tête', () => {
    const sql = norm(CTE_GROUP_MAJORITY_EPOQUE(PARLEMENTAIRE, GROUPE));
    // Le compte des positions à égalité avec le maximum…
    expect(sql).toContain('COUNT(*) FILTER (WHERE nb = nb_max) OVER (PARTITION BY scrutin_id)');
    // …et la bascule vers NULL dès qu’il y en a plus d’une.
    expect(sql).toContain('CASE WHEN nb_ex_aequo = 1 THEN position END as majority_position');
  });

  it('ordonne le classement de façon déterministe (départage par position)', () => {
    // Sans second critère, deux exécutions du même SQL peuvent désigner des
    // gagnants différents : c’est ce qui faisait vaciller le badge « dissident ».
    expect(norm(CTE_GROUP_MAJORITY_EPOQUE(PARLEMENTAIRE, GROUPE))).toContain(
      'ROW_NUMBER() OVER (PARTITION BY scrutin_id ORDER BY nb DESC, position ASC) as rn',
    );
  });

  it('expose toujours une ligne rn = 1 par scrutin, majorité ou non', () => {
    const sql = norm(CTE_GROUP_MAJORITY_EPOQUE(PARLEMENTAIRE, GROUPE));
    // Le NULL est porté par la valeur, pas par l’absence de ligne : les
    // appelants joignent en LEFT JOIN ... AND gm.rn = 1.
    expect(sql).toContain('rn FROM (');
  });

  // ---------------------------------------------------------------------------
  // Restriction à la page
  // ---------------------------------------------------------------------------

  it('ne restreint rien par défaut', () => {
    expect(CTE_GROUP_MAJORITY_EPOQUE(PARLEMENTAIRE, GROUPE)).not.toContain('IN (SELECT');
  });

  it('restreint le calcul aux scrutins de la sous-requête fournie', () => {
    const sql = CTE_GROUP_MAJORITY_EPOQUE(PARLEMENTAIRE, GROUPE, {
      scrutinIdsSubquery: 'SELECT scrutin_id FROM page',
    });
    expect(sql).toContain('AND gv.scrutin_id IN (SELECT scrutin_id FROM page)');
  });

  it('ne change que le périmètre, pas la logique d’agrégation', () => {
    const complet = norm(CTE_GROUP_MAJORITY_EPOQUE(PARLEMENTAIRE, GROUPE));
    const borne = norm(
      CTE_GROUP_MAJORITY_EPOQUE(PARLEMENTAIRE, GROUPE, {
        scrutinIdsSubquery: 'SELECT scrutin_id FROM page',
      }),
    );
    expect(borne.replace(' AND gv.scrutin_id IN (SELECT scrutin_id FROM page)', '')).toBe(complet);
  });
});

describe('joinMandatEpoque', () => {
  it('joint sur la législature à l’Assemblée et sur l’intervalle de dates au Sénat', () => {
    const sql = norm(joinMandatEpoque('v', 's', 'm'));
    expect(sql).toContain("s.chambre = 'assemblee' AND s.legislature IS NOT NULL");
    expect(sql).toContain('m.legislature = s.legislature');
    expect(sql).toContain("s.chambre = 'senat' AND m.date_debut <= s.date");
    expect(sql).toContain('m.date_fin IS NULL OR m.date_fin >= s.date');
  });

  it('à l’Assemblée, une seule période par vote : la fenêtre de la période dans sa législature', () => {
    const sql = norm(joinMandatEpoque('v', 's', 'm'));
    expect(sql).toContain('s.date >= m.fenetre_debut AND s.date < m.fenetre_fin');
    expect(sql).toContain('PARTITION BY mf.personne_id, mf.chambre, mf.legislature ORDER BY mf.date_debut, mf.id');
  });

  it('reste un LEFT JOIN, pour que le repli sur le groupe courant fonctionne', () => {
    expect(norm(joinMandatEpoque('v', 's', 'm'))).toMatch(/^LEFT JOIN/);
  });

  it('permet deux jointures indépendantes dans la même requête', () => {
    const votant = joinMandatEpoque('gv', 'gs', 'gm');
    const etudie = joinMandatEpoque('mv', 'gs', 'mm');
    expect(votant).not.toBe(etudie);
    expect(norm(votant)).toContain('gm.personne_id = gv.parlementaire_id');
    expect(norm(etudie)).toContain('mm.personne_id = mv.parlementaire_id');
  });
});

describe('periodeALaDate', () => {
  const d = (j: string) => new Date(`${j}T00:00:00Z`);
  // Jean-Louis Thiériot : député jusqu'au 27/10/2024, ministre, de nouveau député le 24/01/2025.
  const periodes = [
    { id: 'b', dateDebut: d('2025-01-24'), groupe: 'g2' },
    { id: 'a', dateDebut: d('2024-07-08'), groupe: 'g1' },
  ];

  it('la dernière période commencée à la date du vote, dès son premier jour', () => {
    expect(periodeALaDate(periodes, new Date('2024-10-15T15:00:00Z'))!.groupe).toBe('g1');
    expect(periodeALaDate(periodes, new Date('2025-01-24T15:00:00Z'))!.groupe).toBe('g2');
    expect(periodeALaDate(periodes, new Date('2026-03-01T15:00:00Z'))!.groupe).toBe('g2');
  });

  it('avant toute période : la première ; sans période : null', () => {
    expect(periodeALaDate(periodes, d('2024-07-01'))!.groupe).toBe('g1');
    expect(periodeALaDate([], d('2024-07-01'))).toBeNull();
  });
});

describe('mandatDuJour', () => {
  const m = (id: string, debut: string, fin: string | null) => ({
    id,
    dateDebut: new Date(`${debut}T00:00:00.000Z`),
    dateFin: fin ? new Date(`${fin}T00:00:00.000Z`) : null,
  });

  it('retient le mandat qui couvre le jour, bornes comprises', () => {
    const mandats = [m('16e', '2022-06-22', '2024-06-09'), m('17e', '2024-07-08', null)];
    expect(mandatDuJour(mandats, new Date('2024-06-09T21:30:00Z'))?.id).toBe('16e');
    expect(mandatDuJour(mandats, new Date('2026-10-16T13:00:00Z'))?.id).toBe('17e');
  });

  it('ne retient rien entre deux mandats : un ministre parle pour le Gouvernement', () => {
    const mandats = [m('avant', '2024-07-08', '2025-01-23')];
    expect(mandatDuJour(mandats, new Date('2025-02-06T15:00:00Z'))).toBeNull();
    expect(mandatDuJour([], new Date('2025-02-06T15:00:00Z'))).toBeNull();
  });

  it('le jour d’une transition, le dernier mandat commencé', () => {
    const mandats = [m('depute', '2017-06-21', '2023-10-01'), m('senateur', '2023-10-01', null)];
    expect(mandatDuJour(mandats, new Date('2023-10-01T10:00:00Z'))?.id).toBe('senateur');
  });
});

describe('avecGroupeDuJour', () => {
  const LR = { nom: 'LR', couleur: '#0066CC' };
  const DR = { nom: 'DR', couleur: '#8CB0DC' };
  const prismaAvec = (mandats: unknown[]) => {
    const appels: unknown[] = [];
    const prisma = {
      mandatParlementaire: {
        findMany: async (args: unknown) => {
          appels.push(args);
          return mandats;
        },
      },
    } as never;
    return { prisma, appels };
  };

  it('rend à chaque orateur le groupe de son mandat du jour, et aucun hors mandat', async () => {
    const { prisma, appels } = prismaAvec([
      { id: 'm16', personneId: 'p1', dateDebut: new Date('2022-06-22'), dateFin: new Date('2024-06-09'), groupe: LR },
      { id: 'm17', personneId: 'p1', dateDebut: new Date('2024-07-08'), dateFin: null, groupe: DR },
    ]);
    const prises = [
      { id: 'a', date: new Date('2023-03-01T15:00:00Z'), parlementaire: { id: 'p1', groupe: DR } },
      { id: 'b', date: new Date('2026-10-16T13:00:00Z'), parlementaire: { id: 'p1', groupe: DR } },
      { id: 'c', date: new Date('2024-06-30T15:00:00Z'), parlementaire: { id: 'p1', groupe: DR } },
      { id: 'd', date: new Date('2026-10-16T13:00:00Z'), parlementaire: null },
    ];
    const rendues = await avecGroupeDuJour(prisma, prises);
    expect(rendues.map((p) => p.parlementaire?.groupe ?? null)).toEqual([LR, DR, null, null]);
    // Une seule requête, bornée aux orateurs et aux jours de la liste.
    expect(appels).toHaveLength(1);
    expect(appels[0]).toMatchObject({
      where: {
        personneId: { in: ['p1'] },
        dateDebut: { lt: new Date('2026-10-17T00:00:00.000Z') },
        OR: [{ dateFin: null }, { dateFin: { gte: new Date('2023-03-01T00:00:00.000Z') } }],
      },
    });
  });

  it('ne consulte pas la base quand aucun orateur n’est relié à une fiche', async () => {
    const { prisma, appels } = prismaAvec([]);
    const prises = [{ date: new Date(), parlementaire: null }];
    expect(await avecGroupeDuJour(prisma, prises)).toBe(prises);
    expect(appels).toHaveLength(0);
  });
});
