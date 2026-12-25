import { describe, expect, it } from 'vitest';
import { defautsPresidences, presidencesEnCours, regrouperFonctions, type FonctionCommission, type FonctionsCommissionContexte } from './presidences-commission';

const j = (s: string) => new Date(`${s}T00:00:00Z`);
const CULTURE = "Commission de la culture, de l'éducation, de la communication et du sport";
const f = (qualite: string, commission: string, debut: string, fin: string | null, chambre: 'senat' | 'assemblee' = 'senat'): FonctionCommission =>
  ({ chambre, commission, qualite, dateDebut: j(debut), dateFin: fin ? j(fin) : null });
const ctx = (...fonctions: FonctionCommission[]): FonctionsCommissionContexte => ({
  fonctions,
  presideesAujourdHui: [
    { chambre: 'senat', commission: CULTURE },
    { chambre: 'senat', commission: 'Commission des affaires sociales' },
    { chambre: 'assemblee', commission: 'Commission des affaires économiques' },
  ],
});

describe('defautsPresidences — Sénat', () => {
  const savin = ctx(f('Vice-Président', CULTURE, '2021-10-20', '2023-10-01'), f('Vice-Président', CULTURE, '2023-10-05', '2026-09-30'));

  it('refuse une présidence à qui n’a été que vice-président, et donne la bonne fonction', () => {
    const d = defautsPresidences("Au Sénat, il a présidé la commission de la culture, de l’éducation, de la communication et du sport.", savin, ['senat']);
    expect(d[0]).toContain('présidence de commission fausse');
    expect(d[0]).toContain('Vice-Président de 2021 à 2026');
  });

  it.each([
    'Il a été vice-président de la commission de la culture du Sénat.',
    'Il préside le groupe socialiste au Sénat et siège à la commission des affaires sociales.',
    "Au conseil départemental, il préside la commission des finances.",
    "Il a présidé une commission d'enquête du Sénat sur les lois de finances.",
    'Il a présidé la commission de la pêche au Parlement européen.',
  ])('accepte « %s »', t => expect(defautsPresidences(t, savin, ['senat'])).toEqual([]));

  it('refuse au présent une présidence terminée, et une année hors de la présidence', () => {
    const morin = ctx(f('Présidente', CULTURE, '2014-10-09', '2017-10-04'), f('Présidente', CULTURE, '2017-10-05', '2020-10-05'));
    expect(defautsPresidences('Elle préside aujourd’hui la commission de la culture.', morin, ['senat'])[0]).toContain('au présent');
    expect(defautsPresidences('Elle préside la commission de la culture de 2014 à 2020.', morin, ['senat'])).toEqual([]);
    expect(defautsPresidences('Elle a présidé la commission de la culture de 2011 à 2020.', morin, ['senat'])[0]).toContain('2011');
  });
});

describe('defautsPresidences — présidence d’une autre assemblée', () => {
  it('la lit dans la proposition, pas dans toute la phrase', () => {
    const longeot = ctx();
    expect(defautsPresidences('Ancien maire et président de communauté de communes, il préside actuellement la commission des affaires sociales.', longeot, ['senat'])).toHaveLength(1);
    expect(defautsPresidences('Conseiller départemental du Val-de-Marne, où il préside notamment la commission des affaires sociales.', longeot, ['senat'])).toEqual([]);
  });
});

describe('defautsPresidences — Assemblée, dont l’historique est incomplet', () => {
  it('refuse le présent si une autre personne préside, laisse le passé', () => {
    expect(defautsPresidences("Depuis 2024, elle préside la commission des Affaires économiques de l'Assemblée nationale.", ctx(), ['assemblee'])).toHaveLength(1);
    expect(defautsPresidences("Elle a présidé la commission des Affaires économiques de l'Assemblée nationale.", ctx(), ['assemblee'])).toEqual([]);
  });
  it('ne tranche pas quand la chambre est inconnue', () => {
    expect(defautsPresidences('Elle a présidé la commission des affaires sociales.', ctx(), ['assemblee', 'senat'])).toEqual([]);
  });
});

describe('fonctions en commission', () => {
  const deux = [f('Président', CULTURE, '2014-10-09', '2017-10-04'), f('Président', CULTURE, '2017-10-05', null)];
  it('réunit deux périodes qui se suivent', () => {
    expect(regrouperFonctions(deux)).toEqual([f('Président', CULTURE, '2014-10-09', null)]);
  });
  it('ne met dans l’empreinte que les présidences en cours', () => {
    expect(presidencesEnCours(deux)).toEqual(['senat:culture']);
    expect(presidencesEnCours([deux[0]!, f('Vice-Président', CULTURE, '2017-10-05', null)])).toEqual([]);
  });
});
