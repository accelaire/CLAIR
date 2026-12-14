// =============================================================================
// 49.3 et motions de censure de 1959 à juin 2017 : lecture et validation
// =============================================================================
//
// Types, période et validation. Les deux fichiers JSON de ce dossier sont
// construits une fois par `construire.ts`, depuis les deux listes de
// l'Assemblée nationale (`liste-an.ts`), et lus par `fichiers.ts`.
//
// Deux écrivains, deux périmètres disjoints (SPEC-HISTORIQUE-GOUVERNEMENTS.md,
// D19.3) : la nuit (`sync-bilan-gouvernement`) n'écrit que les recours qui ont
// un dossier AN et les motions qui ont un scrutin, depuis le 20/06/2017 ;
// `sync-censure-historique` n'écrit que les lignes qui ont une `cle`, avant.
//
// `validerCensureHistorique` est le garde-fou : la commande n'écrit rien tant
// qu'il reste un défaut. Les tests chargent les vrais fichiers.
// =============================================================================

/** Premier jour couvert : début du gouvernement Debré. */
export const DEBUT_CENSURE_HISTORIQUE = '1959-01-08';
/** Dernier jour de l'historique ; la nuit couvre depuis le lendemain (15e législature). */
export const FIN_CENSURE_HISTORIQUE = '2017-06-19';

/** Minimums (D19.3) : un fichier qui en a moins est tronqué. */
export const MINIMUMS_CENSURE_HISTORIQUE = { engagements: 88, motions: 106 } as const;

export interface MotionEngagementHistorique {
  /** `AN-49-3-1959-11-25-1-M1` */
  cle: string;
  dateDepot: string | null;
  dateVote: string;
  majoriteRequise: number;
  pour: number;
  adoptee: boolean;
}

export interface EngagementHistorique {
  /** `AN-49-3-1959-11-25-1` : date d'engagement et rang parmi les recours du même jour */
  cle: string;
  legislature: number;
  /** Tel que publié (« Barre ») : vérifié contre le Premier ministre du jour au chargement */
  premierMinistre: string;
  date: string;
  /** Jour de la séance quand la liste le précise (« séance du 24 ») */
  seance: string | null;
  texteTitre: string;
  motions: MotionEngagementHistorique[];
}

export interface MotionSpontaneeHistorique {
  /** `AN-49-2-1960-04-28-1` : date de dépôt et rang parmi les motions du même jour */
  cle: string;
  legislature: number;
  dateDepot: string;
  dateVote: string;
  /** Cellule « Auteurs » telle que publiée */
  auteurs: string;
  /** « Raoul Bayou » ; null quand l'auteur est un groupe */
  premierSignataire: string | null;
  nombreSignataires: number | null;
  objet: string | null;
  /** Tel que publié (« Michel Debré ») */
  premierMinistre: string;
  majoriteRequise: number;
  pour: number;
  adoptee: boolean;
}

export interface CensureHistorique {
  engagements: EngagementHistorique[];
  motionsSpontanees: MotionSpontaneeHistorique[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Les défauts du fichier ; vide = utilisable. */
export function validerCensureHistorique(h: CensureHistorique): string[] {
  const defauts: string[] = [];
  const cles = new Set<string>();
  const cleUnique = (cle: string) => {
    if (cles.has(cle)) defauts.push(`clé en double : ${cle}`);
    cles.add(cle);
  };
  const dansPeriode = (date: string, quoi: string) => {
    if (!DATE.test(date)) defauts.push(`${quoi} : date illisible (${date})`);
    else if (date < DEBUT_CENSURE_HISTORIQUE || date > FIN_CENSURE_HISTORIQUE) defauts.push(`${quoi} : ${date} hors de la période historique`);
  };

  for (const e of h.engagements) {
    cleUnique(e.cle);
    dansPeriode(e.date, e.cle);
    if (!e.texteTitre.trim()) defauts.push(`${e.cle} : texte vide`);
    if (!e.premierMinistre.trim()) defauts.push(`${e.cle} : Premier ministre vide`);
    for (const m of e.motions) {
      cleUnique(m.cle);
      dansPeriode(m.dateVote, m.cle);
      if (m.dateVote < e.date) defauts.push(`${m.cle} : vote avant l'engagement`);
      if (m.adoptee !== m.pour >= m.majoriteRequise) defauts.push(`${m.cle} : sort incohérent avec les voix`);
    }
  }
  for (const m of h.motionsSpontanees) {
    cleUnique(m.cle);
    dansPeriode(m.dateDepot, m.cle);
    dansPeriode(m.dateVote, m.cle);
    if (m.dateVote < m.dateDepot) defauts.push(`${m.cle} : vote avant le dépôt`);
    if (m.adoptee !== m.pour >= m.majoriteRequise) defauts.push(`${m.cle} : sort incohérent avec les voix`);
  }

  const motions = h.engagements.reduce((n, e) => n + e.motions.length, 0) + h.motionsSpontanees.length;
  if (h.engagements.length < MINIMUMS_CENSURE_HISTORIQUE.engagements) {
    defauts.push(`${h.engagements.length} recours au 49.3 (au moins ${MINIMUMS_CENSURE_HISTORIQUE.engagements} attendus)`);
  }
  if (motions < MINIMUMS_CENSURE_HISTORIQUE.motions) {
    defauts.push(`${motions} motions (au moins ${MINIMUMS_CENSURE_HISTORIQUE.motions} attendues)`);
  }
  return defauts;
}
