import type { QuestionsDuMembre } from "@clair/data";
import { ArrowRight, CircleHelp } from "lucide-react";
import { LienQuestionsRecues } from "./LienQuestionsRecues.tsx";
import classes from "./QuestionsPostes.module.css";
import { MarqueQuestionsPartielles, ResumeQuestions } from "./QuestionsPostes.tsx";
import { totalRecues } from "./questions.ts";

/**
 * Les questions reçues par un membre du Gouvernement sur l'ensemble de ses postes. Rien sans
 * question reçue. Le détail par poste est sur la frise du parcours (`LigneQuestionsPoste`), la liste
 * en bas de page (`QuestionsRecuesListe`), où mènent ses liens.
 */
export const QuestionsMembre = ({
  reponse,
  titre = "Questions reçues",
}: {
  reponse: QuestionsDuMembre;
  /** Sur une fiche de parlementaire : « Questions reçues au Gouvernement ». */
  titre?: string;
}) => {
  const { total, postes, couvertureQuestions } = reponse.data;
  const aPart = total?.deduites && !total.deduites.comptees ? total.deduites.nombre : 0;
  const nombre = totalRecues(total) + aPart;
  if (!total || nombre === 0) return null;
  // Un parcours qui compte un poste terminé se lit caduques comprises : hors caduques, son taux
  // cacherait les questions restées sans réponse.
  const unPosteTermine = postes.some((poste) => poste.questions && poste.dateFin !== null);
  return (
    <section aria-labelledby="titre-questions-recues" className={classes.membre}>
      <div className={classes.enteteMembre}>
        <h2 id="titre-questions-recues" className={classes.titreMembre}>
          <CircleHelp aria-hidden="true" />
          {titre}
        </h2>
        <span className={classes.voir}>
          <LienQuestionsRecues apparence="lien">
            Voir les {nombre.toLocaleString("fr-FR")} questions
            <ArrowRight aria-hidden="true" />
          </LienQuestionsRecues>
        </span>
        <MarqueQuestionsPartielles couverture={couvertureQuestions} />
      </div>
      <ResumeQuestions stats={total} termine={unPosteTermine} />
    </section>
  );
};
