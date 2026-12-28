import type { StatutQuestion } from "@clair/data";
import classes from "./ListeQuestions.module.css";
import { LIBELLES_STATUT_QUESTION } from "./questions.ts";

/** Pastille du sort d'une question. */
export const PastilleStatut = ({ statut }: { statut: StatutQuestion }) => (
  <span className={classes.statut} data-statut={statut}>
    {LIBELLES_STATUT_QUESTION[statut] ?? statut}
  </span>
);
