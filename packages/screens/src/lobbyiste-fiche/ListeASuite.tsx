"use client";

import type { ApiPage } from "@clair/data";
import { ErrorState, LoadingState } from "@clair/ui";
import type { ReactNode } from "react";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import classes from "./Fiche.module.css";

/** Encadré d'introduction d'une liste, avec l'adresse où signaler une erreur. */
export const Introduction = ({ children }: { children: ReactNode }) => (
  <p className={classes.introduction}>
    {children} Une erreur ? <a href="mailto:contact@clair.vote">contact@clair.vote</a>
  </p>
);

/** Liste de la fiche, chargée quand son onglet s'ouvre et prolongée à la demande. */
export const ListeASuite = <T extends object>({
  chemin,
  filtres = {},
  limite = 20,
  cle,
  erreur = "Cette liste n'a pas pu être chargée.",
  introduction,
  children,
}: {
  chemin: string;
  filtres?: Record<string, string>;
  limite?: number;
  cle: (ligne: T) => string;
  erreur?: string;
  introduction: ReactNode;
  children: (lignes: T[]) => ReactNode;
}) => {
  const liste = useListeContinue<T, ApiPage<T>>(
    chemin,
    { ...filtres, page: 1, limit: limite },
    { cle },
  );
  if (liste.enErreur) return <ErrorState message={erreur} onRetry={liste.recharger} />;
  if (liste.enAttente) return <LoadingState label="Chargement…" />;
  const { suite, elements } = liste;
  const reste = liste.total - elements.length;
  return (
    <div className={classes.liste}>
      {introduction}
      {children(elements)}
      {suite.enEchec ? (
        <p role="alert" className={classes.echec}>
          La suite n'a pas pu être chargée.
        </p>
      ) : null}
      {suite.prochaine === null ? null : (
        <button
          type="button"
          className={classes.suite}
          onClick={suite.charger}
          disabled={suite.enCours}
        >
          {suite.enCours ? "Chargement…" : `Voir la suite (${reste.toLocaleString("fr-FR")})`}
        </button>
      )}
    </div>
  );
};
