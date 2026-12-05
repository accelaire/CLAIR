// =============================================================================
// Le sort du texte, pas celui de la mesure
// =============================================================================
//
// Un texte ou un amendement rejeté n'empêche pas la même mesure d'être prise
// autrement : par un autre texte, une autre législature, une décision du
// Gouvernement. Le résumé du sujet « Repas à un euro pour tous les étudiants »
// (proposition de loi rejetée le 9 février 2023) écrivait que « cette mesure ne
// sera pas appliquée » ; le repas à 1 € est ouvert à tous les étudiants depuis
// le 4 mai 2026, sur décision du Gouvernement. Les données parlementaires disent
// ce qu'est devenu le texte, jamais ce que deviendra la mesure.
// =============================================================================

/** Consigne commune aux prompts des scrutins, dossiers et sujets. */
export const REGLE_SORT_DU_TEXTE =
  '- Décris le sort du TEXTE (adopté, rejeté, modifié, en attente d\'examen), jamais celui de la mesure dans la réalité : ' +
  'un texte ou un amendement rejeté n\'empêche pas la même mesure d\'être prise par un autre texte ou par le Gouvernement. ' +
  'N\'écris jamais qu\'une mesure « ne sera pas appliquée », « ne verra pas le jour », « ne sera pas mise en place » ou « n\'entrera pas en vigueur » ; ' +
  'écris par exemple « le texte a été rejeté » ou « l\'amendement n\'a pas été intégré au texte ».';

const PREDICTION =
  /\bne\s+(?:sera|seront|serait|seraient)\s+(?:donc\s+)?pas\s+(?:non\s+plus\s+)?(?:appliqu|mis(?:e|es)?\s+en\s+(?:œ|oe)uvre|mis(?:e|es)?\s+en\s+place|instaur|généralis|étendu)|\bne\s+s['’]appliquer(?:a|ont|ait|aient)\s+pas|\bne\s+verr(?:a|ont|ait|aient)\s+pas\s+le\s+jour|\bn['’]entrer(?:a|ont|ait|aient)\s+pas\s+en\s+vigueur|\brester(?:a|ont|ait|aient)\s+lettre\s+morte|\bne\s+bénéficier(?:a|ont|ait|aient)\s+pas/i;

/**
 * Phrases qui prédisent ce que deviendra une mesure. Une disposition censurée
 * par le Conseil constitutionnel ne s'applique pas : c'est un fait, pas une
 * prédiction, la phrase n'est pas relevée.
 */
export function predictionsSurLaMesure(texte: string | null | undefined): string[] {
  if (!texte) return [];
  return texte
    .split(/(?<=[.!?])\s+/)
    .filter((phrase) => PREDICTION.test(phrase) && !/censur/i.test(phrase))
    .map((phrase) => phrase.trim());
}
