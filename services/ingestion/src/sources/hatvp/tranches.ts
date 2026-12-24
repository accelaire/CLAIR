/**
 * Tranches de dépenses du répertoire HATVP. La HATVP ne publie jamais un
 * montant, seulement l'une des tranches d'une grille fixe. Les 28 libellés
 * relevés le 24/12/2026 en font tous partie.
 */
export interface Tranche {
  /** Borne basse incluse. 0 pour « < 10 000 euros » : une tranche, pas une absence. */
  min: number;
  /** Borne haute exclue ; `null` pour la dernière tranche. */
  max: number | null;
}

const BORNES = [
  10_000, 25_000, 50_000, 75_000,
  ...Array.from({ length: 9 }, (_, i) => (i + 1) * 100_000),
  ...Array.from({ length: 37 }, (_, i) => 1_000_000 + i * 250_000),
];

const nombre = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');

/** Libellé exact du répertoire → bornes. */
export const TRANCHES_HATVP: ReadonlyMap<string, Tranche> = new Map(
  [0, ...BORNES].map((min, i): [string, Tranche] => {
    const max = BORNES[i] ?? null;
    if (min === 0) return [`< ${nombre(BORNES[0]!)} euros`, { min, max }];
    return [`> = ${nombre(min)} euros${max === null ? '' : ` et < ${nombre(max)} euros`}`, { min, max }];
  }),
);

/** `null` pour un libellé hors de la grille : à refuser, jamais à interpréter. */
export function trancheDuLibelle(libelle: string): Tranche | null {
  return TRANCHES_HATVP.get(libelle) ?? null;
}
