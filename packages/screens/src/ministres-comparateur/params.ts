import type { QueryParams } from "@clair/ui";
import { COMPARER_MIN, slugsDemandes } from "../shared/comparaison/comparer.ts";

/** Les ministres comparés, dans l'ordre de l'URL (`?slugs=a,b`) ; partagé par la route et l'écran. */
export const ministresCompares = (params: QueryParams, connus: readonly string[]): string[] =>
  slugsDemandes(params.slugs, new Set(connus));

/** La liste des ministres en mode comparaison, ces slugs cochés. */
export const listeEnComparaison = (choisis: readonly string[]): string =>
  `/gouvernements/membres?compare=${choisis.join(",") || "true"}`;

/** Comparaison sans un ministre ; sous deux, la liste en mode comparaison. */
export const sansMinistre = (choisis: readonly string[], slug: string): string => {
  const reste = choisis.filter((choisi) => choisi !== slug);
  return reste.length >= COMPARER_MIN
    ? `/gouvernements/membres/comparer?slugs=${reste.join(",")}`
    : listeEnComparaison(reste);
};
