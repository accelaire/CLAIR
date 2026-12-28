import { asString, type QueryParams } from "@clair/ui";

/** Valeurs du filtre « Type », à choix multiple. */
export const CATEGORIES = [
  { value: "seances", label: "Séances publiques" },
  { value: "commissions", label: "Commissions" },
  { value: "missions", label: "Missions et délégations" },
  { value: "gouvernement", label: "Gouvernement" },
  { value: "reperes", label: "Repères institutionnels" },
  { value: "autres", label: "Autres réunions" },
] as const;
export type CategorieAgenda = (typeof CATEGORIES)[number]["value"];

/** Anciennes valeurs de `type`, lues pour les liens déjà partagés. */
const TYPE_HERITE: Record<string, CategorieAgenda[]> = {
  seance: ["seances"],
  commission: ["commissions", "missions", "autres"],
  evenement: ["reperes"],
};

/**
 * État de l'agenda dans l'URL. Mêmes clés que apps/web (`date`, `q`, `chambre`, `types`,
 * `organes`, `video`) ; `mois` (`YYYY-MM`) garde le mois affiché quand aucun jour n'est choisi,
 * que apps/web perdait au rechargement.
 */
export type AgendaParams = {
  /** Jour choisi, `YYYY-MM-DD`. */
  date: string;
  /** Mois affiché sans jour choisi, `YYYY-MM`. */
  mois: string;
  /** Recherche dans l'ordre du jour, les organes et les ministres entendus. */
  q: string;
  chambre: "assemblee" | "senat" | "";
  types: CategorieAgenda[];
  /** Slugs d'organes. */
  organes: string[];
  /** Réunions filmées seulement. */
  video: boolean;
};

const JOUR = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MOIS = /^\d{4}-(0[1-9]|1[0-2])$/;

const listeDe = (valeur: string) =>
  valeur
    .split(",")
    .map((element) => element.trim())
    .filter(Boolean);

export const categoriesDe = (valeurs: readonly string[]) =>
  CATEGORIES.map(({ value }) => value).filter((value) => valeurs.includes(value));

export const parseAgendaParams = (params: QueryParams = {}): AgendaParams => {
  const date = asString(params.date);
  const mois = asString(params.mois);
  const chambre = asString(params.chambre);
  const types = categoriesDe(listeDe(asString(params.types)));
  return {
    date: JOUR.test(date) ? date : "",
    mois: MOIS.test(mois) ? mois : "",
    q: asString(params.q),
    chambre: chambre === "assemblee" || chambre === "senat" ? chambre : "",
    types: types.length > 0 ? types : (TYPE_HERITE[asString(params.type)] ?? []),
    organes: listeDe(asString(params.organes)),
    video: asString(params.video) === "1",
  };
};

/** Paramètres d'URL : `mois` est inutile quand un jour le donne déjà. */
export const agendaParamsOf = (params: AgendaParams) => ({
  date: params.date,
  mois: params.date ? "" : params.mois,
  q: params.q,
  chambre: params.chambre,
  types: params.types.join(","),
  organes: params.organes.join(","),
  video: params.video ? "1" : "",
});

/** Jour du calendrier `YYYY-MM-DD` en heure de Paris (le Parlement siège à Paris). */
export const jourParis = (instant: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);

/** Mois affiché (`YYYY-MM`) : celui du jour choisi, sinon `mois`, sinon celui d'aujourd'hui. */
export const moisAffiche = (params: AgendaParams, aujourdhui: string) =>
  (params.date || params.mois || aujourdhui).slice(0, 7);

/** Jour choisi : celui de l'URL ; sans jour ni mois, aujourd'hui (comme apps/web). */
export const jourChoisi = (params: AgendaParams, aujourdhui: string) =>
  params.date || (params.mois ? "" : aujourdhui);

/** Nombre de jours d'un mois `YYYY-MM`. */
export const joursDansLeMois = (mois: string) => {
  const dernier = new Date(`${decalerMois(mois, 1)}-01T12:00:00Z`);
  dernier.setUTCDate(0);
  return dernier.getUTCDate();
};

/** `2026-03` + 1 → `2026-04`. */
export const decalerMois = (mois: string, ecart: number) => {
  const date = new Date(`${mois}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + ecart);
  return date.toISOString().slice(0, 7);
};

const decaler = (jour: string, ecart: number) => {
  const date = new Date(`${jour}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + ecart);
  return date.toISOString().slice(0, 10);
};

/**
 * Requête `/agenda` du mois affiché, sans filtre : la même pour tous les lecteurs. Une semaine de
 * marge avant (une mission commencée fin octobre court encore début novembre), un jour après
 * (l'API borne en UTC). Les scrutins d'une séance se chargent quand on déplie sa carte.
 */
export const agendaQueryOf = (params: AgendaParams, aujourdhui: string) => {
  const mois = moisAffiche(params, aujourdhui);
  return {
    dateFrom: decaler(`${mois}-01`, -7),
    dateTo: decaler(`${mois}-${String(joursDansLeMois(mois)).padStart(2, "0")}`, 1),
    limit: 1000,
    scrutins: "nombre",
  };
};
