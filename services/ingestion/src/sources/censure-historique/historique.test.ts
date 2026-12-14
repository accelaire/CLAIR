import { describe, expect, it } from 'vitest';
import { lireCensureHistorique } from './fichiers';
import { validerCensureHistorique, type CensureHistorique } from './historique';

// Les vrais fichiers du dépôt : la CI refuse un fichier tronqué ou incohérent.
const h = lireCensureHistorique();
const motions493 = h.engagements.flatMap((e) => e.motions);

describe('49.3 et motions de censure de 1959 à juin 2017 (fichiers du dépôt)', () => {
  it('sont valides', () => {
    expect(validerCensureHistorique(h)).toEqual([]);
  });

  it('comptent ce que publie l’Assemblée : 88 recours, 51 motions en réponse, 55 motions spontanées', () => {
    expect(h.engagements).toHaveLength(88);
    expect(h.engagements.filter((e) => e.motions.length > 0)).toHaveLength(45);
    expect(motions493).toHaveLength(51);
    expect(h.motionsSpontanees).toHaveLength(55);
  });

  it('n’ont qu’une motion adoptée : Pompidou, octobre 1962', () => {
    const adoptees = [...motions493, ...h.motionsSpontanees].filter((m) => m.adoptee);
    expect(adoptees).toEqual([
      expect.objectContaining({ cle: 'AN-49-2-1962-10-02-1', dateVote: '1962-10-04', pour: 280, majoriteRequise: 241, premierMinistre: 'Georges Pompidou' }),
    ]);
  });

  it('commencent par le recours de Debré sur la loi de finances pour 1960 et finissent par la loi Travail', () => {
    expect(h.engagements[0]).toMatchObject({ cle: 'AN-49-3-1959-11-25-1', premierMinistre: 'Debré', texteTitre: 'Loi de finances pour 1960' });
    expect(h.engagements.at(-1)).toMatchObject({ date: '2016-07-20', premierMinistre: 'Valls', motions: [] });
  });

  it('gardent les deux motions des lignes de Barre (1979-1980)', () => {
    const doubles = h.engagements.filter((e) => e.motions.length === 2);
    expect(doubles).toHaveLength(6);
    expect(doubles.every((e) => e.premierMinistre === 'Barre')).toBe(true);
  });

  it('remettent l’auteur d’une motion spontanée dans l’ordre prénom nom, et rien pour un groupe', () => {
    expect(h.motionsSpontanees[0]).toMatchObject({ premierSignataire: 'Raoul Bayou', nombreSignataires: 57 });
    const groupe = h.motionsSpontanees.find((m) => m.auteurs.startsWith('Groupe socialiste (49 membres)'));
    expect(groupe).toMatchObject({ premierSignataire: null, nombreSignataires: 49 });
  });
});

describe('validerCensureHistorique', () => {
  const base = (): CensureHistorique => structuredClone(h);

  it('refuse un fichier tronqué', () => {
    const defauts = validerCensureHistorique({ engagements: h.engagements.slice(0, 10), motionsSpontanees: [] });
    expect(defauts).toContain('10 recours au 49.3 (au moins 88 attendus)');
  });

  it('refuse une ligne de la période de la nuit (depuis le 20/06/2017)', () => {
    const f = base();
    f.motionsSpontanees[0]!.dateDepot = '2018-07-26';
    f.motionsSpontanees[0]!.dateVote = '2018-07-31';
    expect(validerCensureHistorique(f).some((d) => d.includes('hors de la période historique'))).toBe(true);
  });

  it('refuse un sort incohérent avec les voix, et une clé en double', () => {
    const f = base();
    f.engagements[0]!.motions[0]!.adoptee = true;
    f.motionsSpontanees[1]!.cle = f.motionsSpontanees[0]!.cle;
    const defauts = validerCensureHistorique(f);
    expect(defauts).toContain('AN-49-3-1959-11-25-1-M1 : sort incohérent avec les voix');
    expect(defauts).toContain(`clé en double : ${f.motionsSpontanees[0]!.cle}`);
  });
});
