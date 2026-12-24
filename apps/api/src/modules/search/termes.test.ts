import { describe, expect, it } from 'vitest';
import { contientTousLesMots, motifSansAccent, motsUtiles, nomDansLaRecherche, nommeLaPersonne, motsDe, numeroDeScrutin } from './termes';

describe('motsUtiles', () => {
  it.each([
    ["prix de l'essence", ['prix', 'essence']],
    ['prix de l’essence', ['prix', 'essence']],
    ['loi immigration 2024', ['immigration', '2024']],
    ['loi', []],
    ['qui est mon député', []],
    ['salaire des députés', ['salaire', 'deputes']],
    ['de la', []],
  ])('%s', (recherche, attendu) => expect(motsUtiles(recherche)).toEqual(attendu));
});

describe('contientTousLesMots', () => {
  it('cherche des débuts de mots, sans accents, dans tout ordre', () => {
    expect(contientTousLesMots('Contre la hausse du prix de l’essence', ['essence', 'prix'])).toBe(true);
    expect(contientTousLesMots('Pétition pour le pétrole', ['petrole'])).toBe(true);
    expect(contientTousLesMots('Réforme de la retraite', ['retraites'])).toBe(true);
  });
  it("ne trouve pas un mot au milieu d'un autre, ni un nombre dans un autre", () => {
    expect(contientTousLesMots('Les dépenses de la marine', ['marine', 'pen'])).toBe(false);
    expect(contientTousLesMots('Article 2024', ['202'])).toBe(false);
    expect(contientTousLesMots('Projet de loi de finances', ['fin'])).toBe(false);
  });
});

it('motifSansAccent laisse passer les lettres accentuées', () => {
  expect(motifSansAccent('petition')).toBe('%p_t_t___%');
});

describe('nomDansLaRecherche', () => {
  it.each([
    ['vote retailleau', 'retailleau'],
    ['panot lfi', 'panot'],
    ['vote le pen', 'le pen'],
    ['qui est guiraud député', 'guiraud'],
    ['alexis corbière quel parti politique', 'alexis corbiere'],
    ['maurel', null],
    ['qui est mon député', null],
    ['parti politique', null],
  ])('%s → %s', (recherche, attendu) => expect(nomDansLaRecherche(recherche)).toBe(attendu));

  it('garde le sigle quand on cherche un groupe', () => {
    expect(nomDansLaRecherche('groupe unt sénat', 'groupe')).toBe('unt');
    expect(nomDansLaRecherche('groupe lfi', 'groupe')).toBe('lfi');
  });
});

describe('nommeLaPersonne', () => {
  const lePen = { prenom: 'Marine', nom: 'Le Pen' };
  it('le prénom et le nom entiers, dans un ordre ou l’autre', () => {
    expect(nommeLaPersonne(motsDe('combien de vote pour marine le pen'), lePen)).toBe(true);
    expect(nommeLaPersonne(motsDe('Le Pen Marine votes'), lePen)).toBe(true);
  });
  it('pas un nom à moitié, ni un mot plus long', () => {
    expect(nommeLaPersonne(motsDe('vote le pen'), lePen)).toBe(false);
    expect(nommeLaPersonne(motsDe('marine le penhir'), lePen)).toBe(false);
  });
});

describe('numeroDeScrutin', () => {
  it.each([
    ['scrutin 9759', { numero: 9759 }],
    ['scrutin public 8455', { numero: 8455 }],
    ['Scrutin n° 8609 Assemblée nationale', { numero: 8609, chambre: 'assemblee' }],
    ['vote n°12 au sénat', { numero: 12, chambre: 'senat' }],
    ['scrutin', null],
    ['scrutin 9759 essence', null],
    ['9759', null],
  ])('%s', (recherche, attendu) => expect(numeroDeScrutin(recherche)).toEqual(attendu));
});
