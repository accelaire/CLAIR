import { describe, expect, it } from 'vitest';
import {
  appliquerCorrections,
  construireGouvernements,
  construirePostes,
  construirePresidences,
  dateFrancaise,
  decouperFonction,
  intituleCourtDepuis,
  nomUsuel,
  portefeuilleDuPoste,
  qualiteAccordee,
  qualiteDuLibelle,
  rapprocherPersonne,
  type LigneMembre,
  type LignePersonneDatee,
} from './construction';

describe('dateFrancaise', () => {
  it('lit les dates du relevé, jour de la semaine compris ou non', () => {
    expect(dateFrancaise('jeudi 8 janvier 1959')).toBe('1959-01-08');
    expect(dateFrancaise(' 21 mai 1988')).toBe('1988-05-21');
    expect(dateFrancaise('1er août 1974')).toBe('1974-08-01');
    expect(dateFrancaise('')).toBeNull();
  });
  it('refuse une date illisible plutôt que de deviner', () => {
    expect(() => dateFrancaise('8 brumaire 1959')).toThrow();
  });
});

describe('nomUsuel', () => {
  it('rend les particules en minuscules, comme les décrets', () => {
    expect(nomUsuel('De Villepin')).toBe('de Villepin');
    expect(nomUsuel('Couve De Murville')).toBe('Couve de Murville');
    expect(nomUsuel("Giscard D'Estaing")).toBe("Giscard d'Estaing");
    expect(nomUsuel('De La Malène')).toBe('de La Malène');
  });
  it('ne touche pas un nom qui commence comme une particule', () => {
    expect(nomUsuel('Debré')).toBe('Debré');
    expect(nomUsuel('Le Pensec')).toBe('Le Pensec');
  });
});

describe('decouperFonction (D5)', () => {
  it('détache le portefeuille tenu en plus par le Premier ministre', () => {
    expect(decouperFonction("Premier ministre, Ministre de l'économie et des finances")).toEqual([
      { texte: 'Premier ministre', interim: false },
      { texte: "Ministre de l'économie et des finances", interim: false },
    ]);
  });
  it('détache un intérim final', () => {
    expect(decouperFonction("Ministre d'État, chargé des affaires algériennes, Ministre de l'éducation nationale par intérim")).toEqual([
      { texte: "Ministre d'État, chargé des affaires algériennes", interim: false },
      { texte: "Ministre de l'éducation nationale par intérim", interim: true },
    ]);
  });
  it('garde « Garde des sceaux, ministre de la justice par intérim » en un seul titre', () => {
    expect(decouperFonction("Ministre d'État, Garde des sceaux, ministre de la justice par intérim")).toEqual([
      { texte: "Ministre d'État", interim: false },
      { texte: 'Garde des sceaux, ministre de la justice par intérim', interim: true },
    ]);
  });
  it('ne coupe pas les virgules internes d’un titre', () => {
    const f = "Secrétaire d'État auprès du ministre d'État, Ministre de l'économie, des finances et du budget, chargé du budget";
    expect(decouperFonction(f)).toEqual([{ texte: f, interim: false }]);
  });
});

describe('qualité et portefeuille', () => {
  const portefeuille = (texte: string) => portefeuilleDuPoste(qualiteDuLibelle(texte)!).intituleCourt;

  it('donne la qualité et le rang de l’AMO30', () => {
    expect(qualiteDuLibelle("Ministre d'État, Ministre de l'intérieur")).toMatchObject({ qualite: "Ministre d'État, ministre", rang: 10 });
    expect(qualiteDuLibelle("Ministre d'État, Garde des sceaux, ministre de la justice")).toMatchObject({ rang: 20 });
    expect(qualiteDuLibelle('Garde de sceaux, ministre de la justice')).toMatchObject({ qualite: 'Garde des sceaux, ministre de la justice', rang: 20 });
    expect(qualiteDuLibelle('Ministre déléguée auprès du Premier ministre, chargée de la famille')).toMatchObject({ qualite: 'Ministre délégué', rang: 40 });
    expect(qualiteDuLibelle('Ministre conseiller')).toMatchObject({ qualite: 'Ministre conseiller', rang: 30 });
    expect(qualiteDuLibelle("Secrétaire d'État aux finances")).toMatchObject({ qualite: "Secrétaire d'État", rang: 50 });
  });

  it('prend le dernier « chargé de », sans la qualité de porte-parole qui suit', () => {
    expect(
      portefeuille("Secrétaire d'État auprès du ministre d'État, Ministre de l'économie, des finances et du budget, chargé du budget"),
    ).toBe('Budget');
    expect(portefeuille("Ministre délégué auprès du Ministre de l'intérieur, chargé de l'intérieur, porte-parole du Gouvernement")).toBe('Intérieur');
  });
  it('lit le titre direct, articles retirés', () => {
    expect(portefeuille("Ministre de l'économie, des finances et de la privatisation")).toBe('Économie, finances et privatisation');
    expect(portefeuille("Secrétaire d'État aux anciens combattants")).toBe('Anciens combattants');
    expect(portefeuille('Ministre des affaires européennes et porte-parole du Gouvernement')).toBe('Affaires européennes');
  });
  it('remet en minuscules ce que le relevé capitalise, garde les noms propres', () => {
    expect(intituleCourtDepuis('des Affaires Européennes')).toBe('Affaires européennes');
    expect(intituleCourtDepuis('des relations avec le parlement')).toBe('Relations avec le Parlement');
    expect(intituleCourtDepuis("des technologies de l'information et de La Poste")).toBe("Technologies de l'information et La Poste");
  });
  it('rattache un secrétaire d’État sans attribution au portefeuille de son ministre', () => {
    expect(portefeuille('Secrétaire d’État auprès du Ministre de la défense'.replace('’', "'"))).toBe('Défense');
    expect(portefeuille("Secrétaire d'État auprès du Premier ministre")).toBe('Auprès du Premier ministre');
    expect(portefeuille("Ministre déléguée auprès du Premier ministre, Ministre des droits de la femme")).toBe('Droits de la femme');
  });
  it('laisse sans portefeuille un ministre d’État seul', () => {
    expect(portefeuille("Ministre d'État")).toBeNull();
    expect(portefeuille('Garde des sceaux, ministre de la justice par intérim')).toBe('Justice');
  });
  it('corrige sigles et coquilles du relevé', () => {
    expect(portefeuille('Ministre des P.T.T')).toBe('Postes, télégraphes et téléphones');
    expect(portefeuille("Ministre de l'éducation national par intérim")).toBe('Éducation nationale');
  });
});

describe('qualiteAccordee', () => {
  it('accorde au féminin et marque l’intérim', () => {
    expect(qualiteAccordee('Ministre délégué', true, false)).toBe('Ministre déléguée');
    expect(qualiteAccordee('Premier ministre', true, false)).toBe('Première ministre');
    expect(qualiteAccordee('Ministre', false, true)).toBe('Ministre par intérim');
    expect(qualiteAccordee("Secrétaire d'État", true, false)).toBe("Secrétaire d'État");
  });
});

const pm = (id: number, prenom: string, nom: string, debut: string, fin: string | null): LignePersonneDatee => ({ id, prenom, nom, debut, fin });

describe('construireGouvernements (D3, D7)', () => {
  const gouvernements = construireGouvernements([
    pm(54, 'Georges', 'Pompidou', '1966-01-08', '1967-04-01'),
    pm(55, 'Georges', 'Pompidou', '1967-04-06', '1968-07-10'),
    pm(511, 'Jacques', 'Chirac', '1974-05-27', '1976-08-25'),
    pm(519, 'Jacques', 'Chirac', '1986-03-20', '1988-05-10'),
    pm(531, 'Dominique', 'De Villepin', '2005-05-31', '2007-05-15'),
    pm(532, 'François', 'Fillon', '2007-05-17', '2007-06-18'),
  ]);
  it('s’arrête à Villepin, qui finit la veille de Fillon I', () => {
    expect(gouvernements.map((g) => g.uid)).toEqual([
      'HIST-G-1966-01-08', 'HIST-G-1967-04-06', 'HIST-G-1974-05-27', 'HIST-G-1986-03-20', 'HIST-G-2005-05-31',
    ]);
    expect(gouvernements.at(-1)).toMatchObject({ libelleSource: 'VILLEPIN', dateFin: '2007-05-16', finRelevee: '2007-05-15' });
  });
  it('finit chaque gouvernement au début du suivant : les affaires courantes comblent le trou', () => {
    expect(gouvernements[0]).toMatchObject({ dateFin: '1967-04-06', finRelevee: '1967-04-01' });
  });
  it('numérote dès le premier un Premier ministre qui en a dirigé plusieurs', () => {
    expect(gouvernements.map((g) => g.libelleSource)).toEqual(['POMPIDOU 1', 'POMPIDOU 2', 'CHIRAC 1', 'CHIRAC 2', 'VILLEPIN']);
  });
});

describe('construirePresidences (D6)', () => {
  it('fusionne les mandats successifs et garde les intérims à part', () => {
    const p = construirePresidences(
      [
        pm(51, 'Charles ', 'de Gaulle', '1959-01-08', '1965-12-28'),
        pm(52, 'Charles ', 'de Gaulle', '1965-12-28', '1969-04-28'),
        pm(53, 'Alain', 'Poher', '1969-04-28', '1969-06-19'),
        pm(54, 'Georges', 'Pompidou', '1969-06-19', '1974-04-02'),
        pm(510, 'Jacques', 'Chirac', '2002-05-17', '2007-05-16'),
        pm(511, 'Nicolas ', 'Sarkozy', '2007-05-16', '2012-05-15'),
      ],
      new Set([53]),
    );
    expect(p.map((x) => [x.uid, x.nom, x.dateFin, x.interim])).toEqual([
      ['HIST-R-1959-01-08', 'de Gaulle', '1969-04-28', false],
      ['HIST-R-1969-04-28', 'Poher', '1969-06-19', true],
      ['HIST-R-1969-06-19', 'Pompidou', '1974-04-02', false],
      ['HIST-R-2002-05-17', 'Chirac', '2007-05-16', false],
    ]);
  });
});

describe('construirePostes (D4, D5)', () => {
  const [g] = construireGouvernements([
    pm(58, 'Pierre', 'Messmer', '1972-07-05', '1973-03-28'),
    pm(59, 'Pierre', 'Messmer', '1973-04-02', '1974-02-27'),
  ]);
  const ligne = (n: number, prenom: string, nom: string, code: string, fonction: string, debut: string, fin: string): LigneMembre => ({
    ligne: n, gouvernement: 58, code, prenom, nom, fonction, debut, fin,
  });

  it('construit le poste de Premier ministre aux dates exactes du gouvernement, intérims à part', () => {
    const { postes, anomalies } = construirePostes(
      [
        ligne(319, 'Pierre', 'Messmer', 'PM', 'Premier ministre', '1972-07-06', '1973-03-15'),
        ligne(350, 'Pierre', 'Messmer', 'PM', 'Premier ministre, Garde des sceaux, ministre de la justice par intérim', '1973-03-15', '1973-03-28'),
      ],
      [g!],
    );
    expect(anomalies).toEqual([]);
    expect(postes.filter((p) => p.rang === 1)).toHaveLength(1);
    expect(postes.find((p) => p.rang === 1)).toMatchObject({ dateDebut: '1972-07-05', dateFin: '1973-04-02' });
    // D4 : l'intérim quitté avec la démission (28/03) court jusqu'à la fin du gouvernement (02/04).
    expect(postes.find((p) => p.interim)).toMatchObject({ intituleCourt: 'Justice', dateDebut: '1973-03-15', dateFin: '1973-04-02', rang: 20 });
  });

  it('fusionne une ligne qui répète un poste pour y ajouter un intérim', () => {
    const { postes } = construirePostes(
      [
        ligne(400, 'Louis', 'Joxe', 'ME', "Ministre d'État, chargé des affaires algériennes", '1972-07-06', '1973-01-15'),
        ligne(401, 'Louis', 'Joxe', 'ME', "Ministre d'État, chargé des affaires algériennes, Ministre de l'éducation nationale par intérim", '1973-01-15', '1973-03-28'),
      ],
      [g!],
    );
    const joxe = postes.filter((p) => p.personne === 'louis joxe');
    expect(joxe.map((p) => [p.intituleCourt, p.dateDebut, p.dateFin, p.lignes])).toEqual([
      ['Affaires algériennes', '1972-07-06', '1973-04-02', [400, 401]],
      ['Éducation nationale', '1973-01-15', '1973-04-02', [401]],
    ]);
  });

  it('signale une ligne qui finit avant de commencer, et un code contredit par le libellé', () => {
    const { anomalies } = construirePostes(
      [
        ligne(285, 'Marcel', 'Anthonioz', 'SE', "Secrétaire d'État auprès du Ministre de l'équipement et du logement", '1972-07-06', '1972-07-01'),
        ligne(503, 'Jean', 'Lecanuet', 'SE', "Ministre d'État, chargé du Plan et de l'aménagement du territoire", '1972-07-06', '1973-03-28'),
      ],
      [g!],
    );
    expect(anomalies.map((a) => a.ligne)).toEqual([285, 503]);
  });
});

describe('appliquerCorrections', () => {
  const l = (ligne: number, prenom: string, nom: string): LigneMembre => ({
    ligne, gouvernement: 54, code: 'M', prenom, nom, fonction: "Ministre de l'agriculture", debut: '1966-01-08', fin: '1967-04-01',
  });
  it('corrige, supprime et redécoupe les noms', () => {
    const r = appliquerCorrections(
      [l(147, 'Edgard', 'Faure'), l(285, 'Marcel', 'Anthonioz'), l(900, 'Jean', 'Michel Baylet')],
      [
        { ligne: 147, prenom: 'Edgar', motif: 'm', preuve: 'p' },
        { ligne: 285, supprimer: true, motif: 'm', preuve: 'p' },
      ],
      [{ avant: ['Jean', 'Michel Baylet'], apres: ['Jean-Michel', 'Baylet'] }],
    );
    expect(r.map((x) => `${x.prenom} ${x.nom}`)).toEqual(['Edgar Faure', 'Jean-Michel Baylet']);
  });
  it('refuse une correction dont la ligne n’existe pas (fichier source changé)', () => {
    expect(() => appliquerCorrections([l(147, 'Edgard', 'Faure')], [{ ligne: 9999, motif: 'm', preuve: 'p' }], [])).toThrow();
  });
});

describe('rapprocherPersonne', () => {
  const candidat = (qid: string, debuts: string[], noms = ['michel debre']) => ({
    qid, humain: true, noms, naissances: ['1912-01-15'], genres: ['Q6581097'], debutsFonctions: debuts, fonctions: [], deces: [],
  });
  const personne = { nomsNormalises: ['michel debre'], debutsPostes: ['1959-01-08'] };

  it('retient le seul homonyme dont une fonction commence à un mois d’un poste', () => {
    expect(rapprocherPersonne(personne, [candidat('Q1', ['1959-01-08']), candidat('Q2', ['1980-01-01'])])).toEqual({ qid: 'Q1', preuve: 'debut_poste' });
  });
  it('ne retient rien sans preuve, ni s’il y a deux candidats prouvés', () => {
    expect(rapprocherPersonne(personne, [candidat('Q2', ['1980-01-01'])])).toMatchObject({ qid: null, motif: 'aucun' });
    expect(rapprocherPersonne(personne, [candidat('Q1', ['1959-01-10']), candidat('Q3', ['1959-01-20'])])).toMatchObject({ qid: null, motif: 'ambigu' });
  });
  it('accepte une fonction ministérielle datée à l’année seulement', () => {
    const c = { ...candidat('Q4', []), fonctions: [{ poste: 'Q-MIN', debut: '1959' }] };
    expect(rapprocherPersonne(personne, [c], { ministeriels: new Set(['Q-MIN']), politiques: new Set(['Q-MIN']) })).toEqual({
      qid: 'Q4',
      preuve: 'fonction_ministerielle',
    });
  });
  it('à défaut, retient le seul homonyme qui a exercé une fonction politique, majeur et en vie au premier poste', () => {
    const depute = { ...candidat('Q5', []), fonctions: [{ poste: 'Q-DEP', debut: '1946' }] };
    const peintre = { ...candidat('Q6', []), naissances: ['1922-01-01'] };
    const postes = { ministeriels: new Set<string>(), politiques: new Set(['Q-DEP']) };
    expect(rapprocherPersonne(personne, [depute, peintre], postes)).toEqual({ qid: 'Q5', preuve: 'seul_politique' });
    // Mort avant son premier poste : ce n'est pas lui.
    expect(rapprocherPersonne(personne, [{ ...depute, deces: ['1950'] }], postes)).toMatchObject({ qid: null });
    // Deux homonymes politiques : rien.
    expect(rapprocherPersonne(personne, [depute, { ...depute, qid: 'Q7' }], postes)).toMatchObject({ qid: null, motif: 'ambigu' });
  });
  it('exige le même nom', () => {
    expect(rapprocherPersonne(personne, [candidat('Q1', ['1959-01-08'], ['jean debre'])])).toMatchObject({ qid: null });
  });
});
