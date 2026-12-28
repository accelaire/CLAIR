"use client";

import { ErrorState, LoadingState, Pagination } from "@clair/ui";
import type { ReactNode } from "react";
import { pluriel } from "../scrutins.ts";
import classes from "./ResultatsDeListe.module.css";
import { SuiteDeListe } from "./SuiteDeListe.tsx";
import type { useListeContinue } from "./useListeContinue.ts";

export type ResultatsDeListeProps = {
  /** Ce que rend `useListeContinue`. */
  liste: Omit<ReturnType<typeof useListeContinue>, "premiereReponse">;
  /** Adresse d'une page de la liste, filtres compris. */
  hrefFor: (page: number) => string;
  textes: {
    /** « Chargement des scrutins… » */
    chargement: string;
    /** « Une erreur est survenue lors du chargement des scrutins. » */
    erreur: string;
    /** « Tous les scrutins ont été chargés » */
    fin: string;
    /** Singulier et pluriel de l'avancement : `["scrutin affiché", "scrutins affichés"]`. */
    affiches: [string, string];
  };
  /** Nom de la pagination, sous la liste. Absent : pas de liens de pages (liste filtrée). */
  pages?: string | false;
  /** Nombre de résultats, au-dessus de la liste. */
  compte?: ReactNode;
  /** 12 px entre les éléments au lieu de 16. */
  serree?: boolean;
  /** Ce qui s'affiche quand rien ne correspond. */
  vide: ReactNode;
  /** Les éléments, chacun un `<li>`. */
  children: ReactNode;
};

/** Résultats d'un écran de liste : chargement, erreur, liste vide, ou la liste et sa suite. */
export const ResultatsDeListe = ({
  liste,
  hrefFor,
  textes,
  pages,
  compte,
  serree,
  vide,
  children,
}: ResultatsDeListeProps) => {
  if (liste.enAttente) return <LoadingState label={textes.chargement} variant="cards" lines={5} />;
  if (liste.enErreur) return <ErrorState message={textes.erreur} onRetry={liste.recharger} />;
  if (liste.elements.length === 0) return vide;

  return (
    <>
      {compte ? (
        <p className={classes.compte} aria-live="polite">
          {compte}
        </p>
      ) : null}
      <ul className={classes.liste} data-serree={serree || undefined}>
        {children}
      </ul>
      <SuiteDeListe
        suite={liste.suite}
        hrefFor={hrefFor}
        fin={textes.fin}
        avancement={`${pluriel(liste.elements.length, ...textes.affiches)} sur ${liste.total.toLocaleString("fr-FR")}`}
      />
      {pages ? (
        <div className={classes.pagination}>
          <Pagination page={liste.page} total={liste.totalPages} hrefFor={hrefFor} label={pages} />
        </div>
      ) : null}
    </>
  );
};
