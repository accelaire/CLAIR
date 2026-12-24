import { describe, expect, it } from 'vitest';
import donnees from '../app/sondages/donnees.json';
import resume from '../app/sondages/resume.json';
import { estDansScenario, moyenneAu, resumeAccueil, scenariosTestes, type DonneesSondages, type EnqueteCalcul } from './sondages';

const base = { 'Le Pen': 30, Mélenchon: 20, Glucksmann: 10 };
const e = (institut: string, fin: string, ...hypotheses: EnqueteCalcul['hypotheses']): EnqueteCalcul => ({ institut, fin, hypotheses });

describe('moyenne des sondages', () => {
  it('compte chaque institut une fois, avec sa dernière enquête', () => {
    const m = moyenneAu(
      [e('A', '2026-12-01', { X: 10 }), e('A', '2026-12-10', { X: 20 }), e('B', '2026-12-05', { X: 30 }), e('C', '2026-12-05', { X: 10 })],
      '2026-12-15',
    );
    expect(m.instituts).toBe(3);
    expect(m.lignes[0]!.moyenne).toBe(20);
  });

  it('ignore les enquêtes futures et celles de plus de 30 jours', () => {
    const m = moyenneAu([e('A', '2026-11-14', { X: 1 }), e('B', '2026-12-16', { X: 1 }), e('C', '2026-11-15', { X: 7 })], '2026-12-15');
    expect(m.lignes.map((l) => l.moyenne)).toEqual([7]);
  });

  it('fait d’abord la moyenne des hypothèses d’une même enquête', () => {
    const m = moyenneAu([e('A', '2026-12-10', { X: 10 }, { X: 20 }), e('B', '2026-12-10', { X: 30 })], '2026-12-15');
    expect(m.lignes[0]!.moyenne).toBe(22.5);
  });

  it('ne mélange pas les scénarios', () => {
    expect(estDansScenario({ ...base, Philippe: 9, Lisnard: 17 }, ['Philippe', 'Lisnard'])).toBe(true);
    expect(estDansScenario({ ...base, Philippe: 16 }, ['Philippe', 'Lisnard'])).toBe(false);
    expect(estDansScenario({ ...base, Philippe: 9, Lisnard: 17, Lagarde: 9 }, ['Philippe', 'Lisnard'])).toBe(false);
    const s = scenariosTestes([e('A', '2026-12-10', { ...base, Philippe: 16 }, { ...base, Lisnard: 20 })], '2026-12-15');
    expect(s.map((x) => x.presents)).toEqual([['Philippe'], ['Lisnard']]);
  });

  it('l’extrait de l’accueil correspond aux données de la page', () => {
    expect(resume).toEqual(JSON.parse(JSON.stringify(resumeAccueil(donnees as unknown as DonneesSondages))));
  });
});
