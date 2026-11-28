import { describe, expect, it } from 'vitest';
import { uneParPersonne } from './effectifs-groupes';

describe('uneParPersonne', () => {
  const d = (j: string) => new Date(`${j}T00:00:00Z`);
  it('garde la période la plus récente de chaque personne, dans l’ordre reçu', () => {
    const mandats = [
      { personne: { id: 'A' }, dateDebut: d('2024-07-08'), n: 1 },
      { personne: { id: 'B' }, dateDebut: d('2024-07-08'), n: 2 },
      { personne: { id: 'A' }, dateDebut: d('2025-01-24'), n: 3 },
    ];
    expect(uneParPersonne(mandats).map((m) => m.n)).toEqual([2, 3]);
  });
});
