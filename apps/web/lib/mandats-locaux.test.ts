import { describe, expect, it } from 'vitest';
import { enumererFonctions, fonctionAvecMandatLocal, fonctionEtLieu, fonctionsLocalesEnVue, sourceMandatsLocaux, type MandatLocal } from './mandats-locaux';
import { titresDeLaFiche } from './titres-fiche';

const mandat = (famille: string, role: string, libelle: string, sourceDate = '2026-11-20'): MandatLocal => ({
  id: libelle, famille, role, libelle, lieu: null, codeInsee: null, debutMandat: '2026-03-27', sourceDate,
});
const nice = mandat('commune', 'maire', 'Maire de Nice');
const metropole = mandat('intercommunalite', 'president', "Président du conseil communautaire (Métropole Nice Côte d'Azur)");
const conseiller = mandat('departement', 'membre', 'Conseiller départemental (Alpes-Maritimes)');

describe('fonctionsLocalesEnVue', () => {
  it("garde la mairie et les présidences de département ou de région, pas les sièges ni l'intercommunalité", () => {
    const region = mandat('region', 'president', 'Présidente du conseil régional (Île-de-France)');
    expect(fonctionsLocalesEnVue([nice, region, metropole, conseiller])).toEqual([nice, region]);
  });

  it("ne prend pas un maire d'arrondissement pour le maire de la ville", () => {
    expect(fonctionsLocalesEnVue([mandat('arrondissement', 'maire', "Maire d'arrondissement (Paris, 15e secteur)")])).toEqual([]);
  });

  it('supporte une réponse sans mandats locaux (API plus ancienne)', () => {
    expect(fonctionsLocalesEnVue(undefined)).toEqual([]);
  });
});

describe('fonctionAvecMandatLocal', () => {
  it('dit les deux mandats en exercice, la fonction actuelle d’abord ensuite', () => {
    expect(fonctionAvecMandatLocal({ libelle: 'député', enCours: true }, [nice])).toBe('député et maire de Nice');
    expect(fonctionAvecMandatLocal({ libelle: 'ancien député', enCours: false }, [nice])).toBe('maire de Nice, ancien député');
  });

  it('ne change rien pour un simple conseiller', () => {
    expect(fonctionAvecMandatLocal({ libelle: 'sénatrice', enCours: true }, [conseiller])).toBe('sénatrice');
  });
});

describe('enumererFonctions', () => {
  it('énumère avec une seule majuscule', () => {
    expect(enumererFonctions(['Maire de Nice'])).toBe('Maire de Nice');
    expect(enumererFonctions(['député', 'Maire de Nice', 'Président du conseil départemental (Alpes-Maritimes)'])).toBe(
      'Député, maire de Nice et président du conseil départemental (Alpes-Maritimes)',
    );
  });
});

describe('titresDeLaFiche', () => {
  it('écrit le siège et la mairie sur une seule ligne quand ils se cumulent, sans date', () => {
    const titres = titresDeLaFiche(null, [{ libelle: 'Président du groupe UDR', depuis: '2024-09-01' }], { libelle: 'député', enCours: true }, [nice]);
    expect(titres).toEqual([{ titre: 'Député et maire de Nice' }, { titre: 'Président du groupe UDR', depuis: '2024-09-01' }]);
  });

  it("ne parle pas de cumul pour un ancien, dont la mention dit déjà qu'il est ancien député", () => {
    const titres = titresDeLaFiche(null, [], { libelle: 'ancien député', enCours: false }, [nice]);
    expect(titres).toEqual([{ titre: 'Maire de Nice' }]);
  });

  it('ne change pas la fiche de qui n’a aucune fonction locale en vue', () => {
    expect(titresDeLaFiche(null, [], { libelle: 'député', enCours: true }, [conseiller])).toEqual([]);
  });
});

describe('affichage', () => {
  it('sépare la fonction du lieu, parenthèses imbriquées comprises', () => {
    expect(fonctionEtLieu('Conseiller communautaire (CC de la Vallée du Garon (Ccvg))')).toEqual({
      fonction: 'Conseiller communautaire', lieu: 'CC de la Vallée du Garon (Ccvg)',
    });
    expect(fonctionEtLieu('Maire de Nice')).toEqual({ fonction: 'Maire de Nice', lieu: null });
  });

  it('date la source du plus ancien fichier lu', () => {
    const source = { nom: 'RNE', url: 'https://exemple.fr', licence: 'LO' };
    const [s] = sourceMandatsLocaux({ source, mandats: [mandat('francais_etranger', 'membre', 'x', '2026-12-16'), nice] });
    expect(s!.libelle).toBe('Répertoire national des élus au 20 novembre 2026');
    expect(sourceMandatsLocaux({ source, mandats: [] })).toEqual([]);
  });
});
