import { describe, expect, it } from 'vitest';
import { dossiersDeLExport } from './dossiers-an-historiques';

describe('dossiersDeLExport', () => {
  it('rend les dossierParlementaire de l’export de la 14e, sans les textes ni les entrées sans uid', () => {
    const json = {
      export: {
        textesLegislatifs: { document: [{ uid: 'PRJLANR5L14B1796' }] },
        dossiersLegislatifs: {
          dossier: [
            { dossierParlementaire: { uid: 'DLR5L14N32716', legislature: '14' } },
            { dossierParlementaire: { legislature: '14' } },
            { autre: {} },
          ],
        },
      },
    };
    expect(dossiersDeLExport(json).map((d) => d.uid)).toEqual(['DLR5L14N32716']);
  });

  it('un seul dossier (objet, pas tableau) est lu aussi', () => {
    const json = { export: { dossiersLegislatifs: { dossier: { dossierParlementaire: { uid: 'DLR5L14N1', legislature: '14' } } } } };
    expect(dossiersDeLExport(json).map((d) => d.uid)).toEqual(['DLR5L14N1']);
    expect(dossiersDeLExport(null)).toEqual([]);
  });
});
