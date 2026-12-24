import { describe, expect, it } from 'vitest';
import { dateFrancaise, defautSurDernierExerciceClos, dernierExerciceDeclare, nombreCsv, type ExerciceHatvp } from './exercices';

let id = 0;
const exercice = (annee: number, montantDepense: number | null, montantLibelle: string | null, nombreSalaries: number | null = null): ExerciceHatvp => ({
  exerciceId: String(++id),
  dateDebut: `${annee}-01-01`,
  dateFin: `${annee}-12-31`,
  montantDepense,
  montantLibelle,
  nombreSalaries,
  defautDeclaration: false,
});
const enCours = exercice(2026, 0, null);

describe('dernierExerciceDeclare', () => {
  it('LPO : la tranche de 2025, pas les 10 millions de 2019', () => {
    const lpo = [
      exercice(2019, 10_000_000, '≥ 10 000 000 €', 2),
      exercice(2024, 25_000, '≥ 25 000 € et < 50 000 €', 3),
      exercice(2025, 50_000, '≥ 50 000 € et < 75 000 €', 4),
      enCours,
    ];
    for (const ordre of [lpo, [...lpo].reverse()]) {
      expect(dernierExerciceDeclare(ordre)).toMatchObject({ dateFin: '2025-12-31', montantDepense: 50_000, nombreSalaries: 4 });
    }
  });

  it("Chambre d'agriculture de la Gironde : « < 10 000 € » est une tranche, 0,2 n'est pas arrondi", () => {
    const retenu = dernierExerciceDeclare([
      exercice(2022, 10_000_000, '≥ 10 000 000 €', 2),
      exercice(2025, 0, '< 10 000 €', 0.2),
      enCours,
    ]);
    expect(retenu).toMatchObject({ montantDepense: 0, montantLibelle: '< 10 000 €', nombreSalaries: 0.2 });
  });

  it('Boury Tallon : un exercice clos le 31 mars', () => {
    const retenu = dernierExerciceDeclare([
      { exerciceId: '1', dateDebut: '2022-04-01', dateFin: '2023-03-31', montantDepense: 4_750_000, montantLibelle: '≥ 4 750 000 € et < 5 000 000 €', nombreSalaries: 12, defautDeclaration: false },
      { exerciceId: '2', dateDebut: '2025-04-01', dateFin: '2026-03-31', montantDepense: 0, montantLibelle: '< 10 000 €', nombreSalaries: 14, defautDeclaration: false },
      { exerciceId: '3', dateDebut: '2026-04-01', dateFin: '2027-03-31', montantDepense: 0, montantLibelle: null, nombreSalaries: null, defautDeclaration: false },
    ]);
    expect(retenu?.dateFin).toBe('2026-03-31');
  });

  it('à même date de fin, un résultat qui ne dépend pas de l’ordre', () => {
    const a = { ...exercice(2024, 0, '< 10 000 €'), exerciceId: '9' };
    const b = { ...a, exerciceId: '10' };
    expect(dernierExerciceDeclare([a, b])).toBe(b);
    expect(dernierExerciceDeclare([b, a])).toBe(b);
  });

  it('rien quand aucun montant n’est publié', () => {
    expect(dernierExerciceDeclare([enCours])).toBeNull();
    expect(dernierExerciceDeclare([])).toBeNull();
  });
});

describe('nombreCsv', () => {
  it('distingue zéro d’une cellule vide', () => {
    expect(nombreCsv('0.0')).toBe(0);
    expect(nombreCsv('0.05')).toBe(0.05);
    expect(nombreCsv('')).toBeNull();
    expect(nombreCsv(undefined)).toBeNull();
    expect(nombreCsv('abc')).toBeNull();
  });
});

describe('defautSurDernierExerciceClos', () => {
  const defaut = { ...exercice(2025, null, null), defautDeclaration: true };
  it('ne regarde que le dernier exercice clos', () => {
    expect(defautSurDernierExerciceClos([defaut, enCours], '2026-12-24')).toBe(true);
    expect(defautSurDernierExerciceClos([defaut, exercice(2026, 0, '< 10 000 €')], '2027-01-15')).toBe(false);
    expect(defautSurDernierExerciceClos([enCours], '2026-12-24')).toBe(false);
  });
});

describe('dateFrancaise', () => {
  it('lit JJ/MM/AAAA, sans inverser jour et mois', () => {
    expect(dateFrancaise('01/04/2024')?.toISOString()).toBe('2024-04-01T00:00:00.000Z');
    expect(dateFrancaise('')).toBeNull();
    expect(dateFrancaise('2024-04-01')).toBeNull();
  });
});
