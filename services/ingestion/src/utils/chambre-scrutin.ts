/**
 * Chambre d'un scrutin publié par l'Assemblée nationale, d'après son uid.
 *
 * L'archive des scrutins d'une législature publie aussi les votes du Congrès
 * (députés et sénateurs réunis à Versailles) sous un uid `VTCG…` (CG = Congrès,
 * AN = Assemblée), avec leur propre numérotation : le vote du Congrès du
 * 04/03/2024 (`VTCGR5L16V1`) porte le n° 1, comme le premier scrutin de
 * l'Assemblée en 16e législature (`VTANR5L16V1`). Rangé sous `assemblee`, il
 * avait la même clé unique (numero, chambre, session) et écrasait ce scrutin.
 */
export type ChambreScrutinAN = 'assemblee' | 'congres';

export function chambreScrutinAN(uid: string): ChambreScrutinAN {
  return uid.startsWith('VTCG') ? 'congres' : 'assemblee';
}

/**
 * Référence de scrutin AN (`VTANR5L17V451`, `VTCGR5L16V1`) : chambre,
 * législature et numéro ; null pour toute autre forme.
 */
export function lireRefScrutinAN(ref: string): { chambre: ChambreScrutinAN; legislature: number; numero: number } | null {
  const m = /VT(AN|CG)R5L(\d+)V(\d+)/.exec(ref);
  if (!m) return null;
  return { chambre: m[1] === 'CG' ? 'congres' : 'assemblee', legislature: Number(m[2]), numero: Number(m[3]) };
}
