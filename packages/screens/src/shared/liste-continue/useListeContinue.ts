"use client";

import { type Query, useApiPages } from "@clair/api-client";
import { type ApiPage, pageOf } from "@clair/data";
import { useCallback, useRef } from "react";

/** Distance au bas de la liste, en pixels, à partir de laquelle la suite se charge. */
const AVANCE = 200;

const pageSuivante = (reponse: ApiPage<unknown>) => {
  const { page, totalPages } = pageOf(reponse);
  return page < totalPages ? page + 1 : null;
};

/** Clé d'un élément : son `id`, sauf si l'appelant en donne une autre (les votes par dossier). */
const cleParDefaut = (element: object) => ("id" in element ? element.id : element);

/**
 * Liste de l'API à défilement continu, comme les listes de apps/web : la page de l'URL d'abord
 * (`initialData`, rendue par le serveur), puis les suivantes à mesure que le bas approche. `query`
 * est la requête de la première page, `page` compris. `repere` se pose sur l'élément placé après
 * la liste : `SuiteDeListe` le fait.
 */
export const useListeContinue = <T extends object, R extends ApiPage<T> = ApiPage<T>>(
  path: string,
  { page: depart, ...filtres }: Query & { page: number | string },
  { initialData, cle = cleParDefaut }: { initialData?: R; cle?: (element: T) => unknown } = {},
) => {
  const liste = useApiPages<R>(path, filtres, {
    page: Number(depart),
    suivante: pageSuivante,
    initialData,
  });
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = liste;

  const observateur = useRef<IntersectionObserver | null>(null);
  // Après un échec, seul le bouton « Réessayer » relance : le repère reste visible et bouclerait.
  const actif = hasNextPage && !isFetching && !isFetchNextPageError;
  const repere = useCallback(
    (element: HTMLElement | null) => {
      observateur.current?.disconnect();
      observateur.current = null;
      if (!element || !actif || typeof IntersectionObserver === "undefined") return;
      observateur.current = new IntersectionObserver(
        ([entree]) => {
          if (entree?.isIntersecting) fetchNextPage();
        },
        { rootMargin: `${AVANCE}px` },
      );
      observateur.current.observe(element);
    },
    [actif, fetchNextPage],
  );

  const pages = (liste.data?.pages ?? []).map((reponse) => pageOf<T>(reponse));
  const premiere = pages[0];
  // Une ligne ajoutée entre deux lectures décale les pages : un même élément n'est montré qu'une fois.
  const elements = [
    ...new Map(pages.flatMap(({ items }) => items).map((item) => [cle(item), item])).values(),
  ];

  return {
    elements,
    /** Première réponse entière, pour ce que ses métadonnées ajoutent au total. */
    premiereReponse: liste.data?.pages[0],
    total: premiere?.total ?? 0,
    /** Première page affichée (celle de l'URL) et nombre de pages, pour `Pagination`. */
    page: premiere?.page ?? Number(depart),
    totalPages: premiere?.totalPages ?? 0,
    enAttente: liste.isPending,
    /** Rien n'a pu être chargé ; l'échec d'une page suivante est dans `suite`. */
    enErreur: liste.isError && !premiere,
    recharger: () => liste.refetch(),
    suite: {
      repere,
      enCours: liste.isFetchingNextPage,
      enEchec: isFetchNextPageError,
      /** Prochaine page à charger ; `null` quand tout est affiché. */
      prochaine: hasNextPage ? (pages.at(-1)?.page ?? 0) + 1 : null,
      charger: () => {
        fetchNextPage();
      },
    },
  };
};

export type SuiteListe = ReturnType<typeof useListeContinue>["suite"];
