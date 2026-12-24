import { describe, expect, it } from 'vitest';
import { mouvementsDuRegistre, refusDuRegistre } from './registre';

const org = (id: string, identifiantNational: string | null, sortiDuRegistreLe: Date | null = null) => ({ id, identifiantNational, sortiDuRegistreLe });
const jour = new Date('2026-12-24');

describe('mouvementsDuRegistre', () => {
  it('constate les absences et les retours, une seule fois', () => {
    const m = mouvementsDuRegistre(
      [org('a', '1'), org('b', '2'), org('c', '3', jour), org('d', '4', jour), org('e', null)],
      new Set(['1', '3']),
    );
    expect(m).toEqual({ sorties: ['b'], retours: ['c'], inscrites: 3 });
  });
});

describe('refusDuRegistre', () => {
  const normal = { inscrites: 4147, sorties: 168, activitesEnBase: 102834, activitesDuFichier: 113437, activitesIllisibles: 0 };
  it('accepte le registre du 24/12/2026 (168 absentes sur 4 147)', () => {
    expect(refusDuRegistre(normal)).toBeNull();
  });
  it('refuse un fichier amputé, en organisations, en activités ou illisible', () => {
    expect(refusDuRegistre({ ...normal, sorties: 208 })).toMatch(/208 organisations/);
    expect(refusDuRegistre({ ...normal, activitesDuFichier: 90_000 })).toMatch(/90000 activités/);
    expect(refusDuRegistre({ ...normal, activitesIllisibles: 113_437 })).toMatch(/illisibles/);
  });
  it('accepte une base vide', () => {
    expect(refusDuRegistre({ ...normal, inscrites: 0, sorties: 0, activitesEnBase: 0 })).toBeNull();
  });
});
