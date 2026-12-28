import { asString, type QueryParams } from "@clair/ui";

/**
 * Onglets de la page d'un ministre, dans l'ordre d'une fiche d'élu. Les valeurs reprennent les
 * ancres d'apps/web (`#questions-recues`, `#declarations`…) : les anciens liens restent lisibles.
 */
export const ONGLETS_MINISTRE = [
  "questions-recues",
  "auditions",
  "application",
  "declarations",
] as const;
export type OngletMinistre = (typeof ONGLETS_MINISTRE)[number];

/** État de la page dans l'URL : l'onglet ouvert (`?onglet=`), `null` pour le premier. */
export type MinistreFicheParams = { onglet: OngletMinistre | null };

export const parseMinistreFicheParams = (params: QueryParams = {}): MinistreFicheParams => {
  const onglet = asString(params.onglet);
  return { onglet: ONGLETS_MINISTRE.find((valeur) => valeur === onglet) ?? null };
};
