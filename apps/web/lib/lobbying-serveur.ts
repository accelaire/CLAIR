import { fetchFromApi } from './api-server';
import type { StatsLobbying } from './lobbying-accueil';

/** Aussi souvent qu'une rectification doit disparaître du site. */
export const REVALIDATE_PREUVES_S = 300;

/** Les nombres du lobbying, ou `null` si les preuves ne sont pas ouvertes (ou l'API muette). */
export async function statsSiOuvert(): Promise<(StatsLobbying & { amendementsCitants: number }) | null> {
  const stats = (await fetchFromApi<{ data: StatsLobbying }>('/lobbying/stats', REVALIDATE_PREUVES_S))?.data;
  return stats && stats.amendementsCitants !== undefined ? { ...stats, amendementsCitants: stats.amendementsCitants } : null;
}
