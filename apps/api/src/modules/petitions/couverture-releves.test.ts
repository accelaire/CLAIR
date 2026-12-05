import { describe, expect, it } from 'vitest';
import { couvertureReleves } from './couverture-releves';

const FICHIERS = ['2025-07-30', '2025-08-06', '2026-11-18', '2026-11-23', '2026-11-30'];

describe('couvertureReleves', () => {
  it('donne le premier et le dernier fichier de la chambre', () => {
    const c = couvertureReleves(FICHIERS, '2025-07-10', '2025-07-30');
    expect(c).toMatchObject({ premierFichier: '2025-07-30', dernierFichier: '2026-11-30', sansCompteur: null });
  });

  it('relève les fichiers parus après la mise en ligne sans compteur pour la pétition', () => {
    // Publiée en juin, absente du fichier jusqu'au 18 novembre (n° 5820).
    const fichiers = ['2026-06-08', '2026-06-15', '2026-06-22', '2026-11-18', '2026-11-23'];
    expect(couvertureReleves(fichiers, '2026-06-10', '2026-11-18')?.sansCompteur)
      .toEqual({ du: '2026-06-15', au: '2026-06-22', fichiers: 2 });
  });

  it('ne compte pas le fichier du jour même de la mise en ligne', () => {
    expect(couvertureReleves(FICHIERS, '2026-11-23', '2026-11-30')?.sansCompteur).toBeNull();
  });

  it('compte tous les fichiers suivants quand la pétition n’a aucun relevé', () => {
    expect(couvertureReleves(FICHIERS, '2026-11-20', null)?.sansCompteur)
      .toEqual({ du: '2026-11-23', au: '2026-11-30', fichiers: 2 });
  });

  it('ne dit rien sans fichier', () => {
    expect(couvertureReleves([], '2026-11-20', null)).toBeNull();
  });
});
