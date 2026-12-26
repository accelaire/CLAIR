import { describe, expect, it } from 'vitest';
import { estUneAutre, lireReponsePhrase, lireReponseSigle, memeOrganisation, questionDepartage, questionSigle, risquesDe, type OrganisationCitee } from './garde-fou-regle';

const org = (nom: string, ecritures: string[] = [], registre: string | null = null): OrganisationCitee => ({
  nom,
  ecritures: [nom, ...ecritures],
  inscrite: registre ? { nom: registre, nomUsage: null, secteurs: [] } : null,
});
const FAS = org('Fédération des acteurs de la solidarité', ['FAS']);
const risques = (phrase: string, organisation: OrganisationCitee, expose = phrase) => risquesDe({ phrase, expose, organisation });

describe('risquesDe', () => {
  it.each([
    'Cet amendement a été travaillé avec la Fédération des acteurs de la solidarité.',
    'Le présent amendement a été rédigé en lien avec la Fédération des acteurs de la solidarité (FAS).',
    'Amendement travaillé avec la Fédération des acteurs de la solidarité',
    'Tel est l’objet du présent amendement, travaillé avec la Fédération des acteurs de la solidarité.',
    'Cet amendement est issu des propositions de la Fédération des acteurs de la solidarité.',
    'Il a été élaboré conjointement avec la Fédération des acteurs de la solidarité.',
  ])('sans risque : %s', (phrase) => expect(risques(phrase, FAS)).toEqual({ sigle: null, phrase: false }));

  it('un sigle seul, sauf si l’exposé écrit le nom ailleurs', () => {
    const phrase = 'Cet amendement a été travaillé avec la FAS.';
    expect(risques(phrase, FAS)).toEqual({ sigle: 'FAS', phrase: false });
    expect(risques(phrase, FAS, `La Fédération des acteurs de la solidarité alerte. ${phrase}`)).toEqual({ sigle: null, phrase: false });
  });

  it('un nom court qui n’est pas un sigle vaut un nom entier', () => {
    expect(risques('Cet amendement a été travaillé avec Coorace.', org('Coorace', ['COORACE']))).toEqual({ sigle: null, phrase: false });
  });

  // Vraies erreurs trouvées le 26/12/2026 ou avant.
  it.each([
    ['nom commun', 'Cet amendement a été rédigé en lien avec AVECsanté, mouvement associatif national représentant les Maisons de Santé.', 'Mouvement associatif'],
    ['autre amendement', "C'est le sens d'un de nos amendements au projet de loi de finances pour 2026, travaillé avec la Cimade.", 'La Cimade'],
    ['autre objet', 'Cet amendement vise à ce que ces indicateurs soient construits avec le concours de Bio Consom’acteurs.', 'Bio Consom’acteurs'],
    ['cible', 'À la différence de l’amendement proposé par Lumen influence, il est proposé ici de limiter le bénéfice du crédit d’impôt.', 'Lumen influence'],
  ])('phrase inhabituelle, %s', (_, phrase, nom) => expect(risques(phrase, org(nom)).phrase).toBe(true));
});

describe('questionSigle', () => {
  it('ne souffle pas l’organisation attendue', () => {
    const question = questionSigle({ phrase: 'Travaillé avec la FAS.', relation: 'source', nomTelQuel: null, expose: 'Les ascenseurs. Travaillé avec la FAS.', dossier: null, organisation: FAS }, 'FAS');
    expect(question).not.toMatch(/solidarit/i);
  });
});

describe('lireReponseSigle', () => {
  const reponse = (retenue: string, certitude = 'haute') => JSON.stringify({ sujet: 'x', possibles: [], retenue, certitude });
  it('accepte le même nom écrit autrement', () => {
    expect(lireReponseSigle(reponse('Fédération des Acteurs de la Solidarité (FAS)'), FAS).objection).toBeNull();
    expect(lireReponseSigle(reponse("Union Sociale pour l'Habitat"), org('Union sociale pour l’habitat', ['USH'])).objection).toBeNull();
  });
  it('refuse une homonyme, une réponse incertaine, ou une organisation que nous ne savons nommer que par son sigle', () => {
    expect(lireReponseSigle(reponse('Fédération des ascenseurs'), FAS).objection).toContain('Fédération des ascenseurs');
    expect(lireReponseSigle(reponse('Fédération des acteurs de la solidarité', 'moyenne'), FAS).objection).toContain('sans certitude');
    expect(lireReponseSigle(reponse('Autorité de la concurrence (ADLC)'), org('ADLC')).objection).toContain('Autorité de la concurrence');
  });
  it('lit les noms du registre, séparés par une barre', () => {
    expect(lireReponseSigle(reponse("Confédération de l'artisanat et des petites entreprises du bâtiment"), org('CAPEB', [], "CONFEDERAT ARTISANAT / CONFEDERATION DE L'ARTISANAT ET DES PETITES ENTREPRISES DU BATIMENT / CAPEB")).objection).toBeNull();
  });
  it('rend l’autre nom, à départager, seulement quand il diffère', () => {
    expect(lireReponseSigle(reponse('Fédération des ascenseurs'), FAS).autreNom).toBe('Fédération des ascenseurs');
    expect(lireReponseSigle(reponse('Fédération des acteurs de la solidarité', 'moyenne'), FAS).autreNom).toBeNull();
  });
  it('lève sur une réponse incomplète', () => {
    expect(() => lireReponseSigle('{"retenue": "X"}', org('X'))).toThrow(/certitude/);
    expect(() => lireReponseSigle('pas du JSON', FAS)).toThrow();
  });
});

describe('départage de deux noms', () => {
  it.each<[string, string, boolean]>([
    ['oui', 'les deux', false],
    ['non', 'a', false],
    ['non', 'b', true],
    ['non', 'aucune', true],
    ['oui', 'aucune', true],
    ['incertain', 'a', true],
  ])('même %s, désignée %s', (meme, designee, attendu) => expect(estUneAutre(JSON.stringify({ meme, designee }))).toBe(attendu));

  it('présente notre organisation avec ce que le registre en dit', () => {
    const organisation = { ...FAS, inscrite: { nom: 'FEDERATION ACTEURS SOLIDARITE', nomUsage: 'FAS', secteurs: ['Logement'] } };
    const q = JSON.parse(questionDepartage({ phrase: 'p', relation: 'source', nomTelQuel: null, expose: 'e', dossier: null, organisation }, 'FAS', 'Fédération des ascenseurs'));
    expect(q).toMatchObject({ a: 'Fédération des acteurs de la solidarité / FEDERATION ACTEURS SOLIDARITE / FAS (secteurs déclarés : Logement)', b: 'Fédération des ascenseurs' });
  });
});

describe('memeOrganisation', () => {
  it.each<[string, string, boolean]>([
    ['Association pour la promotion de l’identification des cycles', "Association de promotion et d'identification des cycles et de la mobilité active", true],
    ['Association AIDES', 'AIDES', true],
    ['Union nationale des associations d’insertion', 'Union nationale des associations intermédiaires', false],
    ['Association des maires de France', 'Autorité des marchés financiers', false],
    ['Fédération nationale', 'Fédération nationale des chasseurs', false],
    ['France', 'France Assureurs', false],
  ])('%s / %s', (a, b, attendu) => {
    expect(memeOrganisation(a, b)).toBe(attendu);
    expect(memeOrganisation(b, a)).toBe(attendu);
  });
});

describe('lireReponsePhrase', () => {
  const reponse = (x: object = {}) => JSON.stringify({ sujet: 's', nom_ecrit: 'n', qui: 'q', meme_organisation: 'oui', objet: 'Cet amendement', cet_amendement: 'oui', role: 'oui', antenne: 'non', ...x });
  it.each(['Cet amendement', 'le présent amendement', 'du présent amendement', "L'amendement", 'ce sous-amendement', 'Il', 'Cette proposition', 'ce dispositif', 'la demande', 'des travaux', 'une proposition de la FNSEA'])('« %s » désigne l’amendement', (objet) =>
    expect(lireReponsePhrase(reponse({ objet }))).toBeNull(),
  );
  it.each(['un de nos amendements au PLF', 'ces indicateurs', "l'immatriculation au RCS", 'Cette dernière', 'l’amendement n° 17', 'une étude'])('« %s » n’est pas l’amendement, même si le modèle dit oui', (objet) =>
    expect(lireReponsePhrase(reponse({ objet }))).toContain(objet),
  );
  it.each([{ meme_organisation: 'incertain' }, { cet_amendement: 'non' }, { role: 'non' }, { antenne: 'oui' }])('objection : %o', (x) => expect(lireReponsePhrase(reponse(x))).not.toBeNull());
  it('lève sur une réponse incomplète', () => expect(() => lireReponsePhrase('{"objet": "Cet amendement"}')).toThrow());
});
