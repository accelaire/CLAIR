import {
  type CibleLobbying,
  type ExerciceLobbying,
  LOBBYING_CIBLE_LIBELLES,
  LOBBYING_CIBLES,
  LOBBYISTE_TYPE_LIBELLES,
  type LobbyingCible,
  type LobbyisteType,
  type SecteurRef,
} from "@clair/data";

/**
 * Mise en mots du répertoire des représentants d'intérêts (HATVP).
 *
 * La HATVP ne publie jamais un montant, seulement une tranche (« ≥ 50 000 € et
 * < 75 000 € »), et jamais la date d'une action, seulement celle où la fiche
 * d'activité a été publiée et l'exercice sur lequel elle porte.
 */

const ESPACES = /[\s\u00a0\u202f]/g;
const euros = (n: number): string => `${n.toLocaleString("fr-FR")} €`;

/**
 * Tranche de dépenses en toutes lettres. Un libellé que l'on ne sait pas lire
 * est rendu tel que la HATVP l'a publié, jamais réduit à un montant.
 */
export function trancheEnLettres(libelle: string | null | undefined): string | null {
  if (!libelle) return null;
  const compact = libelle.replace(ESPACES, "").replace(/euros/gi, "€").replace(/>=/g, "≥");
  const m = /^(?:≥(\d+)€)?(?:et)?(?:<(\d+)€)?$/.exec(compact);
  const min = m?.[1] ? Number(m[1]) : null;
  const max = m?.[2] ? Number(m[2]) : null;
  if (min !== null && max !== null) return `entre ${euros(min)} et ${euros(max)}`;
  if (max !== null) return `moins de ${euros(max)}`;
  if (min !== null) {
    return min >= 1_000_000 && min % 1_000_000 === 0
      ? `${min / 1_000_000} million${min > 1_000_000 ? "s" : ""} d’euros ou plus`
      : `${euros(min)} ou plus`;
  }
  return libelle;
}

/** « 1er avril 2024 », en UTC : ce sont des jours, pas des instants. */
export const jourLocal = (iso: string): string =>
  new Date(iso)
    .toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    })
    .replace(/^1 /, "1er ");

/** « exercice 2025 », ou « exercice du 1er avril 2025 au 31 mars 2026 » quand il n'est pas civil. */
export function exerciceEnLettres(
  debut: string | null | undefined,
  fin: string | null | undefined,
): string | null {
  if (!debut || !fin) return null;
  const [d, f] = [debut.slice(0, 10), fin.slice(0, 10)];
  if (d.endsWith("-01-01") && f === `${d.slice(0, 4)}-12-31`) return `exercice ${d.slice(0, 4)}`;
  return `exercice du ${jourLocal(d)} au ${jourLocal(f)}`;
}

/** « Publiée le 28 mars 2026, pour l’exercice 2025 » : la date n'est pas celle de l'action. */
export function publicationEnLettres(
  datePublication: string,
  debut: string | null | undefined,
  fin: string | null | undefined,
): string {
  const exercice = exerciceEnLettres(debut, fin);
  return `Publiée le ${jourLocal(datePublication)}${exercice ? `, pour l’${exercice}` : ""}`;
}

/** Exercice sans tranche publiée : ce qu'on peut en dire, sans rien supposer. */
export function depensesDeLExercice(
  e: Pick<ExerciceLobbying, "montantLibelle" | "fin" | "sansActivite" | "defautDeclaration">,
  aujourdhui: string,
): string {
  const tranche = trancheEnLettres(e.montantLibelle);
  if (tranche) return tranche;
  if (e.defautDeclaration) return "non déclaré";
  if (e.sansActivite) return "aucune activité déclarée";
  return e.fin.slice(0, 10) >= aujourdhui ? "pas encore déclaré" : "aucune tranche publiée";
}

/** La HATVP écrit « Autres : à préciser » ; la précision, quand il y en a une, est un texte libre à part. */
const A_PRECISER = /^Autres\s*:\s*à préciser$/i;

/**
 * Les responsables publics visés, un groupe par type : « Gouvernement : Premier
 * ministre, Logement ». Le libellé de la HATVP (« Député, sénateur,
 * collaborateur du Président… ») n'est repris que s'il dit plus que le type.
 */
export function ciblesParType(
  cibles: readonly CibleLobbying[],
): Array<{ type: LobbyingCible; libelle: string; details: string[] }> {
  return LOBBYING_CIBLES.flatMap((type) => {
    const duType = cibles.filter((c) => c.type === type);
    if (duType.length === 0) return [];
    const details = duType.flatMap((c) => {
      if (c.organisme) return A_PRECISER.test(c.organisme) ? ["autre"] : [c.organisme];
      return type === "parlementaire" || type === "presidence" ? [] : [c.responsable];
    });
    return [{ type, libelle: LOBBYING_CIBLE_LIBELLES[type], details: [...new Set(details)] }];
  });
}

/** « désinscrite le 31 décembre 2020 », ou « absente du répertoire, constaté le 24 décembre 2026 » ; `null` si elle est inscrite. */
export function etatDInscription(o: {
  dateCessation?: string | null;
  sortiDuRegistreLe?: string | null;
}): string | null {
  if (o.dateCessation) return `Désinscrite du répertoire le ${jourLocal(o.dateCessation)}`;
  if (o.sortiDuRegistreLe)
    return `Absente du répertoire, constaté le ${jourLocal(o.sortiDuRegistreLe)}`;
  return null;
}

/**
 * Retrait d'une fiche, tel qu'on le constate : « Au répertoire le 26 août 2026,
 * absente le 24 décembre 2026 ». La HATVP n'en publie ni la date ni la raison.
 */
export function retraitEnLettres(
  retireeLe: string,
  dernierePresenceLe: string | null | undefined,
): string {
  return dernierePresenceLe
    ? `Au répertoire le ${jourLocal(dernierePresenceLe)}, absente le ${jourLocal(retireeLe)}`
    : `Absente du répertoire, constaté le ${jourLocal(retireeLe)}`;
}

/** Page de l'organisation sur le site de la HATVP. */
export const lienHatvp = (identifiantNational: string): string =>
  `https://www.hatvp.fr/fiche-organisation/?organisation=${encodeURIComponent(identifiantNational)}`;

const isType = (value: string): value is LobbyisteType => value in LOBBYISTE_TYPE_LIBELLES;

/** Catégorie officielle de l'organisation, à défaut le libellé de son type ; `null` sinon. */
export const categorieEnLettres = (o: {
  categorieLibelle?: string | null;
  type?: string | null;
}): string | null =>
  o.categorieLibelle ?? (o.type && isType(o.type) ? LOBBYISTE_TYPE_LIBELLES[o.type] : null);

/** Secteurs d'une organisation : la liste normalisée, sinon le texte déclaré. */
export const secteursDe = (o: { secteursList?: SecteurRef[]; secteur: string | null }): string[] =>
  o.secteursList && o.secteursList.length > 0
    ? o.secteursList.map((s) => s.label)
    : o.secteur
      ? [o.secteur]
      : [];

/** « 31 mars 2026 », mois abrégé, pour un filtre ou une puce. */
export const formatJour = (jour: string) =>
  new Date(jour).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
