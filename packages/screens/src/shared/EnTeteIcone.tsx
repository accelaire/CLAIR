import type { ReactNode } from "react";
import classes from "./EnTeteIcone.module.css";

export type EnTeteIconeProps = {
  /** Icône décorative, à gauche du titre et de sa phrase. */
  icone: ReactNode;
  titre: string;
  description?: ReactNode;
  /** Ligne de sources, sous l'ensemble. */
  sources?: ReactNode;
};

/** En-tête de page à icône des listes d'organes (commissions, gouvernements), comme dans apps/web. */
export const EnTeteIcone = ({ icone, titre, description, sources }: EnTeteIconeProps) => (
  <header>
    <div className={classes.rangee}>
      <span className={classes.icone} aria-hidden="true">
        {icone}
      </span>
      <div>
        <h1 className={classes.titre}>{titre}</h1>
        {description ? <p className={classes.description}>{description}</p> : null}
      </div>
    </div>
    {sources ? <div className={classes.sources}>{sources}</div> : null}
  </header>
);
