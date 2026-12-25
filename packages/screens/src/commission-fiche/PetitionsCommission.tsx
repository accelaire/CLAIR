"use client";

import type { PetitionResume, PetitionsResponse } from "@clair/data";
import { type ActiveFilter, ErrorState, FilterBar, LoadingState } from "@clair/ui";
import { NativeSelect } from "@mantine/core";
import { jourAParis } from "../shared/gouvernements/gouvernements.ts";
import { SuiteDeListe } from "../shared/liste-continue/SuiteDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import { PetitionCard } from "../shared/petitions/PetitionCard.tsx";
import { OPTIONS_TRI_PETITIONS } from "../shared/petitions/tri.ts";
import { pluriel } from "../shared/reunions/reunions.ts";
import classes from "./CommissionFicheScreen.module.css";
import { type CommissionFicheParams, parseCommissionFicheParams } from "./params.ts";

/**
 * Pétitions renvoyées à la commission (Assemblée nationale ; le Sénat ne les attribue pas à une
 * commission), les plus signées d'abord. Filtre, tri et page dans l'URL.
 */
export const PetitionsCommission = ({
  slug,
  params,
  maintenant,
  update,
  hrefFor,
}: {
  slug: string;
  params: CommissionFicheParams;
  /** Instant de référence (ms) : étapes à venir. */
  maintenant: number;
  /** Change un filtre (retour en page 1). */
  update: (patch: Partial<CommissionFicheParams>) => void;
  hrefFor: (page: number) => string;
}) => {
  const jour = jourAParis(maintenant);
  const liste = useListeContinue<PetitionResume, PetitionsResponse>(
    "/petitions",
    {
      commission: slug,
      sort: params.sort,
      suivies: params.suivies ? "true" : null,
      page: params.page,
      limit: 20,
    },
    { cle: ({ chambre, numero }) => `${chambre}-${numero}` },
  );
  const actifs: ActiveFilter[] = params.suivies
    ? [
        {
          id: "suivies",
          label: "Pétitions suivies",
          onRemove: () => update({ suivies: false }),
        },
      ]
    : [];

  return (
    <>
      <div className={classes.filtres}>
        <FilterBar
          label="Filtrer les pétitions"
          activeFilters={actifs}
          onReset={() => update({ suivies: false })}
          search={
            <p className={classes.compte} aria-live="polite">
              {liste.total > 0 ? pluriel(liste.total, "pétition") : ""}
            </p>
          }
        >
          <NativeSelect
            label="Pétitions suivies"
            value={params.suivies ? "true" : ""}
            onChange={(event) => update({ suivies: event.currentTarget.value === "true" })}
            data={[
              { value: "", label: "Toutes les pétitions" },
              { value: "true", label: "Suivies : 10 000 signatures ou en commission" },
            ]}
          />
          <NativeSelect
            label="Tri"
            value={params.sort}
            onChange={(event) =>
              update({ sort: parseCommissionFicheParams({ sort: event.currentTarget.value }).sort })
            }
            data={OPTIONS_TRI_PETITIONS}
          />
        </FilterBar>
      </div>

      {liste.enAttente ? (
        <LoadingState label="Chargement des pétitions…" variant="skeleton" lines={5} />
      ) : liste.enErreur ? (
        <ErrorState message="Erreur lors du chargement des pétitions." onRetry={liste.recharger} />
      ) : liste.elements.length === 0 ? (
        <p className={classes.vide}>Aucune pétition ne correspond.</p>
      ) : (
        <>
          <ul className={classes.dossiers}>
            {liste.elements.map((petition) => (
              <li key={`${petition.chambre}-${petition.numero}`}>
                <PetitionCard petition={petition} jour={jour} avecCommission={false} />
              </li>
            ))}
          </ul>
          <SuiteDeListe
            suite={liste.suite}
            hrefFor={hrefFor}
            fin="Toutes les pétitions ont été chargées"
            avancement={`${pluriel(liste.elements.length, "pétition affichée", "pétitions affichées")} sur ${liste.total.toLocaleString("fr-FR")}`}
          />
        </>
      )}
    </>
  );
};
