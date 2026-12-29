import { describe, expect, it } from 'vitest';
import { enClair, type PersonneEnClair } from './en-clair';
import { datesDuFait, titreDuTexteDepose, type FaitParcours } from './parcours';

const mandat = (dateDebut: string, dateFin: string | null, chambre = 'assemblee') => ({ chambre, dateDebut, dateFin });
const depute = (plus: Partial<PersonneEnClair> = {}): PersonneEnClair => ({
  prenom: 'Camille', nom: 'Durand', sexe: 'F', chambre: 'assemblee', actif: true,
  groupe: { nom: 'RN', nomComplet: 'Rassemblement National' },
  circonscription: { departement: '59', numero: 12, nom: '' },
  mandatsParlementaires: [mandat('2022-06-22', '2024-06-09'), mandat('2024-07-01', null)],
  ...plus,
});
const maire = { id: 'm', famille: 'commune', role: 'maire', libelle: 'Maire de Menton', lieu: 'Menton', codeInsee: null, debutMandat: null, sourceDate: '2026-11-20' };
const fait = (texte: string, debut: number | null, fin: number | null, type = 'mandat_local'): FaitParcours => ({ type, texte, debut, fin, termine: fin !== null });

describe('enClair', () => {
  it('une dissolution ne coupe pas le mandat', () => {
    expect(enClair(depute())).toBe('Camille Durand est députée depuis 2022, élue dans le Nord (12e circonscription). Elle siège dans le groupe Rassemblement National.');
  });

  it('une interruption est dite, et un début hors de nos données ne l’est pas', () => {
    expect(enClair(depute({ sexe: 'M', mandatsParlementaires: [mandat('2012-06-20', '2017-06-20'), mandat('2024-07-08', null)] })))
      .toContain('est député depuis 2024, après l’avoir été jusqu’en 2017, élu');
    expect(enClair(depute({ mandatsParlementaires: [mandat('2012-06-20', null)] }))).toContain('depuis 2012 au moins');
  });

  it('la mairie d’abord pour une ancienne élue', () => {
    expect(enClair(depute({ actif: false, mandatsLocaux: [maire], mandatsParlementaires: [mandat('2022-06-22', '2024-06-09'), mandat('2024-07-01', '2026-04-21')] })))
      .toBe('Camille Durand est maire de Menton. Elle a été députée de 2022 à 2026, élue dans le Nord (12e circonscription).');
  });

  it('cumule siège et mairie en une phrase', () => {
    expect(enClair(depute({ mandatsLocaux: [maire] }))).toContain('Camille Durand est députée et maire de Menton. Députée depuis 2022,');
  });

  it('ne rappelle que des fonctions finies et datées', () => {
    const parcours = [fait('Maire de Meuzac', 2008, 2020), fait('Directrice de l’IUT', 2010, 2020, 'profession'), fait('Avocate au barreau de Nice', null, null, 'profession'), fait('Conseillère municipale de Lagny', 2020, null)];
    expect(enClair(depute({ parcours }))).toMatch(/Elle a notamment été maire de Meuzac \(2008-2020\) et directrice de l’IUT \(2010-2020\)\.$/);
    expect(enClair(depute({ parcours: [fait('Maire de Vierzon', null, 2022)] }))).toContain('été maire de Vierzon (jusqu’en 2022).');
    expect(enClair(depute({ parcours: parcours.slice(2) }))).not.toContain('notamment');
  });

  it('une mairie retrouvée n’est pas redite au passé', () => {
    const parcours = [fait('Maire de Menton', 2008, 2017)];
    expect(enClair(depute({ mandatsLocaux: [maire], parcours }))).not.toContain('notamment');
  });

  it('sans sexe connu, répète le nom plutôt que de deviner', () => {
    expect(enClair(depute({ sexe: null }))).toContain('Camille Durand siège dans le groupe');
  });
});

it('datesDuFait', () => {
  expect(datesDuFait(fait('', 2008, 2020))).toBe('2008-2020');
  expect(datesDuFait(fait('', 2016, null))).toBe('dès 2016');
  expect(datesDuFait(fait('', null, 2017))).toBe('jusqu’en 2017');
  expect(datesDuFait(fait('', 1994, null, 'formation'))).toBe('1994');
  expect(datesDuFait(fait('', 2025, 2026, 'candidature'))).toBe('2026');
  expect(datesDuFait(fait('', 2002, 2012, 'candidature'))).toBe('2002-2012');
  expect(datesDuFait(fait('', 2017, null, 'candidature'))).toBe('2017');
  expect(datesDuFait(fait('', null, null))).toBeNull();
});

it('titreDuTexteDepose : sans code technique ni « visant à »', () => {
  expect(titreDuTexteDepose({ titre: 'visant à remobiliser le bâti rural', titreCourt: null })).toBe('Remobiliser le bâti rural');
  expect(titreDuTexteDepose({ titre: 'Proposition de loi visant à renforcer la formation', titreCourt: 'renforcerformation' })).toBe('Renforcer la formation');
  expect(titreDuTexteDepose({ titre: 'x', titreCourt: 'Situation des femmes' })).toBe('Situation des femmes');
});
