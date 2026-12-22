import { describe, expect, it } from 'vitest';
import { dossiersDuJourDeVote, sansPrecisions, type DossierEnSeance } from './dossier-du-jour-de-vote';

const dossier = (id: string, titre: string, jours: string[], procedureCode = '1'): DossierEnSeance => ({
  id, titre, procedureCode, jours: new Set(jours),
});
const DOSSIERS = [
  dossier('plf13', 'Budget : loi de finances 2013', ['2012-10-18', '2012-11-05']),
  dossier('foncier', 'Logement et urbanisme : logement social (1)', ['2012-09-26']),
  dossier('mariage', 'Société : ouverture du mariage aux couples de même sexe', ['2013-02-02', '2013-02-03']),
  dossier('presidentielle', "Règles applicables à l'élection présidentielle", ['2015-12-16'], '2'),
  dossier('presidentielle-org', "Pouvoirs publics : règles applicables à l'élection présidentielle", ['2015-12-16'], '5'),
  dossier('urgence-mai', "Pouvoirs publics : prorogation de l'état d'urgence", ['2016-05-19']),
  dossier('urgence-juillet', "Pouvoirs publics : prorogation de l'état d'urgence", ['2016-07-19']),
];
const choisir = (titre: string, jour: string, dossiers = DOSSIERS) =>
  dossiersDuJourDeVote([{ id: 's', titre, jour }], dossiers).get('s');

describe('sansPrecisions', () => {
  it('retire les parenthèses, fermées ou non', () => {
    expect(sansPrecisions("l'article 4 du projet de loi (abaissement du plafond) de finances (première lecture).")).toBe(
      "l'article 4 du projet de loi de finances .",
    );
    expect(sansPrecisions("l'article 2 du projet de loi (libellé coupé avant la")).toBe("l'article 2 du projet de loi");
  });
});

describe('dossiersDuJourDeVote', () => {
  it('choisit le dossier examiné ce jour-là', () => {
    expect(choisir('les amendements de suppression du projet de loi portant ouverture du mariage aux couples de même sexe', '2013-02-02')).toBe('mariage');
  });

  it("ne propose rien pour un dossier que l'Assemblée n'examinait pas ce jour-là", () => {
    expect(choisir("l'ensemble du projet de loi portant ouverture du mariage aux couples de même sexe", '2013-04-23')).toBeUndefined();
  });

  it('départage par le jour deux dossiers de même titre', () => {
    const titre = "l'ensemble du projet de loi prorogeant l'état d'urgence";
    expect(choisir(titre, '2016-05-19')).toBe('urgence-mai');
    expect(choisir(titre, '2016-07-19')).toBe('urgence-juillet');
  });

  it("ne se laisse pas tromper par la précision entre parenthèses", () => {
    expect(choisir("l'article 4 du projet de loi de finances pour 2013 (abaissement du plafond de l'avantage procuré par le quotient familial)", '2012-10-18')).toBe('plf13');
  });

  it('distingue la loi organique de la loi ordinaire examinée avec elle', () => {
    const suite = "de modernisation des règles applicables à l'élection présidentielle";
    expect(choisir(`l'amendement n° 14 de M. X à l'article 2 de la proposition de loi organique ${suite}`, '2015-12-16')).toBe('presidentielle-org');
    expect(choisir(`l'ensemble de la proposition de loi ${suite}`, '2015-12-16')).toBe('presidentielle');
    expect(choisir(`la proposition de loi ${suite} (loi organique)`, '2015-12-16')).toBe('presidentielle-org');
  });

  it("n'accepte pas le seul dossier du jour quand le libellé parle d'autre chose", () => {
    expect(choisir("la demande de constitution d'une commission spéciale pour l'examen du projet de loi relatif au harcèlement sexuel", '2012-10-18')).toBeUndefined();
  });

  it('laisse sans dossier à ressemblance égale', () => {
    const jumeaux = [
      dossier('a', "Prorogation de l'état d'urgence", ['2016-07-19']),
      dossier('b', "Prorogation de l'état d'urgence", ['2016-07-19']),
      dossier('c', 'Réforme ferroviaire', ['2014-06-17']),
    ];
    expect(choisir("l'ensemble du projet de loi prorogeant l'état d'urgence", '2016-07-19', jumeaux)).toBeUndefined();
  });
});
