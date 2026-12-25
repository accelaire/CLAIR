import type { NatureQuestion, StatutQuestion } from "@clair/data";

/**
 * Un lien du bloc « Questions reçues » mène à la liste des questions reçues, filtrée. La liste vit
 * ailleurs dans la page et n'est parfois pas encore montée : la demande est gardée ici jusqu'à ce
 * qu'elle la prenne, et annoncée par un événement si elle l'est déjà.
 */
export type DemandeQuestionsRecues = {
  nature?: NatureQuestion;
  sort?: StatutQuestion | "hors_delai";
  /** Un poste ou un domaine seulement ; `libelle` nomme la pastille. */
  partie?: { poste: string; libelle: string } | { domaine: string; libelle: string };
};

/** L'ancre de la liste : l'onglet d'une fiche, la section d'une page de membre. */
export const ANCRE_QUESTIONS_RECUES = "questions-recues";
/** L'élément de la liste une fois montée. */
export const ID_LISTE_QUESTIONS_RECUES = "liste-questions-recues";
const EVENEMENT = "clair:questions-recues";

let enAttente: DemandeQuestionsRecues | null = null;

export const demanderQuestionsRecues = (demande: DemandeQuestionsRecues): void => {
  enAttente = demande;
  window.dispatchEvent(new CustomEvent(EVENEMENT));
};

/** La demande en attente, une seule fois. */
export const prendreDemande = (): DemandeQuestionsRecues | null => {
  const demande = enAttente;
  enAttente = null;
  return demande;
};

export const ecouterDemandes = (rappel: (demande: DemandeQuestionsRecues) => void) => {
  const surDemande = () => {
    const demande = prendreDemande();
    if (demande) rappel(demande);
  };
  window.addEventListener(EVENEMENT, surDemande);
  return () => window.removeEventListener(EVENEMENT, surDemande);
};
