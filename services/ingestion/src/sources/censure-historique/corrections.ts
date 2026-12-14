// =============================================================================
// Corrections des listes de l'Assemblée, chacune avec sa preuve
// =============================================================================
//
// Appliquées par `construire.ts` aux lignes lues, avant les clés et les
// contrôles. Une correction ne vise qu'une ligne, reconnue à ce qu'elle publie
// (date, Premier ministre, texte) : si l'Assemblée corrige sa page, la ligne
// n'est plus reconnue et la construction le signale.
// =============================================================================

export interface CorrectionEngagement {
  /** La ligne telle que publiée */
  publie: { date: string; premierMinistre: string; texteTitre: string };
  /** Les valeurs corrigées */
  corrige: { date: string; seance: string | null };
  preuve: string;
}

export const CORRECTIONS_ENGAGEMENTS: readonly CorrectionEngagement[] = [
  {
    publie: { date: '2005-02-10', premierMinistre: 'Villepin', texteTitre: 'Égalité des chances' },
    corrige: { date: '2006-02-10', seance: '2006-02-09' },
    preuve:
      'Dominique de Villepin est Premier ministre depuis le 31/05/2005 (gouvernement de Villepin, 02/06/2005) : en février 2005, ' +
      'c’est Jean-Pierre Raffarin. Le projet de loi pour l’égalité des chances, déposé le 11/01/2006, devient la loi n° 2006-396 ' +
      'du 31 mars 2006 ; la ligne est rangée par la page entre les recours de 2004 et la fin de la XIIe législature. Seule l’année est fausse.',
  },
];

/** Applique les corrections ; rend les corrections qui n'ont reconnu aucune ligne. */
export function corrigerEngagements<T extends { date: string; seance: string | null; premierMinistre: string; texteTitre: string }>(
  lignes: T[],
): { lignes: T[]; nonAppliquees: CorrectionEngagement[] } {
  const appliquees = new Set<CorrectionEngagement>();
  const corrigees = lignes.map((l) => {
    const c = CORRECTIONS_ENGAGEMENTS.find(
      (x) => x.publie.date === l.date && x.publie.premierMinistre === l.premierMinistre && x.publie.texteTitre === l.texteTitre,
    );
    if (!c) return l;
    appliquees.add(c);
    return { ...l, date: c.corrige.date, seance: c.corrige.seance };
  });
  return { lignes: corrigees, nonAppliquees: CORRECTIONS_ENGAGEMENTS.filter((c) => !appliquees.has(c)) };
}
