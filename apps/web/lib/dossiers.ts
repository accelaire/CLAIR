// =============================================================================
// États des dossiers législatifs
// =============================================================================

export const DOSSIER_ETAT_CONFIG: Record<string, { label: string; color: string; dotColor: string }> = {
  en_cours:  { label: 'En cours',   color: 'badge-en-cours',  dotColor: 'bg-amber-500' },
  adopte:    { label: 'Adopté',     color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400', dotColor: 'bg-blue-500' },
  rejete:    { label: 'Rejeté',     color: 'badge-rejete',    dotColor: 'bg-red-500' },
  promulgue: { label: 'Promulgué',  color: 'badge-promulgue', dotColor: 'bg-green-500' },
  caduc:     { label: 'Caduc',      color: 'badge-caduc',     dotColor: 'bg-gray-400' },
  fusionne:  { label: 'Fusionné',   color: 'badge-fusionne',  dotColor: 'bg-purple-500' },
  retire:    { label: 'Retiré',     color: 'badge-retire',    dotColor: 'bg-orange-500' },
};

export function getDossierEtat(etat: string | null | undefined) {
  if (!etat) return null;
  return DOSSIER_ETAT_CONFIG[etat] ?? { label: etat, color: 'badge-caduc', dotColor: 'bg-gray-400' };
}

// =============================================================================
// Libellés
// =============================================================================

/**
 * Les titres de dossiers commencent souvent par un complément en minuscule
 * (« relatif à la protection… ») : on les préfixe alors de la procédure
 * (« Proposition de loi relative à… ») pour obtenir une phrase lisible.
 */
export function formatDossierTitre(titre: string, procedureLibelle?: string | null): string {
  const firstChar = titre.charAt(0);
  if (firstChar !== firstChar.toUpperCase() && procedureLibelle) {
    return `${procedureLibelle} ${titre}`;
  }
  return titre;
}

/**
 * `titreCourt` est parfois un identifiant technique issu de la source
 * (`pjl_approbation_goteborg`) plutôt qu'un intitulé : c'est le cas de ~40 % des
 * dossiers portant des scrutins. Pour 2 016 dossiers (15e à 17e législature),
 * c'est même l'uid du dossier (`DLR5L17N53980`), ou un code (`PLFSS2024`,
 * `0000070001`). On ne s'en sert que s'il est présentable.
 */
export function dossierTitreCourtLisible(titreCourt: string | null | undefined): string | null {
  if (!titreCourt) return null;
  if (titreCourt.includes('_')) return null;
  if (/^[A-Z0-9]{8,}$/.test(titreCourt)) return null;
  return titreCourt;
}

/**
 * Titre d'un dossier dans une phrase : son intitulé s'il est complet (« Projet
 * de loi de finances pour 2026 »), le titre court quand il n'en est que la fin
 * (« pour 2026 », au Sénat, dont le titre court est « Budget 2026 »).
 */
export function dossierTitreCourant(d: { titre?: string | null; titreCourt?: string | null }): string {
  const complet = d.titre && /^\p{Lu}/u.test(d.titre) ? d.titre : null;
  return complet ?? dossierTitreCourtLisible(d.titreCourt) ?? d.titre ?? 'Dossier législatif';
}
