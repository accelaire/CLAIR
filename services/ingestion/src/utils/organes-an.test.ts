import { describe, expect, it } from 'vitest';
import { estFonctionGouvernementale, libelleOrganeSansCommission } from './organes-an';

describe('estFonctionGouvernementale', () => {
  it('écarte de mandats les fonctions gouvernementales, pas les missions de parlementaires', () => {
    expect(estFonctionGouvernementale({ typeOrgane: 'GOUVERNEMENT', qualite: 'membre' })).toBe(true);
    expect(estFonctionGouvernementale({ typeOrgane: 'PRESREP', qualite: 'Président de la République' })).toBe(true);
    expect(estFonctionGouvernementale({ typeOrgane: 'MINISTERE', qualite: 'Ministre' })).toBe(true);
    expect(estFonctionGouvernementale({ typeOrgane: 'MINISTERE', qualite: 'en mission' })).toBe(false);
    expect(estFonctionGouvernementale({ typeOrgane: 'ORGEXTPARL', qualite: 'Membre titulaire' })).toBe(false);
  });
});

describe('libelleOrganeSansCommission', () => {
  it('nomme un organe sans commission, et laisse la commission nommer les autres', () => {
    expect(libelleOrganeSansCommission('ORGEXTPARL')).toBe('Organisme extra-parlementaire');
    expect(libelleOrganeSansCommission('CMP')).toBe('Commission mixte paritaire');
    expect(libelleOrganeSansCommission('COMPER')).toBeNull();
  });
});
