import { describe, expect, it } from 'vitest';
import { TRANCHES_HATVP, trancheDuLibelle } from './tranches';

describe('trancheDuLibelle', () => {
  it('lit les libellés du répertoire', () => {
    expect(trancheDuLibelle('< 10 000 euros')).toEqual({ min: 0, max: 10_000 });
    expect(trancheDuLibelle('> = 75 000 euros et < 100 000 euros')).toEqual({ min: 75_000, max: 100_000 });
    expect(trancheDuLibelle('> = 900 000 euros et < 1 000 000 euros')).toEqual({ min: 900_000, max: 1_000_000 });
    expect(trancheDuLibelle('> = 4 750 000 euros et < 5 000 000 euros')).toEqual({ min: 4_750_000, max: 5_000_000 });
    expect(trancheDuLibelle('> = 10 000 000 euros')).toEqual({ min: 10_000_000, max: null });
  });

  it('ne devine pas un libellé hors de la grille', () => {
    for (const l of ['', '< 20 000 euros', '> = 10 000 euros et < 50 000 euros', '50 000 euros']) expect(trancheDuLibelle(l)).toBeNull();
  });

  it('les tranches se suivent sans trou ni recouvrement', () => {
    const tranches = [...TRANCHES_HATVP.values()];
    expect(tranches[0]!.min).toBe(0);
    tranches.slice(1).forEach((t, i) => expect(t.min).toBe(tranches[i]!.max));
    expect(tranches.at(-1)!.max).toBeNull();
  });
});
