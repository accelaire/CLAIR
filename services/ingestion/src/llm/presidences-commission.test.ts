import { describe, expect, it } from 'vitest';
import { commissionHabituelle, defautsPresidences, presidencesEnCours, regrouperFonctions, type FonctionCommission, type FonctionsCommissionContexte } from './presidences-commission';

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
    expect(defautsPresidences('Elle préside depuis 2014 la commission sénatoriale dédiée à la culture et à l’éducation.', morin, ['senat'])[0]).toContain('au présent');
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

describe('defautsPresidences — ce qui dure encore', () => {
  const ECO = 'Commission des affaires économiques';
  const depute = (plus: Partial<FonctionsCommissionContexte> = {}): FonctionsCommissionContexte => ({
    ...ctx(), vicePresideesAujourdHui: [{ chambre: 'assemblee', commission: ECO }], siegeA: [{ chambre: 'assemblee', commission: ECO }], ...plus,
  });
  const lire = (t: string, c = depute()) => defautsPresidences(t, c, ['assemblee']);

  it.each([
    'Il occupe depuis juillet 2024 la fonction de vice-président de la commission des Affaires économiques.',
    'Depuis juillet 2024, il est vice-président de la commission des Affaires économiques.',
    'Vice-président de la commission des affaires économiques, il porte une attention particulière aux territoires.',
    'Vice-président de la commission des Affaires économiques depuis 2022.',
  ])('refuse une vice-présidence terminée : « %s »', t => expect(lire(t)[0]).toContain('vice-présidence de commission au présent'));

  it.each([
    'Il a été vice-président de la commission des affaires économiques.',
    'En 2024, il est élu vice-président de la commission des affaires économiques.',
    'Il s’est investi sur ces questions en tant que vice-président de la commission des affaires économiques.',
    'Il est l’ancien vice-président de la commission des affaires économiques.',
    'Conseiller régional, il est vice-président de la commission des affaires économiques du conseil régional.',
  ])('laisse le passé et les autres assemblées : « %s »', t => expect(lire(t)).toEqual([]));

  it('laisse la vice-présidence en cours', () => {
    const en = depute({ fonctions: [f('Vice-président', ECO, '2025-10-02', null, 'assemblee')] });
    expect(lire('Il est vice-président de la commission des affaires économiques.', en)).toEqual([]);
  });

  it('refuse au présent une commission où la personne ne siège pas', () => {
    expect(lire('Depuis son élection, il siège à la Commission du Développement durable.')[0]).toContain('ne siège pas');
    expect(lire('Membre de la commission des finances, il suit le budget.')[0]).toContain('ne siège pas');
    expect(lire('Il siège à la commission des affaires économiques.')).toEqual([]);
    expect(lire('Il a siégé à la commission des finances.')).toEqual([]);
    expect(lire('Il est membre de la commission du secret de la Défense nationale.')).toEqual([]);
    expect(lire('Il siège à la commission des finances.', depute({ siegeA: [] }))).toEqual([]);
  });

  it('date une présidence de l’Assemblée au plus tard, jamais au plus tôt', () => {
    const fuchs = depute({ fonctions: [f('Président', ECO, '2025-10-02', null, 'assemblee')], presideAuPlusTardDepuis: 2024 });
    expect(lire('Depuis 2025, il préside la commission des affaires économiques.', fuchs)[0]).toContain('au plus tard en 2024');
    expect(lire('Depuis 2022, il préside la commission des affaires économiques.', fuchs)).toEqual([]);
    expect(lire('Depuis son élection, il préside la commission des affaires économiques.', fuchs)[0]).toContain("datée de l'élection");
    expect(lire('Élu député, il préside depuis la commission des affaires économiques.', fuchs)[0]).toContain("datée de l'élection");
    expect(lire('Il préside la commission des affaires économiques.', fuchs)).toEqual([]);
    expect(lire('Il préside la commission des affaires économiques depuis son élection à cette fonction.', fuchs)).toEqual([]);
    expect(lire("Il préside la commission des affaires économiques depuis son élection à l'Assemblée.", fuchs)[0]).toContain("datée de l'élection");
  });

  it('exige l’année quand une succession l’établit', () => {
    const caure = depute({ fonctions: [f('Président', ECO, '2026-07-21', null, 'assemblee')], presideAuPlusTardDepuis: 2026, presideDepuis: 2026 });
    expect(lire('Depuis 2024, il préside la commission des affaires économiques.', caure)[0]).toContain('commencée en 2026');
    expect(lire('Depuis 2026, il préside la commission des affaires économiques.', caure)).toEqual([]);
  });

  it('refuse des présidences vagues à un sénateur qui n’en a eu aucune', () => {
    expect(defautsPresidences('Il a présidé des commissions au Sénat.', ctx(), ['senat'])[0]).toContain('présidence de commission fausse');
    expect(defautsPresidences("Il a présidé des commissions d'enquête.", ctx(), ['senat'])).toEqual([]);
  });

  it('refuse au présent la présidence d’un groupe qu’une autre personne préside', () => {
    const autre = depute({ groupePresideParUnAutre: true });
    expect(lire("Il préside le groupe Agir ensemble à l'Assemblée nationale depuis 2020.", autre)).toHaveLength(1);
    expect(lire('Il préside désormais un groupe parlementaire.', autre)).toHaveLength(1);
    expect(lire('Après un passage au gouvernement en 2022-2024, il préside depuis 2024 le groupe Ensemble pour la République.', autre)).toHaveLength(1);
    expect(lire('Président du groupe Agir ensemble depuis mai 2020.', autre)).toHaveLength(1);
    expect(lire('Il a été président du groupe Agir ensemble depuis 2020.', autre)).toEqual([]);
    expect(lire("Il préside le groupe MoDem jusqu'en 2018.", autre)).toEqual([]);
    expect(lire('Il préside le groupe LFI au conseil régional.', autre)).toEqual([]);
    expect(lire("Il préside le groupe d'amitié France-Japon.", autre)).toEqual([]);
    expect(lire('Il préside le groupe LIOT.')).toEqual([]);
  });
});

describe('defautsPresidences — dates et vice-présidence de l’Assemblée', () => {
  const ECO = 'Commission des affaires économiques';
  const base: FonctionsCommissionContexte = { fonctions: [], presideesAujourdHui: [], siegeA: [{ chambre: 'assemblee', commission: ECO, depuis: 2024 }], vicePresideAssemblee: false };
  const lire = (t: string, c = base) => defautsPresidences(t, c, ['assemblee']);

  it.each([
    'Depuis 2022, il siège à la commission des affaires économiques.',
    'Il est membre de la commission des affaires économiques depuis 2020.',
  ])('refuse une entrée en commission que rien n’établit : « %s »', t => expect(lire(t)[0]).toContain("date d'entrée en commission"));

  it.each([
    'Depuis 2024, il siège à la commission des affaires économiques.',
    'Il siège à la commission des affaires économiques.',
    'Il siège à la commission des affaires économiques et est député depuis 2022.',
    'Député depuis 2022, il siège à la commission des affaires économiques.',
  ])('accepte « %s »', t => expect(lire(t)).toEqual([]));

  it('refuse au présent une vice-présidence de l’Assemblée terminée (Jérémie Iordanoff)', () => {
    expect(lire("Vice-président de l'Assemblée nationale depuis 2024, il porte ces sujets.")[0]).toContain("vice-présidence de l'Assemblée");
    expect(lire("Il a été vice-président de l'Assemblée nationale de 2024 à 2025.")).toEqual([]);
    expect(lire("Il est vice-président de l'Assemblée nationale.", { ...base, vicePresideAssemblee: true })).toEqual([]);
    expect(lire("Il est vice-président de l'Assemblée nationale.", { ...base, vicePresideAssemblee: undefined })).toEqual([]);
  });

  it('refuse des années de vice-présidence étrangères aux nôtres (Nathalie Oziol)', () => {
    const vice = { ...base, fonctions: [f('Vice-Président', ECO, '2026-06-11', '2026-12-16', 'assemblee')] };
    expect(lire('Elle a été vice-présidente de la commission des affaires économiques de 2022 à 2024.', vice)[0]).toContain('années de vice-présidence fausses');
    expect(lire('Elle a été vice-présidente de la commission des affaires économiques en 2026.', vice)).toEqual([]);
    expect(lire('Elle a été vice-présidente de la commission des affaires économiques de 2022 à 2024.')).toEqual([]);
  });
});

describe('commissionHabituelle', () => {
  const a = (commission: string, debut: string, fin: string | null) => ({ commission, dateDebut: j(debut), dateFin: fin ? j(fin) : null });
  it('retient celle qui a duré, pas le remplacement en cours', () => {
    const sieges = [a('Défense', '2026-02-05', '2026-12-12'), a('Sociales', '2026-12-12', null), a('Finances', '2020-01-01', '2025-01-01')];
    expect(commissionHabituelle(sieges, j('2026-12-28'))).toBe('Défense');
    expect(commissionHabituelle([], j('2026-12-28'))).toBeNull();
  });
  it('suit un vrai changement d’octobre (Jérémie Iordanoff)', () => {
    expect(commissionHabituelle([a('Lois', '2026-02-13', '2026-10-02'), a('Étrangères', '2026-10-17', null)], j('2026-12-28'))).toBe('Étrangères');
  });
});
