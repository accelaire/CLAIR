import { describe, expect, it } from 'vitest';
import { format, slugsDemandes } from './comparer';

describe('slugsDemandes', () => {
  const connus = new Set(['borne', 'attal', 'barnier', 'bayrou', 'lecornu-2']);

  it('garde les slugs connus, sans doublon, quatre au plus', () => {
    expect(slugsDemandes('borne,inconnu,attal,borne', connus)).toEqual(['borne', 'attal']);
    expect(slugsDemandes('borne,attal,barnier,bayrou,lecornu-2', connus)).toHaveLength(4);
  });

  it('accepte un paramètre répété ou absent', () => {
    expect(slugsDemandes(['borne', 'attal'], connus)).toEqual(['borne', 'attal']);
    expect(slugsDemandes(undefined, connus)).toEqual([]);
  });
});

describe('format.duree', () => {
  it('dit des jours cumulés en années et mois', () => {
    expect(format.duree(2692)).toBe('7 ans et 4 mois');
    expect(format.duree(365)).toBe('11 mois');
    expect(format.duree(366)).toBe('1 an');
    expect(format.duree(31)).toBe('1 mois');
    expect(format.duree(20)).toBe('20 jours');
  });
});
