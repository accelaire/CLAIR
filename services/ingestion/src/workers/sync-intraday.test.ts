import { describe, it, expect } from 'vitest';
import { etapeIntraday } from './sync.js';

describe('etapeIntraday', () => {
  it("rend le résultat d'une étape réussie", async () => {
    expect(await etapeIntraday('essai', async () => 3)).toBe(3);
  });

  it('rend null sur un échec, sans le propager : la suite du passage tourne', async () => {
    const r = await etapeIntraday("vidéos de l'Assemblée", async () => {
      throw new Error('Request timeout');
    });
    expect(r).toBeNull();
  });
});
