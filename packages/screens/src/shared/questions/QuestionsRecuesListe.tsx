"use client";

import type { NatureQuestion } from "@clair/data";
import { X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  type DemandeQuestionsRecues,
  ecouterDemandes,
  ID_LISTE_QUESTIONS_RECUES,
  prendreDemande,
} from "./demande.ts";
import classes from "./ListeQuestions.module.css";
import { ListeQuestions } from "./ListeQuestions.tsx";

type Etat = { demande: DemandeQuestionsRecues; version: number };

/**
 * La liste des questions reçues par un membre du Gouvernement ou par un gouvernement : onglet en
 * bas d'une fiche, fin de l'onglet d'un gouvernement, bas de la page d'un membre. Les liens du bloc
 * « Questions reçues » y mènent avec un filtre (`LienQuestionsRecues`).
 */
export const QuestionsRecuesListe = ({
  portee,
  parNature,
}: {
  /** `{ membre: slug }` ou `{ gouvernement: slug }`. */
  portee: { membre: string } | { gouvernement: string };
  parNature?: Record<NatureQuestion, number>;
}) => {
  // Chaque demande repart de ses propres filtres : la version remonte la liste.
  const [{ demande, version }, setEtat] = useState<Etat>({ demande: {}, version: 0 });
  const appliquer = useCallback(
    (suivante: DemandeQuestionsRecues) =>
      setEtat((etat) => ({ demande: suivante, version: etat.version + 1 })),
    [],
  );
  useEffect(() => {
    // La demande d'un lien cliqué avant le montage (onglet fermé), puis celles qui suivent.
    const enAttente = prendreDemande();
    if (enAttente) appliquer(enAttente);
    return ecouterDemandes(appliquer);
  }, [appliquer]);

  const { partie } = demande;
  const params: Record<string, string> = !partie
    ? { ...portee }
    : "poste" in partie
      ? { poste: partie.poste }
      : { ...portee, domaine: partie.domaine };
  return (
    <section
      id={ID_LISTE_QUESTIONS_RECUES}
      className={classes.recues}
      tabIndex={-1}
      aria-label="Liste des questions reçues"
    >
      {partie ? (
        <p className={classes.partie}>
          <span>Questions reçues par le {"poste" in partie ? "poste" : "domaine"} :</span>
          <span className={classes.pastillePartie}>
            {partie.libelle}
            <button
              type="button"
              aria-label="Revenir à toutes les questions reçues"
              onClick={() => appliquer({})}
            >
              <X aria-hidden="true" />
            </button>
          </span>
        </p>
      ) : null}
      <ListeQuestions
        key={version}
        chemin="/questions"
        params={params}
        parNatureInitial={partie ? undefined : parNature}
        natureInitiale={demande.nature}
        sortInitial={demande.sort}
        avecHorsDelai
        filtreChambre
      />
    </section>
  );
};
