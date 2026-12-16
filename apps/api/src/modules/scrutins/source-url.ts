/**
 * Lien vers la page officielle d'un scrutin.
 *
 * - Assemblée : l'archive publie `/dyn/<législature>/scrutins/VTANR5L<législature>V<n>`,
 *   que le site de l'AN ne sert pas ; la page publique est `/dyn/<législature>/scrutins/<n>`.
 *   La législature se lit dans l'uid : un scrutin de la 16e ne renvoie pas vers
 *   le scrutin de même numéro de la 17e.
 * - Congrès : l'adresse publiée (`/dyn/16/scrutins/VTCGR5L16V1`) répond 404, et
 *   le site n'en a pas d'autre : pas de lien.
 * - Sénat : l'adresse stockée telle quelle.
 */
export function lienSourceScrutin(sourceUrl: string | null, chambre: string, numero: number): string | null {
  if (!sourceUrl || chambre === 'congres') return null;
  if (chambre === 'assemblee') {
    const m = /\/VTANR5L(\d+)V\d+/.exec(sourceUrl);
    if (m) return `https://www.assemblee-nationale.fr/dyn/${m[1]}/scrutins/${numero}`;
  }
  return sourceUrl;
}
