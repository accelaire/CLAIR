"use client";

import type { SearchCategorie } from "@clair/data";
import { useCallback, useEffect } from "react";
import { type IssueRecherche, mesurer } from "./mesure.ts";

/** Durée sans nouvelle frappe après laquelle une recherche est tenue pour voulue. */
const DELAI_RECHERCHE_POSEE_MS = 2000;

// Hors du composant : revenir à la liste après avoir ouvert un résultat remonte la page, sans que
// ce soit une nouvelle recherche. Reste en mémoire, jamais envoyé.
let derniereComptee: string | null = null;

/**
 * Compte les recherches, une fois chacune et sans les mots tapés.
 *
 * La page cherche à chaque frappe : « mau », « maure », « maurel » feraient trois recherches, dont
 * deux que personne n'a voulues. Une recherche compte quand son résultat est resté affiché deux
 * secondes, ou dès qu'un résultat est ouvert.
 *
 * `issue` est `undefined` tant que la réponse manque (chargement, erreur). Renvoie la fonction à
 * appeler à l'ouverture d'un résultat.
 */
export const useMesureRecherche = (recherche: string, issue: IssueRecherche | undefined) => {
  const compter = useCallback(() => {
    if (!issue || derniereComptee === recherche) return;
    derniereComptee = recherche;
    mesurer("Recherche", { resultat: issue });
  }, [recherche, issue]);

  useEffect(() => {
    if (!issue) return;
    const minuteur = setTimeout(compter, DELAI_RECHERCHE_POSEE_MS);
    return () => clearTimeout(minuteur);
  }, [compter, issue]);

  return useCallback(
    (categorie: SearchCategorie, place: "meilleur" | "liste") => {
      compter();
      mesurer("Résultat de recherche", { categorie, place });
    },
    [compter],
  );
};
