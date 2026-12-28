import { describe, expect, it } from 'vitest';
import { anneeDeNaissance, extraitUtile, introduction } from './extrait';

const article = [
  'Jeanne Dupont, née le 3 mai 1970 à Lyon, est une femme politique française.',
  '',
  '== Biographie ==',
  'Elle étudie le droit. ' + 'Elle milite. '.repeat(40),
  '=== Vie privée ===',
  'Elle est mariée.',
  '=== Affaire judiciaire ===',
  'Elle est mise en examen en 2019.',
  '== Prises de position ==',
  'Elle défend la forêt.',
  '== Au Sénat ==',
  'Elle siège aux finances. Elle est condamnée en 2020 par le tribunal. Elle préside la commission en 2021.',
  '== Détail des mandats et fonctions ==',
  '=== Mandats locaux ===',
  'Maire de Bron de 2008 à 2017.',
  '== Notes et références ==',
  'Le Monde, 2019.',
].join('\n');

describe('extraitUtile', () => {
  it('rend l’introduction et le corps, dans l’ordre de l’article', () => {
    const e = extraitUtile(article, 5000);
    expect(e.startsWith('Jeanne Dupont, née le 3 mai 1970')).toBe(true);
    expect(e.indexOf('Elle étudie le droit')).toBeLessThan(e.indexOf('Elle siège aux finances'));
    expect(e.indexOf('Elle siège aux finances')).toBeLessThan(e.indexOf('Maire de Bron de 2008 à 2017.'));
    expect(e).not.toContain('==');
  });

  it('écarte une phrase sur une procédure, et garde ses voisines', () => {
    expect(extraitUtile(article, 5000)).toContain('Elle siège aux finances. Elle préside la commission en 2021.');
  });

  it('ne dépasse jamais la taille, même avec beaucoup de sections (Éric Ciotti)', () => {
    const long = `Intro.\n${Array.from({ length: 30 }, (_, i) => `== Partie ${i} ==\n${'Une phrase. '.repeat(60)}`).join('\n')}`;
    expect(extraitUtile(long, 3000).length).toBeLessThanOrEqual(3000);
  });

  it('écarte la vie privée, les affaires, les prises de position et les notes', () => {
    const e = extraitUtile(article, 5000);
    for (const absent of ['mariée', 'mise en examen', 'forêt', 'Le Monde']) expect(e).not.toContain(absent);
  });

  it('garde les mandats datés quand la place manque, sans dépasser', () => {
    const e = extraitUtile(article, 400);
    expect(e).toContain('Maire de Bron de 2008 à 2017.');
    expect(e.length).toBeLessThanOrEqual(400);
  });

  it('coupe en fin de phrase', () => {
    expect(extraitUtile(article, 600)).toMatch(/Elle milite\.(?:\n|$)/);
  });
});

describe('phrases écartées dans une section gardée', () => {
  it.each([
    "Après un accident en état d'ivresse, il est suspendu par son parti en avril 2026.",
    "Il est porte-parole d'un syndicat proche de l’extrême droite.",
    'Son assistant tient un compte néo-fasciste.',
    'Une enquête est ouverte.',
  ])('« %s »', phrase => {
    expect(extraitUtile(`Il est député.\n== Carrière ==\n${phrase} Il est réélu en 2024.`, 5000))
      .toBe('Il est député.\nCarrière :\nIl est réélu en 2024.');
  });

  it.each([
    ['Depuis 1983 : conseiller municipal de Rouillac', 'à partir de 1983 : conseiller municipal de Rouillac'],
    ['Depuis le 2 avril 2015 : conseiller départemental', 'à partir du 2 avril 2015 : conseiller départemental'],
    ['Conseiller municipal à Quintin depuis 2020, il est député depuis 2024.', 'Conseiller municipal à Quintin à partir de 2020, il est député depuis 2024.'],
    ['Élu député en 2024, conseiller municipal depuis 2020, il siège.', 'Élu député en 2024, conseiller municipal à partir de 2020, il siège.'],
    ['Depuis le 1er octobre 2020 : sénateur de la Charente', 'Depuis le 1er octobre 2020 : sénateur de la Charente'],
  ])('ne donne pas pour actuel un mandat local : « %s »', (avant, apres) => {
    expect(extraitUtile(avant, 5000)).toBe(apres);
  });

  it.each([
    ["Depuis octobre 2024, il est membre de la commission du Développement durable.", 'Il est membre de la commission du Développement durable.'],
    ['Il est membre de la commission des lois depuis 2022.', 'Il est membre de la commission des lois.'],
    ['Depuis 2022, elle est députée et membre de la commission des lois.', 'Depuis 2022, elle est députée et membre de la commission des lois.'],
    ['Il préside depuis 2022 la commission des finances.', 'Il préside depuis 2022 la commission des finances.'],
  ])("tait la date d'entrée en commission : « %s »", (avant, apres) => {
    expect(extraitUtile(avant, 5000)).toBe(apres);
  });

  it('écarte un signalement interne et une violence subie, pas le travail sur le sujet', () => {
    const texte = extraitUtile([
      'Il est élu en 2017.', '== Rapport du comité de suivi contre les VSS ==', 'Le comité a rendu un avis sur lui.',
      '== Parcours ==', "Il a fait l'objet d'un signalement. Elle raconte avoir été violée. Elle a rapporté une loi sur les violences faites aux femmes.",
    ].join('\n'), 5000);
    expect(texte).not.toMatch(/comité|signalement|violée/);
    expect(texte).toContain('violences faites aux femmes');
  });

  it("garde une commission d'enquête", () => {
    expect(extraitUtile("Il préside la commission d'enquête sur les cabinets de conseil.", 5000)).toContain('enquête');
  });
});

describe('introduction et année de naissance', () => {
  it('s’arrête au premier titre', () => {
    expect(introduction(article)).toBe('Jeanne Dupont, née le 3 mai 1970 à Lyon, est une femme politique française.');
  });

  it.each([
    ['Philippe Paul, né le 25 janvier 1965 à Douarnenez, est un homme politique.', 1965],
    ['Il est né le 1er\u00a0mars\u00a01750 à Metz.', 1750],
    ['Jean Martin (né en 1980) est un sénateur.', 1980],
    ['Jean Martin est un homme politique français, élu en 2017.', null],
  ])('lit « %s »', (texte, annee) => {
    expect(anneeDeNaissance(texte)).toBe(annee);
  });
});
