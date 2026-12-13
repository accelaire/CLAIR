import { describe, expect, it } from 'vitest';
import { nombreDeChangements, parMois, part, questionsComparees, seuillerNature } from './gouvernements-comparaison';
import { statsQuestions, type LigneStatsQuestions } from '../questions/questions-stats';

describe('parMois', () => {
  it('rapporte au mois moyen, à une décimale', () => {
    // Philippe II : 101 textes portés en 1 113 jours.
    expect(parMois(101, 1113)).toBe(2.8);
  });

  it('ne rapporte rien sous 90 jours : le nombre seul (Lecornu I, 31 jours)', () => {
    expect(parMois(0, 31)).toBeNull();
    expect(parMois(5, 89)).toBeNull();
    expect(parMois(6, 90)).toBe(2);
  });
});

describe('part', () => {
  it('ne donne pas de pourcentage sous 20 éléments', () => {
    expect(part(9, 19)).toBeNull();
    expect(part(10, 20)).toBe(50);
    expect(part(681, 4380)).toBe(15.5);
  });
});

const ligne = (nature: string, v: Partial<LigneStatsQuestions>): LigneStatsQuestions => ({
  posteId: null, groupe: 'G', nature, horsPoste: 1, horsGroupe: 0, recues: 0, assemblee: 0, senat: 0, repondues: 0,
  enAttente: 0, enAttenteEchues: 0, caduques: 0, retirees: 0, transformees: 0, finMandat: 0, annulees: 0,
  dansLesDelais: 0, delaiMedian: null, signalees: 0, signaleesRepondues: 0, signaleesDansLesDixJours: 0,
  delaiMedianSignalement: null, deduites: 0, ...v,
});

describe('questions comparées', () => {
  it('recalcule les taux sous le seuil de 20, sans toucher aux nombres', () => {
    const s = statsQuestions([ligne('ecrite', { recues: 5, repondues: 3, enAttenteEchues: 2 })]);
    expect(s.ecrites.tauxReponse).toBe(60);
    const seuille = seuillerNature(s.ecrites);
    expect(seuille.tauxReponse).toBeNull();
    expect(seuille.tauxReponseCaduquesComprises).toBeNull();
    expect(seuille.recues).toBe(5);
  });

  it('Barnier : ses caduques sont héritées, le taux caduques comprises reste celui de sa page', () => {
    const s = statsQuestions([ligne('ecrite', { recues: 4403, repondues: 681, caduques: 3699, dansLesDelais: 450 })]);
    const q = questionsComparees(s, { ecrite: { recues: 3699, caduques: 3699 } }, 99);
    expect(q.ecrites.tauxReponseCaduquesComprises).toBe(15.5);
    expect(q.ecrites.heritees).toEqual({ recues: 3699, caduques: 3699 });
    expect(q.orales.heritees).toEqual({ recues: 0, caduques: 0 });
    // Déposées pendant son mandat : 4 403 − 3 699 = 704, en 99 jours.
    expect(q.deposeesPendantParMois).toBe(parMois(704, 99));
  });
});

describe('nombreDeChangements', () => {
  const g = { dateDebut: '2024-09-06', dateFin: '2024-12-13' };

  it('ne compte pas la nomination des membres quand le Premier ministre est seul au premier jour', () => {
    const postes = [
      { dateDebut: '2024-09-06', dateFin: '2024-12-13' },
      { dateDebut: '2024-09-21', dateFin: '2024-12-13' },
      { dateDebut: '2024-09-21', dateFin: '2024-12-13' },
    ];
    expect(nombreDeChangements(g, postes)).toBe(0);
  });

  it('compte un remaniement, une sortie la veille d’une entrée ne faisant qu’un', () => {
    const postes = [
      { dateDebut: '2024-09-06', dateFin: '2024-12-13' },
      { dateDebut: '2024-09-21', dateFin: '2024-10-14' },
      { dateDebut: '2024-10-15', dateFin: '2024-12-13' },
      { dateDebut: '2024-09-21', dateFin: '2024-12-13' },
    ];
    expect(nombreDeChangements(g, postes)).toBe(1);
  });

  it('ne compte pas les fins au dernier jour du gouvernement (affaires courantes)', () => {
    const postes = [
      { dateDebut: '2024-09-06', dateFin: '2024-12-13' },
      { dateDebut: '2024-09-06', dateFin: '2024-12-13' },
    ];
    expect(nombreDeChangements(g, postes)).toBe(0);
  });
});
