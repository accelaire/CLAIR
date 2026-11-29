import type { NatureQuestion, StatutQuestion } from './questions';

// Un lien du bloc « Questions reçues » (« 114 en attente depuis plus de deux
// mois ») mène à la liste des questions reçues, filtrée. La liste vit ailleurs
// dans la page (onglet en bas d'une fiche, fin de l'onglet d'un gouvernement,
// bas de la page d'un membre) et n'est parfois pas encore montée : la demande
// est gardée ici jusqu'à ce qu'elle la prenne, et annoncée par un événement
// si elle l'est déjà.

export interface DemandeQuestionsRecues {
  nature?: NatureQuestion;
  sort?: StatutQuestion | 'hors_delai';
  /**
   * Une partie seulement : un poste (au lieu du membre ou du gouvernement
   * entier), ou un domaine du gouvernement. `libelle` nomme la pastille.
   */
  partie?: { poste: string; libelle: string } | { domaine: string; libelle: string };
}

/** L'ancre de la liste : l'onglet d'une fiche, la section d'une page de membre. */
export const ANCRE_QUESTIONS_RECUES = 'questions-recues';
/** L'élément de la liste une fois montée. */
export const ID_LISTE_QUESTIONS_RECUES = 'liste-questions-recues';
const EVENEMENT = 'clair:questions-recues';

let enAttente: DemandeQuestionsRecues | null = null;

export function demanderQuestionsRecues(demande: DemandeQuestionsRecues): void {
  enAttente = demande;
  window.dispatchEvent(new CustomEvent(EVENEMENT));
}

/** La demande en attente, une seule fois. */
export function prendreDemande(): DemandeQuestionsRecues | null {
  const d = enAttente;
  enAttente = null;
  return d;
}

export function ecouterDemandes(rappel: (d: DemandeQuestionsRecues) => void): () => void {
  const surDemande = () => {
    const d = prendreDemande();
    if (d) rappel(d);
  };
  window.addEventListener(EVENEMENT, surDemande);
  return () => window.removeEventListener(EVENEMENT, surDemande);
}
