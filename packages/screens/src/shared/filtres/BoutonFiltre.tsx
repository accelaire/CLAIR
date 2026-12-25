import type { ReactNode } from "react";
import classes from "./BoutonFiltre.module.css";

export type BoutonFiltreProps = {
  actif: boolean;
  /** Couleur du bouton quand le filtre est actif. */
  ton: "orange" | "indigo";
  icone: ReactNode;
  /** Nombre de résultats, en pastille après le libellé. */
  compte?: number;
  onClick: () => void;
  children: ReactNode;
};

/** Filtre à deux états d'une liste (« Votes dissidents », « Votes publics », objet du vote). */
export const BoutonFiltre = ({
  actif,
  ton,
  icone,
  compte,
  onClick,
  children,
}: BoutonFiltreProps) => (
  <button
    type="button"
    className={classes.bouton}
    data-ton={ton}
    aria-pressed={actif}
    onClick={onClick}
  >
    {icone}
    {children}
    {compte === undefined ? null : (
      <span className={classes.compte}>{compte.toLocaleString("fr-FR")}</span>
    )}
  </button>
);
