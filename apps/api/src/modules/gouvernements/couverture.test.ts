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

  it('Philippe I, fini le 19 juin 2017, n’a aucune donnée de bilan : pas de données, et non zéro', () => {
    expect(couverture('textes', [{ debut: '2017-05-17', fin: '2017-06-19' }], AUJOURDHUI)).toEqual({ etat: 'aucune', perimetre: null });
    expect(couvertureBilan('2017-05-17', '2017-06-19')).toBe('avant_2017');
  });

  it('un gouvernement d’avant 2017 a sa composition et l’application de ses lois, pas son bilan', () => {
    const fillon2 = [{ debut: '2007-06-18', fin: '2010-11-13' }];
    expect(couverture('composition', fillon2, AUJOURDHUI).etat).toBe('complete');
    expect(couverture('application', fillon2, AUJOURDHUI).etat).toBe('complete');
    expect(couverture('questions', fillon2, AUJOURDHUI).etat).toBe('aucune');
    expect(couvertureBilan('2007-06-18', '2010-11-13')).toBe('avant_2017');
  });

  it('un membre en poste avant et après juin 2017 est partiel, et dit depuis quand on sait', () => {
    const leDrian = [
      { debut: '2012-05-16', fin: '2017-05-17' },
      { debut: '2017-05-17', fin: '2022-05-20' },
    ];
    expect(couverture('questions', leDrian, AUJOURDHUI)).toEqual({ etat: 'partielle', perimetre: 'depuis le 20 juin 2017' });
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
    expect(joursCouverts('questions', leDrian, AUJOURDHUI)).toBe(joursExercice([{ debut: '2017-06-20', fin: '2022-05-20' }], AUJOURDHUI));
    expect(joursCouverts('composition', leDrian, AUJOURDHUI)).toBe(joursExercice(leDrian, AUJOURDHUI));
  });
});
