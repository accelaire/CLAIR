// =============================================================================
// 49.3 et motions de censure de 1959 à juin 2017 : les fichiers du dépôt
// =============================================================================
//
// Importés : le build les intègre au bundle, l'image Docker n'a rien à copier.
// Module à part pour que `construire.ts`, qui les écrit, ne les importe pas.
// =============================================================================

import engagementsJson from './engagements.json';
import motionsSpontaneesJson from './motions-spontanees.json';
import type { CensureHistorique, EngagementHistorique, MotionSpontaneeHistorique } from './historique';

export function lireCensureHistorique(): CensureHistorique {
  return {
    engagements: engagementsJson as EngagementHistorique[],
    motionsSpontanees: motionsSpontaneesJson as MotionSpontaneeHistorique[],
  };
}
