import { describe, expect, it } from 'vitest';
import { anneeDeNaissance, introduction } from './extrait';

const article = [
  'Jeanne Dupont, née le 3 mai 1970 à Lyon, est une femme politique française.',
  '',
  '== Biographie ==',
  'Elle étudie le droit.',
  '=== Vie privée ===',
  'Elle est mariée.',
].join('\n');

describe('introduction et année de naissance', () => {
  it('s’arrête au premier titre', () => {
    expect(introduction(article)).toBe('Jeanne Dupont, née le 3 mai 1970 à Lyon, est une femme politique française.');
  });

  it.each([
    ['Philippe Paul, né le 25 janvier 1965 à Douarnenez, est un homme politique.', 1965],
    ['Il est né le 1er\u00a0mars\u00a01750 à Metz.', 1750],
    ['Jean Martin (né en 1980) est un sénateur.', 1980],
    ['Jean Martin est un homme politique français, élu en 2017.', null],
  ])('lit « %s »', (texte, annee) => {
    expect(anneeDeNaissance(texte)).toBe(annee);
  });
});
