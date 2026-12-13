import { describe, it, expect } from 'vitest';
import { SOURCES_ECARTEES, categorieEcartee, ecritureLatine } from './sources';

describe('categorieEcartee', () => {
  it('reconnaît un domaine de la liste et ses sous-domaines', () => {
    expect(categorieEcartee('parti-udi.fr')).toBe('parti');
    expect(categorieEcartee('www.parti-udi.fr')).toBe('parti');
    expect(categorieEcartee('www2.assemblee-nationale.fr')).toBe('institution');
    expect(categorieEcartee('economie.gouv.fr')).toBe('institution');
    expect(categorieEcartee('cgt.fr')).toBe('syndicat');
    expect(categorieEcartee('m.facebook.com')).toBe('reseau_social');
  });

  it('compare des étiquettes entières', () => {
    expect(categorieEcartee('monx.com')).toBeNull();
    expect(categorieEcartee('notcgt.fr')).toBeNull();
    expect(categorieEcartee('gouv.fr.example.com')).toBeNull();
  });

  it('laisse passer la presse, y compris les chaînes parlementaires', () => {
    for (const d of ['lemonde.fr', 'bfmtv.com', 'lcp.fr', 'publicsenat.fr', 'lesoir.be']) expect(categorieEcartee(d)).toBeNull();
    expect(categorieEcartee(null)).toBeNull();
  });

  it('ne range aucun domaine dans deux catégories', () => {
    const tous = Object.values(SOURCES_ECARTEES).flat();
    expect(new Set(tous).size).toBe(tous.length);
  });
});

describe('ecritureLatine', () => {
  it('garde le français, accents et chiffres compris', () => {
    expect(ecritureLatine('Budget 2027 : le 49.3 engagé à l’Assemblée')).toBe(true);
  });

  it('écarte les titres en écriture non latine', () => {
    expect(ecritureLatine('프랑스 하원, 예산안 통과')).toBe(false);
    expect(ecritureLatine('法国国民议会通过预算')).toBe(false);
    expect(ecritureLatine('البرلمان الفرنسي يصوت')).toBe(false);
  });

  it('écarte un titre sans lettres', () => {
    expect(ecritureLatine('2027 — 49.3')).toBe(false);
  });
});
