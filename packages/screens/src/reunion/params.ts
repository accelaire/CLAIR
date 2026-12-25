import { asString, type QueryParams } from "@clair/ui";

/**
 * Prises de parole par page du débat : cinquante, le lot que chargeait apps/web
 * (`DebatDeReunion.tsx`, `PRISES_PAR_PAGE`). Deux cents (le plafond de l'API) faisaient une page
 * de plus de 30 000 px pour une séance de questions au Gouvernement.
 */
export const PRISES_PAR_PAGE = 50;

export const ONGLETS_REUNION = ["sommaire", "debat"] as const;
export type OngletReunion = (typeof ONGLETS_REUNION)[number];

/**
 * État de la page d'une réunion dans l'URL. `vote` et `rang` sont ceux de apps/web (lien
 * « voir dans la séance » depuis un scrutin) ; `debat` y ajoute la page où commence le débat, dont
 * la suite vient au défilement, et `onglet` l'onglet ouvert.
 */
export type ReunionParams = {
  /** Identifiant du scrutin d'où l'on arrive. */
  vote: string;
  /** Rang de la première prise de parole du débat de ce vote. */
  rang: number | null;
  /** Page du débat demandée ; `null` : celle du rang suivi, sinon la première. */
  debat: number | null;
  /** Onglet demandé ; `null` : le débat si l'adresse en vise un passage, sinon le sommaire. */
  onglet: OngletReunion | null;
};

export const parseReunionParams = (params: QueryParams = {}): ReunionParams => {
  const rang = Number.parseInt(asString(params.rang), 10);
  const onglet = asString(params.onglet);
  const debat = Number.parseInt(asString(params.debat), 10);
  return {
    vote: asString(params.vote),
    rang: Number.isFinite(rang) && rang >= 0 ? rang : null,
    debat: Number.isFinite(debat) && debat >= 1 ? debat : null,
    onglet: ONGLETS_REUNION.find((valeur) => valeur === onglet) ?? null,
  };
};

/** Paramètres d'URL ; les valeurs par défaut sont omises. */
export const reunionParamsOf = (params: ReunionParams) => ({
  onglet: params.onglet,
  vote: params.vote,
  rang: params.rang,
  debat: params.debat !== null && params.debat > 1 ? params.debat : null,
});

/**
 * Page du débat qui contient un rang. Les rangs d'une séance se suivent à partir de 1 : la
 * page se déduit donc du rang sans charger celles qui précèdent.
 */
export const pageDuRang = (rang: number) => Math.max(1, Math.ceil(rang / PRISES_PAR_PAGE));

/** Page du débat affichée : celle de l'URL, sinon celle du vote suivi, sinon la première. */
export const pageDuDebat = (params: ReunionParams) =>
  params.debat ?? (params.rang !== null ? pageDuRang(params.rang) : 1);

/** Ancre d'une prise de parole par son rang. */
export const ancreDuRang = (rang: number) => `prise-${rang}`;

/**
 * Onglet affiché, comme dans apps/web : celui de l'URL s'il existe, sinon le débat quand l'adresse
 * en vise un passage, sinon le sommaire.
 */
export const ongletEffectif = (
  params: ReunionParams,
  disponibles: readonly OngletReunion[],
): OngletReunion => {
  if (params.onglet && disponibles.includes(params.onglet)) return params.onglet;
  const viseLeDebat = params.rang !== null || params.debat !== null;
  if (disponibles.includes("debat") && (viseLeDebat || !disponibles.includes("sommaire"))) {
    return "debat";
  }
  return "sommaire";
};

/** Rang visé par une ancre (`#prise-12`), ou `null`. */
export const rangDeLAncre = (ancre: string) => {
  const rang = /^#prise-(\d+)$/.exec(ancre)?.[1];
  return rang ? Number(rang) : null;
};
