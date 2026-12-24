import { describe, expect, it } from 'vitest';
import { defautSurDernierExerciceClos, dernierExerciceDeclare, jourHatvp, type ExerciceHatvp } from './exercices';
import { trancheDuLibelle } from './tranches';

let id = 0;
const exercice = (annee: number, montantLibelle: string | null, effectif: number | null = null): ExerciceHatvp => {
  const tranche = montantLibelle ? trancheDuLibelle(montantLibelle) : null;
  return {
    id: ++id,
    dateDebut: `${annee}-01-01`,
    dateFin: `${annee}-12-31`,
    montantLibelle,
    montantMin: tranche?.min ?? null,
    montantMax: tranche?.max ?? null,
    effectif,
    sansActivite: false,
    defautDeclaration: false,
    datePublication: null,
  };
};
const enCours = exercice(2026, null);

describe('dernierExerciceDeclare', () => {
  it('LPO : la tranche de 2025, pas les 10 millions de 2019', () => {
    const lpo = [
      exercice(2019, '> = 10 000 000 euros', 2),
      exercice(2024, '> = 25 000 euros et < 50 000 euros', 3),
      exercice(2025, '> = 50 000 euros et < 75 000 euros', 4),
      enCours,
    ];
    for (const ordre of [lpo, [...lpo].reverse()]) {
      expect(dernierExerciceDeclare(ordre)).toMatchObject({ dateFin: '2025-12-31', montantMin: 50_000, effectif: 4 });
    }
  });

  it("Chambre d'agriculture de la Gironde : « < 10 000 euros » est une tranche, 0,2 n'est pas arrondi", () => {
    const retenu = dernierExerciceDeclare([
      exercice(2022, '> = 10 000 000 euros', 2),
      exercice(2025, '< 10 000 euros', 0.2),
      enCours,
    ]);
    expect(retenu).toMatchObject({ montantMin: 0, montantLibelle: '< 10 000 euros', effectif: 0.2 });
  });

  it('Boury Tallon : un exercice clos le 31 mars', () => {
    const retenu = dernierExerciceDeclare([
      { ...exercice(2022, '> = 4 750 000 euros et < 5 000 000 euros', 12), dateDebut: '2022-04-01', dateFin: '2023-03-31' },
      { ...exercice(2025, '< 10 000 euros', 14), dateDebut: '2025-04-01', dateFin: '2026-03-31' },
      { ...exercice(2026, null), dateDebut: '2026-04-01', dateFin: '2027-03-31' },
    ]);
    expect(retenu?.dateFin).toBe('2026-03-31');
  });

  it('à même date de fin, un résultat qui ne dépend pas de l’ordre', () => {
    const a = { ...exercice(2024, '< 10 000 euros'), id: 9 };
    const b = { ...a, id: 10 };
    expect(dernierExerciceDeclare([a, b])).toBe(b);
    expect(dernierExerciceDeclare([b, a])).toBe(b);
  });

  it('rien quand aucun montant n’est publié', () => {
    expect(dernierExerciceDeclare([enCours])).toBeNull();
    expect(dernierExerciceDeclare([])).toBeNull();
  });
});

describe('defautSurDernierExerciceClos', () => {
  const defaut = { ...exercice(2025, null), defautDeclaration: true };
  it('ne regarde que le dernier exercice clos', () => {
    expect(defautSurDernierExerciceClos([defaut, enCours], '2026-12-24')).toBe(true);
    expect(defautSurDernierExerciceClos([defaut, exercice(2026, '< 10 000 euros')], '2027-01-15')).toBe(false);
    expect(defautSurDernierExerciceClos([enCours], '2026-12-24')).toBe(false);
  });
});

describe('jourHatvp', () => {
  it('lit les trois graphies du répertoire, sans inverser jour et mois', () => {
    expect(jourHatvp('01/04/2024')).toBe('2024-04-01');
    expect(jourHatvp('31-12-2025')).toBe('2025-12-31');
    expect(jourHatvp('15/03/2024 à 15:58:39')).toBe('2024-03-15');
    expect(jourHatvp('03-10-2019 19:29')).toBe('2019-10-03');
  });
  it('refuse ce qui n’est pas une date', () => {
    for (const t of ['', undefined, null, '2024-04-01', '31/02/2024', '01/04/20245']) expect(jourHatvp(t)).toBeNull();
  });
});
