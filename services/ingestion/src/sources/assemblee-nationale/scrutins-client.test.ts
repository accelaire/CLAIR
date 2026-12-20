import { describe, it, expect } from 'vitest';
import {
  AssembleeNationaleScrutinsClient,
  extraireVotesAN,
  scrutinsDeLExport,
  statutVotantAN,
  ventilationPubliee,
  type ANScrutin,
} from './scrutins-client';

function scrutin(decompteNominatif: Record<string, unknown>): ANScrutin {
  return {
    ventilationVotes: { organe: { organeRef: 'PO1', groupes: { groupe: [{ vote: { decompteNominatif } }] } } },
  } as unknown as ANScrutin;
}

describe('statutVotantAN', () => {
  it('lit les causes de non-vote publiées par l’Assemblée', () => {
    expect(statutVotantAN('PAN')).toBe('president_assemblee');
    expect(statutVotantAN('PSE')).toBe('president_seance');
    expect(statutVotantAN('MG')).toBe('gouvernement');
    expect(statutVotantAN(undefined)).toBeNull();
  });
});

describe('extraireVotesAN', () => {
  it('écrit les non-votants de droit en « absent » avec leur cause (#108)', () => {
    const votes = extraireVotesAN(
      scrutin({
        pours: { votant: { acteurRef: 'PA1', mandatRef: 'PM1', parDelegation: 'false' } },
        nonVotants: {
          votant: [
            { acteurRef: 'PA2', mandatRef: 'PM2', parDelegation: 'false', causePositionVote: 'PAN' },
            { acteurRef: 'PA3', mandatRef: 'PM3', parDelegation: 'false', causePositionVote: 'PSE' },
          ],
        },
      }),
    );
    expect(votes).toEqual([
      { acteurRef: 'PA2', position: 'absent', parDelegation: false, statutVotant: 'president_assemblee' },
      { acteurRef: 'PA3', position: 'absent', parDelegation: false, statutVotant: 'president_seance' },
      { acteurRef: 'PA1', position: 'pour', parDelegation: false },
    ]);
  });

  it("n'écrit pas un non-votant sans cause connue", () => {
    const votes = extraireVotesAN(
      scrutin({ nonVotants: { votant: { acteurRef: 'PA9', mandatRef: 'PM9', parDelegation: 'false' } } }),
    );
    expect(votes).toEqual([]);
  });
});

describe('extraireVotesAN, 14e législature', () => {
  it('lit `pour` et `contre` au singulier, sans `parDelegation`', () => {
    const votes = extraireVotesAN(
      scrutin({
        nonVotants: null,
        pour: { votant: [{ acteurRef: 'PA1', mandatRef: 'PM1' }, { acteurRef: 'PA2', mandatRef: 'PM2' }] },
        contre: { votant: { acteurRef: 'PA3', mandatRef: 'PM3' } },
        abstentions: null,
      }),
    );
    expect(votes).toEqual([
      { acteurRef: 'PA1', position: 'pour', parDelegation: false },
      { acteurRef: 'PA2', position: 'pour', parDelegation: false },
      { acteurRef: 'PA3', position: 'contre', parDelegation: false },
    ]);
  });
});

describe('ventilationPubliee', () => {
  it('rend, par groupe, effectif, position, voix et votants nommés, sans rien déduire', () => {
    const s = {
      ventilationVotes: {
        organe: {
          organeRef: 'PO644420',
          groupes: {
            groupe: [
              {
                organeRef: 'PO656002',
                nombreMembresGroupe: '295',
                vote: {
                  positionMajoritaire: 'pour',
                  decompteVoix: { pour: '57', contre: '1', abstention: '0', nonVotant: '25' },
                  decompteNominatif: {
                    nonVotants: { votant: [{ acteurRef: 'PA381', mandatRef: 'PM1', causePositionVote: 'PAN' }] },
                    pour: null,
                    contre: { votant: { acteurRef: 'PA7', mandatRef: 'PM7' } },
                    abstentions: null,
                  },
                },
              },
              {
                organeRef: 'PO656006',
                nombreMembresGroupe: '194',
                vote: { positionMajoritaire: 'contre', decompteVoix: { pour: '0', contre: '40', abstention: '0', nonVotant: '0' } },
              },
            ],
          },
        },
      },
    } as unknown as ANScrutin;
    expect(ventilationPubliee(s)).toEqual({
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
          pour: 0,
          contre: 40,
          abstention: 0,
          nonVotant: 0,
          dissidents: { pour: [], contre: [], abstention: [] },
          nonVotants: [],
        },
      ],
    });
  });

  it('lit aussi les clés de la 15e (`abstentions`, `nonVotants`, `pours`)', () => {
    const s = {
      ventilationVotes: {
        organe: {
          groupes: {
            groupe: {
              organeRef: 'PO1',
              nombreMembresGroupe: '10',
              vote: {
                positionMajoritaire: 'pour',
                decompteVoix: { pour: '8', contre: '0', abstentions: '1', nonVotants: '1' },
                decompteNominatif: { pours: { votant: { acteurRef: 'PA1', mandatRef: 'PM1' } } },
              },
            },
          },
        },
      },
    } as unknown as ANScrutin;
    const [g] = ventilationPubliee(s).groupes;
    expect(g).toMatchObject({ abstention: 1, nonVotant: 1, dissidents: { pour: ['PA1'], contre: [], abstention: [] } });
  });
});

describe('scrutinsDeLExport', () => {
  it('lit l’archive en un fichier de la 14e', () => {
    const json = { scrutins: { scrutin: [{ uid: 'VTANR5L14V1', numero: '1' }, { uid: 'VTANR5L14V2', numero: '2' }] } };
    expect(scrutinsDeLExport(json).map((s) => s.uid)).toEqual(['VTANR5L14V1', 'VTANR5L14V2']);
  });

  it('accepte un scrutin seul et ignore une forme inattendue', () => {
    expect(scrutinsDeLExport({ scrutins: { scrutin: { uid: 'VTANR5L14V1' } } })).toHaveLength(1);
    expect(scrutinsDeLExport({ export: {} })).toEqual([]);
    expect(scrutinsDeLExport(null)).toEqual([]);
  });
});

describe('AssembleeNationaleScrutinsClient', () => {
  it('lit la 14e et refuse avant (pas d’archive en open data)', () => {
    expect(() => new AssembleeNationaleScrutinsClient(14)).not.toThrow();
    expect(() => new AssembleeNationaleScrutinsClient(13)).toThrow(/Première législature lue : 14e/);
  });
});
