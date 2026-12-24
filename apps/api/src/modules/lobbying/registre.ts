import type { Prisma } from '@prisma/client';

/**
 * Organisations présentes au répertoire HATVP du jour. Celles dont l'absence a
 * été constatée restent en base ; leur fiche dit qu'elles en sont sorties, et
 * elles n'apparaissent dans aucune liste, aucun compteur ni le sitemap.
 */
export const AU_REGISTRE = { sortiDuRegistreLe: null } satisfies Prisma.LobbyisteWhereInput;

/** Fiches que la HATVP publie aujourd'hui : les seules des listes générales et des compteurs. */
export const ACTIVITE_AU_REGISTRE = { retireeLe: null, lobbyiste: AU_REGISTRE } satisfies Prisma.ActiviteLobbyWhereInput;

/**
 * Fiches que la HATVP a retirées du répertoire et que CLAIR a gardées. Servies à
 * part, sur la seule fiche de l'organisation, avec la date du constat. Les
 * masquées sont des saisies en double, ou des rectifications demandées.
 */
export const ACTIVITE_RETIREE = { retireeLe: { not: null }, masquee: null } satisfies Prisma.ActiviteLobbyWhereInput;

/** Filtre sur la date de publication de la fiche d'activité, bornes « AAAA-MM-JJ » incluses. */
export function periodeDePublication(
  dateFrom?: string,
  dateTo?: string,
): Pick<Prisma.ActiviteLobbyWhereInput, 'datePublication'> {
  if (!dateFrom && !dateTo) return {};
  return {
    datePublication: {
      ...(dateFrom && { gte: new Date(dateFrom) }),
      ...(dateTo && { lte: new Date(dateTo) }),
    },
  };
}
