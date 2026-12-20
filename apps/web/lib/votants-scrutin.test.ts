import { describe, expect, it } from 'vitest';
import {
  chercherVotants,
  positionAffichee,
  rechercheActive,
  type VotantCherchable,
  type VotesParPosition,
} from './votants-scrutin';

const votant = (prenom: string, nom: string, groupe: string | null): VotantCherchable => ({
  parlementaire: { prenom, nom, groupe: groupe ? { nom: groupe } : null },
});

const votes = (v: Partial<VotesParPosition<VotantCherchable>>): VotesParPosition<VotantCherchable> => ({
  pour: [],
  contre: [],
  abstention: [],
  absent: [],
  ...v,
});

describe('rechercheActive', () => {
  it('est fausse pour une chaîne vide ou sans lettre ni chiffre', () => {
    expect(rechercheActive('')).toBe(false);
    expect(rechercheActive('  ,; ')).toBe(false);
  });

  it('est vraie dès qu’au moins une lettre ou un chiffre est saisi', () => {
    expect(rechercheActive('a')).toBe(true);
  });
});

describe('chercherVotants', () => {
  it('trouve sans accent ni casse et dans n’importe quel ordre', () => {
    const eric = votant('Éric', 'Bocquet', 'CRCE');
    const liste = votes({ pour: [eric] });

    expect(chercherVotants(liste, 'eric bocquet', null)).toEqual([eric]);
    expect(chercherVotants(liste, 'BOCQUET', null)).toEqual([eric]);
    expect(chercherVotants(liste, 'bocquet eric', null)).toEqual([eric]);
  });

  it('exige tous les mots et renvoie un tableau vide si la recherche est vide', () => {
    const eric = votant('Éric', 'Bocquet', 'CRCE');
    const liste = votes({ pour: [eric] });

    expect(chercherVotants(liste, 'bocquet alain', null)).toEqual([]);
    expect(chercherVotants(liste, '', null)).toEqual([]);
    expect(chercherVotants(liste, '  ,; ', null)).toEqual([]);
  });

  it('cherche dans les quatre positions de vote', () => {
    const pour = votant('Alice', 'Martin', 'SOC');
    const contre = votant('Bruno', 'Martin', 'LR');
    const abstention = votant('Claire', 'Martin', 'UCI');
    const absent = votant('David', 'Martin', null);
    const liste = votes({
      pour: [pour],
      contre: [contre],
      abstention: [abstention],
      absent: [absent],
    });

    expect(chercherVotants(liste, 'martin', null)).toEqual([pour, contre, abstention, absent]);
  });

  it('trie par nom puis prénom en ordre français sans tenir compte des accents', () => {
    const fabreGilles = votant('Gilles', 'Fabre', 'LR');
    const elieZoe = votant('Zoé', 'Élie', 'LR');
    const fabreEmile = votant('Émile', 'Fabre', 'LR');
    const eliePaul = votant('Paul', 'Élie', 'LR');
    const liste = votes({
      pour: [fabreGilles, elieZoe],
      contre: [fabreEmile, eliePaul],
    });

    expect(chercherVotants(liste, 'e', null)).toEqual([eliePaul, elieZoe, fabreEmile, fabreGilles]);
  });

  it('applique le filtre de groupe et exclut les votants sans groupe', () => {
    const dansLeGroupe = votant('Alice', 'Martin', 'UCI');
    const autreGroupe = votant('Bruno', 'Martin', 'LR');
    const sansGroupe = votant('Claire', 'Martin', null);
    const liste = votes({ pour: [dansLeGroupe, autreGroupe, sansGroupe] });

    expect(chercherVotants(liste, 'martin', 'UCI')).toEqual([dansLeGroupe]);
  });

  it('ne cherche pas dans le nom du groupe', () => {
    const elu = votant('Éric', 'Bocquet', 'UCI');
    const liste = votes({ pour: [elu] });

    expect(chercherVotants(liste, 'UCI', null)).toEqual([]);
  });

  it('ne mute pas les tableaux d’entrée', () => {
    const fabre = votant('Gilles', 'Fabre', 'LR');
    const elie = votant('Paul', 'Élie', 'LR');
    const bocquet = votant('Éric', 'Bocquet', 'CRCE');
    const pour = [fabre, elie];
    const contre = [bocquet];
    const liste = votes({ pour, contre });

    chercherVotants(liste, 'e', null);

    expect(pour).toEqual([fabre, elie]);
    expect(contre).toEqual([bocquet]);
  });
});

describe('positionAffichee', () => {
  it('renvoie la position choisie tant que son compte est positif', () => {
    expect(positionAffichee('contre', { pour: 10, contre: 3, abstention: 1, absent: 2 })).toBe('contre');
    expect(positionAffichee('absent', { pour: 10, contre: 0, abstention: 0, absent: 1 })).toBe('absent');
  });

  it('se rabat sur la première position non vide dans l’ordre pour, contre, abstention, absent', () => {
    expect(positionAffichee('contre', { pour: 4, contre: 0, abstention: 2, absent: 1 })).toBe('pour');
    expect(positionAffichee('pour', { pour: 0, contre: 4, abstention: 2, absent: 1 })).toBe('contre');
    expect(positionAffichee('pour', { pour: 0, contre: 0, abstention: 2, absent: 1 })).toBe('abstention');
    expect(positionAffichee('pour', { pour: 0, contre: 0, abstention: 0, absent: 1 })).toBe('absent');
  });

  it('renvoie null quand toutes les positions sont à zéro', () => {
    expect(positionAffichee('pour', { pour: 0, contre: 0, abstention: 0, absent: 0 })).toBeNull();
  });
});
