import type { BlocCompare, CouvertureChiffres } from "@clair/data";
import { slugsDe } from "../../parlementaires-liste/params.ts";

/**
 * Règles communes aux comparateurs de gouvernements et de ministres (reprise de
 * `apps/web/lib/comparer.ts`) : choix dans l'URL, mise en forme des cases, définitions.
 */

export const METHODOLOGIE_COMPARER = "/methodologie#comparer-les-gouvernements";

/** Bornes du comparateur, comme l'API. */
export const COMPARER_MIN = 2;
export const COMPARER_MAX = 4;

/**
 * Slugs demandés dans l'URL (`?slugs=a,b`), sans doublon, limités aux connus et à quatre. L'API
 * répond 400 à une liste invalide : la page la corrige avant.
 */
export const slugsDemandes = (
  param: string | string[] | undefined,
  connus: ReadonlySet<string>,
): string[] =>
  slugsDe(param, Number.POSITIVE_INFINITY)
    .filter((slug) => connus.has(slug))
    .slice(0, COMPARER_MAX);

const fr = (n: number, decimales = 0) =>
  n.toLocaleString("fr-FR", { maximumFractionDigits: decimales });

/** Un nombre, une part (« 15,5 % »), un rapport au mois (« 2,8 ») : la mise en forme des cases. */
export const format = {
  nombre: (n: number) => fr(n),
  pourcent: (v: number) => `${fr(v, 1)}\u00a0%`,
  decimal: (v: number) => fr(v, 1),
  jours: (j: number) => `${fr(j)}\u00a0j`,
  /** Des jours cumulés en années et mois (« 7 ans et 4 mois ») : une somme de postes n'a ni début ni fin. */
  duree: (j: number) => {
    const ans = Math.floor(j / 365.2425);
    const mois = Math.floor((j - ans * 365.2425) / 30.436875);
    if (ans === 0 && mois === 0) return `${fr(j)} jour${j > 1 ? "s" : ""}`;
    return [ans > 0 ? `${ans} an${ans > 1 ? "s" : ""}` : "", mois > 0 ? `${mois} mois` : ""]
      .filter(Boolean)
      .join(" et ");
  },
};

/** Une case : la valeur comparée, son affichage, et ce que couvre le chiffre. */
export type Cellule = {
  /** `null` : rien à comparer (part sous le seuil, gouvernement trop court). */
  valeur: number | null;
  /** Affichage, quand il n'est pas le nombre seul (« 9 sur 19 », « 15,5 % »). */
  texte?: string;
  /** Page qui détaille le chiffre. */
  lien?: string;
  couverture: CouvertureChiffres;
};

export const COUVERTURE_COMPLETE: CouvertureChiffres = { etat: "complete", perimetre: null };

/**
 * La case d'un bloc : sa couverture, et la valeur lue dans ses chiffres. Un bloc absent (« Premier
 * ministre » de qui ne l'a jamais été) donne un tiret.
 */
export const celluleDe = <T>(
  bloc: BlocCompare<T> | null,
  lire: (valeurs: T) => number | null,
  { texte, lien }: { texte?: (valeurs: T) => string | undefined; lien?: string } = {},
): Cellule => {
  if (!bloc) return { couverture: COUVERTURE_COMPLETE, valeur: null };
  const { couverture, valeurs } = bloc;
  if (valeurs === null) return { couverture, valeur: null };
  return { couverture, valeur: lire(valeurs), texte: texte?.(valeurs), lien };
};

export const enPourcent = (v: number | null) => (v === null ? undefined : format.pourcent(v));
export const enDecimal = (v: number | null) => (v === null ? undefined : format.decimal(v));
export const enJours = (v: number | null) => (v === null ? undefined : format.jours(v));

/** La part, ou « 9 sur 19 » quand elle n'est pas donnée (trop peu d'éléments). */
export const partOuNombres = (n: number, sur: number, part: number | null) =>
  part === null && sur > 0 ? `${format.nombre(n)} sur ${format.nombre(sur)}` : enPourcent(part);

/**
 * La plus grande valeur d'une ligne, à mettre en avant ; `null` s'il n'y a rien à comparer : moins
 * de deux cases aux chiffres complets, ou toutes égales.
 */
export const plusGrande = (cellules: readonly Cellule[]): number | null => {
  const valeurs = cellules.flatMap(({ couverture, valeur }) =>
    couverture.etat === "complete" && valeur !== null ? [valeur] : [],
  );
  if (valeurs.length < 2) return null;
  const max = Math.max(...valeurs);
  return valeurs.every((v) => v === max) ? null : max;
};

/** Définitions des bulles d'aide, les mêmes que celles de la méthodologie. */
export const DEFINITIONS = {
  parMois:
    "Le nombre rapporté aux mois d’exercice couverts par les données. Pas de rapport sous 90 jours : sur un gouvernement très court, il ne voudrait rien dire.",
  membres:
    "Les personnes qui ont tenu au moins un poste dans ce gouvernement, remaniements compris.",
  postes:
    "Chaque fonction tenue par une personne : un ministre qui change de portefeuille compte deux postes.",
  changements:
    "Les remaniements en cours de gouvernement : une entrée ou une sortie après la nomination des membres. Les fins de fonction le dernier jour du gouvernement n’en sont pas.",
  textesPortes:
    "Les projets de loi déposés par ce gouvernement, hors ratifications d’ordonnances et conventions internationales, comptées à part. Un texte compte pour le gouvernement qui l’a déposé, même promulgué plus tard.",
  navette: "Déposés, examinés ou adoptés par une chambre, mais pas encore promulgués.",
  questionsEcrites:
    "Une question compte pour le poste qui y a répondu ; en attente, pour son dernier destinataire ; close sans réponse, pour le poste en fonction à sa clôture.",
  questionsOrales:
    "Les questions orales sans débat, posées en séance un jour fixé à l’avance. Mêmes règles que les questions écrites.",
  deduitesComptees:
    "Toutes natures. Le Sénat ne nomme pas le ministre qui répond avant juin 2002, et pas toujours jusqu’en 2017 : CLAIR le déduit du thème de la réponse et du gouvernement en fonction à sa date. Comptées dans les chiffres ci-dessus.",
  deduitesAPart:
    "Toutes natures. Le Sénat ne nomme pas le ministre qui répond avant juin 2002, et pas toujours jusqu’en 2017 : CLAIR le déduit du thème de la réponse et du gouvernement en fonction à sa date. La déduction désigne le bon ministre 91 fois sur 100 seulement : ces questions restent hors des chiffres ci-dessus.",
  heritees:
    "Reçues par ce gouvernement (ou ce poste) mais déposées avant sa nomination. Une question close sans réponse compte pour le gouvernement en fonction à sa clôture : c’est ainsi qu’un gouvernement récent hérite des questions caduques d’une fin de législature.",
  tauxCaduquesComprises:
    "Répondues, sur répondues + caduques + en attente depuis plus de deux mois. Pas de pourcentage sur moins de 20 questions.",
  caduques:
    "Closes sans réponse par la fin de la législature, le renouvellement du Sénat ou un changement de gouvernement.",
  enAttente:
    "Pour un gouvernement en fonction : sans réponse à ce jour. Un gouvernement fini n’en a presque plus.",
  delaiMedian:
    "La moitié des réponses ont été publiées en moins de ce nombre de jours (dates du Journal officiel).",
  dansLesDelais:
    "Le règlement des deux chambres fixe un mois, renouvelable une fois : réponse publiée au plus tard deux mois après la question.",
  questionsAuGouvernement:
    "Posées et répondues en séance le même jour : comptées, sans taux ni délai.",
  reponsesSeance:
    "Les prises de parole des ministres en réponse à une question, en séance, dans les deux chambres.",
  application:
    "Les lois promulguées sous ce gouvernement, propositions de loi comprises, et les mesures réglementaires (décrets, arrêtés) qu’elles attendent.",
  sixMois:
    "L’indicateur principal : la part des mesures appliquées dans les six mois que le Gouvernement s’est fixés, sur les lois de plus de six mois.",
  auDepart: "Les mesures appliquées au plus tard le dernier jour du gouvernement.",
  enRetard: "En attente alors que les six mois sont passés.",
  tempsAuGouvernement:
    "Les jours passés au Gouvernement, tous postes réunis, sans compter deux fois des postes tenus en même temps.",
  textesMembre:
    "Les projets de loi qu’il a signés comme ministre : chef de file, sinon cosignataire. Un projet ne compte que dans un rôle, le plus fort. Hors ratifications d’ordonnances et conventions internationales pour les projets portés.",
  applicationMembre:
    "Les lois promulguées issues des projets dont il a été le ministre chef de file, et les mesures réglementaires qu’elles attendent.",
} as const;
