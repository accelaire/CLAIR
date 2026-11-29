// =============================================================================
// Le lien d'un vote vers son passage dans la séance
// =============================================================================
//
// La page d'un vote ne montre que le débat qui le précède. Le reste de la
// séance (ce qui s'est dit avant, les votes voisins, la suite) est sur la page
// de la séance. Ce lien y mène au bon endroit : la séance se déroule jusqu'au
// rang où le débat du vote commence, et met ce vote en évidence.
//
// Deux paramètres, lus côté client seulement : la page de la séance reste la
// même page mise en cache pour tous, quel que soit le vote d'où l'on arrive.
// =============================================================================

export interface SeanceDuVote {
  uid: string;
  /** Rang de la première prise du débat du vote, `null` s'il n'y en a pas. */
  rang: number | null;
}

/** `/reunions/<uid>?vote=<id>&rang=<n>` */
export function seanceDuVoteHref(seance: SeanceDuVote, scrutinId: string): string {
  const params = new URLSearchParams({ vote: scrutinId });
  if (seance.rang !== null) params.set('rang', String(seance.rang));
  return `/reunions/${encodeURIComponent(seance.uid)}?${params.toString()}`;
}

/**
 * Le lien vers une prise précise du débat de ce vote : la défense d'un
 * amendement, plutôt que le début du débat.
 *
 * POURQUOI. Dans une discussion commune, le débat rattaché à un vote commence
 * par la défense des AUTRES amendements : sur le 8836, l'encart « Défendu en
 * séance » de M. Sansu menait au rang 98, M. Le Coq défendant le 2044, quand
 * M. Sansu parle au rang 126. L'encart dit « voici la défense » : il y mène.
 *
 * Le rang ne vaut que dans sa séance — un débat repris après une levée de
 * séance a son rang dans une autre numérotation. Une prise d'une autre séance,
 * ou sans rang, garde donc le lien vers le début du débat.
 */
export function seanceDeLaPriseHref(
  seance: SeanceDuVote,
  scrutinId: string,
  prise: { seanceId?: string | null; ordre: number | null },
): string {
  const dansCetteSeance = prise.seanceId === seance.uid && prise.ordre !== null;
  return seanceDuVoteHref(dansCetteSeance ? { uid: seance.uid, rang: prise.ordre } : seance, scrutinId);
}

/** Le vote d'où l'on arrive sur la page d'une séance, lu dans l'URL. */
export function voteDOrigine(search: string): { vote: string; rang: number | null } | null {
  const params = new URLSearchParams(search);
  const vote = params.get('vote');
  if (!vote) return null;
  const rang = Number.parseInt(params.get('rang') ?? '', 10);
  return { vote, rang: Number.isFinite(rang) && rang >= 0 ? rang : null };
}
