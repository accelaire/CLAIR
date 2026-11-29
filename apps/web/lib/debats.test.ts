import { describe, expect, it } from 'vitest';
import { heureDeSeance, jourDeSeance, libelleDeSeance, placerLesVotes } from './debats';

describe('jourDeSeance / heureDeSeance', () => {
  it("sépare le jour et l'heure, l'heure en espaces insécables", () => {
    expect(jourDeSeance('2026-07-20T21:30:00Z')).toBe('lundi 20 juillet 2026');
    expect(heureDeSeance('2026-07-20T21:30:00Z')).toBe('21 h 30');
    expect(heureDeSeance('2026-07-20T15:00:00Z')).toBe('15 heures');
    expect(heureDeSeance('2026-07-20T01:00:00Z')).toBe('1 heure');
  });

  it("minuit pile : heure inconnue, le libellé n'a que le jour", () => {
    expect(heureDeSeance('2026-07-20T00:00:00Z')).toBe('');
    expect(libelleDeSeance('2026-07-20T00:00:00Z')).toBe('lundi 20 juillet 2026');
    expect(libelleDeSeance('2026-07-20T21:30:00Z')).toBe('lundi 20 juillet 2026, 21 h 30');
  });

  it('date invalide : vide', () => {
    expect(jourDeSeance('pas une date')).toBe('');
    expect(heureDeSeance('pas une date')).toBe('');
  });
});

describe('placerLesVotes', () => {
  // Une prise : rang, nature, texte, votes portés.
  const fond = (id: string, scrutinIds: string[] = []) =>
    ({ id, type: 'intervention', contenu: '…', estPresidence: false, scrutinIds });
  const presidence = (id: string, contenu: string, scrutinIds: string[] = []) =>
    ({ id, type: 'intervention', contenu, estPresidence: true, scrutinIds });
  const interruption = (id: string) =>
    ({ id, type: 'interruption', contenu: 'Oh !', estPresidence: false, scrutinIds: [] });
  const votes = new Map([
    ['s1', { id: 's1', numero: 8833 }],
    ['s2', { id: 's2', numero: 8834 }],
  ]);
  const ids = (m: Map<string, { id: string }[]>) =>
    Object.fromEntries([...m].map(([k, v]) => [k, v.map((s) => s.id)]));

  it("pose le vote après l'annonce de son résultat, pas après le dernier orateur", () => {
    const prises = [
      fond('a', ['s1']),
      fond('b', ['s1']),
      presidence('c', 'Je mets aux voix l’amendement no 113.'),
      interruption('d'),
      presidence('e', 'Voici le résultat du scrutin : Nombre de votants 70'),
      presidence('f', 'La parole est à M. Martineau.'),
    ];
    expect(ids(placerLesVotes(prises, votes))).toEqual({ e: ['s1'] });
  });

  it("reste après la dernière prise quand l'annonce n'est pas (encore) chargée", () => {
    const prises = [fond('a', ['s1']), presidence('c', 'Je mets aux voix l’amendement no 113.')];
    expect(ids(placerLesVotes(prises, votes))).toEqual({ a: ['s1'] });
  });

  it('ne franchit jamais une prise de fond ni une prise qui porte un autre vote', () => {
    const parFond = [fond('a', ['s1']), fond('b'), presidence('c', 'Voici le résultat du scrutin')];
    expect(ids(placerLesVotes(parFond, votes))).toEqual({ a: ['s1'] });

    const parAutreVote = [
      fond('a', ['s1']),
      presidence('b', 'Je mets aux voix', ['s2']),
      presidence('c', 'Voici le résultat du scrutin'),
    ];
    expect(ids(placerLesVotes(parAutreVote, votes))).toEqual({ a: ['s1'], c: ['s2'] });
  });

  it('répartit les votes d’une discussion commune sur leurs annonces, dans l’ordre des numéros', () => {
    const prises = [
      fond('a', ['s2', 's1']),
      presidence('b', 'Voici le résultat du scrutin : … 8833'),
      presidence('c', 'Voici le résultat du scrutin : … 8834'),
    ];
    expect(ids(placerLesVotes(prises, votes))).toEqual({ b: ['s1'], c: ['s2'] });
  });

  it('reconnaît la formule du Sénat et ignore les votes inconnus', () => {
    const prises = [
      fond('a', ['s1', 'inconnu']),
      presidence(
        'b',
        'Voici, compte tenu de l’ensemble des délégations de vote accordées par les sénateurs, le résultat du scrutin n° 23',
      ),
    ];
    expect(ids(placerLesVotes(prises, votes))).toEqual({ b: ['s1'] });
  });
});
