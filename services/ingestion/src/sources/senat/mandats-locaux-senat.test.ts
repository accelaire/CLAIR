import { describe, expect, it } from 'vitest';
import { ecartAvecSenat, lireMandatsLocauxSenat } from './mandats-locaux-senat';

// Lignes réelles d'ODSEN_MANDAT_LOCAL.csv (23/12/2026).
const ligne = (matricule: string, type: string, fonction: string, organisme: string, enCours: 'Oui' | 'NON') => ({
  Matricule: matricule, 'Type de mandat': type, Fonction: fonction, Organisme: organisme, 'Mandat en cours': enCours,
});
const senat = lireMandatsLocauxSenat([
  ligne('21712R', 'Cantonales', 'Conseiller départemental', 'Gironde', 'Oui'),
  ligne('21712R', 'Municipales', 'Maire', 'Castillon-La-Bataille', 'NON'),
  ligne('21712R', 'Inter-communales', 'Président', 'communauté de communes Castillon-Pujols', 'NON'),
  ligne('21710P', 'Municipales', 'Maire', 'Eysines ', 'Oui'),
  ligne('21710P', 'Métropoles', 'Présidente', 'Bordeaux Métropole', 'NON'),
  ligne('21710P', 'Métropoles', 'Conseillère', 'Bordeaux Métropole', 'Oui'),
  ligne('21642U', 'Municipales', 'Maire', 'Beynat', 'NON'),
  ligne('21642U', 'Régionales', 'Conseiller régional', 'Nouvelle-Aquitaine', 'NON'),
  ligne('21642U', 'Autres fonctions', 'Président', 'Une association', 'Oui'),
]);

describe('lireMandatsLocauxSenat', () => {
  it('écarte les fonctions qui ne sont pas des mandats locaux', () => {
    expect(senat.get('21642U')).toHaveLength(2);
  });
});

describe('ecartAvecSenat', () => {
  const breillat = senat.get('21712R')!;
  const bost = senat.get('21710P')!;
  const coste = senat.get('21642U')!;

  it('voit une mairie quittée que le répertoire donne encore', () => {
    expect(ecartAvecSenat({ famille: 'commune', role: 'maire', lieu: 'Castillon-la-Bataille' }, breillat)).toBe('termine_senat');
  });
  it("voit une présidence d'intercommunalité quittée, écrite autrement", () => {
    expect(ecartAvecSenat({ famille: 'intercommunalite', role: 'president', lieu: 'CC Castillon/Pujols' }, breillat)).toBe('termine_senat');
  });
  it('laisse passer une mairie que le Sénat confirme', () => {
    expect(ecartAvecSenat({ famille: 'commune', role: 'maire', lieu: 'Eysines' }, bost)).toBeNull();
  });
  it('ne confond pas la présidence quittée avec le siège gardé', () => {
    expect(ecartAvecSenat({ famille: 'intercommunalite', role: 'president', lieu: 'Bordeaux Métropole' }, bost)).toBe('termine_senat');
    expect(ecartAvecSenat({ famille: 'intercommunalite', role: 'membre', lieu: 'Bordeaux Métropole' }, bost)).toBeNull();
  });
  it('exige une confirmation pour une fonction exécutive, pas pour un simple siège', () => {
    expect(ecartAvecSenat({ famille: 'departement', role: 'president', lieu: 'Corrèze' }, coste)).toBe('non_confirme_senat');
    expect(ecartAvecSenat({ famille: 'departement', role: 'membre', lieu: 'Corrèze' }, coste)).toBeNull();
  });
  it("ne prend pas la mairie d'une autre commune pour la même", () => {
    expect(ecartAvecSenat({ famille: 'commune', role: 'membre', lieu: 'Tulle' }, coste)).toBeNull();
  });
  it('écarte un siège que le Sénat dit quitté', () => {
    expect(ecartAvecSenat({ famille: 'region', role: 'membre', lieu: 'Nouvelle-Aquitaine' }, coste)).toBe('termine_senat');
  });
  it("retrouve la Métropole de Lyon, collectivité pour l'un et métropole pour l'autre", () => {
    const lyon = lireMandatsLocauxSenat([ligne('X', 'Métropoles', 'Conseiller', 'Métropole de Lyon', 'NON')]).get('X')!;
    expect(ecartAvecSenat({ famille: 'collectivite', role: 'membre', lieu: 'Métropole de Lyon' }, lyon)).toBe('termine_senat');
  });
  it("ne dit rien d'un sénateur que le fichier ne connaît pas encore, sauf pour un exécutif", () => {
    expect(ecartAvecSenat({ famille: 'commune', role: 'membre', lieu: 'Bram' }, [])).toBeNull();
    expect(ecartAvecSenat({ famille: 'commune', role: 'maire', lieu: 'Bram' }, [])).toBe('non_confirme_senat');
  });
});
