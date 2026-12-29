// =============================================================================
// Organes de l'Assemblée qui ne sont pas des commissions de notre base
// =============================================================================
//
// L'AMO10 donne les mandats d'organe d'un député. La plupart se rattachent à une
// ligne de `commissions`, qui les nomme ; les autres gardent le libellé d'ici.
// =============================================================================

/** Organisme extra-parlementaire, et mission confiée par un ministre (« en mission »). */
export const ORGANES_SANS_COMMISSION: readonly string[] = ['ORGEXTPARL', 'MINISTERE'];

/** Le libellé d'un organe sans commission rattachée ; `null` si la commission le nomme. */
export function libelleOrganeSansCommission(typeOrgane: string): string | null {
  const LIBELLES: Record<string, string> = {
    ORGEXTPARL: 'Organisme extra-parlementaire',
    MINISTERE: 'Ministère',
    CMP: 'Commission mixte paritaire',
  };
  return LIBELLES[typeOrgane] ?? null;
}

/**
 * Fonction gouvernementale ou présidentielle : servie par `postes_ministeriels`
 * et `presidences` (worker gouvernements), jamais par `mandats`. Les mandats
 * GOUVERNEMENT et PRESREP de la source sont faux (appartenances jamais closes
 * dans Bayrou, présidence de Hollande ouverte sur l'organe de Sarkozy) et
 * s'affichaient « en cours » sur les fiches. Les missions confiées à un
 * parlementaire (MINISTERE « en mission ») restent des mandats.
 */
export function estFonctionGouvernementale(m: { typeOrgane: string; qualite: string | null }): boolean {
  return m.typeOrgane === 'GOUVERNEMENT' || m.typeOrgane === 'PRESREP' || (m.typeOrgane === 'MINISTERE' && m.qualite !== 'en mission');
}
