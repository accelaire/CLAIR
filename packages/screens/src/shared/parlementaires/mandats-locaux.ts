import type { MandatLocal, MandatsLocauxElu } from "@clair/data";
import { dateLongue } from "../gouvernements/gouvernements.ts";

/**
 * Mandats locaux d'un parlementaire, en exercice ou ancien (reprise de
 * `apps/web/lib/mandats-locaux.ts`), lus dans le Répertoire national des élus. `debutMandat` est
 * celui du mandat en cours : une période de la frise, pas une ancienneté à écrire « depuis ».
 */

/**
 * Fonctions à montrer sous le nom : maire d'une commune (pas d'arrondissement, à ne pas confondre
 * avec le maire de la ville), présidence d'un département, d'une région ou d'une collectivité à
 * statut particulier. Même règle que `estFonctionLocaleEnVue` de l'ingestion.
 */
export const fonctionsLocalesEnVue = (mandats: readonly MandatLocal[] | undefined): MandatLocal[] =>
  (mandats ?? []).filter(
    ({ role, famille }) =>
      (role === "maire" && famille === "commune") ||
      (role === "president" && ["departement", "region", "collectivite"].includes(famille)),
  );

const minuscule = (texte: string) => texte.charAt(0).toLowerCase() + texte.slice(1);

/** « Député et maire de Nice », « Maire de X et président du conseil départemental (Y) ». */
export const enumererFonctions = (libelles: readonly string[]): string => {
  const [premiere = "", ...suite] = libelles;
  const tete = [premiere.charAt(0).toUpperCase() + premiere.slice(1), ...suite.map(minuscule)];
  const derniere = tete.length > 1 ? ` et ${tete.pop()}` : "";
  return tete.join(", ") + derniere;
};

/**
 * La fonction dans un titre de page : « député et maire de Nice » en exercice, « maire de Roubaix,
 * ancien député » ensuite, ce que la personne est aujourd'hui d'abord.
 */
export const fonctionAvecMandatLocal = (
  fonction: { libelle: string; enCours: boolean },
  mandats: readonly MandatLocal[] | undefined,
): string => {
  const locales = fonctionsLocalesEnVue(mandats).map(({ libelle }) => libelle);
  if (locales.length === 0) return fonction.libelle;
  return fonction.enCours
    ? minuscule(enumererFonctions([fonction.libelle, ...locales]))
    : `${minuscule(enumererFonctions(locales))}, ${fonction.libelle}`;
};

/** « Conseiller régional (Occitanie) » → la fonction et son lieu, pour une entrée à deux lignes. */
export const fonctionEtLieu = (libelle: string): { fonction: string; lieu: string | null } => {
  const [, fonction, lieu] = /^(.+?) \((.+)\)$/.exec(libelle) ?? [];
  return fonction && lieu ? { fonction, lieu } : { fonction: libelle, lieu: null };
};

/**
 * La source, avec la date du fichier lu : il a des mois de retard. Les fichiers n'ont pas tous la
 * même date, la plus ancienne vaut pour tous.
 */
export const sourceMandatsLocaux = (
  locaux: MandatsLocauxElu | undefined,
): Array<{ libelle: string; url: string }> => {
  const [date] = (locaux?.mandats ?? []).map(({ sourceDate }) => sourceDate).sort();
  return locaux && date
    ? [
        {
          libelle: `Répertoire national des élus au ${dateLongue(date)}`,
          url: locaux.source.url,
        },
      ]
    : [];
};
