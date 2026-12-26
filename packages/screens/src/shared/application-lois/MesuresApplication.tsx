"use client";

import { useApiQuery } from "@clair/api-client";
import type { MesureApplication, MesuresDuDossier } from "@clair/data";
import { ErrorState, LoadingState } from "@clair/ui";
import { ExternalLink } from "lucide-react";
import { dateLongue } from "../gouvernements/gouvernements.ts";
import classes from "./ApplicationLois.module.css";
import { enJours, libelleStatutMesure, ORDRE_STATUT } from "./application-lois.ts";

/** Le texte qui applique la mesure, sur Légifrance, et sa parution. */
const TexteApplication = ({ mesure: m }: { mesure: MesureApplication }) => {
  if (!m.texte)
    return m.observation ? (
      <p className={`${classes.petit} ${classes.parution}`}>{m.observation}</p>
    ) : null;
  return (
    <p className={`${classes.petit} ${classes.parution}`}>
      <a
        href={m.texte.url}
        target="_blank"
        rel="noopener noreferrer"
        className={classes.texteApplication}
      >
        {m.texte.titre ?? m.observation ?? m.texte.cid}
        <ExternalLink aria-hidden="true" />
        <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
      </a>
      {m.dateParution
        ? ` · paru le ${dateLongue(m.dateParution)}${m.delaiJours !== null ? `, ${enJours(m.delaiJours)} après la loi` : ""}`
        : null}
    </p>
  );
};

const Mesure = ({
  mesure: m,
  dateLimite,
  jour,
}: {
  mesure: MesureApplication;
  dateLimite: string;
  jour: string;
}) => {
  const objet = m.objet ?? m.baseLegale;
  return (
    <li className={classes.mesure}>
      <div className={classes.mesureEntete}>
        <span className={classes.statut} data-statut={m.statut}>
          {libelleStatutMesure(m, dateLimite, jour)}
        </span>
        {m.articles ? <span className={classes.petit}>{m.articles}</span> : null}
      </div>
      {objet ? <p className={classes.objet}>{objet}</p> : null}
      {m.objet && m.baseLegale ? <p className={classes.petit}>{m.baseLegale}</p> : null}
      <TexteApplication mesure={m} />
    </li>
  );
};

/**
 * Contenu de l'onglet « Application » d'un dossier : les mesures de la loi qui en est issue, en
 * retard d'abord, puis dans le délai, appliquées et sans objet. Se charge à l'ouverture.
 */
export const MesuresApplication = ({ uid }: { uid: string }) => {
  const query = useApiQuery<MesuresDuDossier>(`/dossiers/${encodeURIComponent(uid)}/application`);
  if (query.isPending)
    return <LoadingState label="Chargement des mesures…" variant="cards" lines={3} />;
  if (query.isError)
    return (
      <ErrorState
        message="Les mesures n’ont pas pu être chargées."
        onRetry={() => query.refetch()}
      />
    );
  const { loi, mesures, dateCalcul, source } = query.data;
  const triees = [...mesures].sort(
    (a, b) => ORDRE_STATUT[a.statut] - ORDRE_STATUT[b.statut] || a.ordre - b.ordre,
  );
  return (
    <div>
      <p className={classes.intro}>
        Les mesures réglementaires qu’attend la loi, telles que l’échéancier de Légifrance les
        décrit : en retard d’abord, puis dans le délai de six mois, appliquées et sans objet. Un
        texte d’application mène à Légifrance.
      </p>
      <ul className={classes.liste}>
        {triees.map((mesure) => (
          <Mesure
            key={mesure.ordre}
            mesure={mesure}
            dateLimite={loi.dateLimite}
            jour={dateCalcul}
          />
        ))}
      </ul>
      <p className={classes.note}>
        État déduit par LexImpact de l’observation de la DILA ; titre et date des textes
        d’application lus dans la base LEGI de la DILA. Calculé le {dateLongue(dateCalcul)}. Source
        :{" "}
        <a href={source.url} target="_blank" rel="noopener noreferrer">
          {source.nom}
          <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
        </a>{" "}
        ({source.licence}).
      </p>
    </div>
  );
};
