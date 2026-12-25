"use client";

import type { CommissionDossier, CommissionDossiersPage } from "@clair/data";
import {
  type ActiveFilter,
  DateRangePicker,
  DossierCard,
  ErrorState,
  FilterBar,
  LoadingState,
  STATUTS,
} from "@clair/ui";
import { NativeSelect } from "@mantine/core";
import { SuiteDeListe } from "../shared/liste-continue/SuiteDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import { jourCourt, pluriel } from "../shared/reunions/reunions.ts";
import classes from "./CommissionFicheScreen.module.css";
import { type CommissionFicheParams, ETATS_DOSSIER } from "./params.ts";

const ROLES = {
  fond: { label: "Saisie au fond", aide: "Commission principale qui examine le texte" },
  avis: { label: "Saisie pour avis", aide: "Commission qui rend un avis consultatif" },
} as const;

/**
 * Textes dont la commission a été saisie (au fond ou pour avis), filtrables par rôle, état et
 * période de dépôt ; filtres et page dans l'URL.
 */
export const DossiersCommission = ({
  slug,
  params,
  update,
  hrefFor,
}: {
  slug: string;
  params: CommissionFicheParams;
  /** Change un filtre (retour en page 1). */
  update: (patch: Partial<CommissionFicheParams>) => void;
  hrefFor: (page: number) => string;
}) => {
  const liste = useListeContinue<CommissionDossier, CommissionDossiersPage>(
    `/commissions/${encodeURIComponent(slug)}/dossiers`,
    {
      role: params.role,
      etat: params.etat,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      page: params.page,
      limit: 20,
    },
    // Un même texte peut être saisi au fond et pour avis.
    { cle: (dossier) => `${dossier.uid}-${dossier.role}` },
  );

  const actifs: ActiveFilter[] = [
    params.role
      ? {
          id: `role=${params.role}`,
          label: `Rôle : ${ROLES[params.role].label}`,
          onRemove: () => update({ role: "" }),
        }
      : null,
    params.etat
      ? {
          id: `etat=${params.etat}`,
          label: `État : ${STATUTS[params.etat].label}`,
          onRemove: () => update({ etat: "" }),
        }
      : null,
    params.dateFrom || params.dateTo
      ? {
          id: "periode",
          label: `Déposés${params.dateFrom ? ` depuis le ${jourCourt(`${params.dateFrom}T12:00:00Z`)}` : ""}${params.dateTo ? ` jusqu'au ${jourCourt(`${params.dateTo}T12:00:00Z`)}` : ""}`,
          onRemove: () => update({ dateFrom: "", dateTo: "" }),
        }
      : null,
  ].filter((filtre): filtre is ActiveFilter => filtre !== null);
  const effacer = () => update({ role: "", etat: "", dateFrom: "", dateTo: "" });

  return (
    <>
      <div className={classes.filtres}>
        <FilterBar
          label="Filtrer les textes"
          activeFilters={actifs}
          onReset={effacer}
          search={
            <p className={classes.compte} aria-live="polite">
              {liste.total > 0 ? pluriel(liste.total, "dossier") : ""}
            </p>
          }
        >
          <DateRangePicker
            label="Date de dépôt"
            placeholder="Déposé entre…"
            value={{ from: params.dateFrom || null, to: params.dateTo || null }}
            onChange={({ from, to }) => update({ dateFrom: from ?? "", dateTo: to ?? "" })}
          />
          <NativeSelect
            label="Rôle de la commission"
            value={params.role}
            onChange={(event) => {
              const role = event.currentTarget.value;
              update({ role: role === "fond" || role === "avis" ? role : "" });
            }}
            data={[
              { value: "", label: "Tous les rôles" },
              { value: "fond", label: ROLES.fond.label },
              { value: "avis", label: ROLES.avis.label },
            ]}
          />
          <NativeSelect
            label="État du texte"
            value={params.etat}
            onChange={(event) => {
              const etat = event.currentTarget.value;
              update({ etat: ETATS_DOSSIER.find((valeur) => valeur === etat) ?? "" });
            }}
            data={[
              { value: "", label: "Tous les états" },
              ...ETATS_DOSSIER.map((etat) => ({ value: etat, label: STATUTS[etat].label })),
            ]}
          />
        </FilterBar>
      </div>

      {liste.enAttente ? (
        <LoadingState label="Chargement des textes…" variant="skeleton" lines={5} />
      ) : liste.enErreur ? (
        <ErrorState
          message="Les textes de la commission n'ont pas pu être chargés."
          onRetry={liste.recharger}
        />
      ) : liste.elements.length === 0 ? (
        <p className={classes.vide}>
          {actifs.length > 0
            ? "Aucun dossier ne correspond à ces critères."
            : "Aucun dossier enregistré pour cette commission."}
        </p>
      ) : (
        <>
          <ul className={classes.dossiers}>
            {liste.elements.map((dossier) => (
              <DossierCard
                key={`${dossier.uid}-${dossier.role}`}
                as="li"
                titleAs="h3"
                href={`/dossiers/${encodeURIComponent(dossier.uid)}`}
                contexte={
                  <span className={classes.role} data-role={dossier.role}>
                    {ROLES[dossier.role].label}
                    <span className="clair-visually-hidden"> : {ROLES[dossier.role].aide}</span>
                  </span>
                }
                dossier={{
                  titre: dossier.titre,
                  procedureLibelle: dossier.procedureLibelle,
                  etat: dossier.etat,
                  dateDepot: dossier.dateDepot,
                  nbScrutins: dossier.nbScrutins,
                  nbAmendements: dossier.nbAmendements,
                  loiNumero: dossier.loiNumero,
                }}
              />
            ))}
          </ul>
          <SuiteDeListe
            suite={liste.suite}
            hrefFor={hrefFor}
            fin="Tous les dossiers ont été chargés"
            avancement={`${pluriel(liste.elements.length, "dossier affiché", "dossiers affichés")} sur ${liste.total.toLocaleString("fr-FR")}`}
          />
        </>
      )}
    </>
  );
};
