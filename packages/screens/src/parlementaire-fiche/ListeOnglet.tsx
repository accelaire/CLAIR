"use client";

import type { Query } from "@clair/api-client";
import type { ApiPage } from "@clair/data";
import { ErrorState, LoadingState } from "@clair/ui";
import { type ReactNode, useEffect } from "react";
import { SuiteDeListe } from "../shared/liste-continue/SuiteDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import { formatNombre } from "../shared/parlementaires/chambre.ts";
import classes from "./Onglets.module.css";

type ListeOngletProps<T, R> = {
  /** Route de l'API, et requête de la page de l'URL (`page` compris). */
  path: string;
  query: Query & { page: string };
  initialData?: R;
  /** Ce qui est listé, au pluriel (« votes »), pour les messages. */
  nom: string;
  vide: string;
  pageHref: (page: number) => string;
  /** Clé d'un élément sans `id`. */
  cle?: (item: T) => string;
  /** Phrase au-dessus de la liste, tirée de la première réponse. */
  resume?: (reponse: R) => ReactNode;
  /** Reçoit le nombre total de résultats, une fois connu. */
  onTotal?: (total: number) => void;
  /** `rang` : position de l'élément dans la liste (0 pour le premier). */
  renderItem: (item: T, rang: number) => ReactNode;
};

/**
 * Liste d'un onglet de la fiche, à défilement continu : chargement, erreur récupérable, état vide.
 * La page de départ reste dans l'URL.
 */
export const ListeOnglet = <T extends object, R extends ApiPage<T> = ApiPage<T>>({
  path,
  query,
  initialData,
  nom,
  vide,
  pageHref,
  cle,
  resume,
  onTotal,
  renderItem,
}: ListeOngletProps<T, R>) => {
  const liste = useListeContinue<T, R>(path, query, { initialData, cle });
  const total = liste.enAttente || liste.enErreur ? undefined : liste.total;
  useEffect(() => {
    if (total !== undefined) onTotal?.(total);
  }, [total, onTotal]);
  if (liste.enAttente) {
    return <LoadingState label={`Chargement des ${nom}…`} variant="skeleton" lines={5} />;
  }
  if (liste.enErreur) {
    return (
      <ErrorState
        message={`Les ${nom} n'ont pas pu être chargés. Vérifiez votre connexion puis réessayez.`}
        onRetry={liste.recharger}
      />
    );
  }
  if (liste.elements.length === 0) {
    return (
      <p className={classes.vide} role="status">
        {vide}
      </p>
    );
  }
  return (
    <div>
      {resume && liste.premiereReponse ? (
        <p className={classes.resume}>{resume(liste.premiereReponse)}</p>
      ) : null}
      <ul className={classes.liste}>
        {liste.elements.map((item, rang) => (
          <li key={cle ? cle(item) : "id" in item ? String(item.id) : rang}>
            {renderItem(item, rang)}
          </li>
        ))}
      </ul>
      <div className={classes.suite}>
        <SuiteDeListe
          suite={liste.suite}
          hrefFor={pageHref}
          fin=""
          avancement={`${formatNombre(liste.elements.length)} ${nom} affichés sur ${formatNombre(liste.total)}`}
        />
      </div>
    </div>
  );
};
