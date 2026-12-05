// =============================================================================
// Ce que les relevés de signatures couvrent
// =============================================================================
//
// Un relevé n'est écrit que lorsque le compteur change d'un fichier
// data.gouv.fr au suivant : entre deux relevés, le compteur n'a pas bougé
// dans les fichiers publiés entre-temps. Pour tracer une courbe juste, il faut
// donc aussi savoir quels fichiers existent : le premier (les archives ne
// remontent pas plus loin), le dernier (le compteur y vaut le dernier relevé),
// et ceux où la pétition n'avait pas de compteur alors qu'elle était déjà en
// ligne (le jeu de l'Assemblée n'était pas exhaustif avant le 18 novembre
// 2026 : la n° 5820, publiée en juin, n'y entre qu'à 1 million de signatures).
//
// Les fichiers d'une chambre sont les dates de ses relevés : chaque fichier en
// écrit un pour toute pétition dont le compteur a changé, et le premier fichier
// lu en écrit un pour toutes.
// =============================================================================

/** Dates `YYYY-MM-DD`, comparables comme des chaînes. */
export interface CouvertureReleves {
  /** Plus ancien fichier relevé dans la chambre : rien n'est connu avant. */
  premierFichier: string;
  /** Plus récent fichier lu dans la chambre. */
  dernierFichier: string;
  /**
   * Fichiers publiés après la mise en ligne de la pétition et avant son
   * premier relevé, sans compteur pour elle ; `null` s'il n'y en a aucun.
   */
  sansCompteur: { du: string; au: string; fichiers: number } | null;
}

/**
 * @param fichiers dates des fichiers de la chambre, croissantes
 * @param datePublication mise en ligne de la pétition
 * @param premierReleve date de son premier relevé, `null` si elle n'en a aucun
 */
export function couvertureReleves(
  fichiers: readonly string[],
  datePublication: string,
  premierReleve: string | null,
): CouvertureReleves | null {
  if (fichiers.length === 0) return null;
  // Un fichier du jour même de la mise en ligne a pu être produit avant elle :
  // il ne compte pas comme un manque.
  const manques = fichiers.filter((f) => f > datePublication && (premierReleve === null || f < premierReleve));
  return {
    premierFichier: fichiers[0]!,
    dernierFichier: fichiers[fichiers.length - 1]!,
    sansCompteur: manques.length > 0
      ? { du: manques[0]!, au: manques[manques.length - 1]!, fichiers: manques.length }
      : null,
  };
}
