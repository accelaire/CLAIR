import type { QueryParams } from "@clair/ui";
import { COMPARER_MIN, slugsDemandes } from "../shared/comparaison/comparer.ts";

/**
 * Les gouvernements comparés, du plus ancien au plus récent. Sans choix valable dans l'URL
 * (`?slugs=a,b`) : celui en fonction et son prédécesseur ; avec un seul, son voisin. `liste` : les
 * gouvernements connus, du plus récent au plus ancien. Partagé par la route et l'écran.
 */
export const gouvernementsCompares = (
  params: QueryParams,
  liste: ReadonlyArray<{ slug: string }>,
): string[] => {
  const slugs = liste.map(({ slug }) => slug);
  const choisis = slugsDemandes(params.slugs, new Set(slugs));
  const [seul] = choisis;
  if (!seul) choisis.push(...slugs.slice(0, COMPARER_MIN));
  else if (choisis.length === 1) {
    const rang = slugs.indexOf(seul);
    const voisin = slugs[rang + 1] ?? slugs[rang - 1];
    if (voisin) choisis.push(voisin);
  }
  return choisis.sort((a, b) => slugs.indexOf(b) - slugs.indexOf(a));
};

/** Comparaison sans un gouvernement ; sous deux, la liste en mode comparaison. */
export const sansGouvernement = (choisis: readonly string[], slug: string): string => {
  const reste = choisis.filter((choisi) => choisi !== slug);
  return reste.length >= COMPARER_MIN
    ? `/gouvernements/comparer?slugs=${reste.join(",")}`
    : `/gouvernements?compare=${reste.join(",")}`;
};
