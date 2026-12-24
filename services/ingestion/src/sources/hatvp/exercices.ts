/**
 * Exercices comptables du répertoire des représentants d'intérêts (HATVP).
 *
 * Une organisation déclare, pour chaque exercice, une tranche de dépenses et un
 * effectif. Une fiche en résume un seul : le dernier dont le montant est publié.
 *
 * Jusqu'en décembre 2026, la synchro gardait le MAXIMUM de tous les exercices.
 * Une tranche saisie de travers une année (la LPO à 10 millions d'euros en
 * 2019) restait donc affichée pour toujours : 932 budgets surestimés sur les
 * 3 551 comparables, mesuré en prod le 24/12/2026.
 */
export interface ExerciceHatvp {
  /** `exerciceId` du répertoire, stable d'un fichier à l'autre. */
  id: number;
  /** « AAAA-MM-JJ ». */
  dateDebut: string;
  dateFin: string;
  /** Tranche telle que la HATVP la publie ; `null` quand rien n'est déclaré. */
  montantLibelle: string | null;
  /** Borne basse de la tranche. 0 pour « < 10 000 euros » : une tranche, pas une absence. */
  montantMin: number | null;
  montantMax: number | null;
  /** Effectif déclaré, décimal (0,2 ou 0,05 existent) : ne pas arrondir. */
  effectif: number | null;
  /** L'organisation déclare n'avoir mené aucune activité. */
  sansActivite: boolean;
  /** La HATVP signale un défaut de déclaration. */
  defautDeclaration: boolean;
  datePublication: string | null;
}

/**
 * Dernier exercice dont la tranche de dépenses est publiée : la date de fin la
 * plus récente, puis la date de début, puis le plus grand identifiant, pour ne
 * jamais dépendre de l'ordre du fichier. `null` si aucun n'a de montant.
 */
export function dernierExerciceDeclare<T extends ExerciceHatvp>(exercices: readonly T[]): T | null {
  let retenu: T | null = null;
  for (const e of exercices) {
    if (e.montantLibelle === null) continue;
    if (!retenu || compare(e, retenu) > 0) retenu = e;
  }
  return retenu;
}

/** Vrai si la HATVP signale un défaut sur le dernier exercice clos à la date `jour` (« AAAA-MM-JJ »). */
export function defautSurDernierExerciceClos(exercices: readonly ExerciceHatvp[], jour: string): boolean {
  let dernier: ExerciceHatvp | null = null;
  for (const e of exercices) {
    if (e.dateFin >= jour) continue;
    if (!dernier || compare(e, dernier) > 0) dernier = e;
  }
  return dernier?.defautDeclaration ?? false;
}

/**
 * Jour « AAAA-MM-JJ » d'une date du répertoire, qui en mêle trois graphies :
 * « 31-12-2025 », « 31/12/2025 » et « 15/03/2024 à 15:58:39 ». `null` si elle
 * est absente ou illisible.
 */
export function jourHatvp(texte: string | null | undefined): string | null {
  const m = /^(\d{2})[-/](\d{2})[-/](\d{4})(?!\d)/.exec(texte?.trim() ?? '');
  if (!m) return null;
  const jour = `${m[3]}-${m[2]}-${m[1]}`;
  const date = new Date(`${jour}T00:00:00Z`);
  return !isNaN(date.getTime()) && date.toISOString().startsWith(jour) ? jour : null;
}

function compare(a: ExerciceHatvp, b: ExerciceHatvp): number {
  return a.dateFin.localeCompare(b.dateFin) || a.dateDebut.localeCompare(b.dateDebut) || a.id - b.id;
}
