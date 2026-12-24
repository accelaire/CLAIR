import { describe, expect, it } from 'vitest';
import { ciblesParType, depensesDeLExercice, etatDInscription, exerciceEnLettres, publicationEnLettres, retraitEnLettres, trancheEnLettres } from './lobbying';

const lisible = (s: string | null) => s?.replace(/[\u00a0\u202f]/g, ' ');

describe('trancheEnLettres', () => {
  it('écrit la tranche, jamais un montant exact', () => {
    expect(lisible(trancheEnLettres('≥ 50 000 € et < 75 000 €'))).toBe('entre 50 000 € et 75 000 €');
    expect(lisible(trancheEnLettres('< 10 000 €'))).toBe('moins de 10 000 €');
    expect(trancheEnLettres('≥ 10 000 000 €')).toBe('10 millions d’euros ou plus');
  });
  it('lit aussi la graphie du JSON de la HATVP', () => {
    expect(lisible(trancheEnLettres('> = 50 000 euros et < 75 000 euros'))).toBe('entre 50 000 € et 75 000 €');
  });
  it('rend tel quel un libellé inconnu, et rien sans libellé', () => {
    expect(trancheEnLettres('Montant réservé')).toBe('Montant réservé');
    expect(trancheEnLettres(null)).toBeNull();
  });
});

describe('exercice et publication', () => {
  it('nomme l’année d’un exercice civil et la période des autres', () => {
    expect(exerciceEnLettres('2025-01-01T00:00:00.000Z', '2025-12-31T00:00:00.000Z')).toBe('exercice 2025');
    expect(exerciceEnLettres('2025-04-01', '2026-03-31')).toBe('exercice du 1er avril 2025 au 31 mars 2026');
    expect(exerciceEnLettres(null, null)).toBeNull();
  });
  it('dit « Publiée le », avec l’exercice', () => {
    expect(publicationEnLettres('2026-03-28T00:00:00.000Z', '2025-01-01', '2025-12-31')).toBe('Publiée le 28 mars 2026, pour l’exercice 2025');
  });
});

describe('ciblesParType', () => {
  const gouvernement = (organisme: string) => ({ type: 'ministre', responsable: 'Membre du Gouvernement ou membre de cabinet ministériel', organisme });
  it('garde toutes les cibles, un groupe par type, Parlement d’abord', () => {
    expect(
      ciblesParType([
        gouvernement('Premier ministre'),
        gouvernement('Environnement, énergie et mer'),
        { type: 'administration', responsable: "Titulaire d'un emploi à la décision du Gouvernement", organisme: null },
        { type: 'parlementaire', responsable: 'Député, sénateur…', organisme: null },
        gouvernement('Autres : à préciser'),
      ]),
    ).toEqual([
      { type: 'parlementaire', libelle: 'Parlement', details: [] },
      { type: 'ministre', libelle: 'Gouvernement', details: ['Premier ministre', 'Environnement, énergie et mer', 'autre'] },
      { type: 'administration', libelle: 'Administration', details: ["Titulaire d'un emploi à la décision du Gouvernement"] },
    ]);
  });
});

describe('depensesDeLExercice', () => {
  const e = { montantLibelle: null, fin: '2026-12-31T00:00:00.000Z', sansActivite: false, defautDeclaration: false };
  it('« non déclaré » seulement sur un défaut signalé par la HATVP', () => {
    expect(depensesDeLExercice(e, '2026-12-24')).toBe('pas encore déclaré');
    expect(depensesDeLExercice(e, '2027-06-01')).toBe('aucune tranche publiée');
    expect(depensesDeLExercice({ ...e, sansActivite: true }, '2027-06-01')).toBe('aucune activité déclarée');
    expect(depensesDeLExercice({ ...e, defautDeclaration: true }, '2027-06-01')).toBe('non déclaré');
    expect(depensesDeLExercice({ ...e, montantLibelle: '< 10 000 euros' }, '2027-06-01')).toMatch(/^moins de 10.000.€$/);
  });
});

describe('retraitEnLettres', () => {
  it('les deux jours où on a regardé, sinon celui du constat', () => {
    expect(retraitEnLettres('2026-12-24T00:00:00.000Z', '2026-08-26T00:00:00.000Z')).toBe('Au répertoire le 26 août 2026, absente le 24 décembre 2026');
    expect(retraitEnLettres('2027-01-01T00:00:00.000Z', null)).toBe('Absente du répertoire, constaté le 1er janvier 2027');
  });
});

describe('etatDInscription', () => {
  it('la date de désinscription si on la connaît, sinon celle du constat', () => {
    expect(etatDInscription({ dateCessation: null, sortiDuRegistreLe: null })).toBeNull();
    expect(etatDInscription({ dateCessation: '2020-12-31T00:00:00.000Z', sortiDuRegistreLe: '2026-12-24T00:00:00.000Z' })).toBe('Désinscrite du répertoire le 31 décembre 2020');
    expect(etatDInscription({ sortiDuRegistreLe: '2026-12-24T00:00:00.000Z' })).toBe('Absente du répertoire, constaté le 24 décembre 2026');
  });
});
