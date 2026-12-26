import type { Chambre, PetitionResume, TypeEtapePetition } from "@clair/data";
import { asString, type QueryParams } from "@clair/ui";
import { LIBELLE_ETAPE } from "../shared/petitions/petitions.ts";
import { TRIS_PETITIONS, type TriPetitions } from "../shared/petitions/tri.ts";

type Collecte = PetitionResume["collecte"];
export type EtapeFiltree = TypeEtapePetition | "aucune";

export const ETAPES_FILTRABLES = Object.keys(LIBELLE_ETAPE).filter(
  (etape): etape is TypeEtapePetition => etape in LIBELLE_ETAPE,
);

/** État de la liste des pétitions dans l'URL (mêmes clés que apps/web et que l'API). */
export type PetitionsListeParams = {
  search: string;
  chambre: Chambre | "";
  /** Slug de la commission. */
  commission: string;
  collecte: Collecte | "";
  etape: EtapeFiltree | "";
  suivies: boolean;
  sort: TriPetitions | "";
  page: number;
};

/** Lit l'URL ; une valeur inconnue est ignorée. */
export const parsePetitionsListeParams = (params: QueryParams = {}): PetitionsListeParams => {
  const chambre = asString(params.chambre);
  const collecte = asString(params.collecte);
  const etape = asString(params.etape);
  const sort = asString(params.sort);
  const page = Number.parseInt(asString(params.page), 10);
  return {
    search: asString(params.search).trim(),
    chambre: chambre === "assemblee" || chambre === "senat" ? chambre : "",
    commission: asString(params.commission),
    collecte: collecte === "ouverte" || collecte === "close" ? collecte : "",
    etape:
      etape === "aucune" ? etape : (ETAPES_FILTRABLES.find((valeur) => valeur === etape) ?? ""),
    suivies: asString(params.suivies) === "true",
    sort: TRIS_PETITIONS.find((tri) => tri === sort) ?? "",
    page: Number.isNaN(page) ? 1 : Math.max(1, page),
  };
};

/** Paramètres d'URL ; les valeurs par défaut sont omises. */
export const petitionsListeParamsOf = (params: PetitionsListeParams) => ({
  ...params,
  suivies: params.suivies ? "true" : null,
  page: params.page > 1 ? params.page : null,
});

/** Requête `/petitions` (20 pétitions par page, comme apps/web). */
export const petitionsQueryOf = (params: PetitionsListeParams) => ({
  ...petitionsListeParamsOf(params),
  page: params.page,
  limit: 20,
});

/** Filtres ou recherche en cours (hors tri et pagination). */
export const aDesFiltresPetitions = (params: PetitionsListeParams) =>
  Boolean(
    params.search ||
      params.chambre ||
      params.commission ||
      params.collecte ||
      params.etape ||
      params.suivies,
  );
