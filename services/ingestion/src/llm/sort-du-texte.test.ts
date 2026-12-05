import { describe, expect, it } from 'vitest';
import { predictionsSurLaMesure } from './sort-du-texte';

describe('predictionsSurLaMesure', () => {
  it('relève les phrases qui prédisent le sort de la mesure', () => {
    const texte =
      'La proposition de loi a été rejetée le 9 février 2023. ' +
      'La procédure législative est désormais close, ce qui signifie que cette mesure ne sera pas appliquée dans sa forme actuelle. ' +
      'Les groupes de gauche ont voté pour.';
    expect(predictionsSurLaMesure(texte)).toEqual([
      'La procédure législative est désormais close, ce qui signifie que cette mesure ne sera pas appliquée dans sa forme actuelle.',
    ]);
  });

  it('couvre les tournures courantes', () => {
    for (const phrase of [
      'Cet amendement a été rejeté, donc cette taxe ne sera pas appliquée.',
      'Les normes prévues ne seront pas mises en place.',
      'Les mécanismes proposés ne s’appliqueront pas.',
      'Le dispositif n\'entrera pas en vigueur.',
      'Cette réforme ne verra pas le jour.',
      'Les avantages ne seront pas généralisés.',
      'Les étudiants ne bénéficieront pas, à ce stade, d’une garantie nationale de repas à prix réduit.',
    ]) {
      expect(predictionsSurLaMesure(phrase)).toHaveLength(1);
    }
  });

  it('laisse le sort du texte et les dispositions censurées', () => {
    expect(predictionsSurLaMesure('Le texte a été rejeté. L’amendement n’a pas été intégré au texte.')).toEqual([]);
    expect(predictionsSurLaMesure('Les articles censurés par le Conseil constitutionnel ne s\'appliqueront pas.')).toEqual([]);
    expect(predictionsSurLaMesure(null)).toEqual([]);
  });
});
