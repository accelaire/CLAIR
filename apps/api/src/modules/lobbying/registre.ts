import type { Prisma } from '@prisma/client';

/**
 * Organisations présentes au répertoire HATVP du jour. Celles dont l'absence a
 * été constatée restent en base ; leur fiche dit qu'elles en sont sorties, et
 * elles n'apparaissent dans aucune liste, aucun compteur ni le sitemap.
 */
export const AU_REGISTRE = { sortiDuRegistreLe: null } satisfies Prisma.LobbyisteWhereInput;

export const ACTIVITE_AU_REGISTRE = { lobbyiste: AU_REGISTRE } satisfies Prisma.ActiviteLobbyWhereInput;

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
