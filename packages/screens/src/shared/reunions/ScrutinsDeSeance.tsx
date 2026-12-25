"use client";

import type { ScrutinDeReunion } from "@clair/data";
import { formatDossierTitre, parseStatut, STATUTS, useNavigation } from "@clair/ui";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { scrutinHref } from "../scrutins.ts";
import classes from "./ScrutinsDeSeance.module.css";

/** Scrutins affichés par texte avant « Voir n scrutins de plus ». */
const VISIBLES = 3;

type Groupe = { cle: string; dossier: ScrutinDeReunion["dossier"]; scrutins: ScrutinDeReunion[] };

/** Range les scrutins par texte, dans l'ordre où ils arrivent. */
export const grouperParDossier = (scrutins: ScrutinDeReunion[]): Groupe[] => {
  const groupes = new Map<string, Groupe>();
  for (const scrutin of scrutins) {
    const cle = scrutin.dossier?.uid ?? "sans-dossier";
    const groupe = groupes.get(cle) ?? { cle, dossier: scrutin.dossier, scrutins: [] };
    groupe.scrutins.push(scrutin);
    groupes.set(cle, groupe);
  }
  return [...groupes.values()];
};

/** Une ligne, cliquable en entier : verdict écrit, objet du vote et voix pour / contre. */
export const LigneDeScrutin = ({
  scrutin,
}: {
  scrutin: Pick<ScrutinDeReunion, "numero" | "titre" | "sort" | "chambre" | "session"> & {
    nombrePour: number;
    nombreContre: number;
  };
}) => {
  const { Link } = useNavigation();
  const statut = parseStatut(scrutin.sort);
  return (
    <li>
      <Link href={scrutinHref(scrutin)} className={classes.ligne}>
        {statut ? (
          <span className={classes.verdict} data-statut={statut}>
            {STATUTS[statut].label}
          </span>
        ) : null}
        <span className={classes.titre}>
          <span className="clair-visually-hidden">Scrutin n° {scrutin.numero} : </span>
          {scrutin.titre}
        </span>
        <span className={classes.voix}>
          <span aria-hidden="true">
            {scrutin.nombrePour} / {scrutin.nombreContre}
          </span>
          <span className="clair-visually-hidden">
            {scrutin.nombrePour.toLocaleString("fr-FR")} pour,{" "}
            {scrutin.nombreContre.toLocaleString("fr-FR")} contre
          </span>
        </span>
      </Link>
    </li>
  );
};

const GroupeDeScrutins = ({ groupe }: { groupe: Groupe }) => {
  const { Link } = useNavigation();
  const [tout, setTout] = useState(false);
  const visibles = tout ? groupe.scrutins : groupe.scrutins.slice(0, VISIBLES);
  const restants = groupe.scrutins.length - visibles.length;
  return (
    <li className={classes.groupe}>
      {groupe.dossier ? (
        <Link
          href={`/dossiers/${encodeURIComponent(groupe.dossier.uid)}`}
          className={classes.dossier}
        >
          {formatDossierTitre(groupe.dossier.titre, groupe.dossier.procedureLibelle)}
        </Link>
      ) : (
        <p className="clair-visually-hidden">Hors dossier législatif</p>
      )}
      <ul className={classes.liste}>
        {visibles.map((scrutin) => (
          <LigneDeScrutin key={scrutin.id} scrutin={scrutin} />
        ))}
      </ul>
      {restants > 0 ? (
        <button type="button" className={classes.suite} onClick={() => setTout(true)}>
          <ChevronDown aria-hidden="true" />
          Voir {restants} scrutin{restants > 1 ? "s" : ""} de plus
        </button>
      ) : null}
    </li>
  );
};

/**
 * Scrutins d'une séance, regroupés par texte (reprise de `ScrutinsByDossier` de apps/web). Le
 * verdict est écrit (étiquette), jamais porté par la seule couleur.
 */
export const ScrutinsDeSeance = ({
  scrutins,
  titre = "Scrutins de la séance",
  titleAs: Titre = "h4",
}: {
  scrutins: ScrutinDeReunion[];
  titre?: string;
  titleAs?: "h3" | "h4" | "h5";
}) => (
  <div className={classes.bloc}>
    <Titre className={classes.entete}>
      {titre} ({scrutins.length})
    </Titre>
    <ul className={classes.groupes}>
      {grouperParDossier(scrutins).map((groupe) => (
        <GroupeDeScrutins key={groupe.cle} groupe={groupe} />
      ))}
    </ul>
  </div>
);
