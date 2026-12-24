/**
 * Exercices comptables du répertoire des représentants d'intérêts (HATVP).
 *
 * Une organisation déclare, pour chaque exercice, une tranche de dépenses et un
 * effectif. CLAIR en montre un seul : le dernier dont le montant est publié.
 *
 * Jusqu'en décembre 2026, la synchro gardait le MAXIMUM de tous les exercices.
 * Une tranche saisie de travers une année (la LPO à 10 millions d'euros en
 * 2019) restait donc affichée pour toujours : 932 budgets surestimés sur les
 * 3 551 comparables, mesuré en prod le 24/12/2026.
 */
export interface ExerciceHatvp {
  exerciceId: string;
  /** « AAAA-MM-JJ », comme dans `15_exercices.csv`. */
  dateDebut: string | null;
  dateFin: string | null;
  /** Borne basse de la tranche. 0 pour « < 10 000 € » : une tranche, pas une absence. */
  montantDepense: number | null;
  /** Tranche telle que la HATVP la publie ; `null` quand rien n'est déclaré. */
  montantLibelle: string | null;
  /** Effectif déclaré, décimal (0,2 ou 0,05 existent) : ne pas arrondir. */
  nombreSalaries: number | null;
  /** La HATVP signale un défaut de déclaration (`declaration_incomplete`). */
  defautDeclaration: boolean;
}

/** Nombre décimal d'une cellule du CSV ; `null` quand elle est vide ou illisible. */
export function nombreCsv(cellule: string | undefined): number | null {
  const texte = cellule?.trim();
  if (!texte) return null;
  const n = Number(texte);
  return Number.isFinite(n) ? n : null;
}

/**
 * Dernier exercice dont la tranche de dépenses est publiée : la date de fin la
 * plus récente, puis la date de début, puis le plus grand identifiant, pour ne
 * jamais dépendre de l'ordre du fichier. `null` si aucun n'a de montant.
 */
export function dernierExerciceDeclare<T extends ExerciceHatvp>(exercices: readonly T[]): T | null {
  let retenu: T | null = null;
  for (const e of exercices) {
    if (e.montantLibelle === null || !e.dateFin) continue;
    if (!retenu || compare(e, retenu) > 0) retenu = e;
  }
  return retenu;
}

/** Vrai si la HATVP signale un défaut sur le dernier exercice clos à la date `jour` (« AAAA-MM-JJ »). */
export function defautSurDernierExerciceClos(exercices: readonly ExerciceHatvp[], jour: string): boolean {
  let dernier: ExerciceHatvp | null = null;
  for (const e of exercices) {
    if (!e.dateFin || e.dateFin >= jour) continue;
    if (!dernier || compare(e, dernier) > 0) dernier = e;
  }
  return dernier?.defautDeclaration ?? false;
}

/** « JJ/MM/AAAA », la graphie de `dateCessation`, en date UTC ; `null` si elle est illisible. */
export function dateFrancaise(cellule: string | undefined): Date | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(cellule?.trim() ?? '');
  if (!m) return null;
  const date = new Date(`${m[3]}-${m[2]}-${m[1]}T00:00:00Z`);
  return isNaN(date.getTime()) ? null : date;
}

function compare(a: ExerciceHatvp, b: ExerciceHatvp): number {
  return (
    (a.dateFin ?? '').localeCompare(b.dateFin ?? '') ||
    (a.dateDebut ?? '').localeCompare(b.dateDebut ?? '') ||
    Number(a.exerciceId) - Number(b.exerciceId)
  );
}
