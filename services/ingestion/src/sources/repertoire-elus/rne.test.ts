import { describe, expect, it } from 'vitest';
import {
  casseDeLieu,
  cleMandat,
  deCommune,
  estFonctionExecutive,
  lireLigneRne,
  lireRole,
  mandatsDuCandidat,
  ordonnerMandats,
  regrouperPersonnes,
  trouverParlementaire,
} from './rne';
import type { LigneRne } from './rne';

// Lignes réelles du Répertoire national des élus (mise à jour du 11/08/2026),
// ramenées aux colonnes lues.
const identite = (nom: string, prenom: string, sexe: string, naissance: string) => ({
  "Nom de l'élu": nom,
  "Prénom de l'élu": prenom,
  'Code sexe': sexe,
  'Date de naissance': naissance,
});

describe('lireLigneRne', () => {
  it('écrit un maire avec la bonne préposition', () => {
    const ligne = lireLigneRne('mai', {
      ...identite('MOUGENOT', 'Paul', 'M', '1970-01-01'),
      'Libellé de la commune': 'Aguilcourt',
      'Date de début du mandat': '2026-03-15',
      'Date de début de la fonction': '2026-03-21',
    });
    expect(ligne?.mandat).toEqual({ type: 'maire', libelle: "Maire d'Aguilcourt", depuis: '2026-03-21' });
  });

  it('ne double pas le maire lu dans le fichier des conseillers municipaux', () => {
    expect(
      lireLigneRne('cm', {
        ...identite('MOUGENOT', 'Paul', 'M', '1970-01-01'),
        'Libellé de la commune': 'Aguilcourt',
        'Libellé de la fonction': 'Maire',
      })
    ).toBeNull();
  });

  it('accorde la fonction et normalise les ordinaux', () => {
    const adjointe = lireLigneRne('cm', {
      ...identite('FRONTONI', 'Gaëlle', 'F', '1980-01-01'),
      'Libellé de la commune': 'Nice',
      'Libellé de la fonction': '3ème adjoint au Maire',
    });
    expect(adjointe?.mandat.libelle).toBe('3e adjointe au maire de Nice');

    const vicePresidente = lireLigneRne('cd', {
      ...identite('FRONTONI', 'Gaëlle', 'F', '1980-01-01'),
      'Libellé du département': 'Alpes-Maritimes',
      'Libellé du canton': 'Nice-9',
      'Libellé de la fonction': '4ème Vice-président du conseil départemental',
    });
    expect(vicePresidente?.mandat.libelle).toBe('4e vice-présidente du conseil départemental (Alpes-Maritimes, canton de Nice-9)');
  });

  it("n'accorde pas l'institution avec la personne", () => {
    const presidente = lireLigneRne('cd', {
      ...identite('X', 'Y', 'F', '1960-01-01'),
      'Libellé du département': 'Aisne',
      'Libellé du canton': 'Vervins',
      'Libellé de la fonction': 'Président du conseil départemental',
    });
    expect(presidente?.mandat).toMatchObject({
      type: 'executif_collectivite',
      libelle: 'Présidente du conseil départemental (Aisne)',
    });
  });

  it('écrit une intercommunalité avec ses sigles et ses particules', () => {
    const ligne = lireLigneRne('epci', {
      ...identite('MOUGENOT', 'Paul', 'M', '1970-01-01'),
      "Libellé de l'EPCI": 'Cc De La Champagne Picarde',
      'Libellé de la fonction': '5eme Vice-président du conseil communautaire',
    });
    expect(ligne?.mandat).toMatchObject({
      type: 'executif_intercommunalite',
      libelle: '5e vice-président du conseil communautaire (CC de la Champagne Picarde)',
    });
  });

  it("lit les assemblées de collectivité, où siègent la Guyane et Wallis-et-Futuna", () => {
    const ligne = lireLigneRne('ma', {
      ...identite('TUKUMULI', 'Lafaele', 'M', '1972-11-05'),
      'Libellé de la collectivité à statut particulier': 'Wallis Et Futuna',
      'Date de début du mandat': '2017-03-26',
    });
    expect(ligne?.mandat).toEqual({ type: 'collectivite', libelle: "Membre de l'assemblée (Wallis et Futuna)", depuis: '2017-03-26' });
  });

  it('écarte une ligne sans date de naissance', () => {
    expect(lireLigneRne('mai', { ...identite('X', 'Y', 'M', ''), 'Libellé de la commune': 'Bram' })).toBeNull();
  });
});

describe('casseDeLieu et deCommune', () => {
  it('rend leur minuscule aux particules, sauf en tête', () => {
    expect(casseDeLieu('Rozoy-Sur-Serre')).toBe('Rozoy-sur-Serre');
    expect(casseDeLieu('La Roche-Sur-Yon')).toBe('La Roche-sur-Yon');
  });
  it('élide et contracte', () => {
    expect(deCommune('Bram')).toBe('de Bram');
    expect(deCommune('Aguilcourt')).toBe("d'Aguilcourt");
    expect(deCommune('Le Mans')).toBe('du Mans');
    expect(deCommune('Les Mureaux')).toBe('des Mureaux');
    expect(deCommune('La Rochelle')).toBe('de La Rochelle');
  });
});

describe('mandatsDuCandidat', () => {
  const ligne = (nom: string, prenom: string, naissance: string, libelle: string): LigneRne => ({
    nom,
    prenom,
    sexe: 'M',
    dateNaissance: naissance,
    mandat: { type: 'maire', libelle, depuis: '2026-03-15' },
    exercice: { famille: 'commune', role: 'maire', code: null, lieu: libelle.replace(/^Maire de /, '') },
  });

  it('rattache au niveau A sur nom, prénom et date', () => {
    const index = regrouperPersonnes([ligne('FAUCON MEJEAN', 'Claudie', '1965-01-01', 'Maire de Bram')]);
    const rattache = mandatsDuCandidat({ nom: 'Faucon-Méjean', prenom: 'Claudie', dateNaissance: new Date('1965-01-01') }, index);
    expect(rattache).toEqual({ confiance: 'A', mandats: [expect.objectContaining({ libelle: 'Maire de Bram' })] });
  });

  it('rattache au niveau B une coquille de prénom quand la personne est seule', () => {
    const index = regrouperPersonnes([ligne('BOST', 'Christine', '1956-01-01', 'Maire de Eysines')]);
    const rattache = mandatsDuCandidat({ nom: 'BOST', prenom: 'Chistine', dateNaissance: new Date('1956-01-01') }, index);
    expect(rattache?.confiance).toBe('B');
  });

  it('refuse un prénom sans rapport, même seul à ce nom et cette date (des jumeaux ?)', () => {
    const index = regrouperPersonnes([ligne('BARBIER', 'Pascal', '1960-01-01', 'Président du conseil communautaire (X)')]);
    expect(mandatsDuCandidat({ nom: 'BARBIER', prenom: 'Bernard', dateNaissance: new Date('1960-01-01') }, index)).toBeNull();
  });

  it('accepte les prénoms multiples et les prénoms d’usage', () => {
    const index = regrouperPersonnes([ligne('LICCIONI', 'Marie-Thérèse Dite Anne-Marie', '1950-01-01', 'Conseillère (X)')]);
    expect(mandatsDuCandidat({ nom: 'LICCIONI', prenom: 'Anne-Marie', dateNaissance: new Date('1950-01-01') }, index)?.confiance).toBe('B');
  });

  it('refuse de choisir entre deux personnes de même nom nées le même jour', () => {
    const index = regrouperPersonnes([
      ligne('MARTIN', 'Jean', '1970-01-01', 'Maire de A'),
      ligne('MARTIN', 'Paul', '1970-01-01', 'Maire de B'),
    ]);
    expect(mandatsDuCandidat({ nom: 'MARTIN', prenom: 'Pierre', dateNaissance: new Date('1970-01-01') }, index)).toBeNull();
  });

  it('ne rattache jamais sans date de naissance', () => {
    const index = regrouperPersonnes([ligne('MARTIN', 'Jean', '1970-01-01', 'Maire de A')]);
    expect(mandatsDuCandidat({ nom: 'MARTIN', prenom: 'Jean', dateNaissance: null }, index)).toBeNull();
  });
});

describe('ordonnerMandats', () => {
  it("met l'exécutif en tête et retire les doublons", () => {
    const tries = ordonnerMandats([
      { type: 'conseil_municipal', libelle: 'Conseiller municipal de Nice', depuis: '2026-03-15' },
      { type: 'departement', libelle: 'Conseiller départemental (Aisne)', depuis: '2021-07-01' },
      { type: 'maire', libelle: "Maire d'Aguilcourt", depuis: '2026-03-21' },
      { type: 'maire', libelle: "Maire d'Aguilcourt", depuis: '2026-03-21' },
    ]);
    expect(tries.map((m) => m.type)).toEqual(['maire', 'departement', 'conseil_municipal']);
  });
});

describe('lireRole', () => {
  it.each([
    ['Maire', 'maire'],
    ["Maire d'arrondissement", 'maire'],
    ['Maire déléguée', 'maire_delegue'],
    ['Maire honoraire', 'membre'],
    ['5ème adjoint au Maire', 'adjoint'],
    ['Première adjointe au maire', 'adjoint'],
    ['Président du conseil départemental', 'president'],
    ['3ème Vice-président du conseil départemental', 'vice_president'],
    ['Première Vice-Présidente du conseil régional', 'vice_president'],
    ["Vice-président de l'organe éxécutif", 'vice_president'],
    ["Membre de l'organe exécutif", 'executif'],
    // N'est pas l'exécutif du département : la loi ne l'interdit pas de cumul.
    ['Président de commission du conseil départemental', 'membre'],
    ['', 'membre'],
  ])('%s → %s', (fonction, role) => expect(lireRole(fonction)).toBe(role));
});

describe('estFonctionExecutive', () => {
  it('vise les exécutifs locaux, pas les simples sièges ni les autres mandats', () => {
    expect(estFonctionExecutive({ famille: 'commune', role: 'adjoint' })).toBe(true);
    expect(estFonctionExecutive({ famille: 'intercommunalite', role: 'vice_president' })).toBe(true);
    expect(estFonctionExecutive({ famille: 'region', role: 'membre' })).toBe(false);
    expect(estFonctionExecutive({ famille: 'francais_etranger', role: 'president' })).toBe(false);
  });
});

describe('cleMandat', () => {
  const vicePresident = (rang: string) =>
    lireLigneRne('epci', {
      ...identite('MOUGENOT', 'Paul', 'M', '1970-01-01'),
      "Libellé de l'EPCI": 'Cc De La Champagne Picarde',
      'N° SIREN': '240200469',
      'Libellé de la fonction': `${rang} Vice-président du conseil communautaire`,
    })!;

  it('garde la même clé quand seul le rang change', () => {
    expect(cleMandat(vicePresident('5eme').exercice)).toBe('intercommunalite:vice_president:240200469');
    expect(cleMandat(vicePresident('3eme').exercice)).toBe(cleMandat(vicePresident('5eme').exercice));
  });
});

describe("maire d'arrondissement", () => {
  it('ne se confond jamais avec le maire de la ville', () => {
    const ligne = lireLigneRne('ca', {
      ...identite('COUMET', 'Jérôme', 'M', '1967-01-01'),
      'Code de la commune': '75056',
      'Libellé de la commune': 'Paris',
      'Libellé du secteur': 'Paris 13Eme Secteur',
      'Libellé de la fonction': "Maire d'arrondissement",
      'Date de début de la fonction': '2026-04-05',
    })!;
    expect(ligne.mandat).toEqual({ type: 'arrondissement', libelle: "Maire d'arrondissement (Paris, 13e secteur)", depuis: '2026-04-05' });
    expect(ligne.exercice.famille).toBe('arrondissement');
    expect(cleMandat(ligne.exercice)).toBe('arrondissement:maire:75056-PARIS13ESECTEUR');
  });
});

describe('trouverParlementaire', () => {
  const conseiller = (nom: string, prenom: string, naissance: string): LigneRne => ({
    nom,
    prenom,
    sexe: 'F',
    dateNaissance: naissance,
    mandat: { type: 'conseil_municipal', libelle: 'Conseillère municipale de Bordeaux', depuis: '2026-03-15' },
    exercice: { famille: 'commune', role: 'membre', code: '33063', lieu: 'Bordeaux' },
  });
  const fiche = { nom: 'Martin (Gironde)', prenom: 'Alexandra', dateNaissance: new Date('1976-07-28') };
  const index = regrouperPersonnes([conseiller('MARTIN', 'Alexandra', '1976-07-28')]);

  it('passe par le nom que le répertoire donne au parlementaire', () => {
    const connue = [{ nom: 'MARTIN', prenom: 'Alexandra', dateNaissance: '1976-07-28' }];
    expect(trouverParlementaire(fiche, index, connue)).toMatchObject({ confiance: 'B', personne: { nom: 'MARTIN' } });
  });

  it("ne rapproche pas deux noms différents hors des fichiers du Parlement", () => {
    expect(trouverParlementaire(fiche, index, [])).toBeNull();
  });

  it('ne rapproche pas un homonyme né un autre jour', () => {
    const autre = { ...fiche, nom: 'Martin', dateNaissance: new Date('1968-10-25') };
    const connue = [{ nom: 'MARTIN', prenom: 'Alexandra', dateNaissance: '1976-07-28' }];
    expect(trouverParlementaire(autre, index, connue)).toBeNull();
  });

  it('ne tranche pas entre deux parlementaires possibles', () => {
    const deux = [
      { nom: 'MARTIN', prenom: 'Alexandra', dateNaissance: '1976-07-28' },
      { nom: 'MARTIN DUPONT', prenom: 'Alexandra', dateNaissance: '1976-07-28' },
    ];
    expect(trouverParlementaire(fiche, index, deux)).toBeNull();
  });
});
