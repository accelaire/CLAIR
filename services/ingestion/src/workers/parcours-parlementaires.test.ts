import { describe, expect, it } from 'vitest';
import { ReponseVideMistral } from '../llm/mistral-client';
import { lireFaits } from '../llm/parcours';
import { reponseCoupee } from './parcours-parlementaires';

const erreurDe = (f: () => unknown): unknown => {
  try {
    f();
  } catch (e) {
    return e;
  }
  return null;
};

describe('reponseCoupee', () => {
  it('redemande un JSON arrêté au milieu et une réponse vide au plafond', () => {
    expect(reponseCoupee(erreurDe(() => lireFaits('{"faits":[{"type":"parti","texte":"Mem', '', '')))).toBe(true);
    expect(reponseCoupee(new ReponseVideMistral('length', 10, 12_000))).toBe(true);
  });

  it('ne redemande pas pour une autre erreur', () => {
    expect(reponseCoupee(erreurDe(() => lireFaits('{}', '', '')))).toBe(false);
    expect(reponseCoupee(new ReponseVideMistral('stop', 10, 0))).toBe(false);
    expect(reponseCoupee(new Error('Mistral API 500'))).toBe(false);
  });
});
