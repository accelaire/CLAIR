import { asString, type QueryParams } from "@clair/ui";
import { slugsDe } from "../parlementaires-liste/params.ts";
import { COMPARER_MAX } from "../shared/comparaison/comparer.ts";

/** Cartes d'une page : le HTML n'en porte pas des centaines. */
export const PAR_PAGE = 48;

/** État de la liste des ministres, lu dans l'URL. */
export type MinistresFiltres = {
  /** `search` : nom ou prénom. */
  recherche: string;
  /** `portefeuille` : clé du domaine (« justice »). */
  portefeuille: string;
  /** `gouvernement` : slug. */
  gouvernement: string;
  /** `page` : nombre de pages de cartes affichées, à partir de 1. */
  page: number;
  /** `compare` : slugs choisis pour le comparateur. */
  comparer: string[];
};

export const parseMinistresParams = (params: QueryParams): MinistresFiltres => {
  const page = Number.parseInt(asString(params.page), 10);
  return {
    recherche: asString(params.search).trim(),
    portefeuille: asString(params.portefeuille),
    gouvernement: asString(params.gouvernement),
    page: page > 0 ? page : 1,
    comparer: slugsDe(params.compare, COMPARER_MAX),
  };
};

/** Paramètres d'URL de la liste ; les valeurs par défaut sont omises. */
export const ministresParamsOf = (filtres: MinistresFiltres): Record<string, string> => {
  const params: Record<string, string> = {};
  if (filtres.recherche) params.search = filtres.recherche;
  if (filtres.portefeuille) params.portefeuille = filtres.portefeuille;
  if (filtres.gouvernement) params.gouvernement = filtres.gouvernement;
  if (filtres.page > 1) params.page = String(filtres.page);
  if (filtres.comparer.length > 0) params.compare = filtres.comparer.join(",");
  return params;
};
