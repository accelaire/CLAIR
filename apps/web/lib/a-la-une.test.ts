import { describe, expect, it } from 'vitest';
import { heureEnLettres, jourEnLettres, objetDuVote, resultatDuVote, surQuoi, uneNonVide, type DernierVoteALaUne } from './a-la-une';

const vote = (v: Partial<DernierVoteALaUne>): DernierVoteALaUne => ({
  numero: 1, chambre: 'assemblee', session: '17', date: '2026-12-14T00:00:00Z', titre: 't', sort: 'adopte',
  pour: 0, contre: 0, abstention: 0, censure: false, ...v,
});

describe('resultatDuVote', () => {
  it('écrit le résultat en toutes lettres', () => {
    expect(resultatDuVote(vote({ pour: 289, contre: 270, abstention: 1 }))).toBe('adopté par 289 voix pour, 270 contre, 1 abstention');
    expect(resultatDuVote(vote({ sort: 'rejete', pour: 1, contre: 115, abstention: 22 }))).toBe('rejeté par 1 voix pour, 115 contre, 22 abstentions');
    expect(resultatDuVote(vote({ pour: 1200, contre: 3 }))).toMatch(/^adopté par 1\s200 voix pour, 3 contre$/);
  });

  it('une motion de censure se compte en voix pour', () => {
    const v = vote({ censure: true, sort: 'rejete', pour: 251 });
    expect([objetDuVote(v), resultatDuVote(v)]).toEqual(['Motion de censure', 'rejetée, 251 voix pour']);
  });
});

describe('surQuoi', () => {
  it('fait une phrase de l’intitulé du scrutin, AN comme Sénat', () => {
    expect(surQuoi('la deuxième partie du projet de loi de financement de la sécurité sociale pour 2027')).toBe(
      'Sur la deuxième partie du projet de loi de financement de la sécurité sociale pour 2027',
    );
    expect(surQuoi("sur l'ensemble du projet de loi de finances")).toBe("Sur l'ensemble du projet de loi de finances");
  });
});

describe('dates à Paris', () => {
  it('écrit le jour en lettres, « 1er » compris, et l’heure de Paris', () => {
    expect(jourEnLettres('2026-12-01T10:00:00Z', '2026-12-14T10:00:00Z')).toBe('1er décembre');
    expect(jourEnLettres('2026-12-14T23:30:00Z', '2026-12-14T10:00:00Z')).toBe('15 décembre');
    expect(jourEnLettres('2025-12-14T10:00:00Z', '2026-12-14T10:00:00Z')).toBe('14 décembre 2025');
    expect(heureEnLettres('2026-12-14T10:05:00Z')).toBe('11 h 05');
  });
});

describe('uneNonVide', () => {
  it('rien à la une : l’accueil garde les dossiers récents', () => {
    expect(uneNonVide(null)).toBe(false);
    expect(uneNonVide({ misAJour: null, presseDisponible: true, aChaud: [], deFond: null })).toBe(false);
  });
});
