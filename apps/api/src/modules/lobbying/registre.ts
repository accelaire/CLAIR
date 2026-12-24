import type { Prisma } from '@prisma/client';

/**
 * Organisations présentes au répertoire HATVP du jour. Celles dont l'absence a
 * été constatée restent en base mais ne sortent d'aucune route : ni liste, ni
 * compteur, ni recherche, ni sitemap.
 */
export const AU_REGISTRE = { sortiDuRegistreLe: null } satisfies Prisma.LobbyisteWhereInput;

export const ACTION_AU_REGISTRE = { lobbyiste: AU_REGISTRE } satisfies Prisma.ActionLobbyWhereInput;

/** Filtre sur la date de publication de la fiche d'activité, bornes « AAAA-MM-JJ » incluses. */
export function periodeDePublication(
  dateFrom?: string,
  dateTo?: string,
): Pick<Prisma.ActionLobbyWhereInput, 'dateDebut'> {
  if (!dateFrom && !dateTo) return {};
  const dateDebut: Prisma.DateTimeFilter = {};
  if (dateFrom) dateDebut.gte = new Date(dateFrom);
  if (dateTo) {
    const lendemain = new Date(dateTo);
    lendemain.setUTCDate(lendemain.getUTCDate() + 1);
    dateDebut.lt = lendemain;
  }
  return { dateDebut };
}
