/**
 * Un seul libellé par secteur HATVP.
 *
 * Les deux vocabulaires de la HATVP (secteurs d'activité des représentants,
 * domaines d'intervention des actions) écrivent parfois le même secteur avec ou
 * sans accent : « Education, enseignement, formation » et « Éducation,
 * enseignement, formation » donnent le même identifiant. Chaque libellé était
 * écrit à son tour sur la même ligne, qui changeait donc deux fois par passage.
 *
 * On retient la graphie la plus accentuée (la plus soignée), puis, à égalité,
 * la première dans l'ordre lexical : le choix ne dépend pas de l'ordre des
 * fichiers.
 */
export function libelleRetenu(libelles: Iterable<string>): string {
  const accents = (l: string) => l.normalize('NFD').replace(/[^̀-ͯ]/g, '').length;
  const tries = [...libelles].sort((a, b) => accents(b) - accents(a) || (a < b ? -1 : a > b ? 1 : 0));
  const premier = tries[0];
  if (premier === undefined) throw new Error('libelleRetenu : aucun libellé');
  return premier;
}

/**
 * Les domaines d'intervention des activités abrègent parfois les secteurs
 * d'activité des organisations : un seul identifiant pour les deux.
 */
const SECTEURS_ABREGES: Record<string, string> = {
  'Agriculture': 'Agriculture, agroalimentaire',
  'Banques, assurances, secteur financier': 'Banques, assurances, secteur financier et extra financier',
  'Construction': 'Construction, logement, aménagement du territoire',
  'Education': 'Education, enseignement, formation',
  'Enseignement supérieur': 'Enseignement supérieur, recherche, innovation',
  'Sports': 'Sports, loisirs, tourisme',
};

export function libelleComplet(libelle: string): string {
  const l = libelle.trim();
  return SECTEURS_ABREGES[l] ?? l;
}

/** « Banques, assurances » → « banques-assurances », clé de la table `secteurs`. */
export function identifiantSecteur(libelle: string): string {
  return libelleComplet(libelle)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
