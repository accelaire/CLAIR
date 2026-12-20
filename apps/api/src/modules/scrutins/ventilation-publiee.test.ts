import { describe, expect, it } from 'vitest';
import { lireVentilation, voixParGroupe, votantsNommes } from './ventilation-publiee';

const VENTILATION = {
  groupes: [
    {
      organeRef: 'PO656002',
      membres: 295,
      positionMajoritaire: 'pour',
      pour: 57,
      contre: 1,
      abstention: 0,
      nonVotant: 25,
      dissidents: { pour: [], contre: ['PA7'], abstention: [] },
      nonVotants: [{ acteurRef: 'PA381', statut: 'president_assemblee' }],
    },
    {
      organeRef: 'PO656006',
      membres: 194,
      positionMajoritaire: 'contre',
      pour: 2,
      contre: 40,
      abstention: 1,
      nonVotant: 0,
      dissidents: { pour: ['PA1', 'PA2'], contre: [], abstention: ['PA3'] },
      nonVotants: [],
    },
  ],
};

describe('lireVentilation', () => {
  it('lit la ventilation écrite par l’ingestion', () => {
    expect(lireVentilation(VENTILATION)).toEqual(VENTILATION.groupes);
  });

  it('ignore une forme inattendue sans lever', () => {
    expect(lireVentilation(null)).toEqual([]);
    expect(lireVentilation({ groupes: 'x' })).toEqual([]);
    expect(lireVentilation({ groupes: [{ membres: 3 }, { organeRef: 'PO1', pour: '4' }] })).toEqual([
      {
        organeRef: 'PO1',
        membres: 0,
        positionMajoritaire: '',
        pour: 0,
        contre: 0,
        abstention: 0,
        nonVotant: 0,
        dissidents: { pour: [], contre: [], abstention: [] },
        nonVotants: [],
      },
    ]);
  });
});

describe('votantsNommes', () => {
  it('rend les dissidents et les non-votants, chacun dans le groupe où la source le compte', () => {
    expect(votantsNommes(lireVentilation(VENTILATION))).toEqual([
      { acteurRef: 'PA7', position: 'contre', groupeRef: 'PO656002' },
      { acteurRef: 'PA381', position: 'absent', groupeRef: 'PO656002' },
      { acteurRef: 'PA1', position: 'pour', groupeRef: 'PO656006' },
      { acteurRef: 'PA2', position: 'pour', groupeRef: 'PO656006' },
      { acteurRef: 'PA3', position: 'abstention', groupeRef: 'PO656006' },
    ]);
  });
});

describe('voixParGroupe', () => {
  it('rend les voix publiées, pas les seuls votants nommés', () => {
    const noms: Record<string, string> = { PO656002: 'SRC' };
    expect(voixParGroupe(lireVentilation(VENTILATION), (ref) => noms[ref] ?? ref)).toEqual({
      SRC: { pour: 57, contre: 1, abstention: 0, absent: 25 },
      PO656006: { pour: 2, contre: 40, abstention: 1, absent: 0 },
    });
  });
});
