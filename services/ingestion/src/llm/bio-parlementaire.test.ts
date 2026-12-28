import { describe, it, expect } from 'vitest';
import { communesInconnues, conseillerDateDuMandatEnCours, defautsBio, groupeDate, signatureEditoriale, type SignatureEditorialeInput } from './bio-parlementaire';

// =============================================================================
// Défauts refusés avant publication
// =============================================================================
//
// Les phrases fautives viennent de fiches réellement générées (prod ou essais
// `--preview` du 2026-10-11). Un faux négatif publie une affirmation fausse ;
// un faux positif ne coûte qu'un second appel au modèle.

const ancienDepute = { actif: false, chambre: 'assemblee', mandatsParlementaires: [{ dateFin: new Date('2026-04-14T00:00:00Z') }] };
const senateurEnExercice = { actif: true, chambre: 'senat', mandatsParlementaires: [{ dateFin: null }] };
const deputeEnExercice = { actif: true, chambre: 'assemblee', mandatsParlementaires: [{ dateFin: null }] };

describe('defautsBio — âges et durées qui courent encore', () => {
  it.each([
    'À seulement 22 ans lors de son élection, il est devenu l’un des plus jeunes députés.',
    'Élu pour la première fois à 22 ans, il est aujourd’hui un visage connu.',
    'Jean Moulliere est un député français de 32 ans.',
    'Antoine Armand est un homme politique français de 33 ans, membre du groupe EPR.',
    'Âgé de 81 ans, il reste une figure du département.',
  ])('refuse l’âge « %s »', (phrase) => {
    expect(defautsBio(phrase, deputeEnExercice)[0]).toMatch(/^âge/);
  });

  it.each([
    'Il exerce ce mandat sans discontinuer depuis plus de trente ans.',
    'Elle est conseillère municipale depuis 12 ans.',
  ])('refuse la durée qui court encore « %s »', (phrase) => {
    expect(defautsBio(phrase, deputeEnExercice)[0]).toMatch(/^durée qui court encore/);
  });

  it.each([
    'Élu en 2022, il a été maire de 2014 à 2020.',
    'Il siège dans les rangs de la majorité depuis 2017.',
    'Il est l’un des plus jeunes députés de la législature.',
    'Il a voté contre le projet de loi de finances pour 2025.',
    // Durées de périodes closes : déconseillées par le prompt, pas refusées
    // (cf. commentaire de DUREE_OUVERTE).
    'Il a été député de l’Aveyron pendant près de sept ans.',
    'Alain Milon a été un sénateur du Vaucluse pendant plus de vingt ans.',
  ])('accepte « %s »', (phrase) => {
    expect(defautsBio(phrase, deputeEnExercice)).toEqual([]);
  });
});

describe("defautsBio — chiffres d'activité", () => {
  it.each([
    'Il a déposé 148 amendements.',
    'Il a déposé de nombreux amendements, dont 21 ont été adoptés.',
    'Son taux de présence aux scrutins (19%) reste modeste.',
    'avec un taux de présence de 26 %',
    'Il a participé à 1 000 votes.',
    'Il a pris la parole à 154 reprises lors de 74 interventions.',
  ])('refuse « %s »', (phrase) => {
    expect(defautsBio(phrase, deputeEnExercice).some(d => d.startsWith("chiffre d'activité"))).toBe(true);
  });

  it.each([
    'Candidat aux municipales à Montpellier, il recueille 1,67 % des suffrages.',
    'Elle obtient 5,14 % des voix aux régionales et 17,32 % aux départementales.',
    'Elle est élue avec 52 % des voix au second tour.',
  ])('accepte un score électoral « %s »', (phrase) => {
    expect(defautsBio(phrase, deputeEnExercice)).toEqual([]);
  });

  it("accepte une loi ou un article chiffrés, qui ne périment pas", () => {
    expect(defautsBio("Il s'est opposé à l'usage du 49.3 sur la loi de 2023.", deputeEnExercice)).toEqual([]);
  });
});

describe('defautsBio — mandat terminé décrit au présent', () => {
  it.each([
    'David Guiraud est un député français issu de La France insoumise.',
    'Elle est une députée engagée sur les questions sociales.',
    'Il est actuellement sénateur de la Gironde.',
    "Il siège à l'Assemblée nationale depuis 2022.",
    'Elle siège au Sénat depuis 2020.',
    'Sénateur du Rhône depuis 2017, il a siégé à la commission des lois.',
  ])('refuse pour un ancien « %s »', (phrase) => {
    expect(defautsBio(phrase, ancienDepute).some(d => d.startsWith('mandat terminé'))).toBe(true);
  });

  it.each([
    'David Guiraud est un ancien député de la 8e circonscription du Nord.',
    'Il a été député de 2022 à 2026.',
    "Il a siégé à l'Assemblée nationale.",
    'Il est maire de Roubaix.',
  ])('accepte pour un ancien « %s »', (phrase) => {
    expect(defautsBio(phrase, ancienDepute)).toEqual([]);
  });

  it("refuse un sénateur en exercice présenté comme député (bio figée d'avant l'élection)", () => {
    const defauts = defautsBio('Edwige Diaz est une députée de la Gironde.', senateurEnExercice);
    expect(defauts.some(d => d.startsWith("présenté au présent comme membre de l'autre chambre"))).toBe(true);
  });

  it('accepte un parcours « député puis sénateur » (faux positif du 2026-10-11, Loïc Kervran)', () => {
    expect(defautsBio('Loïc Kervran est un député puis sénateur français.', senateurEnExercice)).toEqual([]);
    expect(defautsBio('Elle est une députée devenue sénatrice en 2026.', senateurEnExercice)).toEqual([]);
  });

  it('accepte un sénateur en exercice ancien député', () => {
    expect(defautsBio('Frank Giletti est sénateur du Var, ancien député du Rassemblement national.', senateurEnExercice)).toEqual([]);
  });

  it('accepte un député en exercice présenté au présent', () => {
    expect(defautsBio('Louis Boyard est député du Val-de-Marne.', deputeEnExercice)).toEqual([]);
  });

  it('cite le passage fautif pour le journal et le second essai', () => {
    expect(defautsBio('David Guiraud est un député français.', ancienDepute)[0]).toContain('est un député');
  });
});

describe('defautsBio — ancien parlementaire devenu maire (prod, 2026-12-24)', () => {
  it.each([
    "Depuis 2026, il est maire de Carcassonne, cumulant ainsi des responsabilités locales et nationales.",
    "Depuis 2026, il est maire d'Annecy, cumulant ainsi une responsabilité locale avec son expérience nationale.",
    "Il est maire de Carcassonne, une fonction qu'il exerce parallèlement à ses engagements politiques nationaux.",
    'Elle exerce la fonction de maire de Bagnols-sur-Cèze, tout en conservant un rôle actif dans les instances locales et nationales.',
  ])('refuse un rôle national actuel « %s »', (phrase) => {
    expect(defautsBio(phrase, ancienDepute).some(d => d.startsWith('rôle national'))).toBe(true);
    expect(defautsBio(phrase, deputeEnExercice)).toEqual([]);
  });

  it.each([
    'Aujourd’hui, il retrouve ses fonctions de maire de Tinchebray-Bocage, qu’il occupe sans discontinuer depuis 2008.',
    "Aujourd'hui, il exerce toujours la fonction de maire de Coulommiers.",
    'Elle est toujours maire de Menton.',
    'Il a conservé ses fonctions locales, notamment celle de maire, qu’il exerce toujours.',
    'Son engagement local à Coulommiers, où il est maire depuis plusieurs années, reste un ancrage fort.',
  ])('refuse une mairie continue « %s »', (phrase) => {
    expect(defautsBio(phrase, ancienDepute).some(d => d.startsWith('mairie présentée comme continue'))).toBe(true);
    expect(defautsBio(phrase, deputeEnExercice)).toEqual([]);
  });

  it.each([
    'Il est maire de Tinchebray-Bocage, un poste qu’il occupe déjà depuis 2008.',
    'Depuis 2008, il est maire de Tinchebray-Bocage.',
  ])('refuse une mairie tenue pendant le mandat national « %s »', (phrase) => {
    expect(defautsBio(phrase, ancienDepute).some(d => d.startsWith('maire en continu'))).toBe(true);
    // Sorti en 2017, l'année de la loi : il a pu garder sa mairie.
    expect(defautsBio(phrase, { ...ancienDepute, mandatsParlementaires: [{ dateFin: new Date('2017-06-20T00:00:00Z') }] })).toEqual([]);
  });

  it.each([
    'Il est maire de Roubaix depuis 2026.',
    'Conseiller municipal de Bordeaux depuis 2020 avant d’en devenir maire en 2026.',
    'Depuis 2026, elle est maire de Menton.',
    'Il est maire de Carcassonne et conseiller régional depuis 2010.',
    'Il a cumulé les mandats locaux et nationaux.',
    'Il a été une figure du Rhône, cumulant des mandats locaux et nationaux.',
    'Il a retrouvé son siège à l’Assemblée en 2025.',
    "Élu député en 2012, il cumule ce mandat national avec la mairie jusqu'en 2017.",
    'Maire de 2008 à 2017, il retrouve la mairie en 2026.',
    'Il a été sénateur sans discontinuer de 2008 à 2026.',
    'Bryan Masson est maire de Cagnes-sur-Mer, tout en restant conseiller régional.',
    'Il garde un ancrage local. Son parcours national a commencé en 2017.',
  ])('accepte « %s »', (phrase) => {
    expect(defautsBio(phrase, ancienDepute)).toEqual([]);
  });
});

// =============================================================================
// Empreinte éditoriale
// =============================================================================

const m16 = { chambre: 'assemblee', legislature: 16, mandature: null, dateDebut: new Date('2022-06-22T00:00:00Z'), dateFin: new Date('2024-06-09T00:00:00Z') };
const m17 = { chambre: 'assemblee', legislature: 17, mandature: null, dateDebut: new Date('2024-07-18T00:00:00Z'), dateFin: null };

const base: SignatureEditorialeInput = {
  nom: 'Guiraud',
  prenom: 'David',
  chambre: 'assemblee',
  actif: true,
  groupe: 'LFI-NFP',
  commissionPermanente: 'Commission des affaires économiques',
  circonscription: { departement: '59', numero: 8 },
  mandatsParlementaires: [m16, m17],
};

describe('signatureEditoriale', () => {
  it('change quand le mandat se termine', () => {
    const fin = {
      ...base,
      actif: false,
      mandatsParlementaires: [m16, { ...m17, dateFin: new Date('2026-04-07T00:00:00Z') }],
    };
    expect(signatureEditoriale(fin)).not.toBe(signatureEditoriale(base));
  });

  it('change avec le groupe, la commission ou la chambre', () => {
    const sig = signatureEditoriale(base);
    expect(signatureEditoriale({ ...base, groupe: 'ECOS' })).not.toBe(sig);
    expect(signatureEditoriale({ ...base, commissionPermanente: 'Commission des lois' })).not.toBe(sig);
    expect(signatureEditoriale({ ...base, chambre: 'senat' })).not.toBe(sig);
  });

  it("ne change pas pour une date de fin corrigée dans la même année", () => {
    const avril = { ...base, mandatsParlementaires: [m16, { ...m17, dateFin: new Date('2026-04-07T00:00:00Z') }] };
    const juillet = { ...base, mandatsParlementaires: [m16, { ...m17, dateFin: new Date('2026-07-22T00:00:00Z') }] };
    expect(signatureEditoriale(avril)).toBe(signatureEditoriale(juillet));
  });

  it("ne dépend pas de l'ordre de lecture des mandats", () => {
    const inverse = { ...base, mandatsParlementaires: [...base.mandatsParlementaires].reverse() };
    expect(signatureEditoriale(inverse)).toBe(signatureEditoriale(base));
  });

  it("ne dépend pas de l'ordre de deux mandats commencés le même jour", () => {
    const debut = new Date('2020-10-01T00:00:00Z');
    const avantGouvernement = { chambre: 'senat', legislature: null, mandature: 2020, dateDebut: debut, dateFin: new Date('2024-10-21T00:00:00Z') };
    const mandatComplet = { chambre: 'senat', legislature: null, mandature: 2020, dateDebut: debut, dateFin: new Date('2026-09-30T00:00:00Z') };
    const a = { ...base, mandatsParlementaires: [avantGouvernement, mandatComplet] };
    const b = { ...base, mandatsParlementaires: [mandatComplet, avantGouvernement] };
    expect(signatureEditoriale(a)).toBe(signatureEditoriale(b));
  });
});

describe('signatureEditoriale — postes et présidences (SPEC-BILAN-MINISTRE §14)', () => {
  const poste = { uid: 'PM873424', dateDebut: new Date('2025-10-12T00:00:00Z'), dateFin: null };

  it("ne change pas l'empreinte d'une fiche sans poste ni présidence", () => {
    expect(signatureEditoriale({ ...base, fonctionsHorsChambre: [] })).toBe(signatureEditoriale(base));
    expect(signatureEditoriale({ ...base, fonctionsHorsChambre: undefined })).toBe(signatureEditoriale(base));
  });

  it('change à l’entrée au gouvernement, à un nouveau poste et à la sortie', () => {
    const entree = signatureEditoriale({ ...base, fonctionsHorsChambre: [poste] });
    expect(entree).not.toBe(signatureEditoriale(base));
    const remaniement = signatureEditoriale({ ...base, fonctionsHorsChambre: [{ ...poste, dateFin: new Date('2026-02-26T00:00:00Z') }, { uid: 'PM900000', dateDebut: new Date('2026-02-27T00:00:00Z'), dateFin: null }] });
    expect(remaniement).not.toBe(entree);
    const sortie = signatureEditoriale({ ...base, fonctionsHorsChambre: [{ ...poste, dateFin: new Date('2026-06-01T00:00:00Z') }] });
    expect(sortie).not.toBe(entree);
  });

  it("ne dépend pas de l'ordre des fonctions", () => {
    const autre = { uid: 'PO717136', dateDebut: new Date('2017-05-14T00:00:00Z'), dateFin: null };
    expect(signatureEditoriale({ ...base, fonctionsHorsChambre: [poste, autre] }))
      .toBe(signatureEditoriale({ ...base, fonctionsHorsChambre: [autre, poste] }));
  });
});

describe('signatureEditoriale — fonctions locales (#198)', () => {
  const mairie = { cle: 'commune:maire:59512' };

  it("ne change pas l'empreinte des fiches sans fonction locale", () => {
    expect(signatureEditoriale({ ...base, fonctionsLocales: [] })).toBe(signatureEditoriale(base));
    expect(signatureEditoriale({ ...base, fonctionsLocales: undefined })).toBe(signatureEditoriale(base));
  });

  it('change quand une mairie est prise ou quittée, pas selon l’ordre de lecture', () => {
    const region = { cle: 'region:president:32' };
    const maire = signatureEditoriale({ ...base, fonctionsLocales: [mairie] });
    expect(maire).not.toBe(signatureEditoriale(base));
    expect(signatureEditoriale({ ...base, fonctionsLocales: [mairie, region] })).not.toBe(maire);
    expect(signatureEditoriale({ ...base, fonctionsLocales: [mairie, region] }))
      .toBe(signatureEditoriale({ ...base, fonctionsLocales: [region, mairie] }));
  });
});

describe('présidences de commission', () => {
  it('prendre ou quitter une présidence change l’empreinte ; ne pas en avoir la laisse comme avant', () => {
    expect(signatureEditoriale({ ...base, presidencesCommission: [] })).toBe(signatureEditoriale(base));
    expect(signatureEditoriale({ ...base, presidencesCommission: ['assemblee:finances'] })).not.toBe(signatureEditoriale(base));
  });
  it('defautsBio les vérifie quand le contexte les donne', () => {
    const texte = 'Il préside la commission des finances du Sénat.';
    const commissions = { fonctions: [], presideesAujourdHui: [{ chambre: 'senat' as const, commission: 'Commission des finances' }] };
    expect(defautsBio(texte, senateurEnExercice)).toEqual([]);
    expect(defautsBio(texte, { ...senateurEnExercice, commissions })).toHaveLength(1);
  });
});

describe('defautsBio — affaires, polémiques, étiquettes', () => {
  const ctx = { actif: true, chambre: 'assemblee', mandatsParlementaires: [] };

  it.each([
    'Il a été mis en examen en 2024.',
    "Une conduite en état d'ivresse.",
    'Il a été suspendu par son parti en 2026.',
    'Il a été réélu malgré des polémiques.',
    "Aucune controverse majeure n'est associée à son nom.",
    "Son parcours va de la droite vers l'extrême droite.",
    'Elle rejoint la gauche radicale.',
    'Elle défend une approche radicale et engagée.',
    'Elle est connue pour ses prises de position plus radicales.',
    "Un mandat qu'elle exerce sans que la fin ne soit précisée.",
    'Elle a rejoint le Sénat en 2026, sans que les circonstances exactes de son entrée ne soient précisées.',
    "Conseiller municipal de Rouillac, une fonction qu'il occupe sans interruption depuis.",
  ])('refuse « %s »', texte => expect(defautsBio(texte, ctx)).toHaveLength(1));

  it.each([
    "Il préside la commission d'enquête sur les cabinets de conseil.",
    'Il siège au groupe Radical, républicain, démocrate et progressiste.',
    'Il a débuté sa carrière sous une étiquette radicale.',
    'Son engagement au Parti radical de gauche date de 2010.',
    'Il a suspendu ses fonctions de maire en 2017.',
    'Une figure connue, à la fin des années 1990, pour ses travaux.',
  ])('accepte « %s »', texte => expect(defautsBio(texte, ctx)).toEqual([]));
});

describe('defautsBio — santé et sanctions détournées', () => {
  const ctx = { actif: true, chambre: 'assemblee', mandatsParlementaires: [] };
  it.each([
    'Elle a refusé de se faire vacciner contre la Covid-19.',
    'Elle a participé aux débats sur la gestion des frais de mandat.',
    "En charge des réseaux sociaux, il est associé à la gestion de l'affaire Benalla.",
    'Il a manifesté contre la réforme des retraites en 2023, où il a été interpellé.',
    "Il a siégé à la commission des lois, sans exercer de fonction de présidence.",
    'Elle a témoigné de son expérience de victime de viol.',
    'Elle a observé des élections, bien que ces engagements aient suscité des débats.',
    "Elle siège à l’Assemblée depuis près d’une décennie.",
    'Elle a pris part aux scrutins, bien que son taux de présence reste modéré.',
    'Il se distingue par une présence assidue aux scrutins.',
    "Elle s'engage dans un parti aux positions anti-immigration.",
  ])('refuse « %s »', t => expect(defautsBio(t, ctx)).toHaveLength(1));
  it.each([
    'Il a porté une proposition de loi sur la maladie de Charcot.',
    'Il a travaillé sur la stratégie vaccinale pour les expatriés.',
    "Elle s'investit dans la vie locale, sans exercer de fonction parlementaire.",
    'Elle est membre du comité de déontologie parlementaire.',
    'Il siège à la commission des Affaires sociales.',
    'Il a interpellé le Gouvernement sur les déserts médicaux.',
    'Elle a porté une mission sur la définition légale du viol et les violences faites aux femmes.',
    'Il vote le plus souvent avec son groupe.',
    'Il défend le droit de vote à 16 ans et la retraite à 60 ans.',
  ])('accepte « %s »', t => expect(defautsBio(t, ctx)).toEqual([]));
});

describe('conseillerDateDuMandatEnCours', () => {
  const mandats = [{ role: 'membre', dateDebut: new Date('2026-03-15T00:00:00Z') }];
  it.each([
    'Elle est également conseillère municipale de Perpignan depuis 2026.',
    'Depuis 2026, il est conseiller municipal et communautaire à Villeneuve-d’Ascq.',
  ])('refuse « %s »', t => expect(conseillerDateDuMandatEnCours(t, mandats)).toHaveLength(1));
  it.each([
    'Elle est élue conseillère municipale de Perpignan en 2026.',
    'Il est conseiller municipal de Vitrolles et sénateur depuis 2026.',
    'Conseiller régional à partir de 2016.',
  ])('accepte « %s »', t => expect(conseillerDateDuMandatEnCours(t, mandats)).toEqual([]));
});

describe('groupeDate', () => {
  it.each([
    'Depuis 2023, il est membre du groupe RDSE au Sénat.',
    'Elle siège au sein du groupe Union Centriste depuis octobre 2020.',
    "Il a rejoint le groupe Les Indépendants, avant d'intégrer le RDSE en 2023.",
  ])('refuse « %s »', t => expect(groupeDate(t, 'Il est réélu sénateur en 2023.', 'RDSE')).toHaveLength(1));
  it.each([
    'Depuis 2017, il est sénateur du Nord et siège au groupe RDSE.',
    'Il est membre du groupe RDSE et sénateur depuis 2017.',
    "Elle est membre du groupe d'amitié France-Brésil depuis 2023.",
    'Il préside le groupe GDR depuis 2025.',
  ])('accepte « %s »', t => expect(groupeDate(t, '', 'RDSE')).toEqual([]));

  it('accepte une date que la source donne', () => {
    expect(groupeDate('Il rejoint le groupe LFI-NFP en 2024.', 'En mars 2024, il quitte son parti pour le groupe LFI-NFP.', 'LFI-NFP')).toEqual([]);
  });
});

describe('communesInconnues', () => {
  const sources = "Il est adjoint au maire de Maizery (Moselle), puis conseiller municipal d'Épinal et maire du Plessis-Trévise.";
  it('refuse une commune que les sources ne nomment pas', () => {
    expect(communesInconnues('Il a été adjoint au maire de Maizières (Moselle).', sources)).toEqual([expect.stringMatching(/Maizières.*Maizery/)]);
  });
  it.each([
    'Il a été adjoint au maire de Maizery.',
    'Conseiller municipal à Epinal, puis maire du Plessis-Trévise.',
    'Elle a été maire de sa commune, puis conseillère municipale de 2014 à 2020.',
  ])('accepte « %s »', texte => expect(communesInconnues(texte, sources)).toEqual([]));
});
