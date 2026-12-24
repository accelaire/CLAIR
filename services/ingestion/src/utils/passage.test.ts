import { describe, expect, it } from 'vitest';
import { contientPassage, telQuEcrit } from './passage';

describe('contientPassage', () => {
  it('passe outre les espaces, la casse, les accents, la ponctuation et &amp;', () => {
    expect(contientPassage('Travaillé avec\u00a0l’ordre  des\nEXPERTS‑comptables.', "l'ordre des experts-comptables")).toBe(true);
    expect(contientPassage('Boury Tallon &amp; associés', 'BOURY TALLON & ASSOCIES')).toBe(true);
  });

  it('ne coupe pas un mot, et ne trouve pas un passage vide', () => {
    expect(contientPassage('proposé par la FNSEA', 'la FNSE')).toBe(false);
    expect(contientPassage('proposé par la FNSEA', ' … ')).toBe(false);
    expect(contientPassage(null, 'FNSEA')).toBe(false);
  });
});

describe('telQuEcrit', () => {
  it("rend le nom avec l'apostrophe et la casse du texte", () => {
    expect(telQuEcrit("élaboré avec l’association Prom’Haies Nouvelle-Aquitaine, vise", "Prom'Haies Nouvelle-Aquitaine")).toBe('Prom’Haies Nouvelle-Aquitaine');
    expect(telQuEcrit('avec la CAPEB Loiret', 'CAPEB Loire')).toBeNull();
  });
});
