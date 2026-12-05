import { describe, it, expect } from 'vitest';
import { plusMois, statutLoi, statutMesure, urlLegifrance } from './application-lois.service';
import { statsApplication, type LigneStatsApplication } from './application-lois-stats';

const ligne = (l: Partial<LigneStatsApplication>): LigneStatsApplication => ({
  groupe: 'g', lois: 0, loisAvecMesures: 0, loisApplicationDirecte: 0, loisSansEcheancier: 0,
  attendues: 0, appliquees: 0, enAttente: 0, enAttenteHorsDelai: 0, sixMoisAttendues: 0, sixMoisAppliquees: 0,
  delaiMedian: null, appliqueesAuDepart: null, ...l,
});

describe('plusMois', () => {
  it('ajoute des mois calendaires, comme Postgres en fin de mois', () => {
    expect(plusMois('2022-11-24', 6)).toBe('2023-05-24');
    expect(plusMois('2023-08-31', 6)).toBe('2024-02-29');
    expect(plusMois('2025-08-31', 6)).toBe('2026-02-28');
    expect(plusMois('2026-07-15', 6)).toBe('2027-01-15');
  });
});

describe('statuts', () => {
  it('une loi sans mesure est d’application directe ou sans échéancier, jamais à 0 % ni 100 %', () => {
    expect(statutLoi({ applicationDirecte: true, sansEcheancier: false, mesuresAttendues: 0 })).toBe('application_directe');
    expect(statutLoi({ applicationDirecte: false, sansEcheancier: true, mesuresAttendues: 0 })).toBe('sans_echeancier');
    expect(statutLoi({ applicationDirecte: false, sansEcheancier: false, mesuresAttendues: 3 })).toBe('mesures');
  });

  it('une mesure en attente est dans le délai jusqu’à six mois après la loi, en retard ensuite (D5)', () => {
    expect(statutMesure('en_attente', '2026-12-05', '2026-12-05')).toBe('dans_le_delai');
    expect(statutMesure('en_attente', '2026-12-04', '2026-12-05')).toBe('en_retard');
    expect(statutMesure('appliquee', '2020-01-01', '2026-12-05')).toBe('appliquee');
    expect(statutMesure('sans_objet', '2020-01-01', '2026-12-05')).toBe('sans_objet');
  });

  it('lien Légifrance d’un texte du JO', () => {
    expect(urlLegifrance('JORFTEXT000046599658')).toBe('https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000046599658');
  });
});

describe('statsApplication', () => {
  it('donne les taux à une décimale, sur les mesures attendues', () => {
    const s = statsApplication(ligne({ attendues: 1028, appliquees: 900, sixMoisAttendues: 1028, sixMoisAppliquees: 293, appliqueesAuDepart: 332, delaiMedian: 240.5 }));
    expect([s.taux, s.sixMois.part, s.auDepart, s.delaiMedianJours]).toEqual([87.5, 28.5, { appliquees: 332, taux: 32.3 }, 241]);
  });

  it('pas de taux sous 5 mesures attendues : les nombres seuls (D4)', () => {
    const s = statsApplication(ligne({ attendues: 4, appliquees: 3, sixMoisAttendues: 4, sixMoisAppliquees: 2, appliqueesAuDepart: 1 }));
    expect([s.taux, s.sixMois.part, s.auDepart?.taux, s.mesuresAppliquees, s.mesuresAttendues]).toEqual([null, null, null, 3, 4]);
  });

  it('un groupe sans loi, ou un gouvernement en cours, n’a ni taux ni « au départ »', () => {
    const vide = statsApplication(undefined);
    expect([vide.lois, vide.taux, vide.sixMois.part, vide.auDepart, vide.delaiMedianJours]).toEqual([0, null, null, null, null]);
    expect(statsApplication(ligne({ attendues: 10, appliquees: 5 })).auDepart).toBeNull();
  });
});
