import { describe, expect, it } from 'vitest';
import { toPeriodePresets } from './periodes';

describe('toPeriodePresets', () => {
  it("ne fait pas du Congrès une législature de l'Assemblée", () => {
    const presets = toPeriodePresets([
      { chambre: 'assemblee', legislature: 16, session: '16', dateDebut: '2022-07-05', dateFin: '2024-06-09', count: 4104 },
      { chambre: 'congres', legislature: 16, session: '16', dateDebut: '2024-03-04', dateFin: '2024-03-04', count: 1 },
      { chambre: 'senat', legislature: null, session: '2024', dateDebut: '2024-10-02', dateFin: '2025-06-30', count: 300 },
    ]);
    expect(presets.map((p) => p.key)).toEqual(['assemblee-16', 'senat-2024']);
    expect(presets[0]?.chambre).toBe('assemblee');
  });
});
