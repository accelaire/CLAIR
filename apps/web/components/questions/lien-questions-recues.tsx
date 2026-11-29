'use client';

import type { MouseEvent, ReactNode } from 'react';
import {
  ANCRE_QUESTIONS_RECUES,
  ID_LISTE_QUESTIONS_RECUES,
  demanderQuestionsRecues,
  type DemandeQuestionsRecues,
} from '@/lib/questions-recues-demande';

/**
 * Un lien vers la liste des questions reçues, filtrée par `demande`. Liste
 * déjà à l'écran (page d'un gouvernement, d'un membre, onglet ouvert) : on y
 * descend. Sinon l'ancre ouvre l'onglet de la fiche, qui prend la demande.
 * Sans JavaScript, l'ancre seule mène à la liste, sans filtre.
 */
export function LienQuestionsRecues({
  demande = {},
  children,
  className = 'underline decoration-dotted underline-offset-2 hover:text-primary',
  titre,
}: {
  demande?: DemandeQuestionsRecues;
  children: ReactNode;
  className?: string;
  titre?: string;
}) {
  const surClic = (e: MouseEvent<HTMLAnchorElement>) => {
    demanderQuestionsRecues(demande);
    const liste = document.getElementById(ID_LISTE_QUESTIONS_RECUES);
    if (liste) {
      e.preventDefault();
      liste.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };
  return (
    <a href={`#${ANCRE_QUESTIONS_RECUES}`} onClick={surClic} className={className} title={titre}>
      {children}
    </a>
  );
}
