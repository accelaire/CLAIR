"use client";

import { useApiQuery } from "@clair/api-client";
import { type ApiData, type GroupeClasse, PRESENCE_SENAT_EXPLICATION } from "@clair/data";
import { couleurGroupe, EmptyState, ErrorState, LoadingState, useNavigation } from "@clair/ui";
import { Users } from "lucide-react";
import { type CSSProperties, useEffect, useRef } from "react";
import { formatNombre } from "../groupes-liste/format.ts";
import { ChoixChambre, ChoixDefilants, ListeChoix, PanneauFiltres } from "./FiltresClassement.tsx";
import classes from "./OngletGroupes.module.css";
import type { ClassementsParams, CritereGroupe } from "./params.ts";
import { formatTaux } from "./TableauClassement.tsx";

const LIBELLE: Record<CritereGroupe, string> = {
  presence: "Présence moyenne",
  loyaute: "Loyauté moyenne",
  cohesion: "Cohésion",
  membres: "Nombre de membres",
};
const OPTIONS = (["presence", "loyaute", "cohesion", "membres"] as const).map((value) => ({
  value,
  label: LIBELLE[value],
}));

const valeur = (groupe: GroupeClasse, critere: CritereGroupe) => {
  switch (critere) {
    case "presence":
      return presenceGroupe(groupe);
    case "loyaute":
      return groupe.statsLoyauteMoyenne;
    case "cohesion":
      return groupe.statsCohesion;
    case "membres":
      return groupe.membresActifsCount;
  }
};

/**
 * Présence moyenne d'un groupe : aux votes solennels au Sénat, où les scrutins ordinaires se votent
 * par groupe (#108).
 */
const presenceGroupe = (groupe: GroupeClasse) =>
  groupe.chambre === "senat" ? groupe.statsPresenceSolennelMoyenne : groupe.statsPresenceMoyenne;

type OngletGroupesProps = {
  params: ClassementsParams;
  update: (patch: Partial<ClassementsParams>) => void;
};

/** Classement des groupes politiques (présence, loyauté, cohésion, effectif), trié dans l'URL. */
export const OngletGroupes = ({ params, update }: OngletGroupesProps) => {
  const { Link: RouterLink } = useNavigation();
  const query = useApiQuery<ApiData<GroupeClasse[]>>("/groupes", { chambre: params.chambre });
  const groupes = (query.data?.data ?? [])
    .filter((groupe) => groupe.membresActifsCount > 0)
    .sort((a, b) => (valeur(b, params.groupeSort) ?? -1) - (valeur(a, params.groupeSort) ?? -1));

  const critere = LIBELLE[params.groupeSort];

  // Groupe mis en avant (lien depuis sa fiche) : amené au milieu de l'écran.
  const enAvant = useRef<HTMLLIElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: relancé à l'arrivée des groupes
  useEffect(() => {
    if (!params.highlight) return;
    const doux = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    enAvant.current?.scrollIntoView?.({ behavior: doux ? "smooth" : "auto", block: "center" });
  }, [params.highlight, query.data]);

  return (
    <div>
      <PanneauFiltres label="Filtrer le classement des groupes">
        <ChoixDefilants>
          <ChoixChambre value={params.chambre} onChange={(chambre) => update({ chambre })} />
          <ListeChoix
            label="Critère"
            value={params.groupeSort}
            options={OPTIONS}
            onChange={(groupeSort) => update({ groupeSort })}
          />
        </ChoixDefilants>
      </PanneauFiltres>
      {query.isPending ? (
        <LoadingState label="Chargement du classement des groupes…" />
      ) : query.isError ? (
        <ErrorState
          message="Le classement des groupes n'a pas pu être chargé."
          onRetry={() => query.refetch()}
        />
      ) : groupes.length === 0 ? (
        <EmptyState title="Aucun groupe à classer pour cette chambre" />
      ) : (
        <>
          <ol
            className={classes.liste}
            aria-label={`Classement des groupes politiques par ${critere.toLowerCase()}`}
          >
            {groupes.map((groupe, index) => {
              const principale = valeur(groupe, params.groupeSort);
              const statistiques = [
                { label: "Présence", taux: presenceGroupe(groupe) },
                { label: "Loyauté", taux: groupe.statsLoyauteMoyenne },
                { label: "Cohésion", taux: groupe.statsCohesion },
              ];
              const misEnAvant = groupe.slug === params.highlight;
              return (
                <li key={groupe.id} ref={misEnAvant ? enAvant : undefined}>
                  <RouterLink
                    href={`/groupes/${groupe.chambre}/${groupe.slug}`}
                    className={classes.carte}
                    data-en-avant={misEnAvant || undefined}
                  >
                    <span className={classes.rang}>
                      <span className="clair-visually-hidden">Rang </span>
                      {index + 1}
                    </span>
                    <span
                      className={classes.barre}
                      style={
                        {
                          "--groupe-couleur": couleurGroupe(groupe.nom, groupe.couleur),
                        } as CSSProperties
                      }
                      aria-hidden="true"
                    />
                    <span className={classes.identite}>
                      <span className={classes.nom}>
                        {groupe.nom}
                        {groupe.nomComplet && groupe.nomComplet !== groupe.nom ? (
                          <span className="clair-visually-hidden">, {groupe.nomComplet}</span>
                        ) : null}
                        {misEnAvant ? (
                          <span className="clair-visually-hidden"> (mis en avant)</span>
                        ) : null}
                      </span>
                      <span className={classes.details}>
                        <span className={classes.membres}>
                          <Users aria-hidden="true" />
                          {formatNombre(groupe.membresActifsCount)} membres
                        </span>
                        <span className={classes.chambre} data-chambre={groupe.chambre}>
                          {groupe.chambre === "assemblee" ? (
                            <>
                              <span aria-hidden="true">AN</span>
                              <span className="clair-visually-hidden">Assemblée nationale</span>
                            </>
                          ) : (
                            "Sénat"
                          )}
                        </span>
                      </span>
                    </span>
                    <span className={classes.statistiques}>
                      {statistiques.map(({ label, taux }) =>
                        taux === null ? null : (
                          <span key={label} className={classes.statistique}>
                            <span className={classes.libelle}>{label} </span>
                            <span className={classes.taux}>{formatTaux(taux)}</span>
                          </span>
                        ),
                      )}
                    </span>
                    <span className={classes.principale}>
                      <span className={classes.valeur}>
                        {principale === null
                          ? "—"
                          : params.groupeSort === "membres"
                            ? formatNombre(principale)
                            : formatTaux(principale)}
                      </span>
                      <span className={classes.libelle}> {critere}</span>
                    </span>
                  </RouterLink>
                </li>
              );
            })}
          </ol>
          {params.chambre !== "assemblee" ? (
            <p className="clair-visually-hidden">
              Au Sénat, la présence moyenne d'un groupe est celle de ses membres aux votes
              solennels. {PRESENCE_SENAT_EXPLICATION}
            </p>
          ) : null}
        </>
      )}
    </div>
  );
};
