// =============================================================================
// Ce que coûte un appel à un modèle, au tarif public
// =============================================================================
//
// Sert à estimer `llm_appels.cout_estime` (D10 de SPEC-A-LA-UNE) : une
// estimation, pas une facture. Les prix sont ceux de la grille publique du
// fournisseur, en dollars US par million de jetons, relevés à la date
// indiquée : un modèle ajouté ici porte sa date de relevé. Un modèle absent du
// barème donne un coût nul (null), jamais un prix deviné.
// =============================================================================

interface Tarif {
  /** $ par million de jetons d'entrée */
  entree: number;
  /** $ par million de jetons de sortie */
  sortie: number;
  /** Date du relevé sur la grille publique */
  releve: string;
}

export const TARIFS: Record<string, Tarif> = {
  // docs.mistral.ai, fiche du modèle mistral-embed (0,10 $/M), relevé le 12/12/2026
  'mistral-embed': { entree: 0.1, sortie: 0, releve: '2026-12-12' },
  // docs.mistral.ai/inference/pricing, relevé le 13/12/2026 : Mistral Small 4
  // (mistral-small-2603, alias mistral-small-latest) et Mistral Large 4
  // (mistral-large-4-0, alias mistral-large-latest). Les jetons de
  // raisonnement sont des jetons de sortie.
  'mistral-small-2603': { entree: 0.15, sortie: 0.6, releve: '2026-12-13' },
  'mistral-large-4-0': { entree: 0.7, sortie: 2.1, releve: '2026-12-13' },
};

/** Coût estimé d'un appel, en dollars US ; null si le modèle n'est pas au barème. */
export function coutEstime(modele: string, jetonsEntree: number, jetonsSortie = 0): number | null {
  const t = TARIFS[modele];
  if (!t) return null;
  return (jetonsEntree * t.entree + jetonsSortie * t.sortie) / 1_000_000;
}
