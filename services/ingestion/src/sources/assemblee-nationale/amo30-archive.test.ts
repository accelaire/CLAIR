import { describe, it, expect } from 'vitest';
import { legislatureArchiveAMO30, urlArchiveAMO30 } from './amo30-archive';

describe('legislatureArchiveAMO30', () => {
  it('lit la 15e et les suivantes dans leur propre archive', () => {
    expect(legislatureArchiveAMO30(15, 17)).toBe(15);
    expect(legislatureArchiveAMO30(16, 17)).toBe(16);
    expect(legislatureArchiveAMO30(17, 17)).toBe(17);
  });

  it('lit une législature antérieure à la 15e dans l’archive courante (aucune AMO30 sous /14/)', () => {
    expect(legislatureArchiveAMO30(14, 17)).toBe(17);
    expect(legislatureArchiveAMO30(12, 18)).toBe(18);
  });

  it('donne l’adresse sous la législature retenue', () => {
    expect(urlArchiveAMO30(legislatureArchiveAMO30(14, 17))).toBe(
      'https://data.assemblee-nationale.fr/static/openData/repository/17/amo/tous_acteurs_mandats_organes_xi_legislature/AMO30_tous_acteurs_tous_mandats_tous_organes_historique.json.zip',
    );
  });
});
