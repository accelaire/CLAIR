// =============================================================================
// Trouver un votant dans le détail d'un scrutin
// =============================================================================
//
// POURQUOI. Le détail d'un vote range ses 344 sénateurs ou 577 députés par
// position, chacune dans son onglet. Pour savoir comment a voté un élu précis,
// il fallait deviner l'onglet puis faire défiler une liste alphabétique : le
// retour d'un lecteur, sur une séance du Sénat, demandait justement de
// « retrouver plus clairement et rapidement les sénateurs qui ont voté ».
//
// La recherche porte donc sur toutes les positions à la fois, et chaque
// résultat dit la sienne.

import { normaliserRecherche } from './agenda-filtres';

export const POSITIONS_DE_VOTE = ['pour', 'contre', 'abstention', 'absent'] as const;
export type PositionDeVote = (typeof POSITIONS_DE_VOTE)[number];

/** Ce que la recherche lit d'un vote : le nom de l'élu et son groupe. */
export interface VotantCherchable {
  parlementaire: {
    nom: string;
    prenom: string;
    groupe: { nom: string } | null;
  };
}

export type VotesParPosition<V> = Record<PositionDeVote, V[]>;

/** Vrai quand le terme cherché contient au moins une lettre ou un chiffre. */
export function rechercheActive(recherche: string): boolean {
  return normaliserRecherche(recherche) !== '';
}

/**
 * Les votants dont le prénom et le nom contiennent tous les mots cherchés,
 * toutes positions confondues, dans l'ordre alphabétique du nom. Sans accents
 * ni casse : « bocquet » trouve Éric Bocquet. Le filtre de groupe, quand il y
 * en a un, s'applique aussi.
 */
export function chercherVotants<V extends VotantCherchable>(
  votes: VotesParPosition<V>,
  recherche: string,
  groupe: string | null,
): V[] {
  const mots = normaliserRecherche(recherche).split(' ').filter(Boolean);
  if (mots.length === 0) return [];
  const trouves = POSITIONS_DE_VOTE.flatMap((position) => votes[position] ?? []).filter((vote) => {
    if (groupe && vote.parlementaire.groupe?.nom !== groupe) return false;
    const nom = ` ${normaliserRecherche(`${vote.parlementaire.prenom} ${vote.parlementaire.nom}`)} `;
    return mots.every((mot) => nom.includes(mot));
  });
  return trouves.sort(
    (a, b) =>
      a.parlementaire.nom.localeCompare(b.parlementaire.nom, 'fr', { sensitivity: 'base' }) ||
      a.parlementaire.prenom.localeCompare(b.parlementaire.prenom, 'fr', { sensitivity: 'base' }),
  );
}

/**
 * La position dont on montre la liste. Celle que le lecteur a choisie, tant
 * qu'elle compte des votes ; sinon la première qui en a. Filtrer sur un groupe
 * qui n'a voté que contre, l'onglet « Pour » ouvert, masquait l'onglet sans en
 * ouvrir un autre : la liste disait « aucun vote » à côté de 123 voix contre.
 */
export function positionAffichee(
  choisie: PositionDeVote,
  comptes: Record<PositionDeVote, number>,
): PositionDeVote | null {
  if (comptes[choisie] > 0) return choisie;
  return POSITIONS_DE_VOTE.find((position) => comptes[position] > 0) ?? null;
}
