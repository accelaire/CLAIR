"use client";

import type { Chambre, NatureQuestion } from "@clair/data";
import { useNavigation } from "@clair/ui";
import classes from "./ListeQuestions.module.css";
import { ListeQuestions } from "./ListeQuestions.tsx";

/**
 * L'onglet « Questions » d'une fiche : les questions écrites, orales sans débat et au Gouvernement
 * déposées par le parlementaire.
 */
export const QuestionsFiche = ({
  slug,
  chambre,
  deuxChambres = false,
  parNatureInitial,
}: {
  slug: string;
  chambre: Chambre;
  /** Élu passé par l'Assemblée et par le Sénat : le filtre de chambre est proposé. */
  deuxChambres?: boolean;
  /** Les comptes de la fiche (`stats.questionsParNature`). */
  parNatureInitial?: Record<NatureQuestion, number>;
}) => {
  const { Link } = useNavigation();
  return (
    <ListeQuestions
      chemin={`/${chambre === "senat" ? "senateurs" : "deputes"}/${encodeURIComponent(slug)}/questions`}
      parNatureInitial={parNatureInitial}
      filtreChambre={deuxChambres}
      note={
        <p className={classes.note}>
          Questions publiées au Journal officiel depuis la XIVe législature (juin 2012) à
          l’Assemblée et depuis 1978 au Sénat (avant juin 2017, le texte se lit sur le site de
          chaque chambre). Le délai de réponse va de la publication de la question à celle de la
          réponse ; le règlement des deux chambres donne un mois au ministre, renouvelable une fois.{" "}
          <Link href="/methodologie#questions">Méthodologie</Link>
        </p>
      }
    />
  );
};
