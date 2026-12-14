import { describe, expect, it } from 'vitest';
import {
  COUVERTURES,
  INDICATEURS,
  aDesDonnees,
  couverture,
  joursCouverts,
  joursExercice,
  type PeriodeCouverture,
} from './couverture';
import { couvertureBilan } from './gouvernements-bilan';

const AUJOURDHUI = '2026-12-12';

describe('table des couvertures', () => {
  it('a des périodes triées, sans chevauchement, pour chaque indicateur', () => {
    for (const i of INDICATEURS) {
      const periodes = COUVERTURES[i];
      expect(periodes.length).toBeGreaterThan(0);
      for (let k = 1; k < periodes.length; k++) {
        const avant = periodes[k - 1]!;
        expect(avant.fin, `${i} : période ouverte suivie d'une autre`).not.toBeNull();
        expect(avant.fin! < periodes[k]!.debut, `${i} : périodes qui se chevauchent`).toBe(true);
      }
      for (const p of periodes) expect(p.etat === 'partielle').toBe(p.perimetre !== null);
    }
  });
});

describe('couverture', () => {
  it('Philippe II est complet : rien n’est publié son premier jour, le 20 juin 2017', () => {
    expect(couverture('questions', [{ debut: '2017-06-20', fin: '2020-07-06' }], AUJOURDHUI)).toEqual({ etat: 'complete', perimetre: null });
  });

  it('Philippe I, fini le 19 juin 2017 : textes, questions et censure complets, pas de réponses en séance', () => {
    expect(couverture('textes', [{ debut: '2017-05-17', fin: '2017-06-19' }], AUJOURDHUI)).toEqual({ etat: 'complete', perimetre: null });
    expect(couverture('questions', [{ debut: '2017-05-17', fin: '2017-06-19' }], AUJOURDHUI)).toEqual({ etat: 'complete', perimetre: null });
    expect(couverture('censure', [{ debut: '2017-05-17', fin: '2017-06-19' }], AUJOURDHUI)).toEqual({ etat: 'complete', perimetre: null });
    expect(couverture('reponsesSeance', [{ debut: '2017-05-17', fin: '2017-06-19' }], AUJOURDHUI).etat).toBe('aucune');
    expect(couvertureBilan('2017-05-17', '2017-06-19')).toBe('depuis_2017');
  });

  it('avant octobre 1977, aucun texte ; avant 1997, les ministres des seuls projets déposés au Sénat (G6, étape 3)', () => {
    expect(couvertureBilan('1959-01-08', '1962-04-14')).toBe('avant_2017');
    expect(couverture('textes', [{ debut: '1974-05-28', fin: '1976-08-25' }], AUJOURDHUI)).toEqual({ etat: 'aucune', perimetre: null });
    // Barre II : commencé avant octobre 1977, on dit depuis quand on sait.
    expect(couverture('textes', [{ debut: '1977-03-30', fin: '1978-03-31' }], AUJOURDHUI)).toEqual({
      etat: 'partielle',
      perimetre: 'projets déposés au Sénat, et projets de l’Assemblée transmis au Sénat ; ministres nommés pour les seuls projets déposés au Sénat ; depuis le 1er octobre 1977',
    });
    // Jospin : à cheval sur le 2 juin 1997, les deux morceaux une seule fois.
    expect(couverture('textes', [{ debut: '1997-06-02', fin: '2002-05-06' }], AUJOURDHUI)).toEqual({ etat: 'partielle', perimetre: 'projets déposés au Sénat, et projets de l’Assemblée transmis au Sénat' });
  });

  it('la 14e législature de l’Assemblée rend complets les textes et les questions dès Ayrault II (G6, étape 4)', () => {
    const ayrault2 = [{ debut: '2012-06-19', fin: '2014-03-31' }];
    expect(couverture('textes', ayrault2, AUJOURDHUI)).toEqual({ etat: 'complete', perimetre: null });
    expect(couverture('questions', ayrault2, AUJOURDHUI)).toEqual({ etat: 'complete', perimetre: null });
    expect(couverture('censure', ayrault2, AUJOURDHUI).etat).toBe('complete');
    expect(couverture('reponsesSeance', ayrault2, AUJOURDHUI).etat).toBe('aucune');
    // Ayrault I : l'Assemblée de la 13e manque.
    const ayrault1 = [{ debut: '2012-05-16', fin: '2012-06-18' }];
    expect(couverture('textes', ayrault1, AUJOURDHUI)).toEqual({ etat: 'partielle', perimetre: 'projets déposés au Sénat, et projets de l’Assemblée transmis au Sénat' });
    expect(couverture('questions', ayrault1, AUJOURDHUI)).toEqual({ etat: 'partielle', perimetre: 'Sénat seul' });
  });

  it('un gouvernement d’avant 2017 a sa composition, l’application de ses lois, ses textes et sa censure (G6, étape 5)', () => {
    const fillon2 = [{ debut: '2007-06-18', fin: '2010-11-13' }];
    expect(couverture('composition', fillon2, AUJOURDHUI).etat).toBe('complete');
    expect(couverture('application', fillon2, AUJOURDHUI).etat).toBe('complete');
    // Questions : le Sénat seul avant juin 2017 (G6, étape 2).
    expect(couverture('questions', fillon2, AUJOURDHUI)).toEqual({ etat: 'partielle', perimetre: 'Sénat seul' });
    expect(couverture('textes', fillon2, AUJOURDHUI)).toEqual({ etat: 'partielle', perimetre: 'projets déposés au Sénat, et projets de l’Assemblée transmis au Sénat' });
    expect(couverture('censure', fillon2, AUJOURDHUI).etat).toBe('complete');
    expect(couvertureBilan('2007-06-18', '2010-11-13')).toBe('depuis_2017');
  });

  it('avant 1978, aucune question ; de 1978 à 2002, le ministre est déduit, et la bulle le dit', () => {
    const debre = [{ debut: '1959-01-08', fin: '1962-04-14' }];
    expect(couverture('questions', debre, AUJOURDHUI)).toEqual({ etat: 'aucune', perimetre: null });
    const barre2 = [{ debut: '1977-03-30', fin: '1978-04-05' }];
    expect(couverture('questions', barre2, AUJOURDHUI)).toEqual({
      etat: 'partielle',
      perimetre: 'Sénat seul ; ministre déduit du thème de la réponse et de la date ; depuis le 14 février 1978',
    });
    // Deux périodes partielles : « Sénat seul » n'est dit qu'une fois.
    const juppe = [{ debut: '1993-03-30', fin: '1995-05-17' }, { debut: '2007-05-18', fin: '2007-06-18' }];
    expect(couverture('questions', juppe, AUJOURDHUI)).toEqual({
      etat: 'partielle',
      perimetre: 'Sénat seul ; ministre déduit du thème de la réponse et de la date',
    });
    const jospin = [{ debut: '1997-06-02', fin: '2002-05-06' }];
    expect(couverture('questions', jospin, AUJOURDHUI)).toEqual({
      etat: 'partielle',
      perimetre: 'Sénat seul ; ministre déduit du thème de la réponse et de la date',
    });
  });

  it('un membre en poste avant et après juin 2017 est partiel, et dit depuis quand on sait', () => {
    const leDrian = [
      { debut: '2012-05-16', fin: '2017-05-17' },
      { debut: '2017-05-17', fin: '2022-05-20' },
    ];
    // Le Sénat seul jusqu'en juin 2017, puis les deux chambres.
    expect(couverture('questions', leDrian, AUJOURDHUI)).toEqual({ etat: 'partielle', perimetre: 'Sénat seul' });
    const avant1978 = [{ debut: '1976-08-27', fin: '1981-05-13' }, { debut: '2017-06-21', fin: '2018-01-01' }];
    expect(couverture('censure', avant1978, AUJOURDHUI)).toEqual({ etat: 'complete', perimetre: null });
    // Avant Debré, rien : la couverture de la censure commence le 8 janvier 1959.
    expect(couverture('censure', [{ debut: '1958-06-01', fin: '1959-01-07' }], AUJOURDHUI).etat).toBe('aucune');
  });

  it('un gouvernement en fonction est jugé jusqu’au jour du calcul', () => {
    expect(couverture('textes', [{ debut: '2025-10-11', fin: null }], AUJOURDHUI).etat).toBe('complete');
    expect(aDesDonnees('textes', '2025-10-11', null, AUJOURDHUI)).toBe(true);
  });

  it('sans jours d’exercice, aucune couverture', () => {
    expect(couverture('questions', [], AUJOURDHUI)).toEqual({ etat: 'aucune', perimetre: null });
  });

  it('reprend le périmètre d’une période partielle, et y ajoute les jours sans source', () => {
    const periodes: PeriodeCouverture[] = [
      { debut: '1978-01-01', fin: '2011-09-30', etat: 'partielle', perimetre: 'Sénat seul', source: 's' },
      { debut: '2011-10-01', fin: null, etat: 'complete', perimetre: null, source: 's' },
    ];
    // Fillon III (nov. 2010 - mai 2012) : à cheval sur les deux périodes.
    expect(couverture('questions', [{ debut: '2010-11-14', fin: '2012-05-10' }], AUJOURDHUI, periodes)).toEqual({
      etat: 'partielle',
      perimetre: 'Sénat seul',
    });
    // Entièrement dans la période partielle.
    expect(couverture('questions', [{ debut: '2007-06-18', fin: '2010-11-13' }], AUJOURDHUI, periodes).etat).toBe('partielle');
    // Commencé avant toute période.
    expect(couverture('questions', [{ debut: '1977-03-30', fin: '1978-03-31' }], AUJOURDHUI, periodes)).toEqual({
      etat: 'partielle',
      perimetre: 'Sénat seul ; depuis le 1er janvier 1978',
    });
  });
});

describe('jours d’exercice', () => {
  it('compte le premier et le dernier jour, sans compter deux fois des postes simultanés', () => {
    expect(joursExercice([{ debut: '2025-09-10', fin: '2025-10-10' }], AUJOURDHUI)).toBe(31);
    expect(
      joursExercice(
        [
          { debut: '2020-01-01', fin: '2020-01-10' },
          { debut: '2020-01-05', fin: '2020-01-20' },
        ],
        AUJOURDHUI,
      ),
    ).toBe(20);
  });

  it('ne garde, pour un rapport au mois, que les jours couverts par l’indicateur', () => {
    const leDrian = [{ debut: '2012-05-16', fin: '2022-05-20' }];
    expect(joursCouverts('censure', leDrian, AUJOURDHUI)).toBe(joursExercice(leDrian, AUJOURDHUI));
    expect(joursCouverts('reponsesSeance', leDrian, AUJOURDHUI)).toBe(joursExercice([{ debut: '2017-06-20', fin: '2022-05-20' }], AUJOURDHUI));
    expect(joursCouverts('textes', leDrian, AUJOURDHUI)).toBe(joursExercice(leDrian, AUJOURDHUI));
    expect(joursCouverts('composition', leDrian, AUJOURDHUI)).toBe(joursExercice(leDrian, AUJOURDHUI));
    const barre = [{ debut: '1976-08-27', fin: '1981-05-13' }];
    expect(joursCouverts('questions', barre, AUJOURDHUI)).toBe(joursExercice([{ debut: '1978-02-14', fin: '1981-05-13' }], AUJOURDHUI));
  });
});
