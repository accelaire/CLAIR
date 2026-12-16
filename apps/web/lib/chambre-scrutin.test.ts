import { describe, expect, it } from 'vitest';
import {
  classeBadgeChambreScrutin,
  libelleChambreScrutin,
  libelleCourtChambreScrutin,
  votantsChambreScrutin,
} from './chambre-scrutin';

describe('libellés de la chambre d’un scrutin', () => {
  it('nomme le Congrès du Parlement et ses votants', () => {
    expect(libelleChambreScrutin('congres')).toBe('Congrès du Parlement');
    expect(libelleCourtChambreScrutin('congres')).toBe('Congrès');
    expect(votantsChambreScrutin('congres')).toBe('parlementaires');
    expect(classeBadgeChambreScrutin('congres')).toBe('badge-congres');
  });

  it('garde les libellés des deux chambres', () => {
    expect(libelleChambreScrutin('senat')).toBe('Sénat');
    expect(votantsChambreScrutin('senat')).toBe('sénateurs');
    expect(libelleCourtChambreScrutin('assemblee')).toBe('AN');
    expect(votantsChambreScrutin('assemblee')).toBe('députés');
  });

  it("traite une valeur absente ou inconnue comme l'Assemblée, comme avant", () => {
    expect(libelleChambreScrutin(null)).toBe('Assemblée nationale');
    expect(classeBadgeChambreScrutin('autre')).toBe('badge-assemblee');
  });
});
