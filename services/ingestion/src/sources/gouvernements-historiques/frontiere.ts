// =============================================================================
// Frontière entre l'historique des gouvernements et l'AMO30
// =============================================================================
//
// Deux écrivains, deux périmètres disjoints (SPEC-HISTORIQUE-GOUVERNEMENTS.md,
// D2) : `sync-gouvernements-historique` écrit les lignes dont l'identifiant
// commence par `HIST-`, chargées une fois depuis le fichier du dépôt ; la
// synchro de nuit (`sync-gouvernements`, AMO30) écrit toutes les autres et ne
// lit, ne compare ni ne supprime jamais une ligne `HIST-`.
//
// Module sans dépendance : la synchro de nuit l'importe sans embarquer le
// fichier historique.
// =============================================================================

/** Préfixe des identifiants de l'historique (gouvernements, membres, postes, présidences). */
export const PREFIXE_HISTORIQUE = 'HIST-';
/** Dernier jour de l'historique : la veille de Fillon I. */
export const FIN_HISTORIQUE = '2007-05-16';
/** Premier jour de l'AMO30 (Fillon I) : la nuit refuse un gouvernement qui commence avant. */
export const DEBUT_AMO30 = '2007-05-17';

export const estHistorique = (uid: string): boolean => uid.startsWith(PREFIXE_HISTORIQUE);

/** Filtre Prisma d'un identifiant hors de l'historique. */
export const horsHistorique = { not: { startsWith: PREFIXE_HISTORIQUE } } as const;
