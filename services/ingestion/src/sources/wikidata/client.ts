// =============================================================================
// Client Wikidata : appel de l'API publique, sans clé (photos des ministres,
// gouvernements historiques)
// =============================================================================

import { getWikimedia } from '../wikimedia-http.js';

const WIKIDATA_API_URL = 'https://www.wikidata.org/w/api.php';

/**
 * Appel à l'API de Wikidata ; `null` si la réponse n'est pas un succès.
 *
 * `reprises` : nombre de nouvelles tentatives après un 429 ou un 5xx, en
 * respectant `Retry-After` (Wikidata freine une rafale de requêtes par un 429
 * de quelques secondes). Zéro par défaut, le comportement d'origine.
 */
export async function wikidataGet<T>(
  params: Record<string, string>,
  options: { reprises?: number } = {},
): Promise<T | null> {
  const r = await getWikimedia<T>(WIKIDATA_API_URL, { ...params, origin: '*' }, options);
  return r.ok ? r.json : null;
}
