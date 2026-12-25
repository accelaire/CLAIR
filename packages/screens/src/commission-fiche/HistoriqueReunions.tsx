"use client";

import type { CommissionReunion, CommissionReunionsPage } from "@clair/data";
import { ErrorState, LoadingState } from "@clair/ui";
import { SuiteDeListe } from "../shared/liste-continue/SuiteDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import { pluriel } from "../shared/reunions/reunions.ts";
import classes from "./CommissionFicheScreen.module.css";
import { ReunionCommission } from "./ReunionCommission.tsx";

/** Réunions passées, les plus récentes d'abord, à défilement continu. */
export const HistoriqueReunions = ({
  slug,
  page,
  hrefFor,
  maintenant,
}: {
  slug: string;
  page: number;
  hrefFor: (page: number) => string;
  maintenant: Date;
}) => {
  const liste = useListeContinue<CommissionReunion, CommissionReunionsPage>(
    `/commissions/${encodeURIComponent(slug)}/reunions`,
    { passees: "true", page, limit: 20 },
  );

  if (liste.enAttente) {
    return <LoadingState label="Chargement des réunions passées…" variant="skeleton" lines={5} />;
  }
  if (liste.enErreur) {
    return (
      <ErrorState
        message="Les réunions passées n'ont pas pu être chargées."
        onRetry={liste.recharger}
      />
    );
  }
  if (liste.elements.length === 0) {
    return <p className={classes.vide}>Aucune réunion passée enregistrée pour cette commission.</p>;
  }
  return (
    <>
      <p className={classes.total}>
        {pluriel(liste.total, "réunion enregistrée", "réunions enregistrées")}
      </p>
      <ul className={classes.reunions}>
        {liste.elements.map((reunion) => (
          <ReunionCommission key={reunion.id} reunion={reunion} maintenant={maintenant} />
        ))}
      </ul>
      <div className={classes.suiteReunions}>
        <SuiteDeListe
          suite={liste.suite}
          hrefFor={hrefFor}
          fin="Toutes les réunions ont été chargées"
          avancement={`${pluriel(liste.elements.length, "réunion affichée", "réunions affichées")} sur ${liste.total.toLocaleString("fr-FR")}`}
        />
      </div>
    </>
  );
};
