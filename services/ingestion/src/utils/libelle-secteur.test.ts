import { describe, it, expect } from 'vitest';
import { identifiantSecteur, libelleRetenu } from './libelle-secteur';

describe('libelleRetenu', () => {
  it('préfère la graphie accentuée, dans les deux ordres', () => {
    const a = 'Education, enseignement, formation';
    const b = 'Éducation, enseignement, formation';
    expect(libelleRetenu([a, b])).toBe(b);
    expect(libelleRetenu([b, a])).toBe(b);
  });

  it("départage deux graphies aussi accentuées par l'ordre lexical", () => {
    expect(libelleRetenu(['Santé b', 'Santé a'])).toBe('Santé a');
  });

  it('rend le libellé unique tel quel', () => {
    expect(libelleRetenu(['Culture'])).toBe('Culture');
  });
});

describe('identifiantSecteur', () => {
  it('même identifiant pour un secteur et sa forme abrégée, avec ou sans accent', () => {
    expect(identifiantSecteur('Agriculture')).toBe('agriculture-agroalimentaire');
    expect(identifiantSecteur('Éducation, enseignement, formation')).toBe(identifiantSecteur('Education'));
  });
});
