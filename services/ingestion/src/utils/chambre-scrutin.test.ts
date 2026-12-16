import { describe, expect, it } from 'vitest';
import { chambreScrutinAN, lireRefScrutinAN } from './chambre-scrutin';

describe('chambreScrutinAN', () => {
  it('range un vote du Congrès dans sa propre chambre', () => {
    // Même numéro (1) et même législature que VTANR5L16V1 : sous `assemblee`,
    // il en prenait la clé unique et l'écrasait.
    expect(chambreScrutinAN('VTCGR5L16V1')).toBe('congres');
  });

  it("laisse les scrutins de l'Assemblée à l'Assemblée", () => {
    expect(chambreScrutinAN('VTANR5L16V1')).toBe('assemblee');
    expect(chambreScrutinAN('VTANR5L17V4946')).toBe('assemblee');
  });
});

describe('lireRefScrutinAN', () => {
  it('lit chambre, législature et numéro', () => {
    expect(lireRefScrutinAN('VTANR5L17V451')).toEqual({ chambre: 'assemblee', legislature: 17, numero: 451 });
    expect(lireRefScrutinAN('VTCGR5L16V1')).toEqual({ chambre: 'congres', legislature: 16, numero: 1 });
  });

  it('refuse toute autre forme', () => {
    expect(lireRefScrutinAN('VTSNR5S2024V12')).toBeNull();
    expect(lireRefScrutinAN('')).toBeNull();
  });
});
