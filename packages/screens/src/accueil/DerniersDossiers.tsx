"use client";

import type { HomepageDossier } from "@clair/data";
import { formatDossierTitre, parseStatut, STATUTS, useNavigation } from "@clair/ui";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import { pluriel } from "../shared/reunions/reunions.ts";
import classes from "./DerniersDossiers.module.css";

/** Une carte (400 px) et son écart. */
const PAS = 416;

const jourEtMois = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  timeZone: "Europe/Paris",
});

const Dossier = ({
  dossier,
  doublon = false,
}: {
  dossier: HomepageDossier;
  /** Copie qui boucle le défilement : hors de la tabulation. */
  doublon?: boolean;
}) => {
  const { Link: RouterLink } = useNavigation();
  const statut = parseStatut(dossier.etat);
  return (
    <li>
      <RouterLink
        href={`/dossiers/${dossier.uid}`}
        className={classes.carte}
        tabIndex={doublon ? -1 : undefined}
      >
        <span className={classes.badges}>
          <span className={classes.badge} data-chambre={dossier.chambre}>
            {dossier.chambre === "senat" ? "Sénat" : "Assemblée"}
          </span>
          {dossier.etat ? (
            <span className={classes.badge}>
              <span className={classes.etat} data-etat={dossier.etat} aria-hidden="true" />
              {statut ? STATUTS[statut].label : dossier.etat}
            </span>
          ) : null}
        </span>
        <h3 className={classes.titre}>
          {formatDossierTitre(dossier.titre, dossier.procedureLibelle)}
        </h3>
        <span className={classes.procedure}>{dossier.procedureLibelle || dossier.titre}</span>
        <span className={classes.pied}>
          {dossier.lastScrutinDate ? (
            <span className={classes.vote}>
              <Calendar aria-hidden="true" />
              Dernier vote : {jourEtMois.format(new Date(dossier.lastScrutinDate))}
            </span>
          ) : null}
          <span>
            <span className={classes.diese} aria-hidden="true">
              #
            </span>
            {pluriel(dossier.scrutinsCount, "scrutin")}
          </span>
        </span>
      </RouterLink>
    </li>
  );
};

/**
 * Derniers dossiers discutés : une ligne de cartes qui défile seule d'un bord à l'autre de l'écran.
 * Elle s'arrête au survol et au focus, et ne bouge pas quand la personne demande moins
 * d'animations ; la copie qui la fait boucler est masquée aux lecteurs d'écran et au clavier.
 */
export const DerniersDossiers = ({ dossiers }: { dossiers: HomepageDossier[] }) => {
  const zone = useRef<HTMLDivElement>(null);
  const avancer = (sens: -1 | 1) => {
    const reduit = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    zone.current?.scrollBy({ left: sens * PAS, behavior: reduit ? "auto" : "smooth" });
  };
  return (
    <div className={classes.carrousel}>
      <button
        type="button"
        className={classes.fleche}
        data-sens="precedent"
        aria-label="Dossiers précédents"
        onClick={() => avancer(-1)}
      >
        <ChevronLeft aria-hidden="true" />
      </button>
      <button
        type="button"
        className={classes.fleche}
        data-sens="suivant"
        aria-label="Dossiers suivants"
        onClick={() => avancer(1)}
      >
        <ChevronRight aria-hidden="true" />
      </button>
      <div ref={zone} className={classes.zone}>
        <div className={classes.piste}>
          <ul aria-label="Derniers dossiers discutés">
            {dossiers.map((dossier) => (
              <Dossier key={dossier.id} dossier={dossier} />
            ))}
          </ul>
          <ul aria-hidden="true" className={classes.doublon}>
            {dossiers.map((dossier) => (
              <Dossier key={dossier.id} dossier={dossier} doublon />
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
