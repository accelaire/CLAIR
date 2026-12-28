"use client";

import { Link } from "@clair/ui";
import { LoaderCircle } from "lucide-react";
import classes from "./SuiteDeListe.module.css";
import type { SuiteListe } from "./useListeContinue.ts";

export type SuiteDeListeProps = {
  suite: SuiteListe;
  /** Adresse d'une page de la liste, filtres compris. */
  hrefFor: (page: number) => string;
  /** Phrase de fin : « Tous les scrutins ont été chargés ». Absente : la liste s'arrête sans mot. */
  fin?: string;
  /** Avancement lu à chaque page chargée : « 40 scrutins affichés sur 1 500 ». */
  avancement: string;
};

/**
 * Bas d'une liste à défilement continu : « Chargement... », puis la phrase de fin, comme dans
 * apps/web. Le lien « Page suivante » est toujours dans le HTML (moteurs, lecteurs d'écran) ; il
 * s'affiche au focus clavier et quand le navigateur n'exécute pas de JavaScript.
 */
export const SuiteDeListe = ({ suite, hrefFor, fin, avancement }: SuiteDeListeProps) => (
  <div ref={suite.repere} className={classes.suite}>
    <p className="clair-visually-hidden" role="status">
      {avancement}
    </p>
    {suite.enCours ? (
      <p className={classes.chargement}>
        <LoaderCircle className={classes.rotation} aria-hidden="true" />
        Chargement...
      </p>
    ) : suite.enEchec ? (
      <p className={classes.message} role="alert">
        La suite n'a pas pu être chargée.{" "}
        <button type="button" className={classes.reessayer} onClick={suite.charger}>
          Réessayer
        </button>
      </p>
    ) : suite.prochaine === null && fin ? (
      <p className={classes.message}>{fin}</p>
    ) : null}
    {suite.prochaine === null ? null : (
      <Link href={hrefFor(suite.prochaine)} rel="next" className={classes.lien}>
        Page suivante
      </Link>
    )}
  </div>
);
