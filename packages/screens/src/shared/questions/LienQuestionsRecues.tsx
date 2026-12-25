"use client";

import type { MouseEvent, ReactNode } from "react";
import {
  ANCRE_QUESTIONS_RECUES,
  type DemandeQuestionsRecues,
  demanderQuestionsRecues,
  ID_LISTE_QUESTIONS_RECUES,
} from "./demande.ts";
import classes from "./QuestionsPostes.module.css";

/**
 * Un lien vers la liste des questions reçues, filtrée par `demande`. Liste déjà à l'écran : on y
 * descend. Sinon l'ancre ouvre l'onglet de la fiche, qui prend la demande. `apparence` : `pointille`
 * dans un chiffre, `lien` pour « Ses questions » et « Voir les 128 questions ».
 */
export const LienQuestionsRecues = ({
  demande = {},
  apparence = "pointille",
  children,
}: {
  demande?: DemandeQuestionsRecues;
  apparence?: "pointille" | "lien";
  children: ReactNode;
}) => {
  const surClic = (event: MouseEvent<HTMLAnchorElement>) => {
    demanderQuestionsRecues(demande);
    const liste = document.getElementById(ID_LISTE_QUESTIONS_RECUES);
    if (!liste) return;
    event.preventDefault();
    const sobre = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    liste.scrollIntoView({ behavior: sobre ? "auto" : "smooth", block: "start" });
    // Le clavier et le lecteur d'écran suivent le défilement.
    liste.focus({ preventScroll: true });
  };
  return (
    <a href={`#${ANCRE_QUESTIONS_RECUES}`} onClick={surClic} className={classes[apparence]}>
      {children}
    </a>
  );
};
