"use client";

import type { ActiviteLobbying, ActivitesPage, LobbyisteDetail } from "@clair/data";
import { buildHref, DateRangePicker, ErrorState, LoadingState, useNavigation } from "@clair/ui";
import { SuiteDeListe } from "../shared/liste-continue/SuiteDeListe.tsx";
import { useListeContinue } from "../shared/liste-continue/useListeContinue.ts";
import { ActiviteDeclaree } from "../shared/lobbying/ActiviteDeclaree.tsx";
import { exerciceEnLettres } from "../shared/lobbying/lobbying.ts";
import { pluriel } from "../shared/scrutins.ts";
import classes from "./Fiche.module.css";
import {
  activitesLobbyisteQueryOf,
  type LobbyisteFicheParams,
  lobbyisteFicheParamsOf,
} from "./params.ts";

/** Activités publiées de l'organisation, filtrées par date de publication, la seule que donne la HATVP. */
export const ActivitesLobbyiste = ({
  lobbyiste,
  params,
  initialData,
}: {
  lobbyiste: LobbyisteDetail;
  params: LobbyisteFicheParams;
  /** Page d'activités de l'URL, chargée par la route. */
  initialData?: ActivitesPage;
}) => {
  const { navigate, pathname } = useNavigation();
  const liste = useListeContinue<ActiviteLobbying, ActivitesPage>(
    `/lobbying/${encodeURIComponent(lobbyiste.id)}/activites`,
    activitesLobbyisteQueryOf(params),
    { initialData },
  );
  const { elements: activites, total } = liste;
  const filtre = Boolean(params.dateFrom || params.dateTo);
  const exercice = exerciceEnLettres(lobbyiste.exerciceDebut, lobbyiste.exerciceFin);
  const hrefDe = (patch: Partial<LobbyisteFicheParams>) =>
    buildHref(pathname, lobbyisteFicheParamsOf({ ...params, page: 1, ...patch }));

  return (
    <>
      <div className={classes.filtre}>
        <DateRangePicker
          label="Date de publication"
          hideLabel
          placeholder="Filtrer par date de publication"
          value={{ from: params.dateFrom || null, to: params.dateTo || null }}
          onChange={({ from, to }) => navigate(hrefDe({ dateFrom: from ?? "", dateTo: to ?? "" }))}
        />
        {filtre && !liste.enAttente && !liste.enErreur ? (
          <p role="status">
            {pluriel(total, "activité")} sur{" "}
            {(lobbyiste.actionsCount ?? total).toLocaleString("fr-FR")}
          </p>
        ) : null}
      </div>
      {liste.enErreur ? (
        <ErrorState message="Les activités n'ont pas pu être chargées." onRetry={liste.recharger} />
      ) : liste.enAttente ? (
        <LoadingState label="Chargement des activités…" variant="cards" lines={3} />
      ) : activites.length === 0 ? (
        <p className={classes.vide}>
          {filtre
            ? "Aucune activité publiée à ces dates."
            : `Aucune activité publiée${exercice ? ` à ce jour, dernière déclaration : ${exercice}` : " à ce jour"}.`}
        </p>
      ) : (
        <>
          <ul className={classes.activites}>
            {activites.map((activite) => (
              <li key={activite.id} className={classes.carte}>
                <ActiviteDeclaree activite={activite} declarant={lobbyiste.nom} />
              </li>
            ))}
          </ul>
          <SuiteDeListe
            suite={liste.suite}
            hrefFor={(page) => hrefDe({ page })}
            avancement={`${pluriel(activites.length, "activité affichée", "activités affichées")} sur ${total.toLocaleString("fr-FR")}`}
          />
        </>
      )}
    </>
  );
};
