"use client";

import { useApiQuery } from "@clair/api-client";
import type { ActiviteLobbying } from "@clair/data";
import type { CardHeading } from "@clair/ui";
import { Calendar } from "lucide-react";
import { type ReactNode, useState } from "react";
import classes from "./ActiviteDeclaree.module.css";
import { EtiquetteDomaine } from "./EtiquetteDomaine.tsx";
import { ciblesParType, publicationEnLettres } from "./lobbying.ts";

/** Un ministère ou une commune de plus que cela attend un clic : une activité en vise jusqu'à 290. */
const DETAILS_VISIBLES = 6;

const Ligne = ({ terme, children }: { terme: string; children: ReactNode }) => (
  <div className={classes.ligne}>
    <dt>{terme}</dt>
    <dd>{children}</dd>
  </div>
);

const VoirPlus = ({
  onClick,
  occupe = false,
  children,
}: {
  onClick: () => void;
  occupe?: boolean;
  children: ReactNode;
}) => (
  <>
    {" "}
    <button
      type="button"
      className={classes.plus}
      onClick={onClick}
      aria-busy={occupe}
      disabled={occupe}
    >
      {children}
    </button>
  </>
);

const Enumeration = ({ valeurs }: { valeurs: string[] }) => {
  const [tout, setTout] = useState(false);
  const reste = valeurs.length - DETAILS_VISIBLES;
  const coupee = !tout && reste > 1;
  return (
    <>
      {(coupee ? valeurs.slice(0, DETAILS_VISIBLES) : valeurs).join(" ; ")}
      {coupee ? <VoirPlus onClick={() => setTout(true)}>et {reste} autres</VoirPlus> : null}
    </>
  );
};

const PourLeCompteDe = ({
  activite: a,
  declarant,
}: {
  activite: ActiviteLobbying;
  declarant: string;
}) => {
  const [tout, setTout] = useState(false);
  const reste = a.tiersCount - a.tiers.length;
  const { data, isFetching, isError, refetch } = useApiQuery<{ data: { tiers: string[] } }>(
    `/lobbying/activites/${encodeURIComponent(a.id)}`,
    {},
    { enabled: tout && reste > 0 },
  );
  return (
    <Ligne terme="Pour le compte de">
      {(data?.data.tiers ?? a.tiers).join(" ; ")}
      {!data && reste > 0 ? (
        <VoirPlus onClick={() => (isError ? void refetch() : setTout(true))} occupe={isFetching}>
          {isFetching
            ? "chargement…"
            : `et ${reste.toLocaleString("fr-FR")} ${reste > 1 ? "autres" : "autre"}`}
        </VoirPlus>
      ) : null}
      {a.enPropre ? (
        <span className={classes.bloc}>et de {declarant}, en son nom propre</span>
      ) : null}
    </Ligne>
  );
};

/**
 * Tout ce que l'organisation a déclaré pour une activité : domaines, date de publication et
 * exercice, objet, tiers, responsables et décisions visés, actions menées. Les précisions en texte
 * libre sont données telles quelles, entre guillemets.
 */
export const ActiviteDeclaree = ({
  activite: a,
  declarant,
  titleAs: Titre = "h3",
}: {
  activite: ActiviteLobbying;
  declarant: string;
  titleAs?: CardHeading;
}) => (
  <div className={classes.activite}>
    <div className={classes.etiquettes}>
      {a.domaines.map((domaine) => (
        <EtiquetteDomaine key={domaine} domaine={domaine} />
      ))}
      <span className={classes.publication}>
        <Calendar aria-hidden="true" />
        {publicationEnLettres(a.datePublication, a.exerciceDebut, a.exerciceFin)}
      </span>
    </div>

    <Titre className={classes.objet}>{a.objet}</Titre>

    <dl className={classes.lignes}>
      {a.observation ? (
        <Ligne terme="Observation de l’organisation">
          <span className={classes.libre}>{a.observation}</span>
        </Ligne>
      ) : null}
      {a.tiersCount > 0 ? <PourLeCompteDe activite={a} declarant={declarant} /> : null}
      <Ligne terme="Responsables publics visés">
        <ul>
          {ciblesParType(a.cibles).map(({ type, libelle, details }) => (
            <li key={type}>
              {libelle}
              {details.length > 0 ? (
                <>
                  {" : "}
                  <Enumeration valeurs={details} />
                </>
              ) : null}
            </li>
          ))}
          {a.ciblePrecision ? <li>« {a.ciblePrecision} »</li> : null}
        </ul>
      </Ligne>
      {a.decisions.length > 0 ? (
        <Ligne terme="Décisions visées">{a.decisions.join(" ; ")}</Ligne>
      ) : null}
      {a.actionsMenees.length > 0 ? (
        <Ligne terme="Actions menées">
          {a.actionsMenees
            .filter((action) => !(a.actionPrecision && action.startsWith("Autres")))
            .join(" ; ")}
          {a.actionPrecision ? ` « ${a.actionPrecision} »` : null}
        </Ligne>
      ) : null}
    </dl>
  </div>
);
