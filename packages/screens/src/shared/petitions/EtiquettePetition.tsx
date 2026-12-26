import type { ReactNode } from "react";
import classes from "./EtiquettePetition.module.css";
import type { TonEtiquette } from "./petitions.ts";

export type EtiquettePetitionProps = {
  /** Étape du parcours, chambre ou collecte ouverte. */
  ton: TonEtiquette | "assemblee" | "senat" | "emeraude";
  /** `carte` (12 px), `fiche` (14 px, en pilule) ou `etape` (11 px, dans le parcours). */
  taille?: "carte" | "fiche" | "etape";
  children: ReactNode;
};

/** Étiquette d'une pétition : chambre, collecte ou étape. Le texte dit toujours l'information. */
export const EtiquettePetition = ({ ton, taille = "carte", children }: EtiquettePetitionProps) => (
  <span className={classes.etiquette} data-ton={ton} data-taille={taille}>
    {children}
  </span>
);
