import { describe, it, expect } from 'vitest';
import {
  SUJETS_MAX,
  classer,
  comparerSujets,
  dispositif,
  mots,
  motsDeFond,
  preparerTitres,
  rapprocher,
  type TexteDepose,
} from './textes-repris-regle';

const DALO = 'Loi n° 2007-290 du 5 mars 2007 instituant le droit au logement opposable et portant diverses mesures en faveur de la cohésion sociale (1).';
const titres = preparerTitres([DALO, 'Code pénal', 'Code de la construction et de l\'habitation']);

describe('mots', () => {
  it('met en minuscules, ôte les accents et soude les apostrophes', () => {
    expect(mots("L’État élève l'âge")).toEqual(['l’etat', 'eleve', "l'age"]);
  });

  it('ignore les libellés d’articles et les lignes du gage', () => {
    expect(mots('[Article 1er] Le texte.\n[Article 2] La perte est compensée à due concurrence.')).toEqual(['le', 'texte']);
  });

  it('coupe au trait d’union insécable, comme la source le publie', () => {
    expect(mots('L. 1111‑12')).toEqual(['l', '1111', '12']);
  });
});

describe('dispositif', () => {
  it('range un article par ligne et retire le gage', () => {
    expect(dispositif([
      { libelle: 'Article 1er', contenu: 'Le code est modifié.' },
      { libelle: 'Article 2', contenu: "La charge pour l'État est compensée par la création d'une taxe additionnelle." },
    ])).toBe('[Article 1er] Le code est modifié.\n[Article 2] ');
  });
});

describe('classer', () => {
  it('reprend : 70 % de l’ancien retrouvé et 30 mots partagés', () => {
    expect(classer(0.7, 0.2, 30)).toBe('reprend');
    expect(classer(0.69, 0.2, 300)).not.toBe('reprend');
  });

  it('reprend un texte très court quasi identique, même sous 30 mots', () => {
    expect(classer(0.95, 0.92, 20)).toBe('reprend');
    expect(classer(0.95, 0.8, 20)).toBeNull();
  });

  it('en partie : trois paliers de mots partagés', () => {
    expect(classer(0.1, 0.05, 150)).toBe('en_partie');
    expect(classer(0.3, 0.1, 40)).toBe('en_partie');
    expect(classer(0.1, 0.5, 25)).toBe('en_partie');
    expect(classer(0.29, 0.1, 149)).toBeNull();
  });
});

describe('comparerSujets', () => {
  const memeSujet = comparerSujets([
    'Proposition de loi visant à rendre le repas à 1 euro',
    'Rendre le repas à 1 euro accessible',
    'Assurer l’effectivité de la sanction pénale par le rétablissement des peines planchers pour les récidivistes',
    'Instaurer des peines planchers pour les crimes et délits commis contre la force publique et les pompiers',
    'Nationalisation d’une aciérie',
  ]);

  it('rapproche deux titres proches', () => {
    expect(memeSujet(0, 1)).toBe(true);
  });

  it('rapproche deux longs titres qui partagent deux mots peu courants', () => {
    expect(memeSujet(2, 3)).toBe(true);
  });

  it('sépare deux titres sans rapport', () => {
    expect(memeSujet(0, 4)).toBe(false);
  });
});

describe('motsDeFond', () => {
  it('écarte une citation de loi, les formules et les nombres', () => {
    const m = mots(`L'article 38 de la ${DALO.replace(' (1).', '')} est ainsi modifié : les mots « quarante-huit heures » sont remplacés.`);
    const fond = m.filter((_, i) => motsDeFond(m, titres)[i]);
    expect(fond).toEqual(['quarante-huit', 'heures']);
  });
});

describe('rapprocher', () => {
  const corps = 'Le maire peut requérir le concours de la force publique pour faire cesser une occupation sans droit ni titre '
    + 'd’un local à usage d’habitation, dans un délai de vingt-quatre heures après la constatation de l’occupation par un officier de police judiciaire.';
  const texte = (texteRef: string, dateDepot: string, titre: string, contenu: string): TexteDepose => ({
    texteRef, dossierId: `D-${texteRef}`, dateDepot, titre, dispositif: dispositif([{ libelle: 'Article 1er', contenu }]),
  });

  it('relie le texte redéposé à l’ancien, du plus récent vers le plus ancien', () => {
    const { liens } = rapprocher([
      texte('B2', '2024-10-01', 'Lutter contre les squats', `${corps} Le préfet est informé sans délai.`),
      texte('A1', '2021-03-01', 'Lutter contre les squats', corps),
      texte('C3', '2022-01-01', 'Statut des sapeurs-pompiers', 'Les sapeurs-pompiers volontaires bénéficient d’une protection fonctionnelle étendue à leur famille et à leurs biens personnels.'),
    ], titres);
    expect(liens).toHaveLength(1);
    expect(liens[0]).toMatchObject({ texteRef: 'B2', texteReprisRef: 'A1', dossierReprisId: 'D-A1', relation: 'reprend', partRetrouvee: 1 });
  });

  it('départage deux dépôts du même jour par leur référence', () => {
    const { liens } = rapprocher([
      texte('Z9', '2024-10-01', 'Squats', corps),
      texte('M5', '2024-10-01', 'Squats', corps),
    ], titres);
    expect(liens.map((l) => [l.texteRef, l.texteReprisRef])).toEqual([['Z9', 'M5']]);
  });

  // Deux textes qui ne partagent qu'une citation de loi : lien « en partie »
  // entre titres proches, aucun lien entre titres dissemblables.
  const citation = `L'article 38 de la ${DALO.replace(' (1).', '')} est ainsi modifié :`;
  const a = `${citation} au premier alinéa, les mots « quarante-huit heures » sont remplacés par les mots « vingt-quatre heures ».`;
  const b = `${citation} le second alinéa est complété par une phrase ainsi rédigée : « Le propriétaire peut saisir le juge des référés. »`;

  it('garde un lien « en partie » de formules entre titres proches', () => {
    const { liens } = rapprocher([
      texte('A1', '2021-01-01', 'Occupation illicite des logements', a),
      texte('B2', '2023-01-01', 'Occupation illicite des logements vacants', b),
    ], titres);
    expect(liens.map((l) => l.relation)).toEqual(['en_partie']);
  });

  it('écarte une citation commune entre titres dissemblables', () => {
    const { liens, bilan } = rapprocher([
      texte('A1', '2021-01-01', 'Occupation illicite des logements', a),
      texte('B2', '2023-01-01', 'Référés des propriétaires', b),
    ], titres);
    expect(liens).toEqual([]);
    expect(bilan.ecartesSansFond).toBe(1);
  });

  // Un article de financement long et identique, dans des textes par ailleurs
  // sans rapport : une vraie reprise tant que peu de sujets le portent, un
  // article type au-delà.
  const taxe = 'Il est institué une contribution additionnelle sur les bénéfices exceptionnels des sociétés pétrolières, gazières et maritimes '
    + 'dont le chiffre d’affaires dépasse un milliard, assise sur le résultat imposable supplémentaire réalisé par rapport à la moyenne des exercices antérieurs.';
  const sujets = ['Aciéries', 'Cantines', 'Pyromanie', 'Librairies', 'Éoliennes', 'Dentistes', 'Vignobles', 'Autocars', 'Musées'];
  const propres = (i: number) => Array.from({ length: 25 }, (_, k) => `mot${'abcdefghi'[i]}${k}`).join(' ');
  const avecTaxe = (n: number) => sujets.slice(0, n).map((s, i) => texte(`T${i}`, `202${i % 5}-01-0${i + 1}`, s, `${propres(i)}. ${taxe}`));

  it('garde un passage partagé par quelques sujets', () => {
    const { bilan } = rapprocher(avecTaxe(2), titres);
    expect(bilan).toMatchObject({ enPartie: 1, ecartesSansFond: 0 });
  });

  it('ignore un article type présent dans trop de sujets', () => {
    const { liens, bilan } = rapprocher(avecTaxe(SUJETS_MAX + 1), titres);
    expect(liens).toEqual([]);
    expect(bilan.ecartesSansFond).toBe((SUJETS_MAX + 1) * SUJETS_MAX / 2);
  });

  it('compte un sujet, et non un texte, pour une proposition redéposée', () => {
    const redeposes = Array.from({ length: SUJETS_MAX + 2 }, (_, i) =>
      texte(`R${i}`, `2021-01-0${i + 1}`, 'Contribution des sociétés pétrolières', `${propres(0)}. ${taxe}`));
    const { liens } = rapprocher([...redeposes, texte('Z', '2025-01-01', 'Cantines', `${propres(1)}. ${taxe}`)], titres);
    expect(liens.filter((l) => l.texteRef === 'Z')).toHaveLength(SUJETS_MAX + 2);
  });
});
