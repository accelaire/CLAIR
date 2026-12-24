import { describe, expect, it } from 'vitest';
import { ciblesDuLibelle } from './cibles';

const GOUVERNEMENT = 'Membre du Gouvernement ou membre de cabinet ministériel';

describe('ciblesDuLibelle', () => {
  it('garde tous les ministères, sans couper « Environnement, énergie et mer »', () => {
    expect(ciblesDuLibelle(`${GOUVERNEMENT} - Premier ministre, Agriculture, agroalimentaire et forêt, Environnement, énergie et mer`)).toEqual([
      { type: 'ministre', responsable: GOUVERNEMENT, organisme: 'Premier ministre' },
      { type: 'ministre', responsable: GOUVERNEMENT, organisme: 'Agriculture, agroalimentaire et forêt' },
      { type: 'ministre', responsable: GOUVERNEMENT, organisme: 'Environnement, énergie et mer' },
    ]);
    expect(ciblesDuLibelle(`${GOUVERNEMENT} - Travail, emploi, formation professionnelle et dialogue social`)).toHaveLength(1);
  });

  it('lit une autorité dont le nom contient une virgule, et « Blois - Agglopolys »', () => {
    const autorite = "Directeur ou secrétaire général, ou leur adjoint, ou membre du collège ou d'une commission des sanctions d'une autorité administrative ou publique indépendante";
    expect(
      ciblesDuLibelle(`${autorite} - Autorité de la concurrence, Autorité de régulation des communications électroniques, des postes et de la distribution de la presse`).map((c) => [c.type, c.organisme]),
    ).toEqual([
      ['autorite', 'Autorité de la concurrence'],
      ['autorite', 'Autorité de régulation des communications électroniques, des postes et de la distribution de la presse'],
    ]);
    expect(ciblesDuLibelle("Élu ou membre de cabinet d'une collectivité territoriale - Communauté d'agglomération de Blois - Agglopolys")).toEqual([
      { type: 'collectivite', responsable: "Élu ou membre de cabinet d'une collectivité territoriale", organisme: "Communauté d'agglomération de Blois - Agglopolys" },
    ]);
  });

  it('une catégorie sans organisme, avec l’une ou l’autre apostrophe', () => {
    const parlement = (a: string) =>
      `Député, sénateur, collaborateur du Président de l'Assemblée nationale ou du Président du Sénat, d${a}un député, d'un sénateur ou d'un groupe parlementaire, agents des services des assemblées parlementaires`;
    for (const a of ["'", '’']) {
      expect(ciblesDuLibelle(parlement(a))).toEqual([{ type: 'parlementaire', responsable: parlement(a), organisme: null }]);
    }
    expect(ciblesDuLibelle('Agent d’une collectivité territoriale')[0]!.type).toBe('collectivite');
  });

  it('un libellé inconnu est « autre », même s’il parle de maire ou de ministre', () => {
    expect(ciblesDuLibelle('Conseiller du maire et du ministre')).toEqual([
      { type: 'autre', responsable: 'Conseiller du maire et du ministre', organisme: null },
    ]);
  });
});
