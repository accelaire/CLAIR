/**
 * Libellés de la chambre d'un scrutin.
 *
 * Un scrutin est un vote de l'Assemblée, du Sénat, ou du Congrès du Parlement
 * (députés et sénateurs réunis à Versailles), rangé sous `congres` : l'Assemblée
 * le publie avec sa propre numérotation (vote du 4 mars 2024 sur l'IVG, n° 1).
 * Une valeur inconnue est traitée comme l'Assemblée, comme avant.
 */
export type ChambreScrutin = 'assemblee' | 'senat' | 'congres';

const LIBELLES: Record<ChambreScrutin, { long: string; court: string; votants: string; badge: string }> = {
  assemblee: { long: 'Assemblée nationale', court: 'AN', votants: 'députés', badge: 'badge-assemblee' },
  senat: { long: 'Sénat', court: 'Sénat', votants: 'sénateurs', badge: 'badge-senat' },
  congres: { long: 'Congrès du Parlement', court: 'Congrès', votants: 'parlementaires', badge: 'badge-congres' },
};

const entree = (chambre: string | null | undefined) =>
  LIBELLES[(chambre === 'senat' || chambre === 'congres' ? chambre : 'assemblee') as ChambreScrutin];

/** « Assemblée nationale », « Sénat », « Congrès du Parlement ». */
export const libelleChambreScrutin = (chambre: string | null | undefined): string => entree(chambre).long;

/** « AN », « Sénat », « Congrès ». */
export const libelleCourtChambreScrutin = (chambre: string | null | undefined): string => entree(chambre).court;

/** Qui vote : « députés », « sénateurs », « parlementaires ». */
export const votantsChambreScrutin = (chambre: string | null | undefined): string => entree(chambre).votants;

/** Classe du badge de chambre. */
export const classeBadgeChambreScrutin = (chambre: string | null | undefined): string => entree(chambre).badge;
