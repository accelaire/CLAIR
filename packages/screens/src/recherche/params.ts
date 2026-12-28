import type { SearchCategorie, SearchRole } from "@clair/data";
import { asString, buildHref, type QueryParams } from "@clair/ui";

/** Catégories filtrables, dans l'ordre des filtres et des sections de apps/web. */
export const CATEGORIES: readonly SearchCategorie[] = [
  "personnes",
  "gouvernements",
  "groupes",
  "commissions",
  "scrutins",
  "sujets",
  "lobbyistes",
  "dossiers",
  "petitions",
];

export type FiltreRecherche = "all" | SearchCategorie;

/** Longueur minimale d'une recherche (l'API refuse en dessous). */
export const LONGUEUR_MIN = 2;

/** Résultats par page pour une catégorie seule (comme apps/web). */
export const PAR_PAGE = 30;

export const ROLES: readonly SearchRole[] = ["deputes", "senateurs", "gouvernement"];

/**
 * État de la recherche dans l'URL : `?q=…`, `?type=personnes` (tout par défaut) et, pour les
 * personnes, `?role=deputes`. Les adresses d'avant (`type=deputes`, `type=senateurs`) restent lues.
 */
export type RechercheParams = { q: string; type: FiltreRecherche; role: SearchRole | null };

const estCategorie = (valeur: string): valeur is SearchCategorie =>
  CATEGORIES.some((categorie) => categorie === valeur);

const estRole = (valeur: string): valeur is SearchRole => ROLES.some((role) => role === valeur);

export const parseRechercheParams = (params: QueryParams = {}): RechercheParams => {
  const q = asString(params.q).trim();
  const type = asString(params.type);
  if (type === "deputes" || type === "senateurs") return { q, type: "personnes", role: type };
  const role = asString(params.role);
  return {
    q,
    type: estCategorie(type) ? type : "all",
    role: type === "personnes" && estRole(role) ? role : null,
  };
};

/** Paramètres d'URL de la recherche ; les valeurs par défaut sont omises. */
export const rechercheParamsOf = ({ q, type, role }: RechercheParams) => ({
  q: q.trim() || undefined,
  type: type === "all" ? undefined : type,
  role: (type === "personnes" && role) || undefined,
});

/** Adresse de la page de recherche pour un terme (formulaire de l'accueil). */
export const rechercheHref = (q: string) => buildHref("/recherche", { q: q.trim() });

/** La recherche est-elle assez longue pour interroger l'API ? */
export const rechercheValide = ({ q }: Pick<RechercheParams, "q">) => q.length >= LONGUEUR_MIN;

/** Requête `/search` : toutes les catégories (aperçu de chacune), ou une seule, paginée. */
export const searchQueryOf = (
  { q, type, role }: RechercheParams,
  page = 1,
): Record<string, string | number> =>
  type === "all"
    ? { q, type }
    : {
        q,
        type,
        limit: PAR_PAGE,
        page,
        ...(type === "personnes" && role ? { role } : {}),
      };
