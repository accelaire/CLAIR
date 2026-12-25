import type { LucideIcon } from "lucide-react";
import classes from "./GroupeFicheScreen.module.css";

/** Titre d'une partie de la fiche, précédé d'une icône bleue. */
export const TitreSection = ({
  id,
  icone: Icone,
  children,
}: {
  id: string;
  icone: LucideIcon;
  children: string;
}) => (
  <h2 id={id} className={classes.titreSection}>
    <Icone aria-hidden="true" />
    {children}
  </h2>
);

/** Carte grise d'une partie sans donnée. */
export const SansDonnee = ({ icone: Icone, children }: { icone: LucideIcon; children: string }) => (
  <div className={classes.sansDonnee}>
    <Icone aria-hidden="true" />
    <p>{children}</p>
  </div>
);
