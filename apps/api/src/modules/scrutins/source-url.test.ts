import { describe, expect, it } from 'vitest';
import { lienSourceScrutin } from './source-url';

describe('lienSourceScrutin', () => {
  it("renvoie vers la page publique de l'Assemblée, dans la législature du scrutin", () => {
    expect(lienSourceScrutin('https://www.assemblee-nationale.fr/dyn/17/scrutins/VTANR5L17V4946', 'assemblee', 4946))
      .toBe('https://www.assemblee-nationale.fr/dyn/17/scrutins/4946');
    // Avant : toujours la 17e, donc le scrutin n° 1 de la 17e pour celui de la 16e.
    expect(lienSourceScrutin('https://www.assemblee-nationale.fr/dyn/16/scrutins/VTANR5L16V1', 'assemblee', 1))
      .toBe('https://www.assemblee-nationale.fr/dyn/16/scrutins/1');
  });

  it("n'en donne aucun pour un vote du Congrès", () => {
    expect(lienSourceScrutin('https://www.assemblee-nationale.fr/dyn/16/scrutins/VTCGR5L16V1', 'congres', 1)).toBeNull();
  });

  it('laisse les autres adresses telles quelles', () => {
    const senat = 'https://www.senat.fr/scrutin-public/2024/scr2024-12.html';
    expect(lienSourceScrutin(senat, 'senat', 12)).toBe(senat);
    expect(lienSourceScrutin(null, 'assemblee', 3)).toBeNull();
  });
});
