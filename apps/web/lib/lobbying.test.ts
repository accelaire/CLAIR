import { describe, expect, it } from 'vitest';
import { exerciceEnLettres, publicationEnLettres, trancheEnLettres } from './lobbying';

const lisible = (s: string | null) => s?.replace(/[\u00a0\u202f]/g, ' ');

describe('trancheEnLettres', () => {
  it('écrit la tranche, jamais un montant exact', () => {
    expect(lisible(trancheEnLettres('≥ 50 000 € et < 75 000 €'))).toBe('entre 50 000 € et 75 000 €');
    expect(lisible(trancheEnLettres('< 10 000 €'))).toBe('moins de 10 000 €');
    expect(trancheEnLettres('≥ 10 000 000 €')).toBe('10 millions d’euros ou plus');
  });
  it('lit aussi la graphie du JSON de la HATVP', () => {
    expect(lisible(trancheEnLettres('> = 50 000 euros et < 75 000 euros'))).toBe('entre 50 000 € et 75 000 €');
  });
  it('rend tel quel un libellé inconnu, et rien sans libellé', () => {
    expect(trancheEnLettres('Montant réservé')).toBe('Montant réservé');
    expect(trancheEnLettres(null)).toBeNull();
  });
});

describe('exercice et publication', () => {
  it('nomme l’année d’un exercice civil et la période des autres', () => {
    expect(exerciceEnLettres('2025-01-01T00:00:00.000Z', '2025-12-31T00:00:00.000Z')).toBe('exercice 2025');
    expect(exerciceEnLettres('2025-04-01', '2026-03-31')).toBe('exercice du 1er avril 2025 au 31 mars 2026');
    expect(exerciceEnLettres(null, null)).toBeNull();
  });
  it('dit « Publiée le », avec l’exercice', () => {
    expect(publicationEnLettres('2026-03-28T00:00:00.000Z', '2025-01-01', '2025-12-31')).toBe('Publiée le 28 mars 2026, pour l’exercice 2025');
  });
});
