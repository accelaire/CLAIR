"use client";

import type { DossierDuScrutin } from "@clair/data";
import { formatDossierTitre, useNavigation } from "@clair/ui";
import { ArrowRight, ExternalLink, Layers } from "lucide-react";
import { EtatDossier } from "../shared/fiche/EtatDossier.tsx";
import { pluriel } from "../shared/scrutins.ts";
import classes from "./DossierBandeau.module.css";

/**
 * Dossier législatif du scrutin, annoncé avant tout le reste : un vote n'a de sens que replacé
 * dans le texte qu'il fait avancer. Tout le bandeau mène au dossier ; les sources officielles sont
 * proposées en dessous.
 */
export const DossierBandeau = ({ dossier }: { dossier: DossierDuScrutin }) => {
  const { Link } = useNavigation();
  const nbScrutins = dossier._count?.scrutins ?? 0;
  const nbAmendements = dossier._count?.amendements ?? 0;
  const sources = [
    { label: "Assemblée nationale", url: dossier.urlAN },
    { label: "Sénat", url: dossier.urlSenat },
    { label: "Légifrance", url: dossier.urlLegifrance },
  ].filter((source): source is { label: string; url: string } => Boolean(source.url));

  return (
    <section className={classes.bandeau} aria-labelledby="dossier-du-scrutin">
      <div className={classes.dossier}>
        <Layers className={classes.icone} aria-hidden="true" />
        <div className={classes.corps}>
          <p id="dossier-du-scrutin" className={classes.surtitre}>
            Étape d'un dossier législatif
          </p>
          <h2 className={classes.titre}>
            <Link
              href={`/dossiers/${encodeURIComponent(dossier.uid)}`}
              className={classes.lienDossier}
            >
              {formatDossierTitre(dossier.titre, dossier.procedureLibelle)}
            </Link>
          </h2>
          <div className={classes.bas}>
            <p className={classes.meta}>
              {dossier.etat ? <EtatDossier etat={dossier.etat} /> : null}
              {dossier.loiNumero ? (
                <span className={classes.loi}>Loi n°{dossier.loiNumero}</span>
              ) : null}
              {nbAmendements > 0 ? <span>{pluriel(nbAmendements, "amendement")}</span> : null}
            </p>
            <p className={classes.suite}>
              {nbScrutins > 1
                ? `Voir les ${nbScrutins.toLocaleString("fr-FR")} votes de ce dossier`
                : "Voir le parcours de ce texte"}
              <ArrowRight aria-hidden="true" />
            </p>
          </div>
        </div>
      </div>
      {sources.length > 0 ? (
        <div className={classes.sources}>
          <span>Sources officielles</span>
          {sources.map((source) => (
            <a key={source.label} href={source.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />
              {source.label}
              <span className="clair-visually-hidden"> (nouvelle fenêtre)</span>
            </a>
          ))}
        </div>
      ) : null}
    </section>
  );
};
