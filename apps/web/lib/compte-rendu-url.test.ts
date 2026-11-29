import { describe, it, expect } from 'vitest';
import { urlDuCompteRendu } from './compte-rendu-url';

describe('urlDuCompteRendu', () => {
  it("ouvre le compte rendu intégral d'une séance du Sénat, pas l'analytique", () => {
    expect(urlDuCompteRendu('CRSSNR20261021')).toBe(
      'https://www.senat.fr/seances/s202610/s20261021/s20261021_mono.html',
    );
  });

  it("garde les chemins de l'Assemblée et les URL déjà complètes", () => {
    expect(urlDuCompteRendu('CRSANR5L16S2023O1N100')).toBe(
      'https://www.assemblee-nationale.fr/dyn/16/comptes-rendus/seance/CRSANR5L16S2023O1N100',
    );
    expect(urlDuCompteRendu('CRCANR5L17S2026PO59048N001')).toBe(
      'https://www.assemblee-nationale.fr/dyn/docs/CRCANR5L17S2026PO59048N001.html',
    );
    expect(urlDuCompteRendu('https://www.senat.fr/compte-rendu-commissions/x.html')).toBe(
      'https://www.senat.fr/compte-rendu-commissions/x.html',
    );
    expect(urlDuCompteRendu(null)).toBeNull();
  });
});
