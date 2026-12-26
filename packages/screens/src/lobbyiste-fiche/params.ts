import { asString, type QueryParams } from "@clair/ui";
import { parsePage } from "../lobbying-liste/params.ts";

/** Onglets de la fiche : les ancres de apps/web (`#clients`), portées ici par `?onglet=`. */
export const ONGLETS_LOBBYISTE = [
  "activites",
  "citants",
  "mot-pour-mot",
  "clients",
  "mandats",
  "retirees",
] as const;
export type OngletLobbyiste = (typeof ONGLETS_LOBBYISTE)[number];

/** État de la fiche d'un représentant d'intérêts dans l'URL (mêmes clés que apps/web). */
export type LobbyisteFicheParams = {
  onglet: OngletLobbyiste;
  /** Jour `YYYY-MM-DD` : début de la période de publication des activités affichées. */
  dateFrom: string;
  dateTo: string;
  /** Première page d'activités affichée. */
  page: number;
};

const JOUR = /^\d{4}-\d{2}-\d{2}$/;

/** Lit l'URL ; une valeur inconnue ou mal formée est ignorée. */
export const parseLobbyisteFicheParams = (params: QueryParams = {}): LobbyisteFicheParams => {
  const onglet = asString(params.onglet);
  const dateFrom = asString(params.dateFrom);
  const dateTo = asString(params.dateTo);
  return {
    onglet: ONGLETS_LOBBYISTE.find((cle) => cle === onglet) ?? "activites",
    dateFrom: JOUR.test(dateFrom) ? dateFrom : "",
    dateTo: JOUR.test(dateTo) ? dateTo : "",
    page: parsePage(params.page),
  };
};

/** Paramètres d'URL ; les valeurs par défaut sont omises. */
export const lobbyisteFicheParamsOf = (params: LobbyisteFicheParams) => ({
  onglet: params.onglet === "activites" ? null : params.onglet,
  dateFrom: params.dateFrom,
  dateTo: params.dateTo,
  page: params.page > 1 ? params.page : null,
});

/** Requête `/lobbying/:id/activites` : filtre et pagination côté serveur, 20 par page. */
export const activitesLobbyisteQueryOf = ({ dateFrom, dateTo, page }: LobbyisteFicheParams) => ({
  dateFrom,
  dateTo,
  page,
  limit: 20,
});
